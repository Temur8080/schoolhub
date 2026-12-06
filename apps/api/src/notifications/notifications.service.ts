import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformSettingsService } from '../platform/platform-settings.service';
import { AppNotificationType, InvoiceStatus, SmsTemplate, StudentStatus, UserRole } from '@prisma/client';
import { sendEskizSms } from './eskiz-sms.client';
import { InAppNotificationsService } from './in-app-notifications.service';
@Injectable()
export class NotificationsService {
    private readonly logger = new Logger(NotificationsService.name);
    constructor(
        private prisma: PrismaService,
        private settings: PlatformSettingsService,
        private inApp: InAppNotificationsService,
    ) { }
    async sendSms(organizationId: string | null, phone: string, template: SmsTemplate, message: string) {
        const ctx = organizationId ? { organizationId } : {};
        const smsMock = await this.isMock(ctx);
        if (smsMock) {
            this.logger.log(`[SMS MOCK] ${phone}: ${message}`);
            return this.prisma.smsLog.create({
                data: {
                    organizationId: organizationId ?? undefined,
                    phone,
                    template,
                    message,
                    status: 'mock_sent',
                },
            });
        }
        const provider = (await this.settings.resolve('SMS_PROVIDER', ctx) ?? '').trim().toLowerCase();
        const eskizEmail = (await this.settings.resolve('SMS_ESKIZ_EMAIL', ctx) ?? '').trim();
        const eskizPassword = (await this.settings.resolve('SMS_ESKIZ_PASSWORD', ctx) ?? '').trim();
        const eskizFrom = (await this.settings.resolve('SMS_ESKIZ_FROM', ctx) ?? '4546').trim() || '4546';
        const useEskiz = provider === 'eskiz' || (!provider && !!eskizEmail && !!eskizPassword);
        const providerUrl = await this.settings.resolve('SMS_PROVIDER_URL', ctx);
        const providerToken = await this.settings.resolve('SMS_PROVIDER_TOKEN', ctx);
        if (useEskiz && (!eskizEmail || !eskizPassword)) {
            await this.failNoProvider(organizationId, phone, template, message, 'Eskiz email yoki parol yo‘q');
            throw new ServiceUnavailableException('Eskiz sozlanmagan. Tashkilot sozlamalarida SMS_ESKIZ_EMAIL va SMS_ESKIZ_PASSWORD kiriting, SMS_MOCK=false qiling.');
        }
        if (!useEskiz && (!providerUrl || !providerToken)) {
            this.logger.error('SMS_MOCK=false lekin provayder yo‘q');
            await this.failNoProvider(organizationId, phone, template, message);
            throw new ServiceUnavailableException('SMS provayder sozlanmagan. Tashkilot sozlamalarida Eskiz email/parol yoki o‘z gateway URL va tokenini kiriting.');
        }
        try {
            if (useEskiz) {
                await sendEskizSms({
                    email: eskizEmail,
                    password: eskizPassword,
                    from: eskizFrom,
                    phone,
                    message,
                });
            }
            else {
                const res = await fetch(providerUrl!, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${providerToken}`,
                    },
                    body: JSON.stringify({ phone, message }),
                });
                if (!res.ok) {
                    const body = await res.text().catch(() => '');
                    throw new Error(`SMS provider ${res.status}: ${body}`);
                }
            }
            return this.prisma.smsLog.create({
                data: {
                    organizationId: organizationId ?? undefined,
                    phone,
                    template,
                    message,
                    status: 'sent',
                },
            });
        }
        catch (e) {
            const err = e instanceof Error ? e.message : 'SMS yuborilmadi';
            this.logger.error(err);
            await this.prisma.smsLog.create({
                data: {
                    organizationId: organizationId ?? undefined,
                    phone,
                    template,
                    message,
                    status: 'failed',
                },
            });
            throw new ServiceUnavailableException(err);
        }
    }
    private async isMock(ctx: { organizationId?: string }) {
        const raw = await this.settings.resolve('SMS_MOCK', ctx);
        if (raw == null || raw === '')
            return true;
        return raw === 'true' || raw === '1' || raw === 'yes';
    }
    private async failNoProvider(organizationId: string | null, phone: string, template: SmsTemplate, message: string, reason?: string) {
        this.logger.error(reason ?? 'SMS provayder sozlanmagan');
        return this.prisma.smsLog.create({
            data: {
                organizationId: organizationId ?? undefined,
                phone,
                template,
                message,
                status: 'failed_no_provider',
            },
        });
    }
    /**
     * Qarzdorlarga SMS: to‘lanmagan oylik hisoblar (billing) bo‘yicha. Raqam — asosiy vasiy, bo‘lmasa o‘quvchi.
     * Bir o‘quvchiga kuniga bittadan ko‘p yuborilmaydi.
     */
    async sendPaymentDueReminders(organizationId: string, opts: { overdueOnly?: boolean } = {}) {
        const now = new Date();
        const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const rows = await this.prisma.invoice.findMany({
            where: {
                organizationId,
                status: { in: [InvoiceStatus.UNPAID, InvoiceStatus.PARTIAL] },
                ...(opts.overdueOnly !== false ? { dueDate: { lt: today } } : {}),
                student: { status: { in: [StudentStatus.ENROLLED, StudentStatus.ACTIVE] } },
            },
            select: {
                studentId: true,
                amount: true,
                paidAmount: true,
                student: {
                    select: {
                        firstName: true,
                        lastName: true,
                        phone: true,
                        guardians: {
                            where: { isPrimary: true, guardian: { isActive: true } },
                            select: { guardian: { select: { phone: true } } },
                            take: 1,
                        },
                    },
                },
            },
        });
        const byStudent = new Map<string, { debt: number; phone: string | null; name: string }>();
        for (const r of rows) {
            const cur = byStudent.get(r.studentId) ?? {
                debt: 0,
                phone: r.student.guardians[0]?.guardian.phone || r.student.phone,
                name: `${r.student.firstName} ${r.student.lastName}`.trim(),
            };
            cur.debt += Number(r.amount) - Number(r.paidAmount);
            byStudent.set(r.studentId, cur);
        }
        const dayStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        let sent = 0;
        let skipped = 0;
        for (const s of byStudent.values()) {
            if (s.debt <= 0 || !s.phone) { skipped++; continue; }
            const recent = await this.prisma.smsLog.count({
                where: { organizationId, phone: s.phone, template: SmsTemplate.PAYMENT_DUE, sentAt: { gte: dayStart } },
            });
            if (recent) { skipped++; continue; }
            const debt = String(Math.round(s.debt)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
            try {
                await this.sendSms(organizationId, s.phone, SmsTemplate.PAYMENT_DUE, `Hurmatli ota-ona, ${s.name} uchun ${debt} so‘m to‘lanmagan oylik to‘lov bor. Iltimos, muddatida to‘lang.`);
                sent++;
            }
            catch {
                skipped++;
            }
        }
        return { sent, skipped, debtors: byStudent.size };
    }
    async getLogs(organizationId: string, limit = 50) {
        return this.prisma.smsLog.findMany({
            where: { organizationId },
            orderBy: { sentAt: 'desc' },
            take: limit,
        });
    }

    async clearGroupFullNotice(organizationId: string, groupId: string) {
        await this.prisma.appNotification.deleteMany({
            where: {
                organizationId,
                type: AppNotificationType.SYSTEM,
                payload: { path: ['groupFullKey'], equals: `group-full:${groupId}` },
            },
        });
    }

    async notifyAdminsIfGroupFull(organizationId: string, groupId: string) {
        const group = await this.prisma.group.findFirst({
            where: { id: groupId, organizationId, isActive: true },
            select: { id: true, name: true, maxStudents: true },
        });
        if (!group) return { sent: 0, full: false };

        const count = await this.prisma.student.count({
            where: {
                groupId: group.id,
                status: { in: [StudentStatus.ENROLLED, StudentStatus.ACTIVE] },
            },
        });
        if (count < group.maxStudents) return { sent: 0, full: false };

        const already = await this.prisma.appNotification.findFirst({
            where: {
                organizationId,
                type: AppNotificationType.SYSTEM,
                payload: { path: ['groupFullKey'], equals: `group-full:${group.id}` },
            },
            select: { id: true },
        });
        if (already) return { sent: 0, full: true };

        const admins = await this.prisma.user.findMany({
            where: {
                organizationId,
                isActive: true,
                role: { in: [UserRole.DIRECTOR, UserRole.MODERATOR] },
            },
            select: { id: true, phone: true },
            take: 40,
        });
        if (!admins.length) return { sent: 0, full: true };

        const smsText =
            `"${group.name}" sinfida ${count} ta o‘quvchi yozildi. Tasdiqlashingizni kutmoqda.`;

        await this.inApp.notifyUsers({
            organizationId,
            userIds: admins.map((a) => a.id),
            title: 'Sinf to‘ldi',
            body: smsText,
            type: AppNotificationType.SYSTEM,
            payload: {
                href: '/groups',
                groupId: group.id,
                groupFullKey: `group-full:${group.id}`,
            },
        }).catch(() => undefined);

        let sent = 0;
        const phones = new Set<string>();
        for (const admin of admins) {
            const phone = (admin.phone ?? '').trim();
            if (!phone || phones.has(phone)) continue;
            phones.add(phone);
            try {
                await this.sendSms(organizationId, phone, SmsTemplate.GROUP_FULL, smsText);
                sent += 1;
            } catch (e) {
                this.logger.warn(
                    `Sinf to‘liq SMS yuborilmadi (${phone}): ${e instanceof Error ? e.message : e}`,
                );
            }
        }

        return { sent, full: true };
    }
}
