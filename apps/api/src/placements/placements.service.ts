import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { RosterService } from '../common/roster.service';
import { CreatePlacementsDto } from './placements.dto';

const DAY_NAMES = ['', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

export type PlacementConflict = {
    dayOfWeek: number;
    dayName: string;
    periodNumber: number;
    /** Boshqa sinfdagi fan (joylashtirilgan) */
    placed: { subject: string; group: string };
    /** Shu vaqtdagi boshqa darsi */
    other: { subject: string; group: string };
};

const ITEM_INCLUDE = {
    student: { select: { id: true, firstName: true, lastName: true, middleName: true, group: { select: { id: true, name: true } } } },
    subject: { select: { id: true, name: true, shortName: true, color: true } },
    group: { select: { id: true, name: true } },
} as const;

/**
 * Aralash o‘qish: o‘quvchi × fan → qaysi sinf bilan o‘qiydi.
 * Yaratish faqat `mixedClassesEnabled` yoqilganda; ro‘yxat va o‘chirish — har doim (o‘chirilgan sozlamada ham tozalash mumkin).
 */
@Injectable()
export class PlacementsService {
    constructor(private prisma: PrismaService, private roster: RosterService) {}

    private async currentYear(organizationId: string) {
        const year = await this.prisma.academicYear.findFirst({ where: { organizationId, isCurrent: true }, select: { id: true } });
        if (!year)
            throw new BadRequestException('Joriy o‘quv yili kiritilmagan');
        return year.id;
    }

    /** Sinf bo‘yicha (kelayotgan va ketayotganlar) yoki o‘quvchi bo‘yicha ro‘yxat. */
    async list(organizationId: string, q: { groupId?: string; studentId?: string }) {
        const academicYearId = await this.currentYear(organizationId);
        const enabled = await this.roster.mixedEnabled(organizationId);
        const items = await this.prisma.studentSubjectPlacement.findMany({
            where: {
                organizationId,
                academicYearId,
                ...(q.studentId ? { studentId: q.studentId } : {}),
                ...(q.groupId ? { OR: [{ groupId: q.groupId }, { student: { groupId: q.groupId } }] } : {}),
            },
            include: ITEM_INCLUDE,
            orderBy: [{ subject: { name: 'asc' } }, { student: { lastName: 'asc' } }],
        });
        const conflictsBy = new Map<string, PlacementConflict[]>();
        if (enabled) {
            for (const studentId of new Set(items.map((i) => i.studentId))) {
                const s = items.find((i) => i.studentId === studentId)!.student;
                conflictsBy.set(studentId, await this.conflictsFor(organizationId, studentId, s.group?.id ?? null, academicYearId));
            }
        }
        return {
            enabled,
            academicYearId,
            items: items.map((i) => ({
                id: i.id,
                note: i.note,
                createdAt: i.createdAt,
                student: { id: i.student.id, firstName: i.student.firstName, lastName: i.student.lastName, middleName: i.student.middleName },
                homeGroup: i.student.group,
                subject: i.subject,
                group: i.group,
                /** Rasmiy sinfi o‘zgarib, joylashtirilgan sinf bilan bir xil bo‘lib qolgan — amalda ta’sirsiz */
                inactive: i.student.group?.id === i.groupId,
                conflicts: (conflictsBy.get(i.studentId) ?? []).filter((c) => c.placed.subject === i.subject.name),
            })),
        };
    }

    async create(organizationId: string, user: JwtPayload, dto: CreatePlacementsDto) {
        if (!(await this.roster.mixedEnabled(organizationId)))
            throw new BadRequestException('Aralash o‘qish o‘chirilgan — avval «Sozlamalar → O‘quv jarayoni» da yoqing');
        const academicYearId = await this.currentYear(organizationId);
        const group = await this.prisma.group.findFirst({
            where: { id: dto.groupId, organizationId },
            select: { id: true, name: true, academicYearId: true, isActive: true },
        });
        if (!group)
            throw new NotFoundException('Sinf topilmadi');
        if (!group.isActive)
            throw new BadRequestException(`«${group.name}» sinfi faol emas`);
        if (group.academicYearId !== academicYearId)
            throw new BadRequestException(`«${group.name}» sinfi joriy o‘quv yiliga tegishli emas`);
        const cs = await this.prisma.classSubject.findUnique({
            where: { groupId_subjectId: { groupId: group.id, subjectId: dto.subjectId } },
            select: { subject: { select: { name: true } } },
        });
        if (!cs)
            throw new BadRequestException(`«${group.name}» sinfida bu fan o‘qitilmaydi — avval «Sinflar → Fanlar» da qo‘shing`);

        const ids = [...new Set(dto.studentIds)];
        const students = await this.prisma.student.findMany({
            where: { id: { in: ids }, organizationId },
            select: { id: true, firstName: true, lastName: true, groupId: true },
        });
        if (students.length !== ids.length)
            throw new NotFoundException('O‘quvchi topilmadi');
        const same = students.filter((s) => s.groupId === group.id);
        if (same.length)
            throw new BadRequestException(`${same.map((s) => `${s.lastName} ${s.firstName}`).join(', ')} — o‘zi «${group.name}» sinfida`);
        const noClass = students.filter((s) => !s.groupId);
        if (noClass.length)
            throw new BadRequestException(`${noClass.map((s) => `${s.lastName} ${s.firstName}`).join(', ')} — sinfga biriktirilmagan`);

        const note = dto.note?.trim() || null;
        await this.prisma.$transaction(students.map((s) => this.prisma.studentSubjectPlacement.upsert({
            where: { studentId_subjectId_academicYearId: { studentId: s.id, subjectId: dto.subjectId, academicYearId } },
            create: { organizationId, academicYearId, studentId: s.id, subjectId: dto.subjectId, groupId: group.id, note, createdById: user.sub },
            update: { groupId: group.id, note, createdById: user.sub },
        })));

        const conflicts: Array<{ studentId: string; name: string; items: PlacementConflict[] }> = [];
        for (const s of students) {
            const items = (await this.conflictsFor(organizationId, s.id, s.groupId, academicYearId))
                .filter((c) => c.placed.subject === cs.subject.name);
            if (items.length)
                conflicts.push({ studentId: s.id, name: `${s.lastName} ${s.firstName}`, items });
        }
        const list = await this.list(organizationId, { groupId: group.id });
        return { saved: students.length, conflicts, items: list.items.filter((i) => i.subject.id === dto.subjectId && i.group.id === group.id) };
    }

    /**
     * Kamera kuzatuvi: yuz orqali tanilgan o‘quvchi jadval bo‘yicha boshqa sinf darsida ko‘ringan, lekin shu darsning
     * ro‘yxatida yo‘q (aralash o‘qishga yozilmagan yoki aralash o‘qish o‘chiq). Biriktirish taklifi sifatida qaytadi.
     * `groupId` — shu sinf o‘quvchilari (ketayotganlar) yoki shu sinf darslariga kelganlar.
     */
    async suggestions(organizationId: string, q: { groupId?: string; days?: number }) {
        const enabled = await this.roster.mixedEnabled(organizationId);
        const days = Math.min(90, Math.max(1, Math.trunc(q.days ?? 30)));
        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
        const rows = await this.prisma.studentFaceAttendance.findMany({
            where: { organizationId, date: { gte: new Date(since.toISOString().slice(0, 10)) }, studentId: { not: null }, roomId: { not: null } },
            select: { studentId: true, roomId: true, date: true, lessonStart: true, firstSeenAt: true },
            orderBy: { firstSeenAt: 'desc' },
            take: 5000,
        });
        if (!rows.length)
            return { enabled, days, items: [] };
        const students = new Map((await this.prisma.student.findMany({
            where: { organizationId, id: { in: [...new Set(rows.map((r) => r.studentId!))] } },
            select: { id: true, firstName: true, lastName: true, groupId: true, group: { select: { id: true, name: true } } },
        })).map((s) => [s.id, s]));
        const lessons = new Map<string, Awaited<ReturnType<RosterService['lessonInRoom']>>>();
        type Item = {
            student: { id: string; firstName: string; lastName: string };
            homeGroup: { id: string; name: string } | null;
            group: { id: string; name: string };
            subject: { id: string; name: string; shortName: string | null; color: string | null };
            count: number;
            lastSeenAt: Date;
            dates: string[];
        };
        const out = new Map<string, Item>();
        for (const r of rows) {
            const st = students.get(r.studentId!);
            if (!st)
                continue;
            const dateKey = r.date.toISOString().slice(0, 10);
            const lk = `${r.roomId}|${dateKey}|${r.lessonStart}`;
            if (!lessons.has(lk))
                lessons.set(lk, await this.roster.lessonInRoom(organizationId, r.roomId!, dateKey, r.lessonStart));
            const lesson = lessons.get(lk);
            if (!lesson || lesson.students.some((x) => x.id === st.id))
                continue;
            if (q.groupId && st.groupId !== q.groupId && lesson.group.id !== q.groupId)
                continue;
            const key = `${st.id}|${lesson.group.id}|${lesson.subject.id}`;
            const cur = out.get(key) ?? {
                student: { id: st.id, firstName: st.firstName, lastName: st.lastName },
                homeGroup: st.group,
                group: lesson.group,
                subject: lesson.subject,
                count: 0,
                lastSeenAt: r.firstSeenAt,
                dates: [],
            };
            cur.count++;
            if (r.firstSeenAt > cur.lastSeenAt)
                cur.lastSeenAt = r.firstSeenAt;
            if (!cur.dates.includes(dateKey))
                cur.dates.push(dateKey);
            out.set(key, cur);
        }
        return {
            enabled,
            days,
            items: [...out.values()]
                .map((i) => ({ ...i, dates: i.dates.sort().reverse(), canPlace: enabled && !!i.homeGroup && i.homeGroup.id !== i.group.id }))
                .sort((a, b) => b.count - a.count || b.lastSeenAt.getTime() - a.lastSeenAt.getTime()),
        };
    }

    async remove(organizationId: string, id: string) {
        const row = await this.prisma.studentSubjectPlacement.findFirst({ where: { id, organizationId }, select: { id: true } });
        if (!row)
            throw new NotFoundException('Yozuv topilmadi');
        await this.prisma.studentSubjectPlacement.delete({ where: { id } });
        return { deleted: true, id };
    }

    /**
     * Vaqt to‘qnashuvi: boshqa sinfdagi fan darsi vaqtida o‘quvchining (o‘z sinfida yoki boshqa joylashtirishida)
     * yana dars bor. Taqiqlanmaydi — faqat ogohlantirish (maktab ongli qaror qilsin).
     */
    async conflictsFor(organizationId: string, studentId: string, homeGroupId: string | null, academicYearId: string): Promise<PlacementConflict[]> {
        const filter = await this.roster.studentEntryFilter(organizationId, studentId, homeGroupId, academicYearId);
        if (!filter)
            return [];
        const entries = await this.prisma.timetableEntry.findMany({
            where: filter,
            select: { groupId: true, dayOfWeek: true, periodNumber: true, subject: { select: { name: true } }, group: { select: { name: true } } },
            orderBy: [{ dayOfWeek: 'asc' }, { periodNumber: 'asc' }],
        });
        const bySlot = new Map<string, typeof entries>();
        for (const e of entries) {
            const key = `${e.dayOfWeek}:${e.periodNumber}`;
            bySlot.set(key, [...(bySlot.get(key) ?? []), e]);
        }
        const out: PlacementConflict[] = [];
        for (const list of bySlot.values()) {
            if (list.length < 2)
                continue;
            const placed = list.filter((e) => e.groupId !== homeGroupId);
            for (const p of placed) {
                for (const o of list) {
                    if (o === p)
                        continue;
                    out.push({
                        dayOfWeek: p.dayOfWeek,
                        dayName: DAY_NAMES[p.dayOfWeek] ?? '',
                        periodNumber: p.periodNumber,
                        placed: { subject: p.subject.name, group: p.group.name },
                        other: { subject: o.subject.name, group: o.group.name },
                    });
                }
            }
        }
        return out;
    }
}
