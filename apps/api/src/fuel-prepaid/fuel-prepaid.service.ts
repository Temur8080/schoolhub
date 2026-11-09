import { BadRequestException, Injectable } from '@nestjs/common';
import { AppNotificationType, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';

export type PrepaidAllocation = {
    lotId: string;
    volumeM3: number;
    cost: number;
};

type TxClient = Prisma.TransactionClient;

function roundMoney(n: number) {
    return Math.round(n * 100) / 100;
}

function roundM3(n: number) {
    return Math.round(n * 1000) / 1000;
}

@Injectable()
export class FuelPrepaidService {
    constructor(
        private prisma: PrismaService,
        private inApp: InAppNotificationsService,
    ) {}

    private lotScopeWhere(organizationId: string, branchId?: string | null) {
        return {
            organizationId,
            ...(branchId
                ? { OR: [{ branchId }, { branchId: null }] }
                : {}),
        };
    }

    async getBalance(organizationId: string, branchId?: string) {
        const lots = await this.prisma.fuelPrepaidLot.findMany({
            where: this.lotScopeWhere(organizationId, branchId),
            include: {
                fuelLocation: { select: { id: true, name: true } },
                expense: { select: { id: true, title: true, spentAt: true } },
            },
            orderBy: { createdAt: 'asc' },
        });

        let purchasedM3 = 0;
        let usedM3 = 0;
        let amount = 0;
        const mapped = lots.map((lot) => {
            const remaining = roundM3(Math.max(0, lot.purchasedM3 - lot.usedM3));
            purchasedM3 += lot.purchasedM3;
            usedM3 += lot.usedM3;
            amount += Number(lot.amount);
            return {
                id: lot.id,
                expenseId: lot.expenseId,
                branchId: lot.branchId,
                fuelLocationId: lot.fuelLocationId,
                fuelLocationName: lot.fuelLocation?.name ?? null,
                expenseTitle: lot.expense.title,
                spentAt: lot.expense.spentAt.toISOString(),
                purchasedM3: lot.purchasedM3,
                usedM3: lot.usedM3,
                remainingM3: remaining,
                amount: Number(lot.amount),
                unitPrice: lot.purchasedM3 > 0 ? Number(lot.amount) / lot.purchasedM3 : 0,
                createdAt: lot.createdAt.toISOString(),
            };
        });

        const remainingM3 = roundM3(Math.max(0, purchasedM3 - usedM3));
        return {
            purchasedM3: roundM3(purchasedM3),
            usedM3: roundM3(usedM3),
            remainingM3,
            amount: roundMoney(amount),
            unitPrice: purchasedM3 > 0 ? amount / purchasedM3 : 0,
            lots: mapped,
        };
    }

    async syncLotFromExpense(params: {
        organizationId: string;
        expenseId: string;
        branchId?: string | null;
        category: string;
        amount: number;
        quantityM3?: number | null;
        fuelLocationId?: string | null;
        tx?: TxClient;
    }) {
        const db = params.tx ?? this.prisma;
        const existing = await db.fuelPrepaidLot.findUnique({
            where: { expenseId: params.expenseId },
        });

        const wantsLot =
            params.category === 'FUEL' &&
            params.quantityM3 != null &&
            Number.isFinite(params.quantityM3) &&
            params.quantityM3 > 0;

        if (!wantsLot) {
            if (existing) {
                if (existing.usedM3 > 0.0001) {
                    throw new BadRequestException(
                        'Metan partiyasidan allaqachon foydalanilgan — hajmni olib tashlab bo‘lmaydi',
                    );
                }
                await db.fuelPrepaidLot.delete({ where: { id: existing.id } });
            }
            return null;
        }

        if (params.fuelLocationId) {
            const loc = await db.fuelLocation.findFirst({
                where: { id: params.fuelLocationId, organizationId: params.organizationId },
                select: { id: true },
            });
            if (!loc) throw new BadRequestException('Yoqilg‘i joyi topilmadi');
        }

        const purchasedM3 = roundM3(params.quantityM3!);
        if (existing) {
            if (purchasedM3 + 0.0001 < existing.usedM3) {
                throw new BadRequestException(
                    `Hajm ${existing.usedM3} m³ dan kam bo‘lishi mumkin emas (allaqachon taqsimlangan)`,
                );
            }
            return db.fuelPrepaidLot.update({
                where: { id: existing.id },
                data: {
                    branchId: params.branchId ?? null,
                    fuelLocationId: params.fuelLocationId ?? null,
                    purchasedM3,
                    amount: params.amount,
                    notifiedEmptyAt:
                        purchasedM3 - existing.usedM3 > 0.0001 ? null : existing.notifiedEmptyAt,
                },
            });
        }

        return db.fuelPrepaidLot.create({
            data: {
                organizationId: params.organizationId,
                branchId: params.branchId ?? null,
                expenseId: params.expenseId,
                fuelLocationId: params.fuelLocationId ?? null,
                purchasedM3,
                usedM3: 0,
                amount: params.amount,
            },
        });
    }

    async assertCanDeleteExpense(expenseId: string) {
        const lot = await this.prisma.fuelPrepaidLot.findUnique({
            where: { expenseId },
            select: { usedM3: true, purchasedM3: true },
        });
        if (lot && lot.usedM3 > 0.0001) {
            throw new BadRequestException(
                `Bu metan partiyasidan ${roundM3(lot.usedM3)} m³ taqsimlangan — avval servis yozuvlarini o‘chiring`,
            );
        }
    }

    async deductFifo(params: {
        organizationId: string;
        branchId?: string | null;
        volumeM3: number;
        tx: TxClient;
    }): Promise<{ allocations: PrepaidAllocation[]; totalCost: number; primaryLotId: string }> {
        const volumeM3 = roundM3(params.volumeM3);
        if (!(volumeM3 > 0)) {
            throw new BadRequestException('Metan hajmi (m³) majburiy');
        }

        const lots = await params.tx.fuelPrepaidLot.findMany({
            where: this.lotScopeWhere(params.organizationId, params.branchId),
            orderBy: { createdAt: 'asc' },
        });

        const open = lots
            .map((lot) => ({
                ...lot,
                remaining: roundM3(Math.max(0, lot.purchasedM3 - lot.usedM3)),
            }))
            .filter((lot) => lot.remaining > 0.0001);

        const available = roundM3(open.reduce((s, l) => s + l.remaining, 0));
        if (volumeM3 > available + 0.0001) {
            throw new BadRequestException(
                `Metan qoldig‘i yetarli emas (kerak: ${volumeM3} m³, bor: ${available} m³)`,
            );
        }

        let left = volumeM3;
        const allocations: PrepaidAllocation[] = [];
        for (const lot of open) {
            if (left <= 0.0001) break;
            const take = roundM3(Math.min(lot.remaining, left));
            if (take <= 0) continue;
            const unitPrice = lot.purchasedM3 > 0 ? Number(lot.amount) / lot.purchasedM3 : 0;
            const cost = roundMoney(take * unitPrice);
            await params.tx.fuelPrepaidLot.update({
                where: { id: lot.id },
                data: { usedM3: roundM3(lot.usedM3 + take) },
            });
            allocations.push({ lotId: lot.id, volumeM3: take, cost });
            left = roundM3(left - take);
        }

        if (!allocations.length) {
            throw new BadRequestException('Metan qoldig‘i yo‘q');
        }

        return {
            allocations,
            totalCost: roundMoney(allocations.reduce((s, a) => s + a.cost, 0)),
            primaryLotId: allocations[0]!.lotId,
        };
    }

    async restoreAllocations(params: {
        allocations: PrepaidAllocation[];
        tx: TxClient;
    }) {
        for (const alloc of params.allocations) {
            const lot = await params.tx.fuelPrepaidLot.findUnique({ where: { id: alloc.lotId } });
            if (!lot) continue;
            const nextUsed = roundM3(Math.max(0, lot.usedM3 - alloc.volumeM3));
            await params.tx.fuelPrepaidLot.update({
                where: { id: lot.id },
                data: {
                    usedM3: nextUsed,
                    notifiedEmptyAt: null,
                },
            });
        }
    }

    parseAllocations(raw: unknown): PrepaidAllocation[] {
        if (!Array.isArray(raw)) return [];
        const out: PrepaidAllocation[] = [];
        for (const row of raw) {
            if (!row || typeof row !== 'object') continue;
            const r = row as Record<string, unknown>;
            const lotId = typeof r.lotId === 'string' ? r.lotId : '';
            const volumeM3 = Number(r.volumeM3);
            const cost = Number(r.cost);
            if (!lotId || !Number.isFinite(volumeM3) || volumeM3 <= 0) continue;
            out.push({
                lotId,
                volumeM3: roundM3(volumeM3),
                cost: Number.isFinite(cost) ? roundMoney(cost) : 0,
            });
        }
        return out;
    }

    async notifyIfEmpty(organizationId: string, branchId?: string | null) {
        const balance = await this.getBalance(organizationId, branchId ?? undefined);
        if (balance.remainingM3 > 0.0001) return;

        const openLots = await this.prisma.fuelPrepaidLot.findMany({
            where: {
                ...this.lotScopeWhere(organizationId, branchId),
                notifiedEmptyAt: null,
            },
            select: { id: true, purchasedM3: true, usedM3: true },
        });
        const depleted = openLots.filter((l) => l.usedM3 + 0.0001 >= l.purchasedM3);
        if (!depleted.length && balance.purchasedM3 <= 0) return;
        if (!depleted.length && balance.remainingM3 > 0.0001) return;

        const targets = depleted.length
            ? depleted
            : await this.prisma.fuelPrepaidLot.findMany({
                  where: {
                      ...this.lotScopeWhere(organizationId, branchId),
                      notifiedEmptyAt: null,
                  },
                  select: { id: true },
                  take: 20,
              });

        if (!targets.length) return;

        const users = await this.prisma.user.findMany({
            where: {
                organizationId,
                isActive: true,
                role: {
                    in: [
                        UserRole.DIRECTOR,
                        UserRole.MODERATOR,
                        UserRole.MECHANIC,
                        UserRole.ACCOUNTANT,
                    ],
                },
            },
            select: { id: true },
        });

        if (users.length) {
            await this.inApp.notifyUsers({
                organizationId,
                userIds: users.map((u) => u.id),
                type: AppNotificationType.SYSTEM,
                title: 'Metan qoldig‘i tugadi',
                body: 'Metan qoldig‘i tugadi. Yangi to‘lov kiriting.',
                payload: { kind: 'FUEL_PREPAID_EMPTY', remainingM3: 0 },
            });
        }

        const now = new Date();
        await this.prisma.fuelPrepaidLot.updateMany({
            where: { id: { in: targets.map((t) => t.id) } },
            data: { notifiedEmptyAt: now },
        });
    }
}
