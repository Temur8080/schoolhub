import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateScheduleDto, UpdateScheduleDto } from './schedules.dto';
import { BranchScopeService } from '../common/branch-scope.service';
import { canManageSchedule, Permission } from '@avtomaktab/shared';
import { JwtPayload } from '../common/current-user.decorator';
@Injectable()
export class SchedulesService {
    constructor(private prisma: PrismaService, private branchScope: BranchScopeService) { }
    private assertCanManage(user: JwtPayload) {
        if (!canManageSchedule((user.permissions ?? []) as Permission[])) {
            throw new ForbiddenException('Jadvalni faqat tashkilotchilar o‘zgartira oladi');
        }
    }
    private async resolveGroupBranch(groupId?: string | null) {
        if (!groupId)
            return null;
        const group = await this.prisma.group.findUnique({
            where: { id: groupId },
            select: { id: true, branchId: true, organizationId: true },
        });
        if (!group)
            throw new NotFoundException('Guruh topilmadi');
        return group;
    }
    async create(dto: CreateScheduleDto, user: JwtPayload) {
        this.assertCanManage(user);
        const group = await this.resolveGroupBranch(dto.groupId);
        if (group) {
            this.branchScope.assertBranchAccess(user, group.branchId);
        }
        const branchId = dto.branchId ?? group?.branchId ?? undefined;
        if (branchId) {
            this.branchScope.assertBranchAccess(user, branchId);
            const orgId = user.organizationId ?? group?.organizationId;
            if (orgId) {
                await this.branchScope.assertBranchInOrg(orgId, branchId);
            }
        }
        return this.prisma.schedule.create({
            data: { ...dto, branchId },
            include: {
                group: true,
                instructor: { select: { id: true, firstName: true, lastName: true } },
                vehicle: true,
            },
        });
    }
    async findByGroup(groupId: string, user: JwtPayload, branchId?: string) {
        const group = await this.resolveGroupBranch(groupId);
        if (!group)
            throw new NotFoundException('Guruh topilmadi');
        this.branchScope.assertBranchAccess(user, group.branchId);
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(group.organizationId, user, branchId);
        return this.prisma.schedule.findMany({
            where: {
                groupId,
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            },
            include: {
                instructor: { select: { id: true, firstName: true, lastName: true } },
                vehicle: true,
                _count: { select: { attendances: true } },
            },
            orderBy: { startAt: 'asc' },
        });
    }
    async findByInstructor(instructorId: string, user: JwtPayload, from?: string, to?: string) {
        const organizationId = user.organizationId;
        const scopedBranchId = organizationId
            ? await this.branchScope.resolveListBranchIdForOrg(organizationId, user)
            : this.branchScope.resolveListBranchId(user);
        return this.prisma.schedule.findMany({
            where: {
                instructorId,
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
                ...(from || to
                    ? {
                        startAt: {
                            ...(from ? { gte: new Date(from) } : {}),
                            ...(to ? { lte: new Date(to) } : {}),
                        },
                    }
                    : {}),
            },
            include: { group: true, vehicle: true },
            orderBy: { startAt: 'asc' },
        });
    }
    async findOne(id: string, user: JwtPayload) {
        const schedule = await this.prisma.schedule.findUnique({
            where: { id },
            include: {
                group: { include: { students: true } },
                instructor: true,
                vehicle: true,
                attendances: { include: { student: true } },
            },
        });
        if (!schedule)
            throw new NotFoundException('Jadval topilmadi');
        this.branchScope.assertBranchAccess(user, schedule.branchId ?? schedule.group?.branchId);
        return schedule;
    }
    async update(id: string, dto: UpdateScheduleDto, user: JwtPayload) {
        this.assertCanManage(user);
        const existing = await this.findOne(id, user);
        this.branchScope.assertBranchAccess(user, existing.branchId ?? existing.group?.branchId);
        return this.prisma.schedule.update({ where: { id }, data: dto });
    }
    async remove(id: string, user: JwtPayload) {
        this.assertCanManage(user);
        await this.findOne(id, user);
        return this.prisma.schedule.delete({ where: { id } });
    }
}
