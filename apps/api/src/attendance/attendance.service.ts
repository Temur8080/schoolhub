import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AppNotificationType, AttendanceStatus, GradeKind, SmsTemplate, StudentStatus, UserRole } from '@prisma/client';
import { isPlatformRole } from '@schoolhub/shared';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { ResourceAccessService } from '../common/resource-access.service';
import { tashkentParts } from '../common/geo.util';
import { PlatformSettingsService } from '../platform/platform-settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { RosterService } from '../common/roster.service';
import { DATE_RE, SaveAttendanceSheetDto } from './attendance.dto';

/** Istalgan sinf davomatini belgilay oladiganlar. */
const ADMIN_ROLES: string[] = [UserRole.DIRECTOR, UserRole.HEAD_TEACHER, UserRole.MODERATOR];
/** Hamma sinf davomatini ko‘radi, lekin belgilamaydi. */
const VIEW_ROLES: string[] = [UserRole.REGISTRAR, UserRole.ACCOUNTANT];
/** Sinf ro‘yxatidagi o‘quvchilar. */
const IN_CLASS: StudentStatus[] = [StudentStatus.ENROLLED, StudentStatus.ACTIVE];
/** O‘qituvchi necha kun oldingi darsni tuzata oladi (rahbariyat — cheklovsiz). */
export const EDIT_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 92;
const DAY_NAMES = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

const PERSON = { select: { id: true, firstName: true, lastName: true } } as const;
const SUBJECT = { select: { id: true, name: true, shortName: true, color: true } } as const;

type Scope = { admin: boolean; viewAll: boolean; userId: string; leaderGroupIds: string[] };
type Counts = { present: number; late: number; absent: number; excused: number };
export type SlotState = 'upcoming' | 'open' | 'locked';

function pad(n: number) {
    return String(n).padStart(2, '0');
}

function toMinutes(hhmm: string) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
}

export function todayKey(at = new Date()) {
    const p = tashkentParts(at);
    return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

function nowMinutes(at = new Date()) {
    const p = tashkentParts(at);
    return p.hour * 60 + p.minute;
}

/** "YYYY-MM-DD" → UTC yarim tun (Postgres DATE) va hafta kuni (0 = yakshanba). */
function parseDay(value: string, label = 'Sana') {
    if (!DATE_RE.test(value))
        throw new BadRequestException(`${label} YYYY-MM-DD ko‘rinishida bo‘lsin`);
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value)
        throw new BadRequestException(`${label} noto‘g‘ri`);
    return { key: value, date, dayOfWeek: date.getUTCDay() };
}

function dayKey(d: Date) {
    return d.toISOString().slice(0, 10);
}

function addDays(key: string, days: number) {
    return dayKey(new Date(new Date(`${key}T00:00:00.000Z`).getTime() + days * DAY_MS));
}

function emptyCounts(): Counts {
    return { present: 0, late: 0, absent: 0, excused: 0 };
}

function bump(c: Counts, status: AttendanceStatus, n = 1) {
    if (status === AttendanceStatus.PRESENT) c.present += n;
    else if (status === AttendanceStatus.LATE) c.late += n;
    else if (status === AttendanceStatus.ABSENT) c.absent += n;
    else if (status === AttendanceStatus.EXCUSED) c.excused += n;
}

/** Qatnashish foizi: kelgan + kechikkan / (sababsiz kelmaganlar bilan birga). Sababli hisobga olinmaydi. */
function rate(c: Counts) {
    const counted = c.present + c.late + c.absent;
    return counted > 0 ? Math.round(((c.present + c.late) / counted) * 100) : null;
}

function byName(a: { lastName: string; firstName: string }, b: { lastName: string; firstName: string }) {
    return a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName);
}

@Injectable()
export class AttendanceService {
    private readonly logger = new Logger(AttendanceService.name);

    constructor(
        private prisma: PrismaService,
        private access: ResourceAccessService,
        private settings: PlatformSettingsService,
        private sms: NotificationsService,
        private inApp: InAppNotificationsService,
        private roster: RosterService,
    ) {}

    // ───────────── Ruxsatlar ─────────────

    private async scopeFor(organizationId: string, user: JwtPayload): Promise<Scope> {
        const admin = isPlatformRole(user.role) || ADMIN_ROLES.includes(user.role);
        const viewAll = admin || VIEW_ROLES.includes(user.role);
        const leaderGroupIds = user.role === UserRole.CLASS_TEACHER
            ? (await this.prisma.group.findMany({ where: { organizationId, leaderId: user.sub }, select: { id: true } })).map((g) => g.id)
            : [];
        return { admin, viewAll, userId: user.sub, leaderGroupIds };
    }

