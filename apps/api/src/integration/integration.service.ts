import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformSettingsService } from '../platform/platform-settings.service';
import { IntegrationSyncStatus, CertificateStatus } from '@prisma/client';
@Injectable()
export class IntegrationService {
    private readonly logger = new Logger(IntegrationService.name);
    constructor(private prisma: PrismaService, private settings: PlatformSettingsService) { }
    async syncStudentEnrolled(organizationId: string, student: {
        id: string;
        firstName: string;
        lastName: string;
        pinfl?: string | null;
        category: string;
        groupId?: string | null;
    }) {
        return this.enqueue(organizationId, 'student.enrolled', {
            studentId: student.id,
            firstName: student.firstName,
            lastName: student.lastName,
            pinfl: student.pinfl,
            category: student.category,
            groupId: student.groupId,
        });
    }
    async syncGroupCreated(organizationId: string, group: {
        id: string;
        name: string;
        category: string;
    }) {
        return this.enqueue(organizationId, 'group.created', {
            groupId: group.id,
            name: group.name,
            category: group.category,
        });
    }
    async requestCertificate(organizationId: string, studentId: string, examResultId: string) {
        const certificate = await this.prisma.certificate.create({
            data: {
                studentId,
                examResultId,
                status: CertificateStatus.PENDING,
            },
        });
        const sync = await this.enqueue(organizationId, 'certificate.request', {
            studentId,
            examResultId,
            certificateId: certificate.id,
        });
        await this.processSync(sync.id);
        return certificate;
    }
    async processSync(syncId: string) {
        const sync = await this.prisma.integrationSync.findUnique({ where: { id: syncId } });
        if (!sync)
            return;
        const mock = await this.settings.getBool('E_AVTOTALIM_MOCK', true);
        try {
            if (mock) {
                this.logger.log(`[MOCK] e-avtota'lim.uz sync: ${sync.eventType}`);
                await this.prisma.integrationSync.update({
                    where: { id: syncId },
                    data: {
                        status: IntegrationSyncStatus.SYNCED,
                        syncedAt: new Date(),
                        externalRef: `MOCK-${Date.now()}`,
                    },
                });
                if (sync.eventType === 'certificate.request') {
                    const payload = sync.payload as {
                        certificateId?: string;
                    };
                    if (payload.certificateId) {
                        await this.prisma.certificate.update({
                            where: { id: payload.certificateId },
                            data: {
                                status: CertificateStatus.ISSUED,
                                externalId: `EAV-${Date.now()}`,
                                issuedAt: new Date(),
                            },
                        });
                    }
                }
                return;
            }
            const baseUrl = await this.settings.get('E_AVTOTALIM_BASE_URL');
            const apiKey = await this.settings.get('E_AVTOTALIM_API_KEY');
            const response = await fetch(`${baseUrl}/sync`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${apiKey}`,
                },
                body: JSON.stringify({ eventType: sync.eventType, payload: sync.payload }),
            });
            if (!response.ok)
                throw new Error(`HTTP ${response.status}`);
            const result = await response.json() as {
                ref?: string;
            };
            await this.prisma.integrationSync.update({
                where: { id: syncId },
                data: {
                    status: IntegrationSyncStatus.SYNCED,
                    syncedAt: new Date(),
                    externalRef: result.ref,
                },
            });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : 'Unknown error';
            await this.prisma.integrationSync.update({
                where: { id: syncId },
                data: { status: IntegrationSyncStatus.FAILED, errorMessage: message },
            });
            this.logger.error(`Sync failed: ${message}`);
        }
    }
    async processPendingSyncs() {
        const pending = await this.prisma.integrationSync.findMany({
            where: { status: IntegrationSyncStatus.PENDING },
            take: 50,
            orderBy: { createdAt: 'asc' },
        });
        for (const sync of pending) {
            await this.processSync(sync.id);
        }
        return { processed: pending.length };
    }
    async getSyncStatus(organizationId: string) {
        const [pending, synced, failed] = await Promise.all([
            this.prisma.integrationSync.count({ where: { organizationId, status: 'PENDING' } }),
            this.prisma.integrationSync.count({ where: { organizationId, status: 'SYNCED' } }),
            this.prisma.integrationSync.count({ where: { organizationId, status: 'FAILED' } }),
        ]);
        return { pending, synced, failed };
    }
    async getYhxbReport(organizationId: string, month: string) {
        const start = new Date(`${month}-01`);
        const end = new Date(start);
        end.setMonth(end.getMonth() + 1);
        const [enrolled, graduated, groups, exams] = await Promise.all([
            this.prisma.student.count({
                where: { organizationId, enrolledAt: { gte: start, lt: end } },
            }),
            this.prisma.student.count({
                where: { organizationId, graduatedAt: { gte: start, lt: end } },
            }),
            this.prisma.group.count({
                where: { organizationId, createdAt: { gte: start, lt: end } },
            }),
            this.prisma.examResult.count({
                where: {
                    student: { organizationId },
                    examinedAt: { gte: start, lt: end },
                    passed: true,
                },
            }),
        ]);
        return {
            period: month,
            organizationId,
            metrics: { enrolled, graduated, newGroups: groups, examsPassed: exams },
            generatedAt: new Date().toISOString(),
            format: 'YHXB_MONTHLY',
        };
    }
    private async enqueue(organizationId: string, eventType: string, payload: Record<string, unknown>) {
        const sync = await this.prisma.integrationSync.create({
            data: { organizationId, eventType, payload: payload as never },
        });
        await this.processSync(sync.id);
        return sync;
    }
}
