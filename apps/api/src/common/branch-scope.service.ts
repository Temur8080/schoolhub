import { ForbiddenException, Injectable, BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { isPlatformRole } from '@avtomaktab/shared';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from './current-user.decorator';
@Injectable()
export class BranchScopeService {
    constructor(private prisma: PrismaService) { }
    private branchCountCache = new Map<string, {
        count: number;
        at: number;
    }>();
    isOrgWide(user: JwtPayload) {
        return isPlatformRole(user.role) || user.role === UserRole.DIRECTOR;
    }
    resolveListBranchId(user: JwtPayload, requestedBranchId?: string | null): string | undefined {
        if (this.isOrgWide(user)) {
            return requestedBranchId?.trim() || undefined;
        }
        if (user.role === UserRole.INSTRUCTOR) {
            if (requestedBranchId && user.branchId && requestedBranchId !== user.branchId) {
                throw new ForbiddenException('Boshqa filial ma\'lumotlariga ruxsat yo\'q');
            }
            return user.branchId ?? undefined;
        }
        if (!user.branchId) {
            return undefined;
        }
        if (requestedBranchId && requestedBranchId !== user.branchId) {
            throw new ForbiddenException('Boshqa filial ma\'lumotlariga ruxsat yo\'q');
        }
        return user.branchId;
    }
    async getActiveBranchCount(organizationId: string) {
        const hit = this.branchCountCache.get(organizationId);
        if (hit && Date.now() - hit.at < 60_000)
            return hit.count;
        const count = await this.prisma.branch.count({
            where: { organizationId, isActive: true },
        });
        this.branchCountCache.set(organizationId, { count, at: Date.now() });
        return count;
    }
    async resolveListBranchIdForOrg(organizationId: string, user: JwtPayload, requestedBranchId?: string | null) {
        const id = this.resolveListBranchId(user, requestedBranchId);
        if (!id)
            return undefined;
        const count = await this.getActiveBranchCount(organizationId);
        if (count <= 1)
            return undefined;
        return id;
    }
    listBranchWhere(scopedBranchId?: string | null): {
        branchId: string;
    } | {
        OR: Array<{
            branchId: string | null;
        }>;
    } | Record<string, never> {
        if (!scopedBranchId)
            return {};
        return { OR: [{ branchId: scopedBranchId }, { branchId: null }] };
    }
    assertBranchAccess(user: JwtPayload, resourceBranchId: string | null | undefined) {
        if (this.isOrgWide(user))
            return;
        if (!user.branchId)
            return;
        if (resourceBranchId && resourceBranchId !== user.branchId) {
            throw new ForbiddenException('Boshqa filial ma\'lumotiga ruxsat yo\'q');
        }
        if (!resourceBranchId) {
            throw new ForbiddenException('Bu yozuv filialga biriktirilmagan');
        }
    }
    async assertBranchInOrg(organizationId: string, branchId: string) {
        const branch = await this.prisma.branch.findFirst({
            where: { id: branchId, organizationId, isActive: true },
        });
        if (!branch) {
            throw new BadRequestException('Filial topilmadi yoki ushbu tashkilotga tegishli emas');
        }
        return branch;
    }
}