    private canMark(scope: Scope, slot: { groupId: string; teacherId: string | null }) {
        return scope.admin || slot.teacherId === scope.userId || scope.leaderGroupIds.includes(slot.groupId);
    }

    private canView(scope: Scope, slot: { groupId: string; teacherId: string | null }) {
        return scope.viewAll || this.canMark(scope, slot);
    }

    /** Dars holati: hali boshlanmagan / belgilash mumkin / tahrir muddati o‘tgan. */
    private slotState(scope: Scope, date: string, startTime: string | null, at = new Date()): SlotState {
        const today = todayKey(at);
        if (date > today)
            return 'upcoming';
        if (date === today && startTime && nowMinutes(at) < toMinutes(startTime))
            return 'upcoming';
        if (!scope.admin && date < addDays(today, -EDIT_DAYS))
            return 'locked';
        return 'open';
    }

    private async periodTimes(organizationId: string) {
        const periods = await this.prisma.lessonPeriod.findMany({ where: { organizationId }, orderBy: { number: 'asc' } });
        return new Map(periods.map((p) => [p.number, p]));
    }

    private async currentYear(organizationId: string) {
        return this.prisma.academicYear.findFirst({
            where: { organizationId, isCurrent: true },
            select: { id: true, startDate: true, endDate: true },
        });
    }

    private inYear(year: { startDate: Date; endDate: Date } | null, date: string) {
        return !!year && dayKey(year.startDate) <= date && date <= dayKey(year.endDate);
    }

    // ───────────── Kunlik darslar ro‘yxati ─────────────

    /**
     * Berilgan kundagi darslar va ularning davomat holati.
     * Rahbariyat — hamma sinflar (yoki filtr); o‘qituvchi — o‘z darslari; sinf rahbari — o‘z sinfi + o‘z darslari.
     */
    async day(organizationId: string, user: JwtPayload, q: { date?: string; groupId?: string; teacherId?: string }) {
        const day = parseDay(q.date || todayKey());
        const scope = await this.scopeFor(organizationId, user);

        // Ko‘rish doirasi: groupId / teacherId / OR(o‘z darslari, o‘z sinfi)
        type Filter = { groupId?: string | { in: string[] }; teacherId?: string; OR?: Array<{ groupId?: { in: string[] }; teacherId?: string }> };
        const filter: Filter = {};
        if (q.groupId) filter.groupId = q.groupId;
        if (q.teacherId) filter.teacherId = q.teacherId;
        if (!scope.viewAll) {
            const leaderOfGroup = q.groupId ? scope.leaderGroupIds.includes(q.groupId) : false;
            if (q.teacherId && q.teacherId !== user.sub)
                throw new ForbiddenException('Faqat o‘z darslaringizni ko‘rishingiz mumkin');
            if (!leaderOfGroup && !q.teacherId) {
                if (q.groupId) filter.teacherId = user.sub;
                else filter.OR = [{ teacherId: user.sub }, ...(scope.leaderGroupIds.length ? [{ groupId: { in: scope.leaderGroupIds } }] : [])];
            }
        }

        const [year, periods] = await Promise.all([this.currentYear(organizationId), this.periodTimes(organizationId)]);
        const entries = day.dayOfWeek === 0 || !this.inYear(year, day.key) ? [] : await this.prisma.timetableEntry.findMany({
            where: { organizationId, academicYearId: year!.id, dayOfWeek: day.dayOfWeek, group: { isActive: true }, ...filter },
            include: { subject: SUBJECT, teacher: PERSON, room: { select: { id: true, name: true } }, group: { select: { id: true, name: true } } },
        });
        const lessons = await this.prisma.lesson.findMany({
            where: { organizationId, date: day.date, ...filter },
            include: { subject: SUBJECT, teacher: PERSON, group: { select: { id: true, name: true } }, timetableEntry: { select: { room: { select: { id: true, name: true } } } } },
        });

        type Slot = {
            groupId: string;
            academicYearId: string;
            group: { id: string; name: string };
            periodNumber: number;
            subject: { id: string; name: string; shortName: string | null; color: string | null };
            teacher: { id: string; firstName: string; lastName: string } | null;
            room: { id: string; name: string } | null;
            lessonId: string | null;
            topic: string | null;
        };
        const slots = new Map<string, Slot>();
        for (const e of entries) {
            slots.set(`${e.groupId}:${e.periodNumber}`, {
                groupId: e.groupId, academicYearId: e.academicYearId, group: e.group, periodNumber: e.periodNumber,
                subject: e.subject, teacher: e.teacher, room: e.room, lessonId: null, topic: null,
            });
        }
        for (const l of lessons) {
            const key = `${l.groupId}:${l.periodNumber}`;
            const prev = slots.get(key);
            slots.set(key, {
                groupId: l.groupId, academicYearId: l.academicYearId, group: l.group, periodNumber: l.periodNumber,
                subject: l.subject, teacher: l.teacher, room: prev?.room ?? l.timetableEntry?.room ?? null,
                lessonId: l.id, topic: l.topic,
            });
        }

        const lessonIds = lessons.map((l) => l.id);
        // O‘quvchilar soni — dars ro‘yxati bo‘yicha (aralash o‘qishda mehmonlar qo‘shiladi, boshqa sinfga ketganlar ayriladi)
        const rosterYear = year?.id ?? [...slots.values()][0]?.academicYearId;
        const [studentCounts, attCounts] = await Promise.all([
            rosterYear
                ? this.roster.countsFor(organizationId, rosterYear, day.dayOfWeek, [...slots.values()].map((s) => ({ groupId: s.groupId, subjectId: s.subject.id, periodNumber: s.periodNumber })))
                : Promise.resolve(new Map<string, number>()),
            lessonIds.length
                ? this.prisma.lessonAttendance.groupBy({ by: ['lessonId', 'status'], where: { lessonId: { in: lessonIds } }, _count: { _all: true } })
                : Promise.resolve([] as Array<{ lessonId: string; status: AttendanceStatus; _count: { _all: number } }>),
        ]);
        const countsBy = new Map<string, Counts>();
        for (const r of attCounts) {
            const c = countsBy.get(r.lessonId) ?? emptyCounts();
            bump(c, r.status, r._count._all);
            countsBy.set(r.lessonId, c);
        }

        const now = new Date();
        const items = [...slots.values()]
            .filter((s) => this.canView(scope, { groupId: s.groupId, teacherId: s.teacher?.id ?? null }))
            .map((s) => {
                const p = periods.get(s.periodNumber);
                const counts = s.lessonId ? countsBy.get(s.lessonId) ?? emptyCounts() : null;
                return {
                    ...s,
                    startTime: p?.startTime ?? null,
                    endTime: p?.endTime ?? null,
                    studentCount: studentCounts.get(`${s.groupId}:${s.periodNumber}`) ?? 0,
                    marked: !!counts && counts.present + counts.late + counts.absent + counts.excused > 0,
                    counts: counts ?? emptyCounts(),
                    canMark: this.canMark(scope, { groupId: s.groupId, teacherId: s.teacher?.id ?? null }),
                    state: this.slotState(scope, day.key, p?.startTime ?? null, now),
                };
            })
            .sort((a, b) => a.periodNumber - b.periodNumber || a.group.name.localeCompare(b.group.name, 'uz', { numeric: true }));

        return {
            date: day.key,
            today: todayKey(now),
            dayName: DAY_NAMES[day.dayOfWeek],
            editDays: EDIT_DAYS,
            items,
        };
    }

