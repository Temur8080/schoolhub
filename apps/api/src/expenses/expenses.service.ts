import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { ExpenseCategory, ExpensePaymentMethod, Prisma, VehicleServiceKind } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FuelPrepaidService } from '../fuel-prepaid/fuel-prepaid.service';
import { CreateExpenseDto, UpdateExpenseDto } from './expenses.dto';
import { JwtPayload } from '../common/current-user.decorator';

export type ExpenseSource = 'MANUAL' | 'VEHICLE_SERVICE' | 'PAYROLL';

export type ExpenseFeedItem = {
    id: string;
    source: ExpenseSource;
    sourceId: string;
    title: string;
    description: string | null;
    amount: number;
    category: ExpenseCategory | 'SALARY' | string;
    paymentMethod: string | null;
    spentAt: string;
    branchId: string | null;
    branchName: string | null;
    refLabel: string | null;
    createdBy: { id: string; firstName: string; lastName: string } | null;
    canEdit: boolean;
    quantityM3?: number | null;
    fuelLocationId?: string | null;
    fuelLocationName?: string | null;
    prepaidUsedM3?: number | null;
};

function num(v: Prisma.Decimal | number | string | null | undefined): number {
    if (v == null) return 0;
    return Number(v);
}

function round3(n: number) {
    return Math.round(n * 1000) / 1000;
}

function ymd(d: Date) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function previousWindow(from?: string, to?: string): { from: string; to: string } | null {
    if (!from || !to) return null;
    const fm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from);
    const tm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(to);
    if (!fm || !tm) return null;
    const start = new Date(Number(fm[1]), Number(fm[2]) - 1, Number(fm[3]));
    const end = new Date(Number(tm[1]), Number(tm[2]) - 1, Number(tm[3]));
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return null;
    const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
    if (days > 120) return null;
    const prevEnd = new Date(start);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - (days - 1));
    return { from: ymd(prevStart), to: ymd(prevEnd) };
}

function dayKey(iso: string) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return ymd(d);
}

function fillDays(from: string | undefined, to: string | undefined, items: ExpenseFeedItem[]) {
    const map = new Map<string, number>();
    for (const item of items) {
        const key = dayKey(item.spentAt);
        map.set(key, (map.get(key) ?? 0) + item.amount);
    }
    const fm = from && /^(\d{4})-(\d{2})-(\d{2})$/.exec(from);
    const tm = to && /^(\d{4})-(\d{2})-(\d{2})$/.exec(to);
    if (!fm || !tm) {
        return [...map.entries()]
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([date, amount]) => ({ date, amount }));
    }
    const cur = new Date(Number(fm[1]), Number(fm[2]) - 1, Number(fm[3]));
    const end = new Date(Number(tm[1]), Number(tm[2]) - 1, Number(tm[3]));
    const out: Array<{ date: string; amount: number }> = [];
    let guard = 0;
    while (cur <= end && guard < 120) {
        const key = ymd(cur);
        out.push({ date: key, amount: map.get(key) ?? 0 });
        cur.setDate(cur.getDate() + 1);
        guard += 1;
    }
    return out;
}

function vehicleKindToCategory(kind: VehicleServiceKind): ExpenseCategory {
    if (kind === VehicleServiceKind.FUEL) return ExpenseCategory.FUEL;
    return ExpenseCategory.MAINTENANCE;
}

function vehicleKindLabel(kind: VehicleServiceKind): string {
    switch (kind) {
        case VehicleServiceKind.FUEL:
            return 'Yoqilg‘i';
        case VehicleServiceKind.REPAIR:
            return 'Ta’mir';
        case VehicleServiceKind.MAINTENANCE:
            return 'Texnik xizmat';
        case VehicleServiceKind.INSPECTION:
            return 'Ko‘rik';
        case VehicleServiceKind.MILEAGE:
            return 'Yurish';
        default:
            return 'Avtoservis';
    }
}

@Injectable()
export class ExpensesService {
    constructor(
        private prisma: PrismaService,
        private fuelPrepaid: FuelPrepaidService,
    ) {}

