import { BadRequestException, Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { isGroupFinished } from '../common/student-access.service';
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
            select: { id: true, branchId: true, organizationId: true, isActive: true, endDate: true, name: true },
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
            if (isGroupFinished(group)) {
                throw new BadRequestException(
                    `«${group.name}» guruhining o‘qish muddati tugagan — yangi dars qo‘yib bo‘lmaydi. O‘quvchilarni «Qayta tayyorlash»ga o‘tkazing.`,
                );
            }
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
    async findByGroup(groupId: string, user: JwtPayload, branchId?: string, from?: string, to?: string) {
        const group = await this.resolveGroupBranch(groupId);
        if (!group)
            throw new NotFoundException('Guruh topilmadi');
        this.branchScope.assertBranchAccess(user, group.branchId);
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(group.organizationId, user, branchId);
        return this.prisma.schedule.findMany({
            where: {
                groupId,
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
            include: {
                group: { select: { id: true, name: true } },
                instructor: { select: { id: true, firstName: true, lastName: true } },
                vehicle: true,
                _count: { select: { attendances: true } },
            },
            orderBy: { startAt: 'asc' },
        });
    }
    async listForOrg(user: JwtPayload, opts: {
        groupId?: string;
        branchId?: string;
        from?: string;
        to?: string;
        lessonType?: string;
    }) {
        const organizationId = user.organizationId;
        if (!organizationId)
            throw new ForbiddenException('Tashkilot biriktirilmagan');
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, opts.branchId);
        return this.prisma.schedule.findMany({
            where: {
                ...(opts.groupId ? { groupId: opts.groupId } : {}),
                ...(opts.lessonType ? { lessonType: opts.lessonType as 'THEORY' | 'PRACTICAL' } : { lessonType: 'THEORY' }),
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
                ...(opts.from || opts.to
                    ? {
                        startAt: {
                            ...(opts.from ? { gte: new Date(opts.from) } : {}),
                            ...(opts.to ? { lte: new Date(opts.to) } : {}),
                        },
                    }
                    : {}),
                OR: [
                    { group: { organizationId } },
                    { branch: { organizationId } },
                ],
            },
            include: {
                group: { select: { id: true, name: true } },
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
        const nextGroupId = (dto as { groupId?: string | null }).groupId;
        if (nextGroupId && nextGroupId !== existing.groupId) {
            const group = await this.resolveGroupBranch(nextGroupId);
            if (group && isGroupFinished(group)) {
                throw new BadRequestException(
                    `«${group.name}» guruhining o‘qish muddati tugagan — darsni unga o‘tkazib bo‘lmaydi.`,
                );
            }
        }
        return this.prisma.schedule.update({ where: { id }, data: dto });
    }
    async remove(id: string, user: JwtPayload) {
        this.assertCanManage(user);
        await this.findOne(id, user);
        return this.prisma.schedule.delete({ where: { id } });
    }
}