    // ───────────── Davomat varag‘i ─────────────

    /** Sinf × sana × N-dars: dars (bo‘lsa — saqlangan, bo‘lmasa — jadvaldan) va ruxsat. */
    private async resolveSlot(organizationId: string, groupId: string, dateKey: string, periodNumber: number) {
        const day = parseDay(dateKey);
        const group = await this.prisma.group.findFirst({
            where: { id: groupId, organizationId },
            select: { id: true, name: true, leaderId: true },
        });
        if (!group)
            throw new NotFoundException('Sinf topilmadi');
        const lesson = await this.prisma.lesson.findUnique({
            where: { groupId_date_periodNumber: { groupId, date: day.date, periodNumber } },
            include: { subject: SUBJECT, teacher: PERSON, timetableEntry: { select: { room: { select: { id: true, name: true } } } } },
        });
        let entry: null | {
            id: string; academicYearId: string; subjectId: string; teacherId: string | null;
            subject: { id: string; name: string; shortName: string | null; color: string | null };
            teacher: { id: string; firstName: string; lastName: string } | null;
            room: { id: string; name: string } | null;
        } = null;
        if (!lesson) {
            const year = await this.currentYear(organizationId);
            if (day.dayOfWeek !== 0 && this.inYear(year, day.key)) {
                entry = await this.prisma.timetableEntry.findFirst({
                    where: { academicYearId: year!.id, groupId, dayOfWeek: day.dayOfWeek, periodNumber },
                    select: {
                        id: true, academicYearId: true, subjectId: true, teacherId: true,
                        subject: SUBJECT, teacher: PERSON, room: { select: { id: true, name: true } },
                    },
                });
            }
            if (!entry)
                throw new NotFoundException(`«${group.name}» sinfida ${day.key} kuni ${periodNumber}-dars jadvalda yo‘q`);
        }
        const period = await this.prisma.lessonPeriod.findUnique({
            where: { organizationId_number: { organizationId, number: periodNumber } },
        });
        return {
            day,
            group,
            lesson,
            entry,
            period,
            academicYearId: lesson?.academicYearId ?? entry!.academicYearId,
            subject: lesson?.subject ?? entry!.subject,
            teacher: lesson ? lesson.teacher : entry!.teacher,
            room: lesson ? lesson.timetableEntry?.room ?? null : entry!.room,
        };
    }

