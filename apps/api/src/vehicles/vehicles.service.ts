import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AddLicenseCategoryDto, CreateVehicleDto, CreateVehicleServiceRecordDto, SetLicenseCategoryPriceDto, UpdateVehicleDto, UpdateVehicleFuelRefillDto } from './vehicles.dto';
import { AppNotificationType, UserRole, VehicleStatus, Prisma } from '@prisma/client';
import { DEFAULT_LICENSE_CATEGORIES, normalizeLicenseCategory } from '@avtomaktab/shared';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { FuelPrepaidService } from '../fuel-prepaid/fuel-prepaid.service';

function parseCategories(raw: unknown): string[] {
    if (!Array.isArray(raw))
        return [...DEFAULT_LICENSE_CATEGORIES];
    const list = raw
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => normalizeLicenseCategory(item))
        .filter(Boolean);
    const unique = [...new Set(list)];
    // Admin saqlagan ro‘yxat asosiy manba — bo‘sh bo‘lsa standart toifalar.
    return unique.length > 0 ? unique : [...DEFAULT_LICENSE_CATEGORIES];
}

function parseCategoryPrices(raw: unknown): Record<string, number> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        const cat = normalizeLicenseCategory(key);
        const n = typeof value === 'number' ? value : Number(value);
        if (!cat || !Number.isFinite(n) || n < 0)
            continue;
        out[cat] = Math.round(n);
    }
    return out;
}

@Injectable()
export class VehiclesService {
    constructor(
        private prisma: PrismaService,
        private branchScope: BranchScopeService,
        private notifications: InAppNotificationsService,
        private fuelPrepaid: FuelPrepaidService,
    ) { }

