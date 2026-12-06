import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateVehicleDto, CreateVehicleServiceRecordDto, UpdateVehicleDto, UpdateVehicleFuelRefillDto } from './vehicles.dto';
import { AppNotificationType, UserRole, VehicleStatus, Prisma } from '@prisma/client';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { FuelPrepaidService } from '../fuel-prepaid/fuel-prepaid.service';

@Injectable()
export class VehiclesService {
    constructor(
        private prisma: PrismaService,
        private branchScope: BranchScopeService,
        private notifications: InAppNotificationsService,
        private fuelPrepaid: FuelPrepaidService,
    ) { }

    async create(organizationId: string, dto: CreateVehicleDto) {
        if (dto.assignedDriverId) {
            const driver = await this.prisma.user.findFirst({
                where: {
                    id: dto.assignedDriverId,
                    organizationId,
                    role: UserRole.DRIVER,
                    isActive: true,
                },
            });
            if (!driver)
                throw new NotFoundException('Haydovchi topilmadi');
        }
        if (dto.defaultRouteId) {
            const route = await this.prisma.trainingRoute.findFirst({
                where: { id: dto.defaultRouteId, organizationId },
            });
            if (!route)
                throw new NotFoundException('Marshrut topilmadi');
        }
        const { assignedDriverId, defaultRouteId, ...rest } = dto;
        return this.prisma.vehicle.create({
            data: {
                ...rest,
                organizationId,
                assignedDriverId: assignedDriverId ?? null,
                defaultRouteId: defaultRouteId ?? null,
            },
            include: {
                assignedDriver: { select: { id: true, firstName: true, lastName: true, phone: true } },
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
                assignedDriver: { select: { id: true, firstName: true, lastName: true } },
            },
        });
    }

    async findOne(id: string) {
        const vehicle = await this.prisma.vehicle.findUnique({
            where: { id },
        });
        if (!vehicle)
            throw new NotFoundException('Avtomobil topilmadi');
        return vehicle;
    }

    async update(id: string, dto: UpdateVehicleDto) {
        const vehicle = await this.findOne(id);
        if (dto.assignedDriverId) {
            const driver = await this.prisma.user.findFirst({
                where: {
                    id: dto.assignedDriverId,
                    organizationId: vehicle.organizationId,
                    role: UserRole.DRIVER,
                    isActive: true,
                },
            });
            if (!driver)
                throw new NotFoundException('Haydovchi topilmadi');
        }
        if (dto.defaultRouteId) {
            const route = await this.prisma.trainingRoute.findFirst({
                where: { id: dto.defaultRouteId, organizationId: vehicle.organizationId },
            });
            if (!route)
                throw new NotFoundException('Marshrut topilmadi');
        }
        const data: UpdateVehicleDto = { ...dto };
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
        assignedDriverId?: string | null;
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
            hasInstructor: Boolean(vehicle.assignedDriverId),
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
                assignedDriverId: true,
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
                assignedDriverId: true,
                fuelRefillIntervalKm: true,
                fuelRefillBaselineKm: true,
                fuelRefillDrivenM: true,
                fuelRefillNotifiedAt: true,
                assignedDriver: { select: { id: true, firstName: true, lastName: true } },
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
                assignedDriverId: true,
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

        const instructorId = vehicle.assignedDriverId;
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
                            assignedDriverId: true,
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
