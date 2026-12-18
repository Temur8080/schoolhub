import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { GradeKind, StudentStatus, UserRole } from '@prisma/client';
import { isPlatformRole } from '@schoolhub/shared';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { ResourceAccessService } from '../common/resource-access.service';
import { RosterService } from '../common/roster.service';
import { SaveFinalGradesDto } from './grades.dto';

const ADMIN_ROLES: string[] = [UserRole.DIRECTOR, UserRole.HEAD_TEACHER, UserRole.MODERATOR];
const VIEW_ROLES: string[] = [UserRole.REGISTRAR, UserRole.ACCOUNTANT];
const IN_CLASS: StudentStatus[] = [StudentStatus.ENROLLED, StudentStatus.ACTIVE];
const SUBJECT = { select: { id: true, name: true, shortName: true, color: true } } as const;

function dayKey(d: Date) {
    return d.toISOString().slice(0, 10);
}

/** O‘rtacha baho (2 xona aniqlik). */
export function average(values: number[]) {
    return values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100 : null;
}

function byName(a: { lastName: string; firstName: string }, b: { lastName: string; firstName: string }) {
    return a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName);
}

@Injectable()
export class GradesService {
    constructor(private prisma: PrismaService, private access: ResourceAccessService, private roster: RosterService) {}

    private isAdmin(user: JwtPayload) {
        return isPlatformRole(user.role) || ADMIN_ROLES.includes(user.role);
    }

    private async currentYear(organizationId: string) {
        const year = await this.prisma.academicYear.findFirst({
            where: { organizationId, isCurrent: true },
            select: { id: true, name: true, startDate: true, endDate: true, terms: { orderBy: { number: 'asc' }, select: { number: true, name: true, startDate: true, endDate: true } } },
        });
        if (!year)
            throw new BadRequestException('Joriy o‘quv yili kiritilmagan');
        return year;
    }

    /** Sinf, fan va unga biriktirilgan o‘qituvchi + foydalanuvchi ruxsati. */
    private async resolve(organizationId: string, user: JwtPayload, groupId?: string, subjectId?: string) {
        if (!groupId || !subjectId)
            throw new BadRequestException('Sinf va fanni tanlang');
        const group = await this.prisma.group.findFirst({ where: { id: groupId, organizationId }, select: { id: true, name: true, leaderId: true } });
        if (!group)
            throw new NotFoundException('Sinf topilmadi');
        const cs = await this.prisma.classSubject.findUnique({
            where: { groupId_subjectId: { groupId, subjectId } },
            select: { teacherId: true, subject: SUBJECT },
        });
        if (!cs)
            throw new BadRequestException('Bu fan sinf fanlari ro‘yxatida yo‘q');
        const canEdit = this.isAdmin(user) || cs.teacherId === user.sub;
        const canView = canEdit || VIEW_ROLES.includes(user.role) || group.leaderId === user.sub;
        if (!canView)
            throw new ForbiddenException('Bu fan baholarini ko‘rishga ruxsat yo‘q');
        return { group, subject: cs.subject, teacherId: cs.teacherId, canEdit };
    }

    /** Sinf fanlari (o‘qituvchi — faqat o‘zi o‘qitadiganlari, agar sinf rahbari bo‘lmasa). */
    async classSubjects(organizationId: string, user: JwtPayload, groupId?: string) {
        if (!groupId)
            throw new BadRequestException('Sinfni tanlang');
        const group = await this.prisma.group.findFirst({ where: { id: groupId, organizationId }, select: { id: true, leaderId: true } });
        if (!group)
            throw new NotFoundException('Sinf topilmadi');
        const all = this.isAdmin(user) || VIEW_ROLES.includes(user.role) || group.leaderId === user.sub;
        const rows = await this.prisma.classSubject.findMany({
            where: { groupId, ...(all ? {} : { teacherId: user.sub }) },
            select: { teacherId: true, subject: SUBJECT, teacher: { select: { id: true, firstName: true, lastName: true } } },
            orderBy: { subject: { name: 'asc' } },
        });
        return rows.map((r) => ({ ...r.subject, teacher: r.teacher, canEdit: this.isAdmin(user) || r.teacherId === user.sub }));
    }

