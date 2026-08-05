import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AppNotificationType, SmsTemplate } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { InAppNotificationsService } from './in-app-notifications.service';

/** Dars boshlanishidan shuncha daqiqa oldin eslatma. */
const REMIND_BEFORE_MIN = 30;
/** Poll oynasi — interval ichida darsni ushlab qolish uchun. */
const WINDOW_MIN = 6;
const POLL_MS = 2 * 60 * 1000;

@Injectable()
export class LessonRemindersService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(LessonRemindersService.name);
    private timer: NodeJS.Timeout | null = null;
    private running = false;

    constructor(
        private prisma: PrismaService,
        private sms: NotificationsService,
        private inApp: InAppNotificationsService,
    ) {}

    onModuleInit() {
        // Birinchi tekshiruv biroz kechiktiriladi — DB tayyor bo‘lsin.
        setTimeout(() => void this.tick(), 15_000);
        this.timer = setInterval(() => void this.tick(), POLL_MS);
        this.logger.log(
            `Dars eslatmalari yoqildi (${REMIND_BEFORE_MIN} daqiqa oldin, har ${POLL_MS / 1000}s)`,
        );
    }

    onModuleDestroy() {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    private async tick() {
        if (this.running) return;
        this.running = true;
        try {
            const result = await this.sendUpcomingLessonReminders();
            if (result.sent > 0) {
                this.logger.log(`Dars eslatmalari yuborildi: ${result.sent}`);
            }
        } catch (e) {
            this.logger.warn(
                `Dars eslatmasi xato: ${e instanceof Error ? e.message : e}`,
            );
        } finally {
            this.running = false;
        }
    }

    /**
     * Amaliy booking + guruh nazariy darslari uchun
     * ~30 daqiqa oldin SMS + ilova ichidagi bildirishnoma.
     */
    async sendUpcomingLessonReminders() {
        const now = Date.now();
        const windowStart = new Date(now + (REMIND_BEFORE_MIN - WINDOW_MIN / 2) * 60_000);
        const windowEnd = new Date(now + (REMIND_BEFORE_MIN + WINDOW_MIN / 2) * 60_000);

        let sent = 0;

        const bookings = await this.prisma.lessonBooking.findMany({
            where: {
                status: { in: ['CONFIRMED', 'PENDING'] },
                startAt: { gte: windowStart, lte: windowEnd },
            },
            include: {
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        phone: true,
                        userId: true,
                        organizationId: true,
                    },
                },
                instructor: {
                    select: { firstName: true, lastName: true },
                },
            },
        });

        for (const b of bookings) {
            const ok = await this.notifyStudent({
                organizationId: b.student.organizationId,
                studentUserId: b.student.userId,
                phone: b.student.phone,
                firstName: b.student.firstName,
                reminderKey: `practical:${b.id}`,
                lessonType: 'PRACTICAL',
                startAt: b.startAt,
                title: 'Amaliy dars',
                instructorName: [b.instructor.firstName, b.instructor.lastName]
                    .filter(Boolean)
                    .join(' ')
                    .trim(),
            });
            if (ok) sent += 1;
        }

        const theorySchedules = await this.prisma.schedule.findMany({
            where: {
                lessonType: 'THEORY',
                groupId: { not: null },
                startAt: { gte: windowStart, lte: windowEnd },
                OR: [
                    { bookingStatus: null },
                    { bookingStatus: { not: 'CANCELLED' } },
                ],
            },
            include: {
                instructor: { select: { firstName: true, lastName: true } },
                group: {
                    select: {
                        id: true,
                        name: true,
                        students: {
                            where: { status: { in: ['ENROLLED', 'ACTIVE'] } },
                            select: {
                                id: true,
                                firstName: true,
                                phone: true,
                                userId: true,
                                organizationId: true,
                            },
                        },
                    },
                },
            },
        });

        for (const s of theorySchedules) {
            const students = s.group?.students ?? [];
            const instructorName = [s.instructor?.firstName, s.instructor?.lastName]
                .filter(Boolean)
                .join(' ')
                .trim();
            for (const st of students) {
                const ok = await this.notifyStudent({
                    organizationId: st.organizationId,
                    studentUserId: st.userId,
                    phone: st.phone,
                    firstName: st.firstName,
                    reminderKey: `theory:${s.id}:${st.id}`,
                    lessonType: 'THEORY',
                    startAt: s.startAt,
                    title: s.title || 'Nazariy dars',
                    instructorName,
                    groupName: s.group?.name,
                });
                if (ok) sent += 1;
            }
        }

        return { sent };
    }

    private formatTime(d: Date) {
        const local = new Date(d.getTime() + 5 * 60 * 60 * 1000); // Asia/Tashkent UTC+5
        const hh = local.getUTCHours().toString().padStart(2, '0');
        const mm = local.getUTCMinutes().toString().padStart(2, '0');
        return `${hh}:${mm}`;
    }

    private async notifyStudent(params: {
        organizationId: string;
        studentUserId: string | null;
        phone: string;
        firstName: string;
        reminderKey: string;
        lessonType: 'PRACTICAL' | 'THEORY';
        startAt: Date;
        title: string;
        instructorName?: string;
        groupName?: string;
    }): Promise<boolean> {
        if (params.studentUserId) {
            const existing = await this.prisma.appNotification.findFirst({
                where: {
                    userId: params.studentUserId,
                    type: AppNotificationType.LESSON_REMINDER,
                    payload: { path: ['reminderKey'], equals: params.reminderKey },
                },
                select: { id: true },
            });
            if (existing) return false;
        } else {
            // User yo‘q — SMS faqat; so‘nggi 2 soat ichida shu telefon + vaqt bo‘yicha takrorlamaslik.
            const timeHint = this.formatTime(params.startAt);
            const recent = await this.prisma.smsLog.findFirst({
                where: {
                    phone: params.phone,
                    template: SmsTemplate.LESSON_REMINDER,
                    sentAt: { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) },
                    message: { contains: timeHint },
                },
                select: { id: true },
            });
            if (recent) return false;
        }

        const time = this.formatTime(params.startAt);
        const kind = params.lessonType === 'PRACTICAL' ? 'amaliy' : 'nazariy';
        const who = params.instructorName ? ` · ${params.instructorName}` : '';
        const group = params.groupName ? ` (${params.groupName})` : '';
        const title = `Dars eslatmasi · ${params.title}`;
        const body = `${params.firstName}, ${REMIND_BEFORE_MIN} daqiqadan so‘ng ${kind} darsingiz boshlanadi (${time})${who}${group}. Vaqtida keling!`;

        if (params.studentUserId) {
            await this.inApp.notifyUsers({
                organizationId: params.organizationId,
                userIds: [params.studentUserId],
                title,
                body,
                type: AppNotificationType.LESSON_REMINDER,
                payload: {
                    reminderKey: params.reminderKey,
                    lessonType: params.lessonType,
                    startAt: params.startAt.toISOString(),
                },
            });
        }

        try {
            await this.sms.sendSms(
                params.organizationId,
                params.phone,
                SmsTemplate.LESSON_REMINDER,
                body,
            );
        } catch (e) {
            this.logger.warn(
                `SMS yuborilmadi (${params.phone}): ${e instanceof Error ? e.message : e}`,
            );
        }

        return true;
    }
}
