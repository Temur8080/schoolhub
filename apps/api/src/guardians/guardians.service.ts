import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { GuardianRelation, Prisma, UserRole } from '@prisma/client';
import { normalizePhone } from '@schoolhub/shared';
import { randomInt } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { BranchScopeService } from '../common/branch-scope.service';
import { ResourceAccessService } from '../common/resource-access.service';
import { hashPassword, normalizeLogin } from '../common/password.util';
import { AttendanceService, todayKey } from '../attendance/attendance.service';
import { GradesService } from '../grades/grades.service';
import { TimetableService } from '../timetable/timetable.service';
import { StudentsService } from '../students/students.service';
import { AddGuardianDto, UpdateGuardianDto } from './guardians.dto';

const GUARDIAN_SELECT = {
    id: true,
    relation: true,
    isPrimary: true,
    createdAt: true,
    guardian: {
        select: { id: true, firstName: true, lastName: true, phone: true, login: true, appPasswordPlain: true, isActive: true, lastLoginAt: true },
    },
} satisfies Prisma.StudentGuardianSelect;

/** Parol: o‘qish oson, adashtiradigan belgilarsiz (0/O, 1/l). */
function generatePassword(): string {
    const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    let out = '';
    for (let i = 0; i < 8; i++) out += alphabet[randomInt(alphabet.length)];
    return out;
}

@Injectable()
export class GuardiansService {
    constructor(
        private prisma: PrismaService,
        private branchScope: BranchScopeService,
        private access: ResourceAccessService,
        private attendance: AttendanceService,
        private grades: GradesService,
        private timetable: TimetableService,
        private students: StudentsService,
    ) {}

    // ───────────── Xodim: o‘quvchining ota-onalari ─────────────

    private async assertManaged(organizationId: string, user: JwtPayload, studentId: string) {
        const student = await this.prisma.student.findFirst({
            where: { id: studentId, organizationId },
            select: { id: true, organizationId: true, branchId: true, group: { select: { leaderId: true } } },
        });
        if (!student)
            throw new NotFoundException('O‘quvchi topilmadi');
        if (user.organizationId && user.organizationId !== organizationId)
            throw new ForbiddenException('Boshqa tashkilot ma’lumotiga ruxsat yo‘q');
        if (user.role === UserRole.CLASS_TEACHER && student.group?.leaderId !== user.sub)
            throw new ForbiddenException('Faqat o‘z sinfingizdagi o‘quvchilarni boshqarishingiz mumkin');
        this.branchScope.assertBranchAccess(user, student.branchId);
        return student;
    }

    private present(row: Prisma.StudentGuardianGetPayload<{ select: typeof GUARDIAN_SELECT }>) {
        const { appPasswordPlain, ...guardian } = row.guardian;
        return {
            id: row.id,
            relation: row.relation,
            isPrimary: row.isPrimary,
            createdAt: row.createdAt,
            guardian,
            credentials: guardian.login && appPasswordPlain ? { login: guardian.login, password: appPasswordPlain } : null,
        };
    }

    async list(organizationId: string, user: JwtPayload, studentId: string) {
        await this.assertManaged(organizationId, user, studentId);
        const rows = await this.prisma.studentGuardian.findMany({
            where: { studentId },
            select: GUARDIAN_SELECT,
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        });
        return rows.map((r) => this.present(r));
    }

    private async nextParentLogin(phone: string) {
        const base = normalizeLogin(`ota-ona-${phone.slice(-7)}`);
        for (let i = 0; ; i++) {
            const candidate = i === 0 ? base : `${base}-${i + 1}`;
            const taken = await this.prisma.user.findUnique({ where: { login: candidate }, select: { id: true } });
            if (!taken)
                return candidate;
        }
    }

    async add(organizationId: string, user: JwtPayload, studentId: string, dto: AddGuardianDto) {
        const student = await this.assertManaged(organizationId, user, studentId);
        let phone: string;
        try {
            phone = normalizePhone(dto.phone);
        }
        catch {
            throw new BadRequestException('Telefon raqami noto‘g‘ri');
        }
        let parent = await this.prisma.user.findUnique({
            where: { phone },
            select: { id: true, role: true, organizationId: true, login: true, appPasswordPlain: true },
        });
        if (parent && (parent.role !== UserRole.PARENT || parent.organizationId !== organizationId))
            throw new ConflictException('Bu telefon raqami boshqa foydalanuvchiga tegishli');
        if (parent)
            await this.prisma.user.update({ where: { id: parent.id }, data: { isActive: true } });
        else {
            const login = await this.nextParentLogin(phone);
            const password = generatePassword();
            parent = await this.prisma.user.create({
                data: {
                    organizationId,
                    branchId: student.branchId,
                    phone,
                    login,
                    passwordHash: await hashPassword(password),
                    appPasswordPlain: password,
                    firstName: dto.firstName.trim(),
                    lastName: dto.lastName.trim(),
                    role: UserRole.PARENT,
                },
                select: { id: true, role: true, organizationId: true, login: true, appPasswordPlain: true },
            });
        }
        const exists = await this.prisma.studentGuardian.findUnique({
            where: { studentId_guardianId: { studentId, guardianId: parent.id } },
            select: { id: true },
        });
        if (exists)
            throw new ConflictException('Bu ota-ona allaqachon biriktirilgan');
        const hasPrimary = await this.prisma.studentGuardian.count({ where: { studentId, isPrimary: true } });
        const isPrimary = dto.isPrimary ?? hasPrimary === 0;
        const link = await this.prisma.$transaction(async (tx) => {
            if (isPrimary)
                await tx.studentGuardian.updateMany({ where: { studentId }, data: { isPrimary: false } });
            return tx.studentGuardian.create({
                data: {
                    organizationId,
                    studentId,
                    guardianId: parent.id,
                    relation: dto.relation ?? GuardianRelation.GUARDIAN,
                    isPrimary,
                },
                select: GUARDIAN_SELECT,
            });
        });
        return this.present(link);
    }

