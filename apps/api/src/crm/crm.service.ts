import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CrmLeadStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateLeadDto, ConvertLeadDto, UpdateLeadDto } from './crm.dto';
import { normalizePhone } from '@avtomaktab/shared';

const CRM_STATUS_ALIASES: Record<string, CrmLeadStatus> = {
    NEW: CrmLeadStatus.LEAD,
    CONVERTED: CrmLeadStatus.ENROLLED,
    REJECTED: CrmLeadStatus.LOST,
};

function resolveCrmStatus(raw?: string | null): CrmLeadStatus | undefined {
    if (!raw)
        return undefined;
    const key = raw.trim().toUpperCase();
    if (CRM_STATUS_ALIASES[key])
        return CRM_STATUS_ALIASES[key];
    if ((Object.values(CrmLeadStatus) as string[]).includes(key))
        return key as CrmLeadStatus;
    throw new BadRequestException(`Noto‘g‘ri lead statusi: ${raw}`);
}

@Injectable()
export class CrmService {
    constructor(
        private prisma: PrismaService,
        private notifications: NotificationsService,
    ) { }
    async createLead(organizationId: string, dto: CreateLeadDto) {
        return this.prisma.crmLead.create({
            data: {
                ...dto,
                phone: normalizePhone(dto.phone),
                organizationId,
                status: CrmLeadStatus.LEAD,
            },
        });
    }
    async ingestSocialLead(params: {
        organizationId: string;
        firstName: string;
        lastName: string;
        phone: string;
        source: 'telegram' | 'instagram';
        externalId: string;
        notes?: string;
    }) {
        const phone = normalizePhone(params.phone);
        const existingByExt = await this.prisma.crmLead.findFirst({
            where: {
                organizationId: params.organizationId,
                source: params.source,
                externalId: params.externalId,
            },
        });
        if (existingByExt) {
            return { lead: existingByExt, duplicate: true as const };
        }
        const recentSamePhone = await this.prisma.crmLead.findFirst({
            where: {
                organizationId: params.organizationId,
                phone,
                status: { in: [CrmLeadStatus.LEAD, CrmLeadStatus.CONTACTED, CrmLeadStatus.QUALIFIED] },
                createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
            },
            orderBy: { createdAt: 'desc' },
        });
        if (recentSamePhone) {
            const notes = [recentSamePhone.notes, params.notes]
                .filter(Boolean)
                .join('\n');
            const lead = await this.prisma.crmLead.update({
                where: { id: recentSamePhone.id },
                data: {
                    notes: notes || recentSamePhone.notes,
                },
            });
            return { lead, duplicate: true as const };
        }
        const lead = await this.prisma.crmLead.create({
            data: {
                organizationId: params.organizationId,
                firstName: params.firstName.trim() || 'Lead',
                lastName: params.lastName.trim() || '—',
                phone,
                source: params.source,
                externalId: params.externalId,
                notes: params.notes,
                status: CrmLeadStatus.LEAD,
            },
        });
        return { lead, duplicate: false as const };
    }
    async findLeads(organizationId: string, status?: string) {
        const resolved = resolveCrmStatus(status);
        return this.prisma.crmLead.findMany({
            where: {
                organizationId,
                ...(resolved ? { status: resolved } : {}),
            },
            include: {
                assignedTo: { select: { id: true, firstName: true, lastName: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
    }
    async updateLead(id: string, dto: UpdateLeadDto) {
        const lead = await this.prisma.crmLead.findUnique({ where: { id } });
        if (!lead)
            throw new NotFoundException('Ariza topilmadi');
        const status = resolveCrmStatus(dto.status);
        return this.prisma.crmLead.update({
            where: { id },
            data: {
                firstName: dto.firstName,
                lastName: dto.lastName,
                phone: dto.phone ? normalizePhone(dto.phone) : undefined,
                source: dto.source,
                notes: dto.notes,
                ...(status ? { status } : {}),
            },
        });
    }
    async deleteLead(id: string) {
        const lead = await this.prisma.crmLead.findUnique({ where: { id } });
        if (!lead)
            throw new NotFoundException('Ariza topilmadi');
        return this.prisma.crmLead.delete({ where: { id } });
    }
    async convertToStudent(leadId: string, dto: ConvertLeadDto) {
        const lead = await this.prisma.crmLead.findUnique({ where: { id: leadId } });
        if (!lead)
            throw new NotFoundException('Ariza topilmadi');
        const student = await this.prisma.student.create({
            data: {
                organizationId: lead.organizationId,
                firstName: lead.firstName,
                lastName: lead.lastName,
                phone: lead.phone,
                category: dto.category ?? lead.category ?? 'B',
                status: 'ENROLLED',
                enrolledAt: new Date(),
                totalFee: dto.totalFee ?? 0,
                branchId: dto.branchId,
                groupId: dto.groupId,
            },
        });
        await this.prisma.crmLead.update({
            where: { id: leadId },
            data: { status: CrmLeadStatus.ENROLLED, convertedStudentId: student.id },
        });
        if (dto.groupId) {
            await this.notifications
                .notifyAdminsIfGroupFull(lead.organizationId, dto.groupId)
                .catch(() => undefined);
        }
        return student;
    }
    async getPipelineStats(organizationId: string) {
        const openStatuses: CrmLeadStatus[] = [
            CrmLeadStatus.LEAD,
            CrmLeadStatus.CONTACTED,
            CrmLeadStatus.QUALIFIED,
        ];
        const [leads, enrolled, active, graduated, leadsTotal, leadsConverted] = await Promise.all([
            this.prisma.crmLead.count({ where: { organizationId, status: { in: openStatuses } } }),
            this.prisma.student.count({ where: { organizationId, status: 'ENROLLED' } }),
            this.prisma.student.count({ where: { organizationId, status: 'ACTIVE' } }),
            this.prisma.student.count({ where: { organizationId, status: 'GRADUATED' } }),
            this.prisma.crmLead.count({ where: { organizationId } }),
            this.prisma.crmLead.count({ where: { organizationId, status: CrmLeadStatus.ENROLLED } }),
        ]);
        // Konversiya = o'quvchiga aylangan arizalar / barcha arizalar.
        // (Oldin ochiq arizalar soniga bo'linardi — 736 / 0 kabi ma'nosiz natija berardi.)
        const conversionRate = leadsTotal > 0 ? Math.round((leadsConverted / leadsTotal) * 100) : null;
        return { leads, enrolled, active, graduated, leadsTotal, leadsConverted, conversionRate };
    }
}
