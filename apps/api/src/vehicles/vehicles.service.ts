import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AddLicenseCategoryDto, CreateVehicleDto, UpdateVehicleDto } from './vehicles.dto';
import { UserRole, VehicleStatus } from '@prisma/client';
import { DEFAULT_LICENSE_CATEGORIES, normalizeLicenseCategory } from '@avtomaktab/shared';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';

function parseCategories(raw: unknown): string[] {
    if (!Array.isArray(raw))
        return [...DEFAULT_LICENSE_CATEGORIES];
    const list = raw
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => normalizeLicenseCategory(item));
    return [...new Set([...DEFAULT_LICENSE_CATEGORIES, ...list])];
}

@Injectable()
export class VehiclesService {
    constructor(private prisma: PrismaService, private branchScope: BranchScopeService) { }

    async getLicenseCategories(organizationId: string) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { licenseCategories: true },
        });
        if (!org)
            throw new NotFoundException('Tashkilot topilmadi');
        return {
            defaults: [...DEFAULT_LICENSE_CATEGORIES],
            categories: parseCategories(org.licenseCategories),
        };
    }

    async addLicenseCategory(organizationId: string, dto: AddLicenseCategoryDto) {
        const category = normalizeLicenseCategory(dto.category);
        if (!category)
            throw new BadRequestException('Kategoriya bo‘sh');
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { licenseCategories: true },
        });
        if (!org)
            throw new NotFoundException('Tashkilot topilmadi');
        const current = parseCategories(org.licenseCategories);
        if (current.includes(category)) {
            return { categories: current, added: false, category };
        }
        const next = [...current, category];
        await this.prisma.organization.update({
            where: { id: organizationId },
            data: { licenseCategories: next },
        });
        return { categories: next, added: true, category };
    }

    private async ensureCategorySaved(organizationId: string, category: string) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { licenseCategories: true },
        });
        if (!org)
            return;
        const current = parseCategories(org.licenseCategories);
        if (current.includes(category))
            return;
        await this.prisma.organization.update({
            where: { id: organizationId },
            data: { licenseCategories: [...current, category] },
        });
    }

    async create(organizationId: string, dto: CreateVehicleDto) {
        if (dto.assignedInstructorId) {
            const instructor = await this.prisma.user.findFirst({
                where: {
                    id: dto.assignedInstructorId,
                    organizationId,
                    role: UserRole.INSTRUCTOR,
                    isActive: true,
                },
            });
            if (!instructor)
                throw new NotFoundException('Instruktor topilmadi');
        }
        if (dto.defaultRouteId) {
            const route = await this.prisma.trainingRoute.findFirst({
                where: { id: dto.defaultRouteId, organizationId },
            });
            if (!route)
                throw new NotFoundException('Marshrut topilmadi');
        }
        const { assignedInstructorId, defaultRouteId, category, ...rest } = dto;
        const normalized = normalizeLicenseCategory(category);
        await this.ensureCategorySaved(organizationId, normalized);
        return this.prisma.vehicle.create({
            data: {
                ...rest,
                category: normalized,
                organizationId,
                assignedInstructorId: assignedInstructorId ?? null,
                defaultRouteId: defaultRouteId ?? null,
            },
            include: {
                assignedInstructor: { select: { id: true, firstName: true, lastName: true, phone: true } },
                defaultRoute: { select: { id: true, name: true } },
                gpsDevice: { select: { id: true, lastLat: true, lastLng: true, lastSeenAt: true } },
            },
        });
    }

    async findAll(organizationId: string, user: JwtPayload, branchId?: string) {
        const scopedBranchId = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        return this.prisma.vehicle.findMany({
            where: {
                organizationId,
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            },
            orderBy: { plateNumber: 'asc' },
        });
    }

    async findOne(id: string) {
        const vehicle = await this.prisma.vehicle.findUnique({
            where: { id },
            include: { schedules: { take: 10, orderBy: { startAt: 'desc' } } },
        });
        if (!vehicle)
            throw new NotFoundException('Avtomobil topilmadi');
        return vehicle;
    }

    async update(id: string, dto: UpdateVehicleDto) {
        const vehicle = await this.findOne(id);
        if (dto.assignedInstructorId) {
            const instructor = await this.prisma.user.findFirst({
                where: {
                    id: dto.assignedInstructorId,
                    organizationId: vehicle.organizationId,
                    role: UserRole.INSTRUCTOR,
                    isActive: true,
                },
            });
            if (!instructor)
                throw new NotFoundException('Instruktor topilmadi');
        }
        if (dto.defaultRouteId) {
            const route = await this.prisma.trainingRoute.findFirst({
                where: { id: dto.defaultRouteId, organizationId: vehicle.organizationId },
            });
            if (!route)
                throw new NotFoundException('Marshrut topilmadi');
        }
        const data: UpdateVehicleDto = { ...dto };
        if (dto.category) {
            data.category = normalizeLicenseCategory(dto.category);
            await this.ensureCategorySaved(vehicle.organizationId, data.category);
        }
        return this.prisma.vehicle.update({ where: { id }, data });
    }

    async remove(id: string) {
        await this.findOne(id);
        return this.prisma.vehicle.update({
            where: { id },
            data: {
                status: VehicleStatus.INACTIVE,
                assignedInstructorId: null,
                defaultRouteId: null,
            },
        });
    }
}
