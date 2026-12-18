import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { tashkentParts } from '../common/geo.util';
import { RosterService } from '../common/roster.service';
import { CreateTimetableEntryDto, SetLessonPeriodsDto, UpdateTimetableEntryDto } from './timetable.dto';

const TEACHING_ROLES: UserRole[] = [UserRole.TEACHER, UserRole.CLASS_TEACHER, UserRole.HEAD_TEACHER, UserRole.DIRECTOR];

const ENTRY_INCLUDE = {
    subject: { select: { id: true, name: true, shortName: true, color: true } },
    teacher: { select: { id: true, firstName: true, lastName: true } },
    room: { select: { id: true, name: true } },
    group: { select: { id: true, name: true, gradeLevel: true, letter: true } },
} satisfies Prisma.TimetableEntryInclude;

const DAY_NAMES = ['', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

function toMinutes(hhmm: string) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
}

function personName(p?: { firstName: string; lastName: string } | null) {
    return p ? `${p.firstName} ${p.lastName}`.trim() : '';
}

@Injectable()
export class TimetableService {
    constructor(private prisma: PrismaService, private roster: RosterService) {}

    // ───────────── Qo‘ng‘iroqlar ─────────────

    listPeriods(organizationId: string) {
        return this.prisma.lessonPeriod.findMany({ where: { organizationId }, orderBy: { number: 'asc' } });
    }

    async setPeriods(organizationId: string, dto: SetLessonPeriodsDto) {
        let prevEnd = -1;
        dto.periods.forEach((p, i) => {
            const s = toMinutes(p.startTime);
            const e = toMinutes(p.endTime);
            if (e <= s)
                throw new BadRequestException(`${i + 1}-dars: tugash vaqti boshlanishdan keyin bo‘lsin`);
            if (s < prevEnd)
                throw new BadRequestException(`${i + 1}-dars oldingi dars bilan ustma-ust`);
            prevEnd = e;
        });
        const maxUsed = await this.prisma.timetableEntry.aggregate({
            where: { organizationId },
            _max: { periodNumber: true },
        });
        if ((maxUsed._max.periodNumber ?? 0) > dto.periods.length) {
            throw new BadRequestException(
                `Jadvalda ${maxUsed._max.periodNumber}-darsga qo‘yilgan darslar bor — avval ularni olib tashlang`,
            );
        }
        await this.prisma.$transaction([
            this.prisma.lessonPeriod.deleteMany({ where: { organizationId } }),
            this.prisma.lessonPeriod.createMany({
                data: dto.periods.map((p, i) => ({ organizationId, number: i + 1, startTime: p.startTime, endTime: p.endTime })),
            }),
        ]);
        return this.listPeriods(organizationId);
    }

    // ───────────── Jadval ─────────────

    private async resolveYearId(organizationId: string, academicYearId?: string) {
        if (academicYearId) {
            const y = await this.prisma.academicYear.findFirst({ where: { id: academicYearId, organizationId }, select: { id: true } });
            if (!y)
                throw new NotFoundException('O‘quv yili topilmadi');
            return y.id;
        }
        const current = await this.prisma.academicYear.findFirst({ where: { organizationId, isCurrent: true }, select: { id: true } });
        return current?.id ?? null;
    }

    async list(organizationId: string, user: JwtPayload, q: { academicYearId?: string; groupId?: string; teacherId?: string; roomId?: string }) {
        const yearId = await this.resolveYearId(organizationId, q.academicYearId);
        if (!yearId)
            return { academicYearId: null, periods: await this.listPeriods(organizationId), entries: [] };
        // Sinf rahbari — faqat o‘z sinfi; o‘qituvchi — sinf yoki o‘zi bo‘yicha (filtrsiz bo‘lsa — o‘zining darslari).
        let teacherId = q.teacherId;
        if (user.role === UserRole.TEACHER && !q.groupId && !q.roomId && !teacherId)
            teacherId = user.sub;
        const entries = await this.prisma.timetableEntry.findMany({
            where: {
                organizationId,
                academicYearId: yearId,
                ...(q.groupId ? { groupId: q.groupId } : {}),
                ...(teacherId ? { teacherId } : {}),
                ...(q.roomId ? { roomId: q.roomId } : {}),
            },
            include: ENTRY_INCLUDE,
            orderBy: [{ dayOfWeek: 'asc' }, { periodNumber: 'asc' }],
        });
        return { academicYearId: yearId, periods: await this.listPeriods(organizationId), entries };
    }