    /**
     * Dars ro‘yxati (sinf × fan, aralash o‘qishda mehmonlar bilan) + shu darsda yozuvi borlar
     * (sinfdan ketgan yoki joylashtirish o‘zgargan bo‘lsa ham tarix ko‘rinsin).
     */
    private async sheetStudents(
        organizationId: string,
        slot: { groupId: string; subjectId: string; academicYearId: string; dayOfWeek: number; periodNumber: number },
        lessonId: string | null,
    ) {
        const [inClass, marked, grades] = await Promise.all([
            this.roster.forClassSubject(organizationId, slot.groupId, slot.subjectId, slot.academicYearId, slot),
            lessonId
                ? this.prisma.lessonAttendance.findMany({
                    where: { lessonId },
                    select: {
                        status: true, notes: true, studentId: true,
                        student: { select: { id: true, firstName: true, lastName: true, middleName: true, group: { select: { id: true, name: true } } } },
                    },
                })
                : Promise.resolve([]),
            lessonId
                ? this.prisma.lessonGrade.findMany({ where: { lessonId }, select: { studentId: true, value: true, kind: true } })
                : Promise.resolve([] as Array<{ studentId: string; value: number; kind: GradeKind }>),
        ]);
        type Row = {
            id: string; firstName: string; lastName: string; middleName: string | null;
            /** Mehmon o‘quvchi — rasmiy sinfi (boshqa sinfdan shu fanga keladi) */
            guestFrom: { id: string; name: string } | null;
            status: AttendanceStatus | null; notes: string | null; grade: number | null; gradeKind: GradeKind | null;
        };
        const byId = new Map<string, Row>(inClass.map((s) => [s.id, { ...s, status: null, notes: null, grade: null, gradeKind: null }]));
        for (const m of marked) {
            const { group, ...student } = m.student;
            const guestFrom = byId.get(m.studentId)?.guestFrom ?? (group && group.id !== slot.groupId ? group : null);
            byId.set(m.studentId, { ...student, guestFrom, status: m.status, notes: m.notes, grade: null, gradeKind: null });
        }
        for (const g of grades) {
            const row = byId.get(g.studentId);
            if (row) {
                row.grade = g.value;
                row.gradeKind = g.kind;
            }
        }
        return [...byId.values()].sort(byName);
    }

    async sheet(organizationId: string, user: JwtPayload, q: { groupId?: string; date?: string; periodNumber?: string | number }) {
        if (!q.groupId || !q.date || !q.periodNumber)
            throw new BadRequestException('groupId, date va periodNumber kerak');
        const periodNumber = Number(q.periodNumber);
        if (!Number.isInteger(periodNumber) || periodNumber < 1)
            throw new BadRequestException('periodNumber noto‘g‘ri');
        const slot = await this.resolveSlot(organizationId, q.groupId, q.date, periodNumber);
        const scope = await this.scopeFor(organizationId, user);
        const ref = { groupId: slot.group.id, teacherId: slot.teacher?.id ?? null };
        if (!this.canView(scope, ref))
            throw new ForbiddenException('Bu dars davomatini ko‘rishga ruxsat yo‘q');
        const students = await this.sheetStudents(organizationId, { groupId: slot.group.id, subjectId: slot.subject.id, academicYearId: slot.academicYearId, dayOfWeek: slot.day.dayOfWeek, periodNumber }, slot.lesson?.id ?? null);
        const counts = emptyCounts();
        for (const s of students) if (s.status) bump(counts, s.status);
        return {
            date: slot.day.key,
            dayName: DAY_NAMES[slot.day.dayOfWeek],
            periodNumber,
            startTime: slot.period?.startTime ?? null,
            endTime: slot.period?.endTime ?? null,
            group: { id: slot.group.id, name: slot.group.name },
            subject: slot.subject,
            teacher: slot.teacher,
            room: slot.room,
            lessonId: slot.lesson?.id ?? null,
            topic: slot.lesson?.topic ?? null,
            marked: students.some((s) => s.status),
            counts,
            canMark: this.canMark(scope, ref),
            state: this.slotState(scope, slot.day.key, slot.period?.startTime ?? null),
            editDays: EDIT_DAYS,
            students,
        };
    }

