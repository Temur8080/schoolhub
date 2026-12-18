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

/** Jadvaldagi dars (bir vaqt — bir sinf). */
export type SlotEntry = { id: string; groupId: string; subjectId: string };
/** O‘quvchining joylashtirishi (aralash o‘qish). */
export type PlacementRule = { groupId: string; subjectId: string; replacesSubjectId: string | null };

/**
 * Aralash o‘qishning YAGONA qoidasi: o‘quvchi berilgan vaqtda (kun × N-dars) qaysi darsda o‘tiradi.
 * `at(groupId)` — shu vaqtda sinfdagi jadval darsi.
 *  1. Joylashtirilgan sinfda shu vaqtda o‘sha fan darsi bor (va `replacesSubjectId` bo‘lsa — o‘z sinfida shu vaqtda
 *     aynan o‘sha fan) → o‘quvchi o‘sha darsda, o‘z sinfi darsidan chiqadi (bir vaqtda ikki joyda bo‘lmaydi).
 *  2. O‘z sinfidagi dars fani butunlay boshqa sinfga ko‘chirilgan (`replacesSubjectId` bo‘sh) → hech qaysi darsda emas.
 *  3. Aks holda — o‘z sinfi darsi.
 */
export function lessonAt(homeGroupId: string | null, placements: PlacementRule[], at: (groupId: string) => SlotEntry | undefined): SlotEntry | null {
    const home = homeGroupId ? at(homeGroupId) : undefined;
    for (const p of placements) {
        if (p.groupId === homeGroupId)
            continue;
        const e = at(p.groupId);
        if (e && e.subjectId === p.subjectId && (!p.replacesSubjectId || home?.subjectId === p.replacesSubjectId))
            return e;
    }
    if (!home)
        return null;
    if (placements.some((p) => p.groupId !== homeGroupId && !p.replacesSubjectId && p.subjectId === home.subjectId))
        return null;
    return home;
}