    /** Chorak va yillik baholar varag‘i: har chorak uchun o‘rtacha (dars baholaridan) va qo‘yilgan baho. */
    async finalSheet(organizationId: string, user: JwtPayload, q: { groupId?: string; subjectId?: string }) {
        const ctx = await this.resolve(organizationId, user, q.groupId, q.subjectId);
        const year = await this.currentYear(organizationId);
        // Ro‘yxat: sinf × fan (aralash o‘qishda — mehmonlar bilan, boshqa sinfga ketganlarsiz).
        // Boshqa sinfda o‘qiydigan o‘z o‘quvchilari — faqat ko‘rish uchun (`placedIn`): ularni o‘sha sinf o‘qituvchisi baholaydi.
        const [rosterStudents, placedOut] = await Promise.all([
            this.roster.forClassSubject(organizationId, ctx.group.id, ctx.subject.id, year.id),
            this.placedOut(organizationId, ctx.group.id, ctx.subject.id, year.id),
        ]);
        const inClass = [
            ...rosterStudents.map((s) => ({ id: s.id, firstName: s.firstName, lastName: s.lastName, guestFrom: s.guestFrom, placedIn: null as { id: string; name: string } | null })),
            ...placedOut,
        ];
        const ids = inClass.map((s) => s.id);
        const [lessonGrades, finals] = await Promise.all([
            // O‘quvchining shu fandagi barcha baholari (qaysi sinf darsida qo‘yilganidan qat’i nazar)
            this.prisma.lessonGrade.findMany({
                where: { studentId: { in: ids }, lesson: { subjectId: ctx.subject.id, academicYearId: year.id } },
                select: { studentId: true, value: true, kind: true, lesson: { select: { date: true } } },
            }),
            this.prisma.finalGrade.findMany({
                where: { academicYearId: year.id, subjectId: ctx.subject.id, studentId: { in: ids } },
                select: { studentId: true, period: true, value: true },
            }),
        ]);
        const termOf = (d: Date) => {
            const key = dayKey(d);
            return year.terms.find((t) => dayKey(t.startDate) <= key && key <= dayKey(t.endDate))?.number ?? null;
        };
        const students = inClass.sort(byName).map((s) => {
            const periods: Record<number, { avg: number | null; count: number; control: number; final: number | null }> = {};
            for (const t of year.terms) {
                const mine = lessonGrades.filter((g) => g.studentId === s.id && termOf(g.lesson.date) === t.number);
                periods[t.number] = {
                    avg: average(mine.map((g) => g.value)),
                    count: mine.length,
                    control: mine.filter((g) => g.kind === GradeKind.CONTROL).length,
                    final: finals.find((f) => f.studentId === s.id && f.period === t.number)?.value ?? null,
                };
            }
            const termFinals = year.terms.map((t) => periods[t.number].final).filter((v): v is number => v != null);
            periods[0] = {
                avg: average(termFinals),
                count: termFinals.length,
                control: 0,
                final: finals.find((f) => f.studentId === s.id && f.period === 0)?.value ?? null,
            };
            return { ...s, periods };
        });
        return {
            group: { id: ctx.group.id, name: ctx.group.name },
            subject: ctx.subject,
            year: { id: year.id, name: year.name },
            terms: year.terms.map((t) => ({ number: t.number, name: t.name, startDate: dayKey(t.startDate), endDate: dayKey(t.endDate) })),
            canEdit: ctx.canEdit,
            students,
        };
    }

    async saveFinal(organizationId: string, user: JwtPayload, dto: SaveFinalGradesDto) {
        const ctx = await this.resolve(organizationId, user, dto.groupId, dto.subjectId);
        if (!ctx.canEdit)
            throw new ForbiddenException('Chorak bahosini faqat fan o‘qituvchisi yoki rahbariyat qo‘yadi');
        const year = await this.currentYear(organizationId);
        if (dto.period > 0 && !year.terms.some((t) => t.number === dto.period))
            throw new BadRequestException(`${dto.period}-chorak o‘quv yilida yo‘q`);
        const roster = await this.roster.forClassSubject(organizationId, ctx.group.id, ctx.subject.id, year.id);
        const allowed = new Set(roster.map((s) => s.id));
        if (dto.records.some((r) => !allowed.has(r.studentId)))
            throw new BadRequestException('Ro‘yxatda shu fanni bu sinf bilan o‘qimaydigan o‘quvchi bor');
        await this.prisma.$transaction(dto.records.map((r) => {
            const where = { studentId_subjectId_academicYearId_period: { studentId: r.studentId, subjectId: ctx.subject.id, academicYearId: year.id, period: dto.period } };
            if (r.value == null)
                return this.prisma.finalGrade.deleteMany({ where: where.studentId_subjectId_academicYearId_period });
            return this.prisma.finalGrade.upsert({
                where,
                create: { organizationId, academicYearId: year.id, studentId: r.studentId, subjectId: ctx.subject.id, period: dto.period, value: r.value, setById: user.sub },
                update: { value: r.value, setById: user.sub },
            });
        }));
        return this.finalSheet(organizationId, user, { groupId: dto.groupId, subjectId: dto.subjectId });
    }