    async saveSheet(organizationId: string, user: JwtPayload, dto: SaveAttendanceSheetDto) {
        const slot = await this.resolveSlot(organizationId, dto.groupId, dto.date, dto.periodNumber);
        const scope = await this.scopeFor(organizationId, user);
        if (!this.canMark(scope, { groupId: slot.group.id, teacherId: slot.teacher?.id ?? null }))
            throw new ForbiddenException('Bu dars davomatini faqat dars o‘qituvchisi, sinf rahbari yoki rahbariyat belgilaydi');
        const state = this.slotState(scope, slot.day.key, slot.period?.startTime ?? null);
        if (state === 'upcoming')
            throw new BadRequestException('Dars hali boshlanmagan — davomatni dars boshlangach belgilang');
        if (state === 'locked')
            throw new ForbiddenException(`${EDIT_DAYS} kundan eski darsni faqat rahbariyat o‘zgartira oladi`);

        const seen = new Set<string>();
        for (const r of dto.records) {
            if (seen.has(r.studentId))
                throw new BadRequestException('Bir o‘quvchi ikki marta yuborilgan');
            seen.add(r.studentId);
        }
        const roster = await this.sheetStudents(organizationId, { groupId: slot.group.id, subjectId: slot.subject.id, academicYearId: slot.academicYearId, dayOfWeek: slot.day.dayOfWeek, periodNumber: dto.periodNumber }, slot.lesson?.id ?? null);
        const allowed = new Map(roster.map((s) => [s.id, s]));
        if (dto.records.some((r) => !allowed.has(r.studentId)))
            throw new BadRequestException('Ro‘yxatda shu darsga tegishli bo‘lmagan o‘quvchi bor');
        for (const r of dto.records) {
            if (r.grade != null && (r.status === AttendanceStatus.ABSENT || r.status === AttendanceStatus.EXCUSED)) {
                const s = allowed.get(r.studentId)!;
                throw new BadRequestException(`${s.lastName} ${s.firstName} darsda yo‘q — baho qo‘yib bo‘lmaydi`);
            }
        }

        const topic = dto.topic === undefined ? undefined : dto.topic.trim() || null;
        const lessonId = await this.prisma.$transaction(async (tx) => {
            const lesson = slot.lesson
                ? (topic === undefined ? slot.lesson : await tx.lesson.update({ where: { id: slot.lesson.id }, data: { topic } }))
                : await tx.lesson.create({
                    data: {
                        organizationId,
                        academicYearId: slot.entry!.academicYearId,
                        groupId: slot.group.id,
                        subjectId: slot.entry!.subjectId,
                        teacherId: slot.entry!.teacherId,
                        timetableEntryId: slot.entry!.id,
                        date: slot.day.date,
                        periodNumber: dto.periodNumber,
                        topic: topic ?? null,
                    },
                });
            const now = new Date();
            for (const r of dto.records) {
                const notes = r.notes?.trim() || null;
                await tx.lessonAttendance.upsert({
                    where: { lessonId_studentId: { lessonId: lesson.id, studentId: r.studentId } },
                    create: { lessonId: lesson.id, studentId: r.studentId, status: r.status, notes, markedById: user.sub, markedAt: now },
                    update: { status: r.status, notes, markedById: user.sub, markedAt: now },
                });
                // Kelmagan / sababli o‘quvchining bahosi bo‘lmaydi
                const clearGrade = r.grade === null || r.status === AttendanceStatus.ABSENT || r.status === AttendanceStatus.EXCUSED;
                if (clearGrade) {
                    await tx.lessonGrade.deleteMany({ where: { lessonId: lesson.id, studentId: r.studentId } });
                }
                else if (r.grade != null) {
                    const kind = r.gradeKind ?? GradeKind.DAILY;
                    await tx.lessonGrade.upsert({
                        where: { lessonId_studentId: { lessonId: lesson.id, studentId: r.studentId } },
                        create: { lessonId: lesson.id, studentId: r.studentId, value: r.grade, kind, markedById: user.sub, markedAt: now },
                        update: { value: r.grade, kind, markedById: user.sub, markedAt: now },
                    });
                }
            }
            return lesson.id;
        });

        const absentIds = dto.records.filter((r) => r.status === AttendanceStatus.ABSENT).map((r) => r.studentId);
        if (absentIds.length) {
            void this.notifyAbsences(organizationId, lessonId, absentIds).catch((e) =>
                this.logger.warn(`Kelmaganlar haqida xabar yuborilmadi: ${e instanceof Error ? e.message : e}`));
        }
        return this.sheet(organizationId, user, { groupId: dto.groupId, date: dto.date, periodNumber: dto.periodNumber });
    }

    // ───────────── Kelmaganlar haqida xabar ─────────────

