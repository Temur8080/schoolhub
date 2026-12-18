import { Injectable } from '@nestjs/common';
import { Prisma, StudentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Sinf ro‘yxatidagi (o‘qiyotgan) o‘quvchilar. */
export const IN_CLASS: StudentStatus[] = [StudentStatus.ENROLLED, StudentStatus.ACTIVE];

export type RosterStudent = {
    id: string;
    firstName: string;
    lastName: string;
    middleName: string | null;
    /** Mehmon o‘quvchi: rasmiy sinfi (boshqa sinfdan shu fanga keladi). O‘z sinfi o‘quvchisi uchun null. */
    guestFrom: { id: string; name: string } | null;
};

type SubjectRef = { id: string; name: string; shortName: string | null; color: string | null };

const STUDENT_SELECT = { id: true, firstName: true, lastName: true, middleName: true } as const;

/**
 * Dars ro‘yxati (roster) — davomat, baho, chorak, jadval va hisobotlar uchun YAGONA manba.
 *
 *   roster(sinf G, fan S) = (G o‘quvchilari − S ni boshqa sinfda o‘qiydiganlar)
 *                         ∪ (S ni G bilan o‘qiydigan boshqa sinf o‘quvchilari)
 *
 * Aralash o‘qish (`Organization.mixedClassesEnabled`) o‘chiq bo‘lsa — joylashtirishlar e’tiborga olinmaydi,
 * ro‘yxat = sinf o‘quvchilari (an’anaviy tartib).
 */
@Injectable()
export class RosterService {
    constructor(private prisma: PrismaService) {}

    async mixedEnabled(organizationId: string) {
        const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { mixedClassesEnabled: true } });
        return !!org?.mixedClassesEnabled;
    }

    /** Sinf × fan ro‘yxati (familiya bo‘yicha tartiblangan). */
    async forClassSubject(organizationId: string, groupId: string, subjectId: string, academicYearId: string): Promise<RosterStudent[]> {
        const mixed = await this.mixedEnabled(organizationId);
        const [own, guests] = await Promise.all([
            this.prisma.student.findMany({
                where: {
                    groupId,
                    status: { in: IN_CLASS },
                    ...(mixed ? { placements: { none: { subjectId, academicYearId, groupId: { not: groupId } } } } : {}),
                },
                select: STUDENT_SELECT,
            }),
            mixed
                ? this.prisma.student.findMany({
                    where: {
                        organizationId,
                        status: { in: IN_CLASS },
                        groupId: { not: groupId },
                        placements: { some: { groupId, subjectId, academicYearId } },
                    },
                    select: { ...STUDENT_SELECT, group: { select: { id: true, name: true } } },
                })
                : Promise.resolve([]),
        ]);
        return [
            ...own.map((s) => ({ ...s, guestFrom: null })),
            ...guests.map(({ group, ...s }) => ({ ...s, guestFrom: group })),
        ].sort(byName);
    }

    /**
     * Ko‘p sinf × fan juftliklari uchun o‘quvchilar soni (kunlik darslar ro‘yxati uchun, N+1 so‘rovsiz).
     * Kalit: `${groupId}:${subjectId}`.
     */
    async countsFor(organizationId: string, academicYearId: string, pairs: Array<{ groupId: string; subjectId: string }>) {
        const groupIds = [...new Set(pairs.map((p) => p.groupId))];
        const result = new Map<string, number>();
        if (!groupIds.length)
            return result;
        const base = await this.prisma.student.groupBy({
            by: ['groupId'],
            where: { groupId: { in: groupIds }, status: { in: IN_CLASS } },
            _count: { _all: true },
        });
        const baseBy = new Map(base.map((r) => [r.groupId, r._count._all]));
        const delta = new Map<string, number>();
        if (await this.mixedEnabled(organizationId)) {
            const placements = await this.prisma.studentSubjectPlacement.findMany({
                where: {
                    organizationId,
                    academicYearId,
                    student: { status: { in: IN_CLASS } },
                    OR: [{ groupId: { in: groupIds } }, { student: { groupId: { in: groupIds } } }],
                },
                select: { groupId: true, subjectId: true, student: { select: { groupId: true } } },
            });
            for (const p of placements) {
                const home = p.student.groupId;
                if (!home || home === p.groupId)
                    continue;
                delta.set(`${p.groupId}:${p.subjectId}`, (delta.get(`${p.groupId}:${p.subjectId}`) ?? 0) + 1);
                delta.set(`${home}:${p.subjectId}`, (delta.get(`${home}:${p.subjectId}`) ?? 0) - 1);
            }
        }
        for (const p of pairs) {
            const key = `${p.groupId}:${p.subjectId}`;
            result.set(key, Math.max(0, (baseBy.get(p.groupId) ?? 0) + (delta.get(key) ?? 0)));
        }
        return result;
    }

    /**
     * O‘quvchining boshqa sinfda o‘qiydigan fanlari: subjectId → sinf.
     * Aralash o‘qish o‘chiq bo‘lsa — bo‘sh.
     */
    async placementsOf(organizationId: string, studentId: string, academicYearId: string) {
        const out = new Map<string, { groupId: string; groupName: string; subject: SubjectRef }>();
        if (!(await this.mixedEnabled(organizationId)))
            return out;
        const rows = await this.prisma.studentSubjectPlacement.findMany({
            where: { studentId, academicYearId, student: { groupId: { not: null } } },
            select: {
                groupId: true,
                group: { select: { name: true } },
                subject: { select: { id: true, name: true, shortName: true, color: true } },
                student: { select: { groupId: true } },
            },
        });
        for (const r of rows) {
            if (r.groupId !== r.student.groupId)
                out.set(r.subject.id, { groupId: r.groupId, groupName: r.group.name, subject: r.subject });
        }
        return out;
    }

    /**
     * Kamera AI uchun: xonada berilgan sana ("YYYY-MM-DD") va vaqtda ("HH:MM", dars boshlanishi yoki dars ichidagi
     * istalgan daqiqa) jadval bo‘yicha qaysi dars va kimlar bo‘lishi kerak. Jadvalda dars yo‘q bo‘lsa — null.
     */
    async lessonInRoom(organizationId: string, roomId: string, dateKey: string, hhmm: string): Promise<RoomLesson | null> {
        const date = new Date(`${dateKey}T00:00:00.000Z`);
        if (Number.isNaN(date.getTime()) || !/^\d{1,2}:\d{2}$/.test(hhmm))
            return null;
        const dayOfWeek = date.getUTCDay();
        if (dayOfWeek === 0)
            return null;
        const [year, periods] = await Promise.all([
            this.prisma.academicYear.findFirst({ where: { organizationId, isCurrent: true }, select: { id: true } }),
            this.prisma.lessonPeriod.findMany({ where: { organizationId }, orderBy: { number: 'asc' } }),
        ]);
        if (!year)
            return null;
        const t = toMin(hhmm);
        const period = periods.find((p) => p.startTime === hhmm.padStart(5, '0'))
            ?? periods.find((p) => toMin(p.startTime) <= t && t < toMin(p.endTime));
        if (!period)
            return null;
        const entry = await this.prisma.timetableEntry.findFirst({
            where: { organizationId, academicYearId: year.id, roomId, dayOfWeek, periodNumber: period.number },
            select: {
                id: true,
                groupId: true,
                group: { select: { id: true, name: true } },
                subject: { select: { id: true, name: true, shortName: true, color: true } },
                teacher: { select: { id: true, firstName: true, lastName: true } },
            },
        });
        if (!entry)
            return null;
        const students = await this.forClassSubject(organizationId, entry.groupId, entry.subject.id, year.id);
        return {
            entryId: entry.id,
            academicYearId: year.id,
            date: dateKey,
            periodNumber: period.number,
            startTime: period.startTime,
            endTime: period.endTime,
            group: entry.group,
            subject: entry.subject,
            teacher: entry.teacher,
            expectedStudents: students.length,
            students,
        };
    }

    /**
     * O‘quvchining haftalik jadvali uchun `TimetableEntry` filtri:
     * o‘z sinfi darslari (boshqa sinfda o‘qiydigan fanlarsiz) + boshqa sinfdagi fanlari.
     */
    async studentEntryFilter(organizationId: string, studentId: string, homeGroupId: string | null, academicYearId: string): Promise<Prisma.TimetableEntryWhereInput | null> {
        const placed = await this.placementsOf(organizationId, studentId, academicYearId);
        const or: Prisma.TimetableEntryWhereInput[] = [];
        if (homeGroupId)
            or.push({ groupId: homeGroupId, ...(placed.size ? { subjectId: { notIn: [...placed.keys()] } } : {}) });
        for (const [subjectId, p] of placed) or.push({ groupId: p.groupId, subjectId });
        return or.length ? { academicYearId, OR: or } : null;
    }
}

export type RoomLesson = {
    entryId: string;
    academicYearId: string;
    date: string;
    periodNumber: number;
    startTime: string;
    endTime: string;
    group: { id: string; name: string };
    subject: SubjectRef;
    teacher: { id: string; firstName: string; lastName: string } | null;
    /** Kutilgan o‘quvchilar soni — dars ro‘yxati (aralash o‘qishda mehmonlar bilan) */
    expectedStudents: number;
    students: RosterStudent[];
};

function toMin(hhmm: string) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
}

function byName(a: { lastName: string; firstName: string }, b: { lastName: string; firstName: string }) {
    return a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName);
}