    private async findLink(studentId: string, linkId: string) {
        const link = await this.prisma.studentGuardian.findFirst({ where: { id: linkId, studentId }, select: { id: true, guardianId: true, isPrimary: true } });
        if (!link)
            throw new NotFoundException('Ota-ona topilmadi');
        return link;
    }

    async update(organizationId: string, user: JwtPayload, studentId: string, linkId: string, dto: UpdateGuardianDto) {
        await this.assertManaged(organizationId, user, studentId);
        await this.findLink(studentId, linkId);
        const row = await this.prisma.$transaction(async (tx) => {
            if (dto.isPrimary)
                await tx.studentGuardian.updateMany({ where: { studentId, id: { not: linkId } }, data: { isPrimary: false } });
            return tx.studentGuardian.update({
                where: { id: linkId },
                data: {
                    ...(dto.relation ? { relation: dto.relation } : {}),
                    ...(dto.isPrimary !== undefined ? { isPrimary: dto.isPrimary } : {}),
                },
                select: GUARDIAN_SELECT,
            });
        });
        return this.present(row);
    }

    async remove(organizationId: string, user: JwtPayload, studentId: string, linkId: string) {
        await this.assertManaged(organizationId, user, studentId);
        const link = await this.findLink(studentId, linkId);
        await this.prisma.$transaction(async (tx) => {
            await tx.studentGuardian.delete({ where: { id: linkId } });
            if (link.isPrimary) {
                const next = await tx.studentGuardian.findFirst({ where: { studentId }, orderBy: { createdAt: 'asc' }, select: { id: true } });
                if (next)
                    await tx.studentGuardian.update({ where: { id: next.id }, data: { isPrimary: true } });
            }
            // Boshqa farzandi qolmagan ota-ona hisobi o‘chiriladi (kirish yopiladi)
            const left = await tx.studentGuardian.count({ where: { guardianId: link.guardianId } });
            if (!left)
                await tx.user.update({ where: { id: link.guardianId }, data: { isActive: false } });
        });
        return { ok: true };
    }

    /** Parolni yangilash (ota-ona unutib qo‘ysa). */
    async resetPassword(organizationId: string, user: JwtPayload, studentId: string, linkId: string) {
        await this.assertManaged(organizationId, user, studentId);
        const link = await this.findLink(studentId, linkId);
        const password = generatePassword();
        const updated = await this.prisma.user.update({
            where: { id: link.guardianId },
            data: { passwordHash: await hashPassword(password), appPasswordPlain: password, isActive: true },
            select: { login: true },
        });
        return { login: updated.login, password };
    }

    // ───────────── Ota-ona kabineti (mobil) ─────────────

    async myChildren(user: JwtPayload) {
        const links = await this.prisma.studentGuardian.findMany({
            where: { guardianId: user.sub },
            orderBy: [{ student: { lastName: 'asc' } }, { student: { firstName: 'asc' } }],
            select: {
                relation: true,
                isPrimary: true,
                student: {
                    select: {
                        id: true, firstName: true, lastName: true, middleName: true, status: true, totalFee: true, paidAmount: true,
                        group: { select: { id: true, name: true } },
                    },
                },
            },
        });
        return links.map(({ student: s, relation, isPrimary }) => ({
            id: s.id,
            firstName: s.firstName,
            lastName: s.lastName,
            middleName: s.middleName,
            status: s.status,
            group: s.group,
            relation,
            isPrimary,
            debt: Math.max(0, Number(s.totalFee) - Number(s.paidAmount)),
        }));
    }

    async childAttendance(user: JwtPayload, studentId: string, q: { from?: string; to?: string }) {
        // Standart — so‘nggi 30 kun (o‘quvchi ilovasidagi kabi)
        const to = q.to ?? todayKey();
        const from = q.from ?? new Date(Date.parse(to) - 30 * 86_400_000).toISOString().slice(0, 10);
        const [history, year] = await Promise.all([
            this.attendance.studentHistory(studentId, user, { from, to }),
            this.attendance.studentStats(studentId, user),
        ]);
        return { mode: 'student' as const, ...history, year };
    }

    childGrades(user: JwtPayload, studentId: string) {
        return this.grades.studentGrades(studentId, user);
    }

    async childTimetable(user: JwtPayload, studentId: string) {
        const student = await this.access.assertStudentAccess(user, studentId);
        const info = await this.prisma.student.findUnique({ where: { id: studentId }, select: { groupId: true, group: { select: { name: true } } } });
        const week = await this.timetable.studentWeek(student.organizationId, studentId, info?.groupId ?? null);
        return { mode: 'class' as const, className: info?.group?.name ?? null, ...week };
    }

    async childFinance(user: JwtPayload, studentId: string) {
        await this.access.assertStudentAccess(user, studentId);
        return this.students.financeForStudent(studentId);
    }
}