    private async loadClass(organizationId: string, groupId: string) {
        const group = await this.prisma.group.findFirst({
            where: { id: groupId, organizationId },
            select: { id: true, name: true, academicYearId: true, roomId: true, isActive: true },
        });
        if (!group)
            throw new NotFoundException('Sinf topilmadi');
        if (!group.academicYearId)
            throw new BadRequestException(`«${group.name}» sinfiga o‘quv yili biriktirilmagan`);
        return group as typeof group & { academicYearId: string };
    }

    private async assertPeriodExists(organizationId: string, periodNumber: number) {
        const p = await this.prisma.lessonPeriod.findUnique({ where: { organizationId_number: { organizationId, number: periodNumber } } });
        if (!p)
            throw new BadRequestException(`${periodNumber}-dars vaqti qo‘ng‘iroq jadvalida yo‘q`);
    }

    private async resolveTeacher(organizationId: string, teacherId: string | null) {
        if (!teacherId)
            return null;
        const t = await this.prisma.user.findFirst({
            where: { id: teacherId, organizationId, role: { in: TEACHING_ROLES }, isActive: true },
            select: { id: true },
        });
        if (!t)
            throw new BadRequestException('O‘qituvchi topilmadi yoki dars bera olmaydi');
        return t.id;
    }

    private async resolveRoom(organizationId: string, roomId: string | null) {
        if (!roomId)
            return null;
        const r = await this.prisma.room.findFirst({ where: { id: roomId, organizationId }, select: { id: true } });
        if (!r)
            throw new BadRequestException('Xona topilmadi');
        return r.id;
    }

    /** O‘qituvchi / xona shu vaqtda boshqa sinfda bandmi — tushunarli xabar bilan. */
    private async assertFree(params: {
        academicYearId: string;
        dayOfWeek: number;
        periodNumber: number;
        teacherId: string | null;
        roomId: string | null;
        exceptId?: string;
    }) {
        const base = {
            academicYearId: params.academicYearId,
            dayOfWeek: params.dayOfWeek,
            periodNumber: params.periodNumber,
            ...(params.exceptId ? { id: { not: params.exceptId } } : {}),
        };
        const when = `${DAY_NAMES[params.dayOfWeek]} kuni ${params.periodNumber}-darsda`;
        if (params.teacherId) {
            const busy = await this.prisma.timetableEntry.findFirst({
                where: { ...base, teacherId: params.teacherId },
                include: { group: { select: { name: true } }, teacher: { select: { firstName: true, lastName: true } } },
            });
            if (busy)
                throw new ConflictException(`${personName(busy.teacher)} ${when} «${busy.group.name}» sinfida dars beradi`);
        }
        if (params.roomId) {
            const busy = await this.prisma.timetableEntry.findFirst({
                where: { ...base, roomId: params.roomId },
                include: { group: { select: { name: true } }, room: { select: { name: true } } },
            });
            if (busy)
                throw new ConflictException(`${busy.room?.name ?? 'Xona'} ${when} «${busy.group.name}» sinfi bilan band`);
        }
    }

