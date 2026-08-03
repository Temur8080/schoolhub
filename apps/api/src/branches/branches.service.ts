import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBranchDto, UpdateBranchDto } from './branches.dto';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
@Injectable()
export class BranchesService {
    constructor(private prisma: PrismaService, private branchScope: BranchScopeService) { }
    async create(organizationId: string, dto: CreateBranchDto, user?: JwtPayload) {
        if (user?.organizationId && user.organizationId !== organizationId) {
            throw new ForbiddenException('Boshqa tashkilotga filial yaratib bo\'lmaydi');
        }
        return this.prisma.branch.create({
            data: { ...dto, organizationId },
        });
    }
    async findByOrg(organizationId: string, user?: JwtPayload, includeInactive = false) {
        const branchId = user
            ? await this.branchScope.resolveListBranchIdForOrg(organizationId, user)
            : undefined;
        const allowInactive = includeInactive && (!user || this.branchScope.isOrgWide(user));
        return this.prisma.branch.findMany({
            where: {
                organizationId,
                ...(allowInactive ? {} : { isActive: true }),
                ...(branchId ? { id: branchId } : {}),
            },
            include: {
                _count: { select: { students: true, groups: true, users: true } },
            },
            orderBy: { name: 'asc' },
        });
    }
    async findOne(id: string) {
        const branch = await this.prisma.branch.findUnique({
            where: { id },
            include: { _count: { select: { students: true, groups: true, vehicles: true, users: true } } },
        });
        if (!branch)
            throw new NotFoundException('Filial topilmadi');
        return branch;
    }
    async update(organizationId: string, id: string, dto: UpdateBranchDto, user?: JwtPayload) {
        if (user?.organizationId && user.organizationId !== organizationId) {
            throw new ForbiddenException('Boshqa tashkilot filialini o\'zgartirib bo\'lmaydi');
        }
        const branch = await this.findOne(id);
        if (branch.organizationId !== organizationId) {
            throw new ForbiddenException('Filial ushbu tashkilotga tegishli emas');
        }
        return this.prisma.branch.update({ where: { id }, data: dto });
    }
}