    /**
     * Darsga kelmagan o‘quvchiga (ilovada) xabar; tashkilot sozlamasida ABSENCE_SMS yoqilgan bo‘lsa —
     * o‘quvchi kartasidagi telefonga SMS (kuniga bittadan ko‘p emas). Har bir yozuv uchun bir marta.
     */
    async notifyAbsences(organizationId: string, lessonId: string, studentIds: string[]) {
        const lesson = await this.prisma.lesson.findUnique({
            where: { id: lessonId },
            select: { date: true, periodNumber: true, subject: { select: { name: true } }, organization: { select: { name: true } } },
        });
        if (!lesson) return;
        const rows = await this.prisma.lessonAttendance.findMany({
            where: { lessonId, studentId: { in: studentIds }, status: AttendanceStatus.ABSENT, notifiedAt: null },
            select: {
                id: true,
                studentId: true,
                student: {
                    select: {
                        firstName: true, lastName: true, phone: true, userId: true,
                        guardians: { select: { isPrimary: true, guardianId: true, guardian: { select: { phone: true, isActive: true } } } },
                    },
                },
            },
        });
        if (!rows.length) return;
        const smsOn = (await this.settings.resolve('ABSENCE_SMS', { organizationId }) ?? '').trim().toLowerCase() === 'true';
        const dateKey = dayKey(lesson.date);
        const when = dateKey === todayKey() ? 'bugun' : `${dateKey.split('-').reverse().join('.')} kuni`;
        for (const row of rows) {
            // Boshqa jarayon allaqachon olgan bo‘lsa — o‘tkazib yuboramiz
            const claimed = await this.prisma.lessonAttendance.updateMany({
                where: { id: row.id, notifiedAt: null },
                data: { notifiedAt: new Date() },
            });
            if (!claimed.count) continue;
            const s = row.student;
            const body = `${s.firstName} ${s.lastName} ${when} ${lesson.periodNumber}-darsga (${lesson.subject.name}) kelmadi.`;
            // O‘quvchining o‘zi + biriktirilgan ota-onalar (in-app/push)
            const guardians = s.guardians.filter((g) => g.guardian.isActive);
            const userIds = [...(s.userId ? [s.userId] : []), ...guardians.map((g) => g.guardianId)];
            if (userIds.length) {
                await this.inApp.notifyUsers({
                    organizationId,
                    userIds,
                    title: 'Darsga kelmadi',
                    body,
                    type: AppNotificationType.ATTENDANCE,
                    payload: { lessonId, date: dateKey, periodNumber: lesson.periodNumber },
                });
            }
            // SMS — asosiy vasiy raqamiga (bo‘lmasa o‘quvchining o‘ziga); kuniga bitta
            const primary = guardians.find((g) => g.isPrimary) ?? guardians[0];
            const smsPhone = primary?.guardian.phone && !primary.guardian.phone.startsWith('__') ? primary.guardian.phone : s.phone;
            if (smsOn && smsPhone) {
                const sentToday = await this.prisma.lessonAttendance.count({
                    where: { studentId: row.studentId, id: { not: row.id }, notifiedAt: { not: null }, status: AttendanceStatus.ABSENT, lesson: { date: lesson.date } },
                });
                if (sentToday > 0) continue;
                try {
                    await this.sms.sendSms(organizationId, smsPhone, SmsTemplate.ABSENCE, `${lesson.organization.name}: ${body}`);
                }
                catch (e) {
                    this.logger.warn(`SMS yuborilmadi (${smsPhone}): ${e instanceof Error ? e.message : e}`);
                }
            }
        }
    }

    // ───────────── Sinf jurnali (davr) ─────────────

    private range(from?: string, to?: string) {
        const today = todayKey();
        const toKey = to ? parseDay(to, 'Tugash sanasi').key : today;
        const fromKey = from ? parseDay(from, 'Boshlanish sanasi').key : `${toKey.slice(0, 8)}01`;
        if (fromKey > toKey)
            throw new BadRequestException('Boshlanish sanasi tugashdan keyin');
        if (new Date(toKey).getTime() - new Date(fromKey).getTime() > MAX_RANGE_DAYS * DAY_MS)
            throw new BadRequestException(`Davr ${MAX_RANGE_DAYS} kundan oshmasin`);
        return { from: fromKey, to: toKey };
    }