    /** Sinf o‘quvchilari ichida shu fanni boshqa sinf bilan o‘qiydiganlar (aralash o‘qish). */
    private async placedOut(organizationId: string, groupId: string, subjectId: string, academicYearId: string) {
        if (!(await this.roster.mixedEnabled(organizationId)))
            return [];
        const rows = await this.prisma.studentSubjectPlacement.findMany({
            where: { academicYearId, subjectId, groupId: { not: groupId }, replacesSubjectId: null, student: { groupId, status: { in: IN_CLASS } } },
            select: { group: { select: { id: true, name: true } }, student: { select: { id: true, firstName: true, lastName: true } } },
        });
        return rows.map((r) => ({ ...r.student, guestFrom: null as { id: string; name: string } | null, placedIn: r.group as { id: string; name: string } | null }));
    }

    /** O‘quvchining joriy o‘quv yili baholari: fan bo‘yicha dars baholari, o‘rtacha, chorak va yillik. */
    async studentGrades(studentId: string, user: JwtPayload) {
        const student = await this.access.assertStudentAccess(user, studentId);
        const year = await this.currentYear(student.organizationId);
        const info = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: { id: true, firstName: true, lastName: true, groupId: true, group: { select: { id: true, name: true } } },
        });
        const [classSubjects, grades, finals] = await Promise.all([
            info?.groupId
                ? this.prisma.classSubject.findMany({ where: { groupId: info.groupId }, select: { subject: SUBJECT, teacher: { select: { id: true, firstName: true, lastName: true } } } })
                : Promise.resolve([]),
            this.prisma.lessonGrade.findMany({
                where: { studentId, lesson: { academicYearId: year.id } },
                select: { value: true, kind: true, lesson: { select: { id: true, date: true, periodNumber: true, topic: true, subject: SUBJECT } } },
                orderBy: { lesson: { date: 'desc' } },
            }),
            this.prisma.finalGrade.findMany({ where: { studentId, academicYearId: year.id }, select: { subjectId: true, period: true, value: true } }),
        ]);
        const subjects = new Map<string, { subject: { id: string; name: string; shortName: string | null; color: string | null }; teacher: { id: string; firstName: string; lastName: string } | null }>();
        for (const cs of classSubjects) subjects.set(cs.subject.id, { subject: cs.subject, teacher: cs.teacher });
        // Aralash o‘qish: boshqa sinf bilan o‘qiydigan fanlar — o‘qituvchi o‘sha sinfdan
        // Vaqt bo‘yicha joylashtirish (`replacesSubjectId`) — fan o‘z sinfida qoladi, agar u yerda bo‘lsa
        const placed = new Map([...(await this.roster.placementsOf(student.organizationId, studentId, year.id))]
            .filter(([subjectId, p]) => !p.replacesSubjectId || !subjects.has(subjectId)));
        if (placed.size) {
            const other = await this.prisma.classSubject.findMany({
                where: { OR: [...placed.entries()].map(([subjectId, p]) => ({ groupId: p.groupId, subjectId })) },
                select: { subjectId: true, subject: SUBJECT, teacher: { select: { id: true, firstName: true, lastName: true } } },
            });
            for (const cs of other) subjects.set(cs.subjectId, { subject: cs.subject, teacher: cs.teacher });
        }
        for (const g of grades) if (!subjects.has(g.lesson.subject.id)) subjects.set(g.lesson.subject.id, { subject: g.lesson.subject, teacher: null });
        const rows = [...subjects.values()]
            .sort((a, b) => a.subject.name.localeCompare(b.subject.name))
            .map(({ subject, teacher }) => {
                const mine = grades.filter((g) => g.lesson.subject.id === subject.id);
                const fin: Record<number, number> = {};
                for (const f of finals) if (f.subjectId === subject.id) fin[f.period] = f.value;
                return {
                    subject,
                    teacher,
                    /** Boshqa sinf bilan o‘qiydi (aralash o‘qish) */
                    withGroup: placed.get(subject.id) ? { id: placed.get(subject.id)!.groupId, name: placed.get(subject.id)!.groupName } : null,
                    average: average(mine.map((g) => g.value)),
                    grades: mine.map((g) => ({
                        lessonId: g.lesson.id,
                        date: dayKey(g.lesson.date),
                        periodNumber: g.lesson.periodNumber,
                        topic: g.lesson.topic,
                        value: g.value,
                        kind: g.kind,
                    })),
                    finals: fin,
                };
            });
        return {
            student: info ? { id: info.id, firstName: info.firstName, lastName: info.lastName, group: info.group } : null,
            year: { id: year.id, name: year.name },
            terms: year.terms.map((t) => ({ number: t.number, name: t.name })),
            average: average(grades.map((g) => g.value)),
            subjects: rows,
        };
    }

    mine(user: JwtPayload) {
        if (user.role !== UserRole.STUDENT || !user.studentId)
            throw new ForbiddenException('Faqat o‘quvchi uchun');
        return this.studentGrades(user.studentId, user);
    }
}