    private parseRange(from?: string, to?: string) {
        const fromDate = from ? new Date(from) : null;
        const toDate = to ? new Date(to) : null;
        if (fromDate && Number.isNaN(fromDate.getTime())) {
            throw new BadRequestException('from sana noto‘g‘ri');
        }
        if (toDate && Number.isNaN(toDate.getTime())) {
            throw new BadRequestException('to sana noto‘g‘ri');
        }
        if (toDate) {
            toDate.setHours(23, 59, 59, 999);
        }
        return { fromDate, toDate };
    }

    private async assertOrgBranch(organizationId: string, branchId?: string | null) {
        if (!branchId) return;
        const branch = await this.prisma.branch.findFirst({
            where: { id: branchId, organizationId },
            select: { id: true },
        });
        if (!branch) throw new BadRequestException('Filial topilmadi');
    }

    /** Hisobotlar uchun: barcha manbalardan chiqimlar (filtrsiz, sahifalashsiz). */
    async collectFeed(
        organizationId: string,
        opts: {
            from?: string;
            to?: string;
            category?: string;
            branchId?: string;
            source?: string;
        },
    ): Promise<ExpenseFeedItem[]> {
        const { fromDate, toDate } = this.parseRange(opts.from, opts.to);
        const sourceFilter = opts.source?.toUpperCase();
        const categoryFilter = opts.category?.toUpperCase();
        const items: ExpenseFeedItem[] = [];

        const includeManual = !sourceFilter || sourceFilter === 'MANUAL';
        const includeVehicle = !sourceFilter || sourceFilter === 'VEHICLE_SERVICE';
        const includePayroll = !sourceFilter || sourceFilter === 'PAYROLL';

        if (includeManual) {
            const manuals = await this.prisma.expense.findMany({
                where: {
                    organizationId,
                    ...(opts.branchId ? { branchId: opts.branchId } : {}),
                    ...(fromDate || toDate
                        ? {
                              spentAt: {
                                  ...(fromDate ? { gte: fromDate } : {}),
                                  ...(toDate ? { lte: toDate } : {}),
                              },
                          }
                        : {}),
                    ...(categoryFilter && categoryFilter !== 'SALARY'
                        ? { category: categoryFilter as ExpenseCategory }
                        : categoryFilter === 'SALARY'
                          ? { id: '__none__' }
                          : {}),
                },
                include: {
                    branch: { select: { id: true, name: true } },
                    createdBy: { select: { id: true, firstName: true, lastName: true } },
                    fuelPrepaidLot: {
                        select: {
                            purchasedM3: true,
                            usedM3: true,
                            fuelLocationId: true,
                            fuelLocation: { select: { id: true, name: true } },
                        },
                    },
                },
                orderBy: { spentAt: 'desc' },
                take: 2000,
            });
            for (const row of manuals) {
                const lot = row.fuelPrepaidLot;
                items.push({
                    id: `manual:${row.id}`,
                    source: 'MANUAL',
                    sourceId: row.id,
                    title: row.title,
                    description: row.description,
                    amount: num(row.amount),
                    category: row.category,
                    paymentMethod: row.paymentMethod,
                    spentAt: row.spentAt.toISOString(),
                    branchId: row.branchId,
                    branchName: row.branch?.name ?? null,
                    refLabel: lot
                        ? `Metan ${lot.purchasedM3} m³ · qoldiq ${Math.max(0, round3(lot.purchasedM3 - lot.usedM3))} m³`
                        : null,
                    createdBy: row.createdBy,
                    canEdit: true,
                    quantityM3: lot?.purchasedM3 ?? null,
                    fuelLocationId: lot?.fuelLocationId ?? null,
                    fuelLocationName: lot?.fuelLocation?.name ?? null,
                    prepaidUsedM3: lot?.usedM3 ?? null,
                });
            }
        }

        if (includeVehicle && (!categoryFilter || categoryFilter === 'FUEL' || categoryFilter === 'MAINTENANCE')) {
            const services = await this.prisma.vehicleServiceRecord.findMany({
                where: {
                    organizationId,
                    cost: { not: null, gt: 0 },
                    // Prepaid metan taqsimoti — pul allaqachon Expense da hisoblangan
                    fuelPrepaidLotId: null,
                    ...(opts.branchId ? { vehicle: { branchId: opts.branchId } } : {}),
                    ...(fromDate || toDate
                        ? {
                              performedAt: {
                                  ...(fromDate ? { gte: fromDate } : {}),
                                  ...(toDate ? { lte: toDate } : {}),
                              },
                          }
                        : {}),
                    ...(categoryFilter === 'FUEL'
                        ? { kind: VehicleServiceKind.FUEL }
                        : categoryFilter === 'MAINTENANCE'
                          ? { kind: { not: VehicleServiceKind.FUEL } }
                          : {}),
                },
                include: {
                    vehicle: { select: { id: true, plateNumber: true, brand: true, model: true, branchId: true, branch: { select: { name: true } } } },
                    createdBy: { select: { id: true, firstName: true, lastName: true } },
                },
                orderBy: { performedAt: 'desc' },
                take: 2000,
            });
            for (const row of services) {
                const plate = row.vehicle.plateNumber;
                const car = [row.vehicle.brand, row.vehicle.model].filter(Boolean).join(' ');
                items.push({
                    id: `vehicle:${row.id}`,
                    source: 'VEHICLE_SERVICE',
                    sourceId: row.id,
                    title: row.title || vehicleKindLabel(row.kind),
                    description: row.description,
                    amount: num(row.cost),
                    category: vehicleKindToCategory(row.kind),
                    paymentMethod: null,
                    spentAt: row.performedAt.toISOString(),
                    branchId: row.vehicle.branchId,
                    branchName: row.vehicle.branch?.name ?? null,
                    refLabel: [plate, car].filter(Boolean).join(' · ') || null,
                    createdBy: row.createdBy,
                    canEdit: false,
                });
            }
        }

        if (includePayroll && (!categoryFilter || categoryFilter === 'SALARY' || categoryFilter === 'OTHER')) {
            // Map payroll to virtual SALARY category; also show when filtering OTHER only if no category? Plan: use OTHER for payroll display category or SALARY
            // We'll use category SALARY as string for feed; when filtering OTHER don't include payroll unless category empty
            if (!categoryFilter || categoryFilter === 'SALARY') {
                const payouts = await this.prisma.staffPayrollPayout.findMany({
                    where: {
                        organizationId,
                        ...(opts.branchId ? { user: { branchId: opts.branchId } } : {}),
                        ...(fromDate || toDate
                            ? {
                                  paidAt: {
                                      ...(fromDate ? { gte: fromDate } : {}),
                                      ...(toDate ? { lte: toDate } : {}),
                                  },
                              }
                            : {}),
                    },
                    include: {
                        user: {
                            select: {
                                id: true,
                                firstName: true,
                                lastName: true,
                                branchId: true,
                                branch: { select: { name: true } },
                            },
                        },
                        createdBy: { select: { id: true, firstName: true, lastName: true } },
                    },
                    orderBy: { paidAt: 'desc' },
                    take: 2000,
                });
                for (const row of payouts) {
                    const name = [row.user.lastName, row.user.firstName].filter(Boolean).join(' ').trim();
                    items.push({
                        id: `payroll:${row.id}`,
                        source: 'PAYROLL',
                        sourceId: row.id,
                        title: `Ish haqi: ${name || 'Hodim'}`,
                        description: row.note || `${row.periodYear}-${String(row.periodMonth).padStart(2, '0')}`,
                        amount: num(row.amount),
                        category: 'SALARY',
                        paymentMethod: row.method,
                        spentAt: row.paidAt.toISOString(),
                        branchId: row.user.branchId,
                        branchName: row.user.branch?.name ?? null,
                        refLabel: name || null,
                        createdBy: row.createdBy,
                        canEdit: false,
                    });
                }
            }
        }

        items.sort((a, b) => new Date(b.spentAt).getTime() - new Date(a.spentAt).getTime());
        return items;
    }

