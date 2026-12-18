import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGroupDto, UpdateGroupDto } from './groups.dto';
import { MAX_GROUP_SIZE } from '@schoolhub/shared';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { StudentStatus, UserRole } from '@prisma/client';

@Injectable()
export class GroupsService {
    constructor(
        private prisma: PrismaService,
        private branchScope: BranchScopeService,
    ) { }
    /** Sinf maydonlari: o‘quv yili (yo‘q bo‘lsa joriysi), xona, nom ("5-A"). */
    private async resolveSchoolFields(
        organizationId: string,
        dto: { name?: string; gradeLevel?: number; letter?: string; academicYearId?: string; roomId?: string },
        existing?: { name: string; gradeLevel: number | null; letter: string | null },
    ) {
        const out: {
            name?: string;
            letter?: string | null;
            academicYearId?: string | null;
            roomId?: string | null;
            year?: { startDate: Date; endDate: Date } | null;
        } = {};
        if (dto.academicYearId !== undefined) {
            if (dto.academicYearId === '') {
                out.academicYearId = null;
                out.year = null;
            }
            else {
                const year = await this.prisma.academicYear.findFirst({
                    where: { id: dto.academicYearId, organizationId },
                    select: { id: true, startDate: true, endDate: true },
                });
                if (!year)
                    throw new BadRequestException('O‘quv yili topilmadi');
                out.academicYearId = year.id;
                out.year = year;
            }
        }
        else if (!existing) {
            const current = await this.prisma.academicYear.findFirst({
                where: { organizationId, isCurrent: true },
                select: { id: true, startDate: true, endDate: true },
            });
            out.academicYearId = current?.id ?? null;
            out.year = current ?? null;
        }
        if (dto.roomId !== undefined) {
            if (dto.roomId === '') {
                out.roomId = null;
            }
            else {
                const room = await this.prisma.room.findFirst({ where: { id: dto.roomId, organizationId }, select: { id: true } });
                if (!room)
                    throw new BadRequestException('Xona topilmadi');
                out.roomId = room.id;
            }
        }
        if (dto.letter !== undefined)
            out.letter = dto.letter.trim().toUpperCase() || null;
        const grade = dto.gradeLevel ?? existing?.gradeLevel ?? null;
        const letter = out.letter !== undefined ? out.letter : existing?.letter ?? null;
        const explicitName = dto.name?.trim();
        if (explicitName)
            out.name = explicitName;
        else if (grade && (dto.gradeLevel !== undefined || dto.letter !== undefined || !existing))
            out.name = letter ? `${grade}-${letter}` : `${grade}-sinf`;
        else if (!existing)
            throw new BadRequestException('Sinf nomi yoki sinf darajasi kerak');
        return out;
    }
    /** Bitta o‘quv yilida bir xil sinf (masalan ikkita faol "7-A") bo‘lmasin. */
    private async assertUniqueClass(organizationId: string, academicYearId: string | null | undefined, name: string, exceptId?: string) {
        if (!academicYearId)
            return;
        const dup = await this.prisma.group.findFirst({
            where: {
                organizationId,
                academicYearId,
                isActive: true,
                name: { equals: name, mode: 'insensitive' },
                ...(exceptId ? { id: { not: exceptId } } : {}),
            },
            select: { id: true },
        });
        if (dup)
            throw new BadRequestException(`«${name}» sinfi bu o‘quv yilida allaqachon bor`);
    }
    private async assertLeader(organizationId: string, leaderId?: string) {
        if (!leaderId)
            return;
        const leader = await this.prisma.user.findFirst({
            where: {
                id: leaderId,
                organizationId,
                role: UserRole.CLASS_TEACHER,
                isActive: true,
            },
            select: { id: true },
        });
        if (!leader)
            throw new BadRequestException('Faol sinf rahbari topilmadi');
    }
    private parseDate(value: string, label: string): Date {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
        if (m) {
            return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
        }
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) {
            throw new BadRequestException(`${label} noto‘g‘ri`);
        }
        return d;
    }
    private assertDateRange(start: Date, end: Date) {
        if (end.getTime() < start.getTime()) {
            throw new BadRequestException('Tugash sanasi boshlanishidan oldin bo‘lmasligi kerak');
        }
    }
    private async graduateGroupStudents(groupId: string, at = new Date()) {
        await this.prisma.student.updateMany({
            where: {
                groupId,
                status: { notIn: [StudentStatus.DROPPED, StudentStatus.GRADUATED] },
            },
            data: { status: StudentStatus.GRADUATED, graduatedAt: at },
        });
    }
    async create(organizationId: string, dto: CreateGroupDto) {
        const maxStudents = Math.min(dto.maxStudents || MAX_GROUP_SIZE, MAX_GROUP_SIZE);
        await this.assertLeader(organizationId, dto.leaderId);
        if (dto.branchId) {
            await this.branchScope.assertBranchInOrg(organizationId, dto.branchId);
        }
        const school = await this.resolveSchoolFields(organizationId, dto);
        await this.assertUniqueClass(organizationId, school.academicYearId, school.name!);
        const startDate = dto.startDate ? this.parseDate(dto.startDate, 'Boshlanish sanasi') : school.year?.startDate ?? null;
        const endDate = dto.endDate ? this.parseDate(dto.endDate, 'Tugash sanasi') : school.year?.endDate ?? null;
        if (startDate && endDate)
            this.assertDateRange(startDate, endDate);
        const { startDate: _s, endDate: _e, name: _n, letter: _l, academicYearId: _y, roomId: _r, leaderId: _ld, branchId: _b, ...groupData } = dto;
        const group = await this.prisma.group.create({
            data: {
                ...groupData,
                // Formadan "tanlanmagan" qiymat bo‘sh satr bo‘lib keladi — FK xatosi bermasin.
                leaderId: dto.leaderId || null,
                branchId: dto.branchId || null,
                name: school.name!,
                letter: school.letter ?? null,
                academicYearId: school.academicYearId ?? null,
                roomId: school.roomId ?? null,
                startDate,
                endDate,
                organizationId,
                maxStudents,
                monthlyFee: dto.monthlyFee ?? null,
                isActive: true,
                // Maktab sinfi darhol faol (yig‘ish / tasdiqlash bosqichi yo‘q).
                confirmedAt: new Date(),
                confirmedById: null,
            },
            include: {
                leader: { select: { id: true, firstName: true, lastName: true } },
                _count: { select: { students: true } },
            },
        });
        return group;
    }
    async findAll(organizationId: string, user: JwtPayload, branchId?: string, status?: string, fields?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        const normalized = (status ?? 'active').toLowerCase();
        /** forming = yig‘ilayotgan; active = tasdiqlangan faol; confirmed = katalog; open = yig‘ish+faol */
        let statusWhere: Record<string, unknown> = { confirmedAt: { not: null }, isActive: true };
        if (normalized === 'all') {
            statusWhere = {};
        }
        else if (normalized === 'forming' || normalized === 'pending' || normalized === 'intake') {
            statusWhere = { confirmedAt: null, isActive: true };
        }
        else if (normalized === 'confirmed' || normalized === 'catalog') {
            statusWhere = { confirmedAt: { not: null } };
        }
        else if (normalized === 'inactive' || normalized === 'completed') {
            statusWhere = { isActive: false };
        }
        else if (normalized === 'open' || normalized === 'enrollable') {
            statusWhere = { isActive: true };
        }
        else if (normalized === 'active') {
            statusWhere = { confirmedAt: { not: null }, isActive: true };
        }
        const where = {
            organizationId,
            ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            ...(user.role === UserRole.CLASS_TEACHER ? { leaderId: user.sub } : {}),
            ...statusWhere,
        };
        if ((fields ?? '').toLowerCase() === 'minimal') {
            return this.prisma.group.findMany({
                where,
                select: { id: true, name: true },
                orderBy: { createdAt: 'desc' },
            });
        }
        return this.prisma.group.findMany({
            where,
            include: {
                leader: { select: { id: true, firstName: true, lastName: true } },
                confirmedBy: { select: { id: true, firstName: true, lastName: true } },
                academicYear: { select: { id: true, name: true, isCurrent: true } },
                room: { select: { id: true, name: true } },
                _count: { select: { students: true, subjects: true } },
            },
            orderBy: [{ gradeLevel: { sort: 'asc', nulls: 'last' } }, { letter: 'asc' }, { createdAt: 'desc' }],
        });
    }

    async findOne(id: string, organizationId?: string, user?: JwtPayload) {
        const group = await this.prisma.group.findFirst({
            where: {
                id,
                ...(organizationId ? { organizationId } : {}),
                ...(user?.role === UserRole.CLASS_TEACHER ? { leaderId: user.sub } : {}),
            },
            include: {
                students: true,
                leader: { select: { id: true, firstName: true, lastName: true } },
                academicYear: { select: { id: true, name: true, isCurrent: true } },
                room: { select: { id: true, name: true } },
            },
        });
        if (!group)
            throw new NotFoundException('Sinf topilmadi');
        if (user)
            this.branchScope.assertBranchAccess(user, group.branchId);
        return group;
    }
    async update(organizationId: string, id: string, dto: UpdateGroupDto) {
        const existing = await this.findOne(id, organizationId);
        await this.assertLeader(organizationId, dto.leaderId);
        if (dto.maxStudents && dto.maxStudents > MAX_GROUP_SIZE) {
            throw new BadRequestException(`Maksimum sinf hajmi: ${MAX_GROUP_SIZE}`);
        }
        const school = await this.resolveSchoolFields(organizationId, dto, existing);
        if (school.name !== undefined || school.academicYearId !== undefined) {
            await this.assertUniqueClass(
                organizationId,
                school.academicYearId !== undefined ? school.academicYearId : existing.academicYearId,
                school.name ?? existing.name,
                id,
            );
        }
        const { startDate, endDate, name: _n, letter: _l, academicYearId: _y, roomId: _r, ...rest } = dto;
        const data: Record<string, unknown> = { ...rest };
        if (school.name !== undefined)
            data.name = school.name;
        if (school.letter !== undefined)
            data.letter = school.letter;
        if (school.academicYearId !== undefined)
            data.academicYearId = school.academicYearId;
        if (school.roomId !== undefined)
            data.roomId = school.roomId;
        if (dto.leaderId === '')
            data.leaderId = null;
        const nextStart = startDate ? this.parseDate(startDate, 'Boshlanish sanasi') : existing.startDate;
        const nextEnd = endDate ? this.parseDate(endDate, 'Tugash sanasi') : existing.endDate;
        if (startDate)
            data.startDate = nextStart;
        if (endDate)
            data.endDate = nextEnd;
        if (nextStart && nextEnd)
            this.assertDateRange(nextStart, nextEnd);
        const becomingInactive = dto.isActive === false && existing.isActive;
        const group = await this.prisma.group.update({
            where: { id },
            data: data as never,
            include: {
                leader: { select: { id: true, firstName: true, lastName: true } },
                _count: { select: { students: true } },
            },
        });
        if (becomingInactive) {
            await this.graduateGroupStudents(id);
        }
        return group;
    }
    async remove(organizationId: string, id: string) {
        const group = await this.findOne(id, organizationId);
        const now = new Date();
        await this.graduateGroupStudents(id, now);
        return this.prisma.group.update({
            where: { id },
            data: {
                isActive: false,
                endDate: group.endDate && group.endDate.getTime() < now.getTime()
                    ? group.endDate
                    : now,
            },
        });
    }

    async removeStudent(organizationId: string, groupId: string, studentId: string, user: JwtPayload) {
        const group = await this.findOne(groupId, organizationId, user);
        if (user.role === UserRole.CLASS_TEACHER && group.leaderId !== user.sub) {
            throw new ForbiddenException('Faqat o‘z sinfingizni boshqarishingiz mumkin');
        }
        if (!group.students.find((s) => s.id === studentId)) {
            throw new NotFoundException('O\'quvchi bu sinfda emas');
        }
        return this.prisma.student.update({
            where: { id: studentId },
            data: { groupId: null, status: 'SUSPENDED' },
        });
    }
    async leaderCandidates(organizationId: string, user: JwtPayload, branchId?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        return this.prisma.user.findMany({
            where: {
                organizationId,
                role: UserRole.CLASS_TEACHER,
                isActive: true,
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            },
            select: { id: true, firstName: true, lastName: true, branchId: true },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        });
    }

}
