import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { IntegrationService } from '../integration/integration.service';
import { CreateGroupDto, UpdateGroupDto } from './groups.dto';
import { MAX_GROUP_SIZE } from '@avtomaktab/shared';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { UserRole } from '@prisma/client';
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
    async create(organizationId: string, dto: CreateGroupDto) {
        const maxStudents = Math.min(dto.maxStudents || MAX_GROUP_SIZE, MAX_GROUP_SIZE);
        await this.assertLeader(organizationId, dto.leaderId);
        if (dto.branchId) {
            await this.branchScope.assertBranchInOrg(organizationId, dto.branchId);
        }
        const { instructorIds, ...groupData } = dto;
        const group = await this.prisma.group.create({
            data: {
                ...groupData,
                organizationId,
                maxStudents,
                instructors: instructorIds?.length
                    ? {
                        create: instructorIds.map((instructorId) => ({ instructorId })),
                    }
                    : undefined,
            },
            include: {
                theoryTeacher: true,
                leader: { select: { id: true, firstName: true, lastName: true } },
                instructors: { include: { instructor: true } },
                _count: { select: { students: true } },
            },
        });
        await this.integration.syncGroupCreated(organizationId, group);
        return group;
    }
    async findAll(organizationId: string, user: JwtPayload, branchId?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        return this.prisma.group.findMany({
            where: {
                organizationId,
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
                ...(user.role === UserRole.GROUP_LEADER ? { leaderId: user.sub } : {}),
                isActive: true,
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
        await this.findOne(id, organizationId);
        await this.assertLeader(organizationId, dto.leaderId);
        if (dto.maxStudents && dto.maxStudents > MAX_GROUP_SIZE) {
            throw new BadRequestException(`Maksimum guruh hajmi: ${MAX_GROUP_SIZE}`);
        }
        const { instructorIds, ...rest } = dto;
        const group = await this.prisma.group.update({
            where: { id },
            data: rest,
            include: { _count: { select: { students: true } } },
        });
        if (instructorIds) {
            await this.prisma.groupInstructor.deleteMany({ where: { groupId: id } });
            await this.prisma.groupInstructor.createMany({
                data: instructorIds.map((instructorId) => ({ groupId: id, instructorId })),
            });
        }
        return group;
    }
    async remove(organizationId: string, id: string) {
        const group = await this.findOne(id, organizationId);
        if (group.students.length > 0) {
            throw new BadRequestException('Guruhda o\'quvchilar bor — avval ularni chiqaring');
        }
        return this.prisma.group.update({
            where: { id },
            data: { isActive: false },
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
}