    private applyFilters(
        items: ExpenseFeedItem[],
        opts: { q?: string; method?: string },
    ) {
        const q = opts.q?.trim().toLowerCase();
        const method = opts.method?.trim().toUpperCase();
        if (!q && !method) return items;
        return items.filter((item) => {
            if (method && (item.paymentMethod ?? '').toUpperCase() !== method) return false;
            if (!q) return true;
            const hay = [
                item.title,
                item.description,
                item.refLabel,
                item.branchName,
                item.category,
                item.source,
                item.paymentMethod,
                item.createdBy?.firstName,
                item.createdBy?.lastName,
                String(Math.round(item.amount)),
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return hay.includes(q);
        });
    }

    async list(
        organizationId: string,
        query: {
            from?: string;
            to?: string;
            category?: string;
            branchId?: string;
            source?: string;
            q?: string;
            method?: string;
            page?: string;
            limit?: string;
        },
    ) {
        const page = Math.max(1, Number(query.page) || 1);
        const limit = Math.min(500, Math.max(1, Number(query.limit) || 30));
        const items = this.applyFilters(await this.collectFeed(organizationId, query), query);
        const total = items.length;
        const totalAmount = items.reduce((s, i) => s + i.amount, 0);
        const start = (page - 1) * limit;
        return {
            data: items.slice(start, start + limit),
            total,
            totalAmount,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        };
    }

    async summary(
        organizationId: string,
        query: { from?: string; to?: string; branchId?: string },
    ) {
        const items = await this.collectFeed(organizationId, query);
        const totalAmount = items.reduce((s, i) => s + i.amount, 0);
        const byCategoryMap = new Map<string, { category: string; count: number; amount: number }>();
        const bySourceMap = new Map<string, { source: string; count: number; amount: number }>();
        const byMethodMap = new Map<string, { method: string; count: number; amount: number }>();
        for (const item of items) {
            const cat = String(item.category);
            const c = byCategoryMap.get(cat) ?? { category: cat, count: 0, amount: 0 };
            c.count += 1;
            c.amount += item.amount;
            byCategoryMap.set(cat, c);

            const s = bySourceMap.get(item.source) ?? { source: item.source, count: 0, amount: 0 };
            s.count += 1;
            s.amount += item.amount;
            bySourceMap.set(item.source, s);

            const method = item.paymentMethod || 'UNKNOWN';
            const m = byMethodMap.get(method) ?? { method, count: 0, amount: 0 };
            m.count += 1;
            m.amount += item.amount;
            byMethodMap.set(method, m);
        }

        const prev = previousWindow(query.from, query.to);
        let previousAmount = 0;
        let previousCount = 0;
        if (prev) {
            const prevItems = await this.collectFeed(organizationId, {
                from: prev.from,
                to: prev.to,
                branchId: query.branchId,
            });
            previousAmount = prevItems.reduce((s, i) => s + i.amount, 0);
            previousCount = prevItems.length;
        }
        const deltaPercent =
            previousAmount > 0
                ? Math.round(((totalAmount - previousAmount) / previousAmount) * 1000) / 10
                : null;

        return {
            totalAmount,
            totalCount: items.length,
            averageAmount: items.length ? totalAmount / items.length : 0,
            previousAmount,
            previousCount,
            previousFrom: prev?.from ?? null,
            previousTo: prev?.to ?? null,
            deltaPercent,
            byCategory: [...byCategoryMap.values()].sort((a, b) => b.amount - a.amount),
            bySource: [...bySourceMap.values()].sort((a, b) => b.amount - a.amount),
            byMethod: [...byMethodMap.values()].sort((a, b) => b.amount - a.amount),
            byDay: fillDays(query.from, query.to, items),
        };
    }

    private expenseInclude() {
        return {
            branch: { select: { id: true, name: true } },
            createdBy: { select: { id: true, firstName: true, lastName: true } },
            fuelPrepaidLot: {
                select: {
                    id: true,
                    purchasedM3: true,
                    usedM3: true,
                    fuelLocationId: true,
                    fuelLocation: { select: { id: true, name: true } },
                },
            },
        } as const;
    }

    private mapExpense(row: {
        id: string;
        category: ExpenseCategory;
        title: string;
        description: string | null;
        amount: Prisma.Decimal | number;
        paymentMethod: ExpensePaymentMethod;
        spentAt: Date;
        branchId: string | null;
        branch?: { id: string; name: string } | null;
        createdBy?: { id: string; firstName: string; lastName: string } | null;
        fuelPrepaidLot?: {
            id: string;
            purchasedM3: number;
            usedM3: number;
            fuelLocationId: string | null;
            fuelLocation?: { id: string; name: string } | null;
        } | null;
    }) {
        const lot = row.fuelPrepaidLot;
        return {
            ...row,
            amount: num(row.amount),
            quantityM3: lot?.purchasedM3 ?? null,
            prepaidUsedM3: lot?.usedM3 ?? null,
            fuelLocationId: lot?.fuelLocationId ?? null,
            fuelLocationName: lot?.fuelLocation?.name ?? null,
            fuelPrepaidLotId: lot?.id ?? null,
        };
    }

    async create(organizationId: string, dto: CreateExpenseDto, user: JwtPayload) {
        await this.assertOrgBranch(organizationId, dto.branchId);
        const spentAt = dto.spentAt ? new Date(dto.spentAt) : new Date();
        if (Number.isNaN(spentAt.getTime())) throw new BadRequestException('spentAt noto‘g‘ri');

        const row = await this.prisma.$transaction(async (tx) => {
            const created = await tx.expense.create({
                data: {
                    organizationId,
                    branchId: dto.branchId,
                    category: dto.category,
                    title: dto.title.trim(),
                    description: dto.description?.trim() || null,
                    amount: dto.amount,
                    paymentMethod: dto.paymentMethod ?? ExpensePaymentMethod.CASH,
                    spentAt,
                    createdById: user.sub,
                },
            });
            await this.fuelPrepaid.syncLotFromExpense({
                organizationId,
                expenseId: created.id,
                branchId: created.branchId,
                category: created.category,
                amount: num(created.amount),
                quantityM3: dto.quantityM3,
                fuelLocationId: dto.fuelLocationId,
                tx,
            });
            return tx.expense.findUniqueOrThrow({
                where: { id: created.id },
                include: this.expenseInclude(),
            });
        });
        return this.mapExpense(row);
    }

    async update(organizationId: string, id: string, dto: UpdateExpenseDto) {
        const existing = await this.prisma.expense.findFirst({
            where: { id, organizationId },
            include: { fuelPrepaidLot: true },
        });
        if (!existing) throw new NotFoundException('Xarajat topilmadi');
        if (dto.branchId !== undefined) {
            await this.assertOrgBranch(organizationId, dto.branchId);
        }
        const spentAt = dto.spentAt !== undefined ? new Date(dto.spentAt) : undefined;
        if (spentAt && Number.isNaN(spentAt.getTime())) {
            throw new BadRequestException('spentAt noto‘g‘ri');
        }

        const row = await this.prisma.$transaction(async (tx) => {
            const updated = await tx.expense.update({
                where: { id },
                data: {
                    ...(dto.category !== undefined ? { category: dto.category } : {}),
                    ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
                    ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
                    ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
                    ...(dto.paymentMethod !== undefined ? { paymentMethod: dto.paymentMethod } : {}),
                    ...(spentAt ? { spentAt } : {}),
                    ...(dto.branchId !== undefined ? { branchId: dto.branchId } : {}),
                },
            });

            const quantityM3 =
                dto.quantityM3 !== undefined
                    ? dto.quantityM3
                    : existing.fuelPrepaidLot?.purchasedM3 ?? null;
            const fuelLocationId =
                dto.fuelLocationId !== undefined
                    ? dto.fuelLocationId
                    : existing.fuelPrepaidLot?.fuelLocationId ?? null;

            await this.fuelPrepaid.syncLotFromExpense({
                organizationId,
                expenseId: updated.id,
                branchId: updated.branchId,
                category: updated.category,
                amount: num(updated.amount),
                quantityM3,
                fuelLocationId,
                tx,
            });

            return tx.expense.findUniqueOrThrow({
                where: { id },
                include: this.expenseInclude(),
            });
        });
        return this.mapExpense(row);
    }

    async remove(organizationId: string, id: string) {
        const existing = await this.prisma.expense.findFirst({
            where: { id, organizationId },
            select: { id: true },
        });
        if (!existing) throw new NotFoundException('Xarajat topilmadi');
        await this.fuelPrepaid.assertCanDeleteExpense(id);
        await this.prisma.expense.delete({ where: { id } });
        return { ok: true };
    }

    assertCanAccessOrg(user: JwtPayload, organizationId: string) {
        if (user.organizationId && user.organizationId !== organizationId) {
            throw new ForbiddenException('Tashkilotga ruxsat yo‘q');
        }
    }
}
