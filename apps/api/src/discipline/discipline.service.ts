import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    Logger,
    NotFoundException,
    OnModuleDestroy,
    OnModuleInit,
} from '@nestjs/common';
import {
    AppNotificationType,
    DisciplineEventType,
    PaymentStatus,
    StudentStatus,
    UserRole,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ADVISORY_LOCK_KEYS, runWithAdvisoryLock } from '../common/advisory-lock.util';
import { JwtPayload } from '../common/current-user.decorator';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { IssueDisciplineDto } from './discipline.dto';
import { v4 as uuidv4 } from 'uuid';

const MAX_SCORE = 10;
const ABSENCE_POINTS = 1;
const LATE_BATCH_SIZE = 3;
const LATE_BATCH_POINTS = 1;
const PAYMENT_POINTS_DAYS = 7;
const ABSENCE_GRACE_MS = 30 * 60 * 1000;
const ABSENCE_LOOKBACK_MS = 14 * 24 * 60 * 60 * 1000;
const POLL_MS = 5 * 60 * 1000;
const MANUAL_MAX_POINTS = 3;

const STAFF_ROLES: UserRole[] = [
    UserRole.GROUP_LEADER,
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.SUPER_ADMIN,
];

const ACTIVE_STATUSES: StudentStatus[] = [
    StudentStatus.ENROLLED,
    StudentStatus.ACTIVE,
];

type ScoreBand = 'ok' | 'watch' | 'danger' | 'expelled';

function scoreBand(score: number, expelled: boolean): ScoreBand {
    if (expelled || score >= MAX_SCORE) return 'expelled';
    if (score >= 7) return 'danger';
    if (score >= 4) return 'watch';
    return 'ok';
}