const PLACEMENT_RULE = { groupId: true, subjectId: true, replacesSubjectId: true } as const;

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

    /**
     * Sinf × fan ro‘yxati (familiya bo‘yicha tartiblangan).
     * `slot` berilsa — aniq darsning ro‘yxati (davomat varag‘i, kamera): `lessonAt` qoidasi bo‘yicha.
     * Berilmasa — fan ro‘yxati (chorak baholari): faqat fanni butunlay ko‘chirgan joylashtirishlar hisobga olinadi;
     * vaqt bo‘yicha (`replacesSubjectId`) borganlarni o‘z sinfi baholaydi, agar o‘z sinfida bu fan bo‘lmasa — shu sinf.
     */
    async forClassSubject(
        organizationId: string,
        groupId: string,
        subjectId: string,
        academicYearId: string,
        slot?: { dayOfWeek: number; periodNumber: number },
    ): Promise<RosterStudent[]> {
        if (slot)
            return this.atSlot(organizationId, groupId, subjectId, academicYearId, slot);
        const mixed = await this.mixedEnabled(organizationId);
        const [own, guests] = await Promise.all([
            this.prisma.student.findMany({
                where: {
                    groupId,
                    status: { in: IN_CLASS },
                    ...(mixed ? { placements: { none: { subjectId, academicYearId, groupId: { not: groupId }, replacesSubjectId: null } } } : {}),
                },
                select: STUDENT_SELECT,
            }),
            mixed
                ? this.prisma.student.findMany({
                    where: {
                        organizationId,
                        status: { in: IN_CLASS },
                        groupId: { not: groupId },
                        OR: [
                            { placements: { some: { groupId, subjectId, academicYearId, replacesSubjectId: null } } },
                            { placements: { some: { groupId, subjectId, academicYearId } }, group: { subjects: { none: { subjectId } } } },
                        ],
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

    /** Aniq dars ro‘yxati: sinf o‘quvchilari va unga joylashtirilganlardan `lessonAt` bo‘yicha shu darsda o‘tiradiganlar. */
    private async atSlot(organizationId: string, groupId: string, subjectId: string, academicYearId: string, slot: { dayOfWeek: number; periodNumber: number }) {
        const { candidates, at } = await this.slotData(organizationId, academicYearId, slot.dayOfWeek, [groupId]);
        const self: SlotEntry = { id: '', groupId, subjectId };
        const out: RosterStudent[] = [];
        for (const c of candidates) {
            const e = lessonAt(c.groupId, c.placements, (g) => (g === groupId ? self : at.get(`${g}:${slot.periodNumber}`)));
            if (e?.groupId === groupId)
                out.push({ id: c.id, firstName: c.firstName, lastName: c.lastName, middleName: c.middleName, guestFrom: c.groupId === groupId ? null : c.group });
        }
        return out.sort(byName);
    }

    /**
     * Kun bo‘yicha: shu sinflar o‘quvchilari + ularga joylashtirilganlar (joylashtirishlari bilan) va kunning jadvali.
     * Aralash o‘qish o‘chiq bo‘lsa — joylashtirishlar bo‘sh, ya’ni har kim o‘z sinfida.
     */
    private async slotData(organizationId: string, academicYearId: string, dayOfWeek: number, groupIds: string[]) {
        const mixed = await this.mixedEnabled(organizationId);
        const placementWhere = { academicYearId, groupId: { in: groupIds } };
        const [students, entries] = await Promise.all([
            this.prisma.student.findMany({
                where: {
                    organizationId,
                    status: { in: IN_CLASS },
                    OR: [{ groupId: { in: groupIds } }, ...(mixed ? [{ placements: { some: placementWhere } }] : [])],
                },
                select: {
                    ...STUDENT_SELECT,
                    groupId: true,
                    group: { select: { id: true, name: true } },
                    ...(mixed ? { placements: { where: { academicYearId }, select: PLACEMENT_RULE } } : {}),
                },
            }),
            mixed
                ? this.prisma.timetableEntry.findMany({
                    where: { organizationId, academicYearId, dayOfWeek },
                    select: { id: true, groupId: true, subjectId: true, periodNumber: true },
                })
                : Promise.resolve([]),
        ]);
        const at = new Map(entries.map((e) => [`${e.groupId}:${e.periodNumber}`, e]));
        const candidates = students.map((s) => ({ ...s, placements: ('placements' in s ? s.placements : []) as PlacementRule[] }));
        return { candidates, at };
    }

    /**
     * Bir kundagi ko‘p darslar uchun o‘quvchilar soni (kunlik darslar ro‘yxati uchun, N+1 so‘rovsiz).
     * Kalit: `${groupId}:${periodNumber}`.
     */
    async countsFor(organizationId: string, academicYearId: string, dayOfWeek: number, slots: Array<{ groupId: string; subjectId: string; periodNumber: number }>) {
        const result = new Map<string, number>();
        const groupIds = [...new Set(slots.map((p) => p.groupId))];
        if (!groupIds.length)
            return result;
        const { candidates, at } = await this.slotData(organizationId, academicYearId, dayOfWeek, groupIds);
        for (const sl of slots) {
            const self: SlotEntry = { id: '', groupId: sl.groupId, subjectId: sl.subjectId };
            let n = 0;
            for (const c of candidates) {
                if (c.groupId !== sl.groupId && !c.placements.some((p) => p.groupId === sl.groupId))
                    continue;
                const e = lessonAt(c.groupId, c.placements, (g) => (g === sl.groupId ? self : at.get(`${g}:${sl.periodNumber}`)));
                if (e?.groupId === sl.groupId)
                    n++;
            }
            result.set(`${sl.groupId}:${sl.periodNumber}`, n);
        }
        return result;
    }

    /**
     * O‘quvchining boshqa sinfda o‘qiydigan fanlari: subjectId → sinf.
     * Aralash o‘qish o‘chiq bo‘lsa — bo‘sh.
     */
    async placementsOf(organizationId: string, studentId: string, academicYearId: string) {
        const out = new Map<string, { groupId: string; groupName: string; subject: SubjectRef; replacesSubjectId: string | null }>();
        if (!(await this.mixedEnabled(organizationId)))
            return out;
        const rows = await this.prisma.studentSubjectPlacement.findMany({
            where: { studentId, academicYearId, student: { groupId: { not: null } } },
            select: {
                groupId: true,
                replacesSubjectId: true,
                group: { select: { name: true } },
                subject: { select: { id: true, name: true, shortName: true, color: true } },
                student: { select: { groupId: true } },
            },
        });
        for (const r of rows) {
            if (r.groupId !== r.student.groupId)
                out.set(r.subject.id, { groupId: r.groupId, groupName: r.group.name, subject: r.subject, replacesSubjectId: r.replacesSubjectId });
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
        const students = await this.forClassSubject(organizationId, entry.groupId, entry.subject.id, year.id, { dayOfWeek, periodNumber: period.number });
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
     * O‘quvchining haftalik jadvali: har vaqtda `lessonAt` qoidasi bo‘yicha bitta dars.
     * `skipped` — joylashtirish sababli o‘tkazib yuboriladigan o‘z sinfi darslari (ogohlantirish uchun).
     */
    async studentWeek(organizationId: string, studentId: string, homeGroupId: string | null, academicYearId: string) {
        const rules = [...(await this.placementsOf(organizationId, studentId, academicYearId)).entries()]
            .map(([subjectId, p]) => ({ groupId: p.groupId, subjectId, replacesSubjectId: p.replacesSubjectId }));
        const groupIds = [...new Set([...(homeGroupId ? [homeGroupId] : []), ...rules.map((r) => r.groupId)])];
        if (!groupIds.length)
            return { entryIds: [] as string[], skipped: [] as Array<{ home: string; placed: string }> };
        const entries = await this.prisma.timetableEntry.findMany({
            where: { academicYearId, groupId: { in: groupIds } },
            select: { id: true, groupId: true, subjectId: true, dayOfWeek: true, periodNumber: true },
        });
        const bySlot = new Map<string, Map<string, SlotEntry>>();
        for (const e of entries) {
            const k = `${e.dayOfWeek}:${e.periodNumber}`;
            bySlot.set(k, (bySlot.get(k) ?? new Map()).set(e.groupId, e));
        }
        const entryIds: string[] = [];
        const skipped: Array<{ home: string; placed: string }> = [];
        for (const m of bySlot.values()) {
            const e = lessonAt(homeGroupId, rules, (g) => m.get(g));
            if (!e)
                continue;
            entryIds.push(e.id);
            const home = homeGroupId ? m.get(homeGroupId) : undefined;
            const rule = rules.find((r) => r.groupId === e.groupId && r.subjectId === e.subjectId);
            // Kutilgan almashinuv (`replacesSubjectId`) — ogohlantirish emas
            if (home && e.groupId !== homeGroupId && !rule?.replacesSubjectId)
                skipped.push({ home: home.id, placed: e.id });
        }
        return { entryIds, skipped };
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
