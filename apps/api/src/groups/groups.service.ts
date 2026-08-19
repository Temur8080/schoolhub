import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { IntegrationService } from '../integration/integration.service';
import { CreateGroupDto, UpdateGroupDto } from './groups.dto';
import { MAX_GROUP_SIZE } from '@avtomaktab/shared';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { StudentStatus, UserRole } from '@prisma/client';
@Injectable()
export class GroupsService {
    constructor(private prisma: PrismaService, private integration: IntegrationService, private branchScope: BranchScopeService) { }
    private async assertLeader(organizationId: string, leaderId?: string) {
        if (!leaderId)
            return;
        const leader = await this.prisma.user.findFirst({
            where: {
                id: leaderId,
                organizationId,
                role: UserRole.GROUP_LEADER,
                isActive: true,
            },
            select: { id: true },
        });
        if (!leader)
            throw new BadRequestException('Faol guruh rahbari topilmadi');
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
        await this.assertTheoryTeacher(organizationId, dto.theoryTeacherId);
        await this.assertInstructors(organizationId, dto.instructorIds);
        if (dto.branchId) {
            await this.branchScope.assertBranchInOrg(organizationId, dto.branchId);
        }
        const startDate = this.parseDate(dto.startDate, 'Boshlanish sanasi');
        const endDate = this.parseDate(dto.endDate, 'Tugash sanasi');
        this.assertDateRange(startDate, endDate);
        const { instructorIds, startDate: _s, endDate: _e, ...groupData } = dto;
        const group = await this.prisma.group.create({
            data: {
                ...groupData,
                startDate,
                endDate,
                organizationId,
                maxStudents,
                instructors: instructorIds?.length
                    ? {
                        create: instructorIds.map((instructorId) => ({ instructorId })),
                    }
                    : undefined,
            },
            include: {
                theoryTeacher: { select: { id: true, firstName: true, lastName: true } },
                leader: { select: { id: true, firstName: true, lastName: true } },
                instructors: { include: { instructor: { select: { id: true, firstName: true, lastName: true } } } },
                _count: { select: { students: true } },
            },
        });
        await this.integration.syncGroupCreated(organizationId, group);
        return group;
    }
    async findAll(organizationId: string, user: JwtPayload, branchId?: string, status?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        const normalized = (status ?? 'active').toLowerCase();
        const activeWhere =
            normalized === 'all'
                ? {}
                : normalized === 'inactive' || normalized === 'completed'
                    ? { isActive: false }
                    : { isActive: true };
        return this.prisma.group.findMany({
            where: {
                organizationId,
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
                ...(user.role === UserRole.GROUP_LEADER ? { leaderId: user.sub } : {}),
                ...activeWhere,
            },
            include: {
                theoryTeacher: { select: { id: true, firstName: true, lastName: true } },
                leader: { select: { id: true, firstName: true, lastName: true } },
                instructors: { include: { instructor: { select: { id: true, firstName: true, lastName: true } } } },
                _count: { select: { students: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
    }
    async findOne(id: string, organizationId?: string, user?: JwtPayload) {
        const group = await this.prisma.group.findFirst({
            where: {
                id,
                ...(organizationId ? { organizationId } : {}),
                ...(user?.role === UserRole.GROUP_LEADER ? { leaderId: user.sub } : {}),
            },
            include: {
                students: true,
                theoryTeacher: true,
                leader: { select: { id: true, firstName: true, lastName: true } },
                instructors: { include: { instructor: true } },
                schedules: { orderBy: { startAt: 'asc' }, take: 20 },
                course: true,
            },
        });
        if (!group)
            throw new NotFoundException('Guruh topilmadi');
        if (user)
            this.branchScope.assertBranchAccess(user, group.branchId);
        return group;
    }
    async update(organizationId: string, id: string, dto: UpdateGroupDto) {
        const existing = await this.findOne(id, organizationId);
        await this.assertLeader(organizationId, dto.leaderId);
        await this.assertTheoryTeacher(organizationId, dto.theoryTeacherId);
        await this.assertInstructors(organizationId, dto.instructorIds);
        if (dto.maxStudents && dto.maxStudents > MAX_GROUP_SIZE) {
            throw new BadRequestException(`Maksimum guruh hajmi: ${MAX_GROUP_SIZE}`);
        }
        const { instructorIds, startDate, endDate, ...rest } = dto;
        const data: Record<string, unknown> = { ...rest };
        if (dto.leaderId === '')
            data.leaderId = null;
        if (dto.theoryTeacherId === '')
            data.theoryTeacherId = null;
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
                theoryTeacher: { select: { id: true, firstName: true, lastName: true } },
                leader: { select: { id: true, firstName: true, lastName: true } },
                instructors: { include: { instructor: { select: { id: true, firstName: true, lastName: true } } } },
                _count: { select: { students: true } },
            },
        });
        if (instructorIds) {
            await this.prisma.groupInstructor.deleteMany({ where: { groupId: id } });
            if (instructorIds.length) {
                await this.prisma.groupInstructor.createMany({
                    data: instructorIds.map((instructorId) => ({ groupId: id, instructorId })),
                });
            }
        }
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
        if (user.role === UserRole.GROUP_LEADER && group.leaderId !== user.sub) {
            throw new ForbiddenException('Faqat o‘z guruhingizni boshqarishingiz mumkin');
        }
        if (!group.students.find((s) => s.id === studentId)) {
            throw new NotFoundException('O\'quvchi bu guruhda emas');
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
                role: UserRole.GROUP_LEADER,
                isActive: true,
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            },
            select: { id: true, firstName: true, lastName: true, branchId: true },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        });
    }
    async teacherCandidates(organizationId: string, user: JwtPayload, branchId?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        return this.prisma.user.findMany({
            where: {
                organizationId,
                role: { in: [UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR] },
                isActive: true,
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            },
            select: { id: true, firstName: true, lastName: true, role: true, branchId: true },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        });
    }
    private async assertTheoryTeacher(organizationId: string, theoryTeacherId?: string | null) {
        if (!theoryTeacherId)
            return;
        const teacher = await this.prisma.user.findFirst({
            where: {
                id: theoryTeacherId,
                organizationId,
                role: { in: [UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR] },
                isActive: true,
            },
            select: { id: true },
        });
        if (!teacher)
            throw new BadRequestException('Faol o‘qituvchi topilmadi');
    }
    private async assertInstructors(organizationId: string, instructorIds?: string[]) {
        if (!instructorIds?.length)
            return;
        const found = await this.prisma.user.findMany({
            where: {
                id: { in: instructorIds },
                organizationId,
                role: UserRole.INSTRUCTOR,
                isActive: true,
            },
            select: { id: true },
        });
        if (found.length !== instructorIds.length)
            throw new BadRequestException('Ba’zi instruktorlar topilmadi yoki faol emas');
    }
}