function startOfUtcDay(d: Date) {
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function daysOverdue(dueDate: Date, now: Date) {
    const due = startOfUtcDay(dueDate);
    const today = startOfUtcDay(now);
    return Math.floor((today.getTime() - due.getTime()) / (24 * 60 * 60 * 1000));
}

@Injectable()
export class DisciplineService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(DisciplineService.name);
    private timer: NodeJS.Timeout | null = null;
    private running = false;

    constructor(
        private prisma: PrismaService,
        private notifications: InAppNotificationsService,
    ) {}

    onModuleInit() {
        setTimeout(() => void this.tick(), 20_000);
        this.timer = setInterval(() => void this.tick(), POLL_MS);
        this.logger.log(`O‘quvchi intizomi yoqildi (har ${POLL_MS / 1000}s)`);
    }

    onModuleDestroy() {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    private async tick() {
        if (this.running) return;
        this.running = true;
        try {
            await runWithAdvisoryLock(this.prisma, ADVISORY_LOCK_KEYS.DISCIPLINE_SYNC, POLL_MS, () => this.syncRecentStudents());
        }
        catch (e) {
            this.logger.warn(`Intizom sync xato: ${e instanceof Error ? e.message : e}`);
        }
        finally {
            this.running = false;
        }
    }

    private canStaff(user: JwtPayload) {
        return STAFF_ROLES.includes(user.role as UserRole);
    }

    private requireOrg(user: JwtPayload) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        return user.organizationId;
    }

    async myStanding(user: JwtPayload) {
        if (!user.studentId) {
            throw new BadRequestException('O‘quvchi profili topilmadi');
        }
        await this.syncStudent(user.studentId);
        return this.buildStanding(user.studentId);
    }

    async listForStaff(user: JwtPayload) {
        this.assertStaff(user);
        const students = await this.visibleStudents(user);
        return students.map((s) => ({
            id: s.id,
            firstName: s.firstName,
            lastName: s.lastName,
            phone: s.phone,
            status: s.status,
            group: s.group,
            score: s.disciplineScore,
            maxScore: MAX_SCORE,
            remaining: Math.max(0, MAX_SCORE - s.disciplineScore),
            band: scoreBand(s.disciplineScore, Boolean(s.expelledAt) || s.status === StudentStatus.DROPPED),
            expelled: Boolean(s.expelledAt) || s.status === StudentStatus.DROPPED,
            expelledAt: s.expelledAt,
        }));
    }

    async standingForStaff(studentId: string, user: JwtPayload) {
        this.assertStaff(user);
        await this.assertStudentVisible(studentId, user);
        await this.syncStudent(studentId);
        return this.buildStanding(studentId);
    }

    async issue(studentId: string, dto: IssueDisciplineDto, user: JwtPayload) {
        this.assertStaff(user);
        const student = await this.assertStudentVisible(studentId, user);
        if (student.status === StudentStatus.GRADUATED) {
            throw new BadRequestException('Bitirgan o‘quvchiga jazo berib bo‘lmaydi');
        }
        const reason = dto.reason.trim();
        if (reason.length < 3) {
            throw new BadRequestException('Sabab kamida 3 belgidan iborat bo‘lishi kerak');
        }
        const isPenalty = dto.kind === 'PENALTY';
        const points = isPenalty ? Math.min(MANUAL_MAX_POINTS, Math.max(1, dto.points ?? 1)) : 0;
        if (isPenalty && student.disciplineScore >= MAX_SCORE) {
            throw new BadRequestException('Ball allaqachon 10 — o‘quvchi haydalgan');
        }
        const type = isPenalty ? DisciplineEventType.MANUAL_PENALTY : DisciplineEventType.MANUAL_WARNING;
        const event = await this.prisma.studentDisciplineEvent.create({
            data: {
                organizationId: student.organizationId,
                studentId,
                type,
                points,
                reason,
                sourceKey: `manual:${uuidv4()}`,
                issuedById: user.sub,
            },
        });
        const standing = await this.refreshScoreAndMaybeExpel(studentId);
        await this.notifyStudent(student, {
            title: isPenalty ? 'Intizomiy jazo' : 'Ogohlantirish',
            body: isPenalty
                ? `${points} ball qo‘shildi (${standing.score}/${MAX_SCORE}). Sabab: ${reason}`
                : `Ogohlantirish: ${reason}`,
        });
        return { event, standing };
    }

    async revoke(eventId: string, reason: string, user: JwtPayload) {
        this.assertStaff(user);
        const event = await this.prisma.studentDisciplineEvent.findUnique({
            where: { id: eventId },
        });
        if (!event) throw new NotFoundException('Yozuv topilmadi');
        if (event.organizationId !== user.organizationId && user.role !== UserRole.SUPER_ADMIN) {
            throw new ForbiddenException('Ruxsat yo‘q');
        }
        await this.assertStudentVisible(event.studentId, user);
        if (event.revokedAt) {
            throw new BadRequestException('Bu yozuv allaqachon bekor qilingan');
        }
        if (event.type === DisciplineEventType.EXPULSION) {
            throw new BadRequestException('Haydash yozuvini bekor qilib bo‘lmaydi');
        }
        const trimmed = reason.trim();
        if (trimmed.length < 3) {
            throw new BadRequestException('Sabab kamida 3 belgidan iborat bo‘lishi kerak');
        }
        await this.prisma.studentDisciplineEvent.update({
            where: { id: eventId },
            data: {
                revokedAt: new Date(),
                revokedById: user.sub,
                revokeReason: trimmed,
            },
        });
        const standing = await this.refreshScoreAndMaybeExpel(event.studentId, { skipExpel: true });
        await this.maybeReinstateAfterRevoke(event.studentId);
        return standing;
    }

    private assertStaff(user: JwtPayload) {
        if (!this.canStaff(user)) {
            throw new ForbiddenException('Faqat guruh rahbari, direktor yoki moderator jazosi mumkin');
        }
    }

    private async visibleStudents(user: JwtPayload) {
        const organizationId = this.requireOrg(user);
        const role = user.role as UserRole;
        const where: {
            organizationId: string;
            status?: { notIn: StudentStatus[] };
            group?: { leaderId: string };
        } = {
            organizationId,
            status: { notIn: [StudentStatus.LEAD, StudentStatus.GRADUATED] },
        };
        if (role === UserRole.GROUP_LEADER) {
            where.group = { leaderId: user.sub };
        }
        return this.prisma.student.findMany({
            where,
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                status: true,
                disciplineScore: true,
                expelledAt: true,
                group: { select: { id: true, name: true } },
            },
            orderBy: [{ disciplineScore: 'desc' }, { lastName: 'asc' }, { firstName: 'asc' }],
            take: 800,
        });
    }

    private async assertStudentVisible(studentId: string, user: JwtPayload) {
        const organizationId = this.requireOrg(user);
        const student = await this.prisma.student.findFirst({
            where: { id: studentId, organizationId },
            include: {
                group: { select: { id: true, name: true, leaderId: true } },
                user: { select: { id: true } },
            },
        });
        if (!student) throw new NotFoundException('O‘quvchi topilmadi');
        if (user.role === UserRole.GROUP_LEADER && student.group?.leaderId !== user.sub) {
            throw new ForbiddenException('Bu o‘quvchi sizning guruhingizda emas');
        }
        return student;
    }

    async syncStudent(studentId: string) {
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: {
                id: true,
                organizationId: true,
                groupId: true,
                status: true,
                expelledAt: true,
            },
        });
        if (!student) return;
        if (!ACTIVE_STATUSES.includes(student.status) && student.status !== StudentStatus.SUSPENDED) {
            await this.refreshScoreAndMaybeExpel(studentId, { skipExpel: true });
            return;
        }
        await this.syncAbsences(student);
        await this.syncLateBatches(student);
        await this.syncPayments(student);
        await this.refreshScoreAndMaybeExpel(studentId);
    }

    private async syncRecentStudents() {
        const now = new Date();
        const lookback = new Date(now.getTime() - ABSENCE_LOOKBACK_MS);
        const graceEnd = new Date(now.getTime() - ABSENCE_GRACE_MS);
        const ids = new Set<string>();

        const schedules = await this.prisma.schedule.findMany({
            where: {
                endAt: { gte: lookback, lte: graceEnd },
                bookingStatus: { not: 'CANCELLED' },
            },
            select: {
                groupId: true,
                studentId: true,
                lessonType: true,
                lessonBooking: { select: { studentId: true, status: true } },
            },
            take: 2000,
        });
        const groupIds = [...new Set(schedules.filter((s) => s.lessonType === 'THEORY' && s.groupId).map((s) => s.groupId as string))];
        if (groupIds.length) {
            const members = await this.prisma.student.findMany({
                where: { groupId: { in: groupIds }, status: { in: ACTIVE_STATUSES } },
                select: { id: true },
            });
            for (const m of members) ids.add(m.id);
        }
        for (const s of schedules) {
            const booked = s.lessonBooking?.status !== 'CANCELLED' ? s.lessonBooking?.studentId : null;
            if (booked) ids.add(booked);
            if (s.studentId) ids.add(s.studentId);
        }

        const today = startOfUtcDay(now);
        const overdue = await this.prisma.paymentInstallment.findMany({
            where: { status: PaymentStatus.PENDING, dueDate: { lt: today } },
            select: { studentId: true },
            take: 2000,
        });
        for (const row of overdue) ids.add(row.studentId);

        for (const id of ids) {
            try {
                await this.syncStudent(id);
            }
            catch (e) {
                this.logger.warn(`Student ${id} intizom sync: ${e instanceof Error ? e.message : e}`);
            }
        }
    }

    private async syncAbsences(student: { id: string; organizationId: string; groupId: string | null; status: StudentStatus }) {
        const now = new Date();
        const from = new Date(now.getTime() - ABSENCE_LOOKBACK_MS);
        const until = new Date(now.getTime() - ABSENCE_GRACE_MS);
        const [theory, practical] = await Promise.all([
            student.groupId
                ? this.prisma.schedule.findMany({
                    where: {
                        groupId: student.groupId,
                        lessonType: 'THEORY',
                        endAt: { gte: from, lte: until },
                        bookingStatus: { not: 'CANCELLED' },
                    },
                    select: {
                        id: true,
                        title: true,
                        startAt: true,
                        attendances: {
                            where: { studentId: student.id },
                            select: { status: true },
                        },
                    },
                })
                : Promise.resolve([]),
            this.prisma.lessonBooking.findMany({
                where: {
                    studentId: student.id,
                    status: { not: 'CANCELLED' },
                    endAt: { gte: from, lte: until },
                },
                select: {
                    scheduleId: true,
                    startAt: true,
                    schedule: {
                        select: {
                            id: true,
                            title: true,
                            attendances: {
                                where: { studentId: student.id },
                                select: { status: true },
                            },
                        },
                    },
                },
            }),
        ]);
        const rows: Array<{ scheduleId: string; title: string | null; startAt: Date; status: string | null }> = [];
        for (const s of theory) {
            rows.push({
                scheduleId: s.id,
                title: s.title,
                startAt: s.startAt,
                status: s.attendances[0]?.status ?? null,
            });
        }
        for (const b of practical) {
            const scheduleId = b.scheduleId ?? b.schedule?.id;
            if (!scheduleId) continue;
            rows.push({
                scheduleId,
                title: b.schedule?.title ?? 'Amaliy dars',
                startAt: b.startAt,
                status: b.schedule?.attendances[0]?.status ?? null,
            });
        }
        const data = rows
            .filter((r) => r.status === 'ABSENT')
            .map((r) => ({
                organizationId: student.organizationId,
                studentId: student.id,
                type: DisciplineEventType.ABSENCE,
                points: ABSENCE_POINTS,
                reason: `Darsga qatnashmadi${r.title ? `: ${r.title}` : ''}`,
                sourceKey: `absence:${r.scheduleId}`,
                scheduleId: r.scheduleId,
            }));
        if (data.length) {
            await this.prisma.studentDisciplineEvent.createMany({ data, skipDuplicates: true });
        }
    }

    private async syncLateBatches(student: { id: string; organizationId: string }) {
        const lateCount = await this.prisma.attendance.count({
            where: { studentId: student.id, status: 'LATE' },
        });
        const batches = Math.floor(lateCount / LATE_BATCH_SIZE);
        if (batches <= 0) return;
        const data = Array.from({ length: batches }, (_, i) => ({
            organizationId: student.organizationId,
            studentId: student.id,
            type: DisciplineEventType.LATE_BATCH,
            points: LATE_BATCH_POINTS,
            reason: `Darsga ${LATE_BATCH_SIZE} marta kechikish (${(i + 1) * LATE_BATCH_SIZE}-marta)`,
            sourceKey: `late-batch:${i + 1}`,
        }));
        await this.prisma.studentDisciplineEvent.createMany({ data, skipDuplicates: true });
    }

    private async syncPayments(student: { id: string; organizationId: string }) {
        const now = new Date();
        const today = startOfUtcDay(now);
        const overdue = await this.prisma.paymentInstallment.findMany({
            where: {
                studentId: student.id,
                status: PaymentStatus.PENDING,
                dueDate: { lt: today },
            },
            select: { id: true, amount: true, dueDate: true },
        });
        if (!overdue.length) return;
        const warnings = overdue.map((row) => {
            const days = daysOverdue(row.dueDate, now);
            return {
                organizationId: student.organizationId,
                studentId: student.id,
                type: DisciplineEventType.LATE_PAYMENT_WARNING,
                points: 0,
                reason: `To‘lov muddati o‘tgan (${days} kun): ${Number(row.amount).toLocaleString('uz-UZ')} so‘m`,
                sourceKey: `pay-warn:${row.id}`,
                installmentId: row.id,
            };
        });
        const penalties = overdue
            .filter((row) => daysOverdue(row.dueDate, now) >= PAYMENT_POINTS_DAYS)
            .map((row) => ({
                organizationId: student.organizationId,
                studentId: student.id,
                type: DisciplineEventType.LATE_PAYMENT,
                points: 1,
                reason: `To‘lov ${PAYMENT_POINTS_DAYS}+ kun kechikdi: ${Number(row.amount).toLocaleString('uz-UZ')} so‘m`,
                sourceKey: `pay:${row.id}`,
                installmentId: row.id,
            }));
        await this.prisma.studentDisciplineEvent.createMany({
            data: [...warnings, ...penalties],
            skipDuplicates: true,
        });
    }

    private async maybeReinstateAfterRevoke(studentId: string) {
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: {
                id: true,
                status: true,
                expelledAt: true,
                expelReason: true,
                disciplineScore: true,
            },
        });
        if (!student?.expelledAt || student.status !== StudentStatus.DROPPED)
            return;
        if (student.disciplineScore >= MAX_SCORE)
            return;
        const reason = student.expelReason || '';
        if (!reason.includes('Intizom') && !reason.includes('intizom'))
            return;
        await this.prisma.student.update({
            where: { id: studentId },
            data: {
                status: StudentStatus.ENROLLED,
                expelledAt: null,
                expelReason: null,
            },
        });
    }

    private async refreshScoreAndMaybeExpel(studentId: string, opts?: { skipExpel?: boolean }) {
        const events = await this.prisma.studentDisciplineEvent.findMany({
            where: { studentId, revokedAt: null, type: { not: DisciplineEventType.EXPULSION } },
            select: { points: true },
        });
        const raw = events.reduce((s, e) => s + e.points, 0);
        const score = Math.min(MAX_SCORE, raw);
        const student = await this.prisma.student.update({
            where: { id: studentId },
            data: { disciplineScore: score },
            include: {
                group: { select: { id: true, name: true, leaderId: true } },
                user: { select: { id: true } },
            },
        });
        if (!opts?.skipExpel && score >= MAX_SCORE && student.status !== StudentStatus.DROPPED && student.status !== StudentStatus.GRADUATED) {
            await this.expel(student);
        }
        return this.buildStanding(studentId);
    }

    private async expel(student: {
        id: string;
        organizationId: string;
        firstName: string;
        lastName: string;
        status: StudentStatus;
        user: { id: string } | null;
        group: { id: string; name: string; leaderId: string | null } | null;
    }) {
        const reason = 'Intizom balli 10/10 ga yetdi — avtomatik haydaldi';
        await this.prisma.$transaction(async (tx) => {
            await tx.student.update({
                where: { id: student.id },
                data: {
                    status: StudentStatus.DROPPED,
                    expelledAt: new Date(),
                    expelReason: reason,
                    disciplineScore: MAX_SCORE,
                },
            });
            await tx.studentDisciplineEvent.createMany({
                data: [{
                    organizationId: student.organizationId,
                    studentId: student.id,
                    type: DisciplineEventType.EXPULSION,
                    points: 0,
                    reason,
                    sourceKey: 'expel:auto',
                }],
                skipDuplicates: true,
            });
        });
        const staffIds = new Set<string>();
        if (student.group?.leaderId) staffIds.add(student.group.leaderId);
        const directors = await this.prisma.user.findMany({
            where: {
                organizationId: student.organizationId,
                isActive: true,
                role: { in: [UserRole.DIRECTOR, UserRole.MODERATOR] },
            },
            select: { id: true },
            take: 40,
        });
        for (const d of directors) staffIds.add(d.id);
        const name = `${student.lastName} ${student.firstName}`.trim();
        await this.notifications.notifyUsers({
            organizationId: student.organizationId,
            userIds: [...staffIds],
            title: 'O‘quvchi haydaldi',
            body: `${name} intizom balli 10/10 ga yetgani uchun o‘qishdan chiqarildi.`,
            type: AppNotificationType.DISCIPLINE,
            payload: { href: '/students', studentId: student.id },
        });
        if (student.user?.id) {
            await this.notifications.notifyUsers({
                organizationId: student.organizationId,
                userIds: [student.user.id],
                title: 'O‘qishdan haydaldingiz',
                body: reason,
                type: AppNotificationType.DISCIPLINE,
                payload: { href: '/standing' },
            });
        }
    }

    private async notifyStudent(
        student: { organizationId: string; user: { id: string } | null },
        msg: { title: string; body: string },
    ) {
        if (!student.user?.id) return;
        await this.notifications.notifyUsers({
            organizationId: student.organizationId,
            userIds: [student.user.id],
            title: msg.title,
            body: msg.body,
            type: AppNotificationType.DISCIPLINE,
            payload: { href: '/standing' },
        });
    }

    private async buildStanding(studentId: string) {
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            include: {
                group: { select: { id: true, name: true } },
            },
        });
        if (!student) throw new NotFoundException('O‘quvchi topilmadi');
        const now = new Date();
        const until = new Date(now.getTime() - ABSENCE_GRACE_MS);
        const [events, attendances, plannedTheory, plannedPractical, installments] = await Promise.all([
            this.prisma.studentDisciplineEvent.findMany({
                where: { studentId },
                include: {
                    issuedBy: { select: { id: true, firstName: true, lastName: true, role: true } },
                    revokedBy: { select: { id: true, firstName: true, lastName: true, role: true } },
                },
                orderBy: { createdAt: 'desc' },
                take: 200,
            }),
            this.prisma.attendance.findMany({
                where: { studentId },
                select: { status: true },
            }),
            student.groupId
                ? this.prisma.schedule.count({
                    where: {
                        groupId: student.groupId,
                        lessonType: 'THEORY',
                        endAt: { lte: until },
                        bookingStatus: { not: 'CANCELLED' },
                    },
                })
                : Promise.resolve(0),
            this.prisma.lessonBooking.count({
                where: {
                    studentId,
                    status: { not: 'CANCELLED' },
                    endAt: { lte: until },
                },
            }),
            this.prisma.paymentInstallment.findMany({
                where: { studentId, status: PaymentStatus.PENDING },
                select: { id: true, amount: true, dueDate: true },
                orderBy: { dueDate: 'asc' },
            }),
        ]);
        const present = attendances.filter((a) => a.status === 'PRESENT').length;
        const late = attendances.filter((a) => a.status === 'LATE').length;
        const absent = attendances.filter((a) => a.status === 'ABSENT').length;
        const excused = attendances.filter((a) => a.status === 'EXCUSED').length;
        const attended = present + late;
        const planned = plannedTheory + plannedPractical;
        const today = startOfUtcDay(now);
        const overdue = installments
            .filter((row) => row.dueDate < today)
            .map((row) => ({
                id: row.id,
                amount: Number(row.amount),
                dueDate: row.dueDate,
                daysOverdue: daysOverdue(row.dueDate, now),
            }));
        const debt = Math.max(0, Number(student.totalFee) - Number(student.paidAmount));
        const expelled = Boolean(student.expelledAt) || student.status === StudentStatus.DROPPED;
        const score = student.disciplineScore;
        return {
            student: {
                id: student.id,
                firstName: student.firstName,
                lastName: student.lastName,
                phone: student.phone,
                status: student.status,
                group: student.group,
            },
            score,
            maxScore: MAX_SCORE,
            remaining: Math.max(0, MAX_SCORE - score),
            band: scoreBand(score, expelled),
            expelled,
            expelledAt: student.expelledAt,
            expelReason: student.expelReason,
            attendance: {
                planned,
                attended,
                present,
                late,
                absent,
                excused,
            },
            payments: {
                totalFee: Number(student.totalFee),
                paidAmount: Number(student.paidAmount),
                debt,
                overdueCount: overdue.length,
                overdueAmount: overdue.reduce((s, r) => s + r.amount, 0),
                overdue,
            },
            events: events.map((e) => ({
                id: e.id,
                type: e.type,
                points: e.points,
                reason: e.reason,
                createdAt: e.createdAt,
                revokedAt: e.revokedAt,
                revokeReason: e.revokeReason,
                issuedBy: e.issuedBy,
                revokedBy: e.revokedBy,
            })),
            rules: {
                absencePoints: ABSENCE_POINTS,
                latesPerPoint: LATE_BATCH_SIZE,
                paymentPointsAfterDays: PAYMENT_POINTS_DAYS,
                maxScore: MAX_SCORE,
                reviewWindowHours: 5,
            },
        };
    }
}