    async create(organizationId: string, dto: CreateTimetableEntryDto) {
        const group = await this.loadClass(organizationId, dto.groupId);
        await this.assertPeriodExists(organizationId, dto.periodNumber);
        const classSubject = await this.prisma.classSubject.findUnique({
            where: { groupId_subjectId: { groupId: group.id, subjectId: dto.subjectId } },
            select: { teacherId: true },
        });
        if (!classSubject)
            throw new BadRequestException('Bu fan sinf fanlari ro‘yxatida yo‘q — avval «Sinflar → Fanlar» da qo‘shing');
        const occupied = await this.prisma.timetableEntry.findUnique({
            where: { groupId_dayOfWeek_periodNumber: { groupId: group.id, dayOfWeek: dto.dayOfWeek, periodNumber: dto.periodNumber } },
            select: { id: true },
        });
        if (occupied)
            throw new ConflictException(`«${group.name}» sinfida ${DAY_NAMES[dto.dayOfWeek]} kuni ${dto.periodNumber}-dars allaqachon bor`);
        const teacherId = await this.resolveTeacher(organizationId, dto.teacherId === undefined ? classSubject.teacherId : dto.teacherId || null);
        const roomId = await this.resolveRoom(organizationId, dto.roomId === undefined ? group.roomId : dto.roomId || null);
        await this.assertFree({ academicYearId: group.academicYearId, dayOfWeek: dto.dayOfWeek, periodNumber: dto.periodNumber, teacherId, roomId });
        try {
            return await this.prisma.timetableEntry.create({
                data: {
                    organizationId,
                    academicYearId: group.academicYearId,
                    groupId: group.id,
                    subjectId: dto.subjectId,
                    teacherId,
                    roomId,
                    dayOfWeek: dto.dayOfWeek,
                    periodNumber: dto.periodNumber,
                },
                include: ENTRY_INCLUDE,
            });
        }
        catch (e) {
            this.rethrowConflict(e);
        }
    }

    async update(organizationId: string, id: string, dto: UpdateTimetableEntryDto) {
        const entry = await this.prisma.timetableEntry.findFirst({ where: { id, organizationId } });
        if (!entry)
            throw new NotFoundException('Dars topilmadi');
        if (dto.subjectId && dto.subjectId !== entry.subjectId) {
            const cs = await this.prisma.classSubject.findUnique({
                where: { groupId_subjectId: { groupId: entry.groupId, subjectId: dto.subjectId } },
                select: { id: true },
            });
            if (!cs)
                throw new BadRequestException('Bu fan sinf fanlari ro‘yxatida yo‘q');
        }
        const teacherId = dto.teacherId === undefined ? entry.teacherId : await this.resolveTeacher(organizationId, dto.teacherId || null);
        const roomId = dto.roomId === undefined ? entry.roomId : await this.resolveRoom(organizationId, dto.roomId || null);
        await this.assertFree({
            academicYearId: entry.academicYearId,
            dayOfWeek: entry.dayOfWeek,
            periodNumber: entry.periodNumber,
            teacherId,
            roomId,
            exceptId: id,
        });
        try {
            return await this.prisma.timetableEntry.update({
                where: { id },
                data: { subjectId: dto.subjectId, teacherId, roomId },
                include: ENTRY_INCLUDE,
            });
        }
        catch (e) {
            this.rethrowConflict(e);
        }
    }

    async remove(organizationId: string, id: string) {
        const entry = await this.prisma.timetableEntry.findFirst({ where: { id, organizationId }, select: { id: true } });
        if (!entry)
            throw new NotFoundException('Dars topilmadi');
        await this.prisma.timetableEntry.delete({ where: { id } });
        return { deleted: true, id };
    }

    // ───────────── Bugun (TV kiosk) ─────────────