    async getLicenseCategories(organizationId: string) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { licenseCategories: true, licenseCategoryPrices: true },
        });
        if (!org)
            throw new NotFoundException('Tashkilot topilmadi');
        return {
            defaults: [...DEFAULT_LICENSE_CATEGORIES],
            categories: parseCategories(org.licenseCategories),
            prices: parseCategoryPrices(org.licenseCategoryPrices),
        };
    }

    async setLicenseCategoryPrice(organizationId: string, dto: SetLicenseCategoryPriceDto) {
        const category = normalizeLicenseCategory(dto.category);
        if (!category)
            throw new BadRequestException('Kategoriya bo‘sh');
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { licenseCategories: true, licenseCategoryPrices: true },
        });
        if (!org)
            throw new NotFoundException('Tashkilot topilmadi');
        const categories = parseCategories(org.licenseCategories);
        if (!categories.includes(category)) {
            throw new BadRequestException('Avval toifani qo‘shing');
        }
        const prices = parseCategoryPrices(org.licenseCategoryPrices);
        const price = dto.price == null || Number(dto.price) <= 0 ? null : Math.round(Number(dto.price));
        if (price == null) {
            delete prices[category];
        }
        else {
            prices[category] = price;
        }
        await this.prisma.organization.update({
            where: { id: organizationId },
            data: { licenseCategoryPrices: prices },
        });
        return { categories, prices, category, price };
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

    async removeLicenseCategory(organizationId: string, raw: string) {
        const category = normalizeLicenseCategory(raw);
        if (!category)
            throw new BadRequestException('Kategoriya bo‘sh');
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { licenseCategories: true },
        });
        if (!org)
            throw new NotFoundException('Tashkilot topilmadi');
        const current = parseCategories(org.licenseCategories);
        if (!current.includes(category)) {
            return { categories: current, removed: false, category };
        }
        if (current.length <= 1) {
            throw new BadRequestException('Kamida bitta toifa qolishi kerak');
        }
        const next = current.filter((c) => c !== category);
        const orgFull = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { licenseCategoryPrices: true },
        });
        const prices = parseCategoryPrices(orgFull?.licenseCategoryPrices);
        delete prices[category];
        await this.prisma.organization.update({
            where: { id: organizationId },
            data: { licenseCategories: next, licenseCategoryPrices: prices },
        });
        return { categories: next, removed: true, category, prices };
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
                status: { not: VehicleStatus.INACTIVE },
                ...(scopedBranchId ? this.branchScope.listBranchWhere(scopedBranchId) : {}),
            },
            orderBy: { plateNumber: 'asc' },
            include: {
                assignedInstructor: { select: { id: true, firstName: true, lastName: true } },
            },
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
        const updated = await this.prisma.vehicle.update({ where: { id }, data });
        if (dto.mileage != null && vehicle.mileage != null && dto.mileage > vehicle.mileage) {
            const deltaM = Math.round((dto.mileage - vehicle.mileage) * 1000);
            if (deltaM > 0)
                await this.accumulateFuelRefillDrivenM(id, deltaM);
        }
        else if (dto.mileage != null) {
            await this.checkAndNotifyFuelRefill(id);
        }
        return updated;
    }

    fuelRefillStatus(vehicle: {
        mileage?: number | null;
        fuelRefillIntervalKm?: number | null;
        fuelRefillBaselineKm?: number | null;
        fuelRefillDrivenM?: number | null;
        fuelRefillNotifiedAt?: Date | null;
        assignedInstructorId?: string | null;
    }) {
        const intervalKm = vehicle.fuelRefillIntervalKm ?? null;
        const drivenKm = Math.round(((vehicle.fuelRefillDrivenM ?? 0) / 1000) * 10) / 10;
        const baseline = vehicle.fuelRefillBaselineKm ?? null;
        const mileage = vehicle.mileage ?? null;
        const odometerDelta =
            baseline != null && mileage != null ? Math.max(0, mileage - baseline) : 0;
        const progressKm = Math.max(drivenKm, odometerDelta);
        const remainingKm =
            intervalKm != null ? Math.max(0, Math.round((intervalKm - progressKm) * 10) / 10) : null;
        return {
            enabled: intervalKm != null && intervalKm > 0,
            intervalKm,
            baselineKm: baseline,
            drivenKm: progressKm,
            remainingKm,
            due: intervalKm != null && intervalKm > 0 && progressKm >= intervalKm,
            notifiedAt: vehicle.fuelRefillNotifiedAt?.toISOString?.() ?? vehicle.fuelRefillNotifiedAt ?? null,
            hasInstructor: Boolean(vehicle.assignedInstructorId),
        };
    }

    async updateFuelRefillSettings(
        organizationId: string,
        vehicleId: string,
        dto: UpdateVehicleFuelRefillDto,
    ) {
        const vehicle = await this.prisma.vehicle.findFirst({
            where: { id: vehicleId, organizationId },
            select: {
                id: true,
                mileage: true,
                plateNumber: true,
                assignedInstructorId: true,
                fuelRefillIntervalKm: true,
                fuelRefillBaselineKm: true,
                fuelRefillDrivenM: true,
                fuelRefillNotifiedAt: true,
            },
        });
        if (!vehicle)
            throw new NotFoundException('Avtomobil topilmadi');

        const raw = dto.intervalKm;
        const intervalKm = raw == null || raw === 0 ? null : raw;
        if (intervalKm != null && intervalKm < 1)
            throw new BadRequestException('Interval kamida 1 km bo‘lishi kerak');

        const updated = await this.prisma.vehicle.update({
            where: { id: vehicleId },
            data: {
                fuelRefillIntervalKm: intervalKm,
                fuelRefillBaselineKm: intervalKm != null ? (vehicle.mileage ?? 0) : null,
                fuelRefillDrivenM: 0,
                fuelRefillNotifiedAt: null,
            },
            select: {
                id: true,
                plateNumber: true,
                mileage: true,
                fuelLevel: true,
                status: true,
                assignedInstructorId: true,
                fuelRefillIntervalKm: true,
                fuelRefillBaselineKm: true,
                fuelRefillDrivenM: true,
                fuelRefillNotifiedAt: true,
                assignedInstructor: { select: { id: true, firstName: true, lastName: true } },
            },
        });
        return {
            ...updated,
            fuelRefill: this.fuelRefillStatus(updated),
        };
    }

    async resetFuelRefillCycle(vehicleId: string, odometerKm?: number | null) {
        const vehicle = await this.prisma.vehicle.findUnique({
            where: { id: vehicleId },
            select: { id: true, mileage: true, fuelRefillIntervalKm: true },
        });
        if (!vehicle || !vehicle.fuelRefillIntervalKm)
            return;
        const baseline = odometerKm ?? vehicle.mileage ?? 0;
        await this.prisma.vehicle.update({
            where: { id: vehicleId },
            data: {
                fuelRefillBaselineKm: baseline,
                fuelRefillDrivenM: 0,
                fuelRefillNotifiedAt: null,
                ...(odometerKm != null ? { mileage: odometerKm } : {}),
            },
        });
    }

    async accumulateFuelRefillDrivenM(vehicleId: string, meters: number) {
        if (!Number.isFinite(meters) || meters < 3)
            return;
        const capped = Math.min(Math.round(meters), 2000);
        const vehicle = await this.prisma.vehicle.findUnique({
            where: { id: vehicleId },
            select: { fuelRefillIntervalKm: true },
        });
        if (!vehicle?.fuelRefillIntervalKm)
            return;
        await this.prisma.vehicle.update({
            where: { id: vehicleId },
            data: { fuelRefillDrivenM: { increment: capped } },
        });
        await this.checkAndNotifyFuelRefill(vehicleId);
    }

    async checkAndNotifyFuelRefill(vehicleId: string) {
        const vehicle = await this.prisma.vehicle.findUnique({
            where: { id: vehicleId },
            select: {
                id: true,
                organizationId: true,
                plateNumber: true,
                brand: true,
                model: true,
                mileage: true,
                assignedInstructorId: true,
                fuelRefillIntervalKm: true,
                fuelRefillBaselineKm: true,
                fuelRefillDrivenM: true,
                fuelRefillNotifiedAt: true,
            },
        });
        if (!vehicle?.fuelRefillIntervalKm)
            return { notified: false };
        const status = this.fuelRefillStatus(vehicle);
        if (!status.due || vehicle.fuelRefillNotifiedAt)
            return { notified: false, status };

        const instructorId = vehicle.assignedInstructorId;
        const mechanics = await this.prisma.user.findMany({
            where: {
                organizationId: vehicle.organizationId,
                role: UserRole.MECHANIC,
                isActive: true,
            },
            select: { id: true },
        });
        const userIds = [...new Set([
            ...(instructorId ? [instructorId] : []),
            ...mechanics.map((m) => m.id),
        ])];
        if (!userIds.length)
            return { notified: false, status, reason: 'no_targets' };

        const label = [vehicle.plateNumber, vehicle.brand, vehicle.model].filter(Boolean).join(' ');
        await this.notifications.notifyUsers({
            organizationId: vehicle.organizationId,
            userIds,
            type: AppNotificationType.SYSTEM,
            title: 'Yoqilg‘i quyish kerak',
            body: `${label}: ${status.drivenKm} km yurildi (limit ${status.intervalKm} km). Yoqilg‘i shahobchasiga boring.`,
            payload: {
                href: '/avtopark?tab=servis',
                vehicleId: vehicle.id,
                kind: 'FUEL_REFILL_DUE',
                drivenKm: status.drivenKm,
                intervalKm: status.intervalKm,
            },
        });
        await this.prisma.vehicle.update({
            where: { id: vehicleId },
            data: { fuelRefillNotifiedAt: new Date() },
        });
        return { notified: true, status };
    }

    async remove(id: string) {
        const vehicle = await this.findOne(id);
        await this.prisma.$transaction(async (tx) => {
            await tx.schedule.updateMany({
                where: { vehicleId: id },
                data: { vehicleId: null },
            });
            await tx.lessonBooking.updateMany({
                where: { vehicleId: id },
                data: { vehicleId: null },
            });
            // GpsDevice / VehicleEvent / VehicleServiceRecord — onDelete: Cascade
            await tx.vehicle.delete({ where: { id } });
        });
        return { deleted: true, id: vehicle.id, plateNumber: vehicle.plateNumber };
    }

    async listServiceRecords(
        organizationId: string,
        opts: { vehicleId?: string; kind?: string; limit?: number } = {},
    ) {
        const take = Math.min(Math.max(opts.limit ?? 100, 1), 500);
        const records = await this.prisma.vehicleServiceRecord.findMany({
            where: {
                organizationId,
                ...(opts.vehicleId ? { vehicleId: opts.vehicleId } : {}),
                ...(opts.kind ? { kind: opts.kind as any } : {}),
            },
            orderBy: { performedAt: 'desc' },
            take,
            include: {
                vehicle: {
                    select: {
                        id: true,
                        plateNumber: true,
                        brand: true,
                        model: true,
                        mileage: true,
                        fuelLevel: true,
                        status: true,
                    },
                },
                createdBy: { select: { id: true, firstName: true, lastName: true } },
            },
        });
        const costAgg = await this.prisma.vehicleServiceRecord.aggregate({
            where: {
                organizationId,
                ...(opts.vehicleId ? { vehicleId: opts.vehicleId } : {}),
                ...(opts.kind ? { kind: opts.kind as any } : {}),
            },
            _sum: { cost: true },
            _count: true,
        });
        return {
            records,
            summary: {
                count: costAgg._count,
                totalCost: costAgg._sum.cost ? Number(costAgg._sum.cost) : 0,
            },
        };
    }

    async createServiceRecord(
        organizationId: string,
        vehicleId: string,
        dto: CreateVehicleServiceRecordDto,
        createdById?: string,
    ) {
        const vehicle = await this.prisma.vehicle.findFirst({
            where: { id: vehicleId, organizationId },
        });
        if (!vehicle)
            throw new NotFoundException('Avtomobil topilmadi');

        const title = dto.title.trim();
        if (!title)
            throw new BadRequestException('Sarlavha bo‘sh');

        const performedAt = dto.performedAt ? new Date(dto.performedAt) : new Date();
        if (Number.isNaN(performedAt.getTime()))
            throw new BadRequestException('Sana noto‘g‘ri');

        const usePrepaid = Boolean(dto.usePrepaid);
        if (usePrepaid && dto.kind !== 'FUEL') {
            throw new BadRequestException('Metan taqsimoti faqat Yoqilg‘i yozuvi uchun');
        }

        const vehiclePatch: Prisma.VehicleUpdateInput = {};
        if (dto.odometerKm != null)
            vehiclePatch.mileage = dto.odometerKm;
        if (dto.fuelLevel != null)
            vehiclePatch.fuelLevel = dto.fuelLevel;

        const prevMileage = vehicle.mileage ?? 0;
        let emptiedBranchId: string | null | undefined;
        const record = await this.prisma.$transaction(async (tx) => {
            if (Object.keys(vehiclePatch).length > 0) {
                await tx.vehicle.update({ where: { id: vehicleId }, data: vehiclePatch });
            }

            let cost: number | null = dto.cost != null ? dto.cost : null;
            let liters: number | null = dto.liters != null ? dto.liters : null;
            let fuelPrepaidLotId: string | null = null;
            let prepaidAllocations: Prisma.InputJsonValue | undefined;

            if (usePrepaid) {
                const deducted = await this.fuelPrepaid.deductFifo({
                    organizationId,
                    branchId: vehicle.branchId,
                    volumeM3: dto.liters ?? 0,
                    tx,
                });
                cost = deducted.totalCost;
                liters = dto.liters ?? 0;
                fuelPrepaidLotId = deducted.primaryLotId;
                prepaidAllocations = deducted.allocations as unknown as Prisma.InputJsonValue;
                emptiedBranchId = vehicle.branchId;
            }

            return tx.vehicleServiceRecord.create({
                data: {
                    organizationId,
                    vehicleId,
                    kind: dto.kind,
                    title,
                    description: dto.description?.trim() || null,
                    cost,
                    liters,
                    odometerKm: dto.odometerKm ?? null,
                    fuelLevel: dto.fuelLevel ?? null,
                    fuelPrepaidLotId,
                    prepaidAllocations,
                    performedAt,
                    createdById: createdById ?? null,
                },
                include: {
                    vehicle: {
                        select: {
                            id: true,
                            plateNumber: true,
                            brand: true,
                            model: true,
                            mileage: true,
                            fuelLevel: true,
                            status: true,
                            fuelRefillIntervalKm: true,
                            fuelRefillBaselineKm: true,
                            fuelRefillDrivenM: true,
                            fuelRefillNotifiedAt: true,
                            assignedInstructorId: true,
                            branchId: true,
                        },
                    },
                    createdBy: { select: { id: true, firstName: true, lastName: true } },
                    fuelPrepaidLot: {
                        select: { id: true, purchasedM3: true, usedM3: true },
                    },
                },
            });
        });

        if (usePrepaid) {
            await this.fuelPrepaid.notifyIfEmpty(organizationId, emptiedBranchId);
        }

        if (dto.kind === 'FUEL') {
            await this.resetFuelRefillCycle(vehicleId, dto.odometerKm ?? record.vehicle.mileage);
        }
        else if (dto.odometerKm != null && dto.odometerKm > prevMileage) {
            await this.accumulateFuelRefillDrivenM(vehicleId, (dto.odometerKm - prevMileage) * 1000);
        }
        else {
            await this.checkAndNotifyFuelRefill(vehicleId);
        }

        return {
            ...record,
            vehicle: record.vehicle
                ? { ...record.vehicle, fuelRefill: this.fuelRefillStatus(record.vehicle) }
                : record.vehicle,
        };
    }

    async deleteServiceRecord(organizationId: string, recordId: string) {
        const record = await this.prisma.vehicleServiceRecord.findFirst({
            where: { id: recordId, organizationId },
            include: { vehicle: { select: { branchId: true } } },
        });
        if (!record)
            throw new NotFoundException('Yozuv topilmadi');

        await this.prisma.$transaction(async (tx) => {
            if (record.fuelPrepaidLotId) {
                const allocations = this.fuelPrepaid.parseAllocations(record.prepaidAllocations);
                if (allocations.length) {
                    await this.fuelPrepaid.restoreAllocations({ allocations, tx });
                }
                else if (record.liters != null && record.liters > 0) {
                    await this.fuelPrepaid.restoreAllocations({
                        allocations: [{
                            lotId: record.fuelPrepaidLotId,
                            volumeM3: record.liters,
                            cost: record.cost != null ? Number(record.cost) : 0,
                        }],
                        tx,
                    });
                }
            }
            await tx.vehicleServiceRecord.delete({ where: { id: recordId } });
        });
        return { ok: true };
    }
}
