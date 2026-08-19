import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBranchDto, UpdateBranchDto } from './branches.dto';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
@Injectable()
export class BranchesService {
    constructor(private prisma: PrismaService, private branchScope: BranchScopeService) { }
    async create(organizationId: string, dto: CreateBranchDto, user?: JwtPayload) {
        if (user?.role !== 'SUPER_ADMIN') {
            throw new ForbiddenException('Filial qo‘shish faqat Super Admin uchun');
        }
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { id: true },
        });
        if (!org)
            throw new NotFoundException('Tashkilot topilmadi');
        const name = dto.name.trim();
        if (!name)
            throw new BadRequestException('Filial nomi majburiy');
        return this.prisma.branch.create({
            data: {
                name,
                address: dto.address?.trim() || undefined,
                phone: dto.phone?.trim() || undefined,
                organizationId,
            },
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