    async classReport(organizationId: string, user: JwtPayload, q: { groupId?: string; from?: string; to?: string; subjectId?: string }) {
        if (!q.groupId)
            throw new BadRequestException('Sinfni tanlang');
        const { from, to } = this.range(q.from, q.to);
        const group = await this.prisma.group.findFirst({ where: { id: q.groupId, organizationId }, select: { id: true, name: true } });
        if (!group)
            throw new NotFoundException('Sinf topilmadi');
        const scope = await this.scopeFor(organizationId, user);
        const fullAccess = scope.viewAll || scope.leaderGroupIds.includes(group.id);
        const lessons = await this.prisma.lesson.findMany({
            where: {
                groupId: group.id,
                date: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T00:00:00.000Z`) },
                ...(q.subjectId ? { subjectId: q.subjectId } : {}),
                // O‘qituvchi — faqat o‘zi o‘tgan darslar
                ...(fullAccess ? {} : { teacherId: user.sub }),
            },
            include: {
                subject: SUBJECT,
                group: { select: { id: true, name: true } },
                attendances: { select: { studentId: true, status: true, notes: true } },
                grades: { select: { studentId: true, value: true, kind: true } },
            },
            orderBy: [{ date: 'asc' }, { periodNumber: 'asc' }],
        });
        // Aralash o‘qish: shu sinf o‘quvchilari boshqa sinf bilan o‘qiydigan fanlar darslari (faqat o‘sha o‘quvchilar yozuvlari)
        const foreign = fullAccess ? await this.placedOutLessons(organizationId, group.id, from, to, q.subjectId) : [];
        if (!fullAccess && !lessons.length) {
            const teaches = await this.prisma.timetableEntry.count({ where: { groupId: group.id, teacherId: user.sub } });
            if (!teaches)
                throw new ForbiddenException('Bu sinf davomatini ko‘rishga ruxsat yo‘q');
        }

        const inClass = await this.prisma.student.findMany({
            where: { groupId: group.id, status: { in: IN_CLASS } },
            select: { id: true, firstName: true, lastName: true },
        });
        const blank = () => ({ marks: {} as Record<string, AttendanceStatus>, notes: {} as Record<string, string>, grades: {} as Record<string, { value: number; kind: GradeKind }>, totals: emptyCounts() });
        const students = new Map(inClass.map((s) => [s.id, { ...s, guestFrom: null as { id: string; name: string } | null, ...blank() }]));
        const extraIds = new Set<string>();
        for (const l of lessons) for (const a of l.attendances) if (!students.has(a.studentId)) extraIds.add(a.studentId);
        if (extraIds.size) {
            const extra = await this.prisma.student.findMany({
                where: { id: { in: [...extraIds] } },
                select: { id: true, firstName: true, lastName: true, group: { select: { id: true, name: true } } },
            });
            for (const { group: g, ...s } of extra) students.set(s.id, { ...s, guestFrom: g && g.id !== group.id ? g : null, ...blank() });
        }
        const allLessons = [...lessons, ...foreign]
            .sort((a, b) => a.date.getTime() - b.date.getTime() || a.periodNumber - b.periodNumber);
        const totals = emptyCounts();
        for (const l of allLessons) {
            for (const a of l.attendances) {
                const s = students.get(a.studentId);
                if (!s) continue;
                s.marks[l.id] = a.status;
                if (a.notes) s.notes[l.id] = a.notes;
                bump(s.totals, a.status);
                bump(totals, a.status);
            }
            for (const g of l.grades) {
                const s = students.get(g.studentId);
                if (s) s.grades[l.id] = { value: g.value, kind: g.kind };
            }
        }
        const avg = (vals: number[]) => (vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null);
        return {
            group,
            from,
            to,
            lessons: allLessons.map((l) => ({
                id: l.id, date: dayKey(l.date), periodNumber: l.periodNumber, topic: l.topic, subject: l.subject,
                group: l.group,
                /** Boshqa sinf darsi — faqat shu sinfning u yerda o‘qiydigan o‘quvchilari yozuvlari */
                foreign: l.group.id !== group.id,
            })),
            students: [...students.values()].sort(byName).map((s) => ({ ...s, rate: rate(s.totals), gradeAvg: avg(Object.values(s.grades).map((g) => g.value)) })),
            totals: { ...totals, rate: rate(totals) },
        };
    }

    /**
     * Sinf o‘quvchilari boshqa sinf bilan o‘qiydigan fanlar (aralash o‘qish) darslari davr ichida.
     * Davomat/baho yozuvlari faqat shu sinf o‘quvchilariga qisqartiriladi.
     */
    private async placedOutLessons(organizationId: string, groupId: string, from: string, to: string, subjectId?: string) {
        if (!(await this.roster.mixedEnabled(organizationId)))
            return [];
        const year = await this.currentYear(organizationId);
        if (!year)
            return [];
        const placements = await this.prisma.studentSubjectPlacement.findMany({
            where: {
                academicYearId: year.id,
                groupId: { not: groupId },
                student: { groupId, status: { in: IN_CLASS } },
                ...(subjectId ? { subjectId } : {}),
            },
            select: { studentId: true, groupId: true, subjectId: true },
        });
        if (!placements.length)
            return [];
        const pairs = new Map<string, { groupId: string; subjectId: string; studentIds: Set<string> }>();
        for (const p of placements) {
            const key = `${p.groupId}:${p.subjectId}`;
            const cur = pairs.get(key) ?? { groupId: p.groupId, subjectId: p.subjectId, studentIds: new Set<string>() };
            cur.studentIds.add(p.studentId);
            pairs.set(key, cur);
        }
        const studentIds = [...new Set(placements.map((p) => p.studentId))];
        const lessons = await this.prisma.lesson.findMany({
            where: {
                organizationId,
                date: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T00:00:00.000Z`) },
                OR: [...pairs.values()].map((p) => ({ groupId: p.groupId, subjectId: p.subjectId })),
            },
            include: {
                subject: SUBJECT,
                group: { select: { id: true, name: true } },
                attendances: { where: { studentId: { in: studentIds } }, select: { studentId: true, status: true, notes: true } },
                grades: { where: { studentId: { in: studentIds } }, select: { studentId: true, value: true, kind: true } },
            },
        });
        // Faqat aynan shu juftlikka joylashtirilgan o‘quvchilar yozuvlari; ular qatnashmagan darslar (vaqt bo‘yicha
        // joylashtirishda o‘quvchi o‘sha sinfning hamma darsiga bormaydi) ko‘rsatilmaydi
        return lessons.map((l) => {
            const allowed = pairs.get(`${l.groupId}:${l.subjectId}`)?.studentIds ?? new Set<string>();
            return {
                ...l,
                attendances: l.attendances.filter((a) => allowed.has(a.studentId)),
                grades: l.grades.filter((g) => allowed.has(g.studentId)),
            };
        }).filter((l) => l.attendances.length || l.grades.length);
    }

    // ───────────── O‘quvchi tarixi ─────────────

    async studentHistory(studentId: string, user: JwtPayload, q: { from?: string; to?: string }) {
        await this.access.assertStudentAccess(user, studentId);
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: { id: true, firstName: true, lastName: true, middleName: true, group: { select: { id: true, name: true } } },
        });
        if (!student)
            throw new NotFoundException('O‘quvchi topilmadi');
        const { from, to } = this.range(q.from, q.to);
        const rows = await this.prisma.lessonAttendance.findMany({
            where: {
                studentId,
                lesson: { date: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T00:00:00.000Z`) } },
            },
            select: {
                id: true,
                status: true,
                notes: true,
                markedAt: true,
                lesson: {
                    select: {
                        id: true, date: true, periodNumber: true, topic: true, subject: SUBJECT, teacher: PERSON, group: { select: { id: true, name: true } },
                        grades: { where: { studentId }, select: { value: true, kind: true } },
                    },
                },
            },
        });
        const summary = emptyCounts();
        for (const r of rows) bump(summary, r.status);
        const items = rows
            .map((r) => ({
                id: r.id,
                status: r.status,
                notes: r.notes,
                markedAt: r.markedAt,
                lessonId: r.lesson.id,
                date: dayKey(r.lesson.date),
                periodNumber: r.lesson.periodNumber,
                topic: r.lesson.topic,
                subject: r.lesson.subject,
                teacher: r.lesson.teacher,
                group: r.lesson.group,
                grade: r.lesson.grades[0] ?? null,
            }))
            .sort((a, b) => b.date.localeCompare(a.date) || a.periodNumber - b.periodNumber);
        return {
            student,
            from,
            to,
            summary: { ...summary, total: rows.length, rate: rate(summary) },
            items,
        };
    }

    /** Joriy o‘quv yili bo‘yicha qisqa ko‘rsatkich. */
    async studentStats(studentId: string, user: JwtPayload) {
        const student = await this.access.assertStudentAccess(user, studentId);
        const year = await this.currentYear(student.organizationId);
        const rows = await this.prisma.lessonAttendance.groupBy({
            by: ['status'],
            where: { studentId, ...(year ? { lesson: { academicYearId: year.id } } : {}) },
            _count: { _all: true },
        });
        const c = emptyCounts();
        for (const r of rows) bump(c, r.status, r._count._all);
        return { ...c, total: c.present + c.late + c.absent + c.excused, attendanceRate: rate(c) };
    }

    // ───────────── Mobil ─────────────

    /** O‘quvchi: so‘nggi 30 kun tarixi; xodim: bugungi darslari. */
    async mine(user: JwtPayload) {
        if (!user.organizationId)
            throw new ForbiddenException('Tashkilot topilmadi');
        if (user.role === UserRole.STUDENT) {
            if (!user.studentId)
                throw new NotFoundException('O‘quvchi topilmadi');
            const to = todayKey();
            const [history, stats] = await Promise.all([
                this.studentHistory(user.studentId, user, { from: addDays(to, -30), to }),
                this.studentStats(user.studentId, user),
            ]);
            return { mode: 'student' as const, ...history, year: stats };
        }
        return { mode: 'staff' as const, ...(await this.day(user.organizationId, user, {})) };
    }
}
