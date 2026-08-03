import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformSettingsService } from '../platform/platform-settings.service';
import { SmsTemplate } from '@prisma/client';
@Injectable()
export class NotificationsService {
    private readonly logger = new Logger(NotificationsService.name);
    constructor(private prisma: PrismaService, private settings: PlatformSettingsService) { }
    async sendSms(organizationId: string | null, phone: string, template: SmsTemplate, message: string) {
        const smsMock = await this.settings.getBool('SMS_MOCK', true);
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
        const providerUrl = await this.settings.get('SMS_PROVIDER_URL');
        const providerToken = await this.settings.get('SMS_PROVIDER_TOKEN');
        if (!providerUrl || !providerToken) {
            this.logger.error('SMS_MOCK=false lekin SMS_PROVIDER_URL/TOKEN yo‘q');
            await this.prisma.smsLog.create({
                data: {
                    organizationId: organizationId ?? undefined,
                    phone,
                    template,
                    message,
                    status: 'failed_no_provider',
                },
            });
            throw new ServiceUnavailableException('SMS provayder sozlanmagan. Super Admin → Platform sozlamalaridan SMS_PROVIDER_URL va TOKEN kiriting yoki SMS_MOCK=true qiling.');
        }
        try {
            const res = await fetch(providerUrl, {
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
    async sendPaymentDueReminders(organizationId: string) {
        const debtors = await this.prisma.student.findMany({
            where: { organizationId, status: { in: ['ENROLLED', 'ACTIVE'] } },
        });
        let sent = 0;
        for (const s of debtors) {
            const debt = Number(s.totalFee) - Number(s.paidAmount);
            if (debt > 0) {
                await this.sendSms(organizationId, s.phone, SmsTemplate.PAYMENT_DUE, `Hurmatli ${s.firstName}, ${debt.toLocaleString()} so'm to'lov qoldig'i mavjud. Iltimos, muddatida to'lang.`);
                sent++;
            }
        }
        return { sent };
    }
    async sendLessonReminders(organizationId: string) {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(0, 0, 0, 0);
        const dayAfter = new Date(tomorrow);
        dayAfter.setDate(dayAfter.getDate() + 1);
        const bookings = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId,
                status: 'CONFIRMED',
                startAt: { gte: tomorrow, lt: dayAfter },
            },
            include: { student: true },
        });
        for (const b of bookings) {
            await this.sendSms(organizationId, b.student.phone, SmsTemplate.LESSON_REMINDER, `Ertaga soat ${b.startAt.getHours()}:00 da amaliy darsingiz bor. Vaqtida keling!`);
        }
        return { sent: bookings.length };
    }
    async getLogs(organizationId: string, limit = 50) {
        return this.prisma.smsLog.findMany({
            where: { organizationId },
            orderBy: { sentAt: 'desc' },
            take: limit,
        });
    }
}