    async today(organizationId: string, branchId?: string, at = new Date()) {
        const parts = tashkentParts(at);
        const dayOfWeek = parts.dayOfWeek; // 0 = yakshanba
        const nowMin = parts.hour * 60 + parts.minute;
        const periods = await this.listPeriods(organizationId);
        const current = periods.find((p) => toMinutes(p.startTime) <= nowMin && nowMin < toMinutes(p.endTime)) ?? null;
        const next = periods.find((p) => toMinutes(p.startTime) > nowMin) ?? null;
        const yearId = await this.resolveYearId(organizationId);
        const entries = !yearId || dayOfWeek === 0 ? [] : await this.prisma.timetableEntry.findMany({
            where: {
                organizationId,
                academicYearId: yearId,
                dayOfWeek,
                group: { isActive: true, ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}) },
            },
            include: ENTRY_INCLUDE,
            orderBy: [{ periodNumber: 'asc' }],
        });
        return {
            date: `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`,
            dayOfWeek,
            dayName: DAY_NAMES[dayOfWeek] ?? 'Yakshanba',
            now: `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`,
            currentPeriod: current?.number ?? null,
            nextPeriod: next?.number ?? null,
            periods,
            entries,
        };
    }

    // ───────────── Kamera AI: xonadagi dars ─────────────

    /**
     * Xonada berilgan paytdagi jadval darsi va dars ro‘yxati (kutilgan o‘quvchilar soni shundan).
     * `at` — ISO vaqt (standart: hozir), Toshkent vaqtiga o‘giriladi.
     */
    async roomLesson(organizationId: string, roomId: string, at?: string) {
        const room = await this.prisma.room.findFirst({ where: { id: roomId, organizationId }, select: { id: true, name: true } });
        if (!room)
            throw new NotFoundException('Xona topilmadi');
        const when = at ? new Date(at) : new Date();
        if (Number.isNaN(when.getTime()))
            throw new BadRequestException('at — ISO vaqt bo‘lsin');
        const p = tashkentParts(when);
        const dateKey = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
        const hhmm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
        const lesson = await this.roster.lessonInRoom(organizationId, room.id, dateKey, hhmm);
        return { room, date: dateKey, time: hhmm, lesson };
    }

    // ───────────── Mobil: shaxsiy jadval ─────────────

    /**
     * O‘quvchining haftalik jadvali (o‘quvchi va ota-ona kabineti): o‘z sinfi darslari, aralash o‘qishda —
     * boshqa sinf bilan o‘qiydigan fanlari o‘sha sinf vaqti/o‘qituvchisi/xonasi bilan (`withGroup` belgisi).
     */
    async studentWeek(organizationId: string, studentId: string, groupId: string | null) {
        const yearId = await this.resolveYearId(organizationId);
        const periods = await this.listPeriods(organizationId);
        if (!yearId)
            return { periods, entries: [] };
        const { entryIds } = await this.roster.studentWeek(organizationId, studentId, groupId, yearId);
        if (!entryIds.length)
            return { periods, entries: [] };
        const entries = await this.prisma.timetableEntry.findMany({
            where: { id: { in: entryIds } },
            include: ENTRY_INCLUDE,
            orderBy: [{ dayOfWeek: 'asc' }, { periodNumber: 'asc' }],
        });
        return {
            periods,
            entries: entries.map((e) => ({ ...e, withGroup: groupId && e.groupId !== groupId ? e.group : null })),
        };
    }

    async mine(user: JwtPayload) {
        if (!user.organizationId)
            return { mode: 'none' as const, periods: [], entries: [] };
        const organizationId = user.organizationId;
        const yearId = await this.resolveYearId(organizationId);
        const periods = await this.listPeriods(organizationId);
        if (!yearId)
            return { mode: 'none' as const, periods, entries: [] };
        if (user.role === UserRole.STUDENT) {
            const student = await this.prisma.student.findFirst({
                where: { userId: user.sub, organizationId },
                select: { id: true, groupId: true, group: { select: { name: true } } },
            });
            if (!student?.groupId)
                return { mode: 'class' as const, className: null, periods, entries: [] };
            const week = await this.studentWeek(organizationId, student.id, student.groupId);
            return { mode: 'class' as const, className: student.group?.name ?? null, periods, entries: week.entries };
        }
        const entries = await this.prisma.timetableEntry.findMany({
            where: { academicYearId: yearId, teacherId: user.sub },
            include: ENTRY_INCLUDE,
            orderBy: [{ dayOfWeek: 'asc' }, { periodNumber: 'asc' }],
        });
        return { mode: 'teacher' as const, periods, entries };
    }

    private rethrowConflict(e: unknown): never {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
            throw new ConflictException('Bu vaqtda sinf, o‘qituvchi yoki xona allaqachon band');
        throw e;
    }
}
