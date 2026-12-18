import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InvoiceStatus, Prisma, StudentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { tashkentParts } from '../common/geo.util';
import { ADVISORY_LOCK_KEYS, runWithAdvisoryLock } from '../common/advisory-lock.util';
import { allocateStudentInvoices } from './invoice-allocation.util';
import { BillingSettingsDto, InvoiceListQueryDto, UpdateInvoiceDto } from './billing.dto';

const BILLABLE_STATUSES: StudentStatus[] = [StudentStatus.ENROLLED, StudentStatus.ACTIVE];
const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Avtomatik hisob yaratish tekshiruvi (har 6 soatda; idempotent) */
const AUTO_POLL_MS = 6 * 60 * 60 * 1000;

const num = (v: Prisma.Decimal | number | null | undefined) => Number(v ?? 0);

export function currentPeriod(d: Date = new Date()) {
    const p = tashkentParts(d);
    return `${p.year}-${String(p.month).padStart(2, '0')}`;
}

function assertPeriod(period: string) {
    if (!PERIOD_RE.test(period)) throw new BadRequestException('Oy formati: YYYY-MM');
}

/** Muddat: shu oyning `dueDay`-kuni (oy qisqa bo‘lsa — oxirgi kuni). UTC yarim tun (`@db.Date`). */
function dueDateFor(period: string, dueDay: number) {
    const [y, m] = period.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1, Math.min(Math.max(1, dueDay), last)));
}

function todayUtcDate() {
    const p = tashkentParts();
    return new Date(Date.UTC(p.year, p.month - 1, p.day));
}

@Injectable()
export class BillingService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(BillingService.name);
    private timer: NodeJS.Timeout | null = null;

    constructor(private prisma: PrismaService) {}

    onModuleInit() {
        if (process.env.NODE_ENV === 'test') return;
        setTimeout(() => void this.autoGenerate(), 30_000);
        this.timer = setInterval(() => void this.autoGenerate(), AUTO_POLL_MS);
    }

    onModuleDestroy() {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    /** Joriy oy hisoblarini `billingAutoGenerate` yoqilgan maktablar uchun yaratadi (bor bo‘lsa — o‘tkazib yuboradi). */
    private async autoGenerate() {
        try {
            await runWithAdvisoryLock(this.prisma, ADVISORY_LOCK_KEYS.BILLING_GENERATE, 10 * 60_000, async () => {
                const orgs = await this.prisma.organization.findMany({
                    where: { isActive: true, billingAutoGenerate: true },
                    select: { id: true },
                });
                const period = currentPeriod();
                for (const org of orgs) {
                    const res = await this.generate(org.id, period);
                    if (res.created) this.logger.log(`Billing ${period}: ${org.id} — ${res.created} ta hisob`);
                }
            });
        }
        catch (e) {
            this.logger.warn(`Avto billing xato: ${e instanceof Error ? e.message : e}`);
        }
    }

    async getSettings(organizationId: string) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { siblingDiscountPercent: true, invoiceDueDay: true, billingAutoGenerate: true },
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');
        return { ...org, currentPeriod: currentPeriod() };
    }

    async updateSettings(organizationId: string, dto: BillingSettingsDto) {
        await this.prisma.organization.update({
            where: { id: organizationId },
            data: {
                ...(dto.siblingDiscountPercent !== undefined ? { siblingDiscountPercent: dto.siblingDiscountPercent } : {}),
                ...(dto.invoiceDueDay !== undefined ? { invoiceDueDay: dto.invoiceDueDay } : {}),
                ...(dto.billingAutoGenerate !== undefined ? { billingAutoGenerate: dto.billingAutoGenerate } : {}),
            },
        });
        return this.getSettings(organizationId);
    }

    /**
     * Oy uchun hisoblar. Idempotent: (o‘quvchi, oy) unikal — mavjud hisob o‘zgarmaydi.
     * Summa: o‘quvchining `monthlyFee`, bo‘lmasa sinfning `monthlyFee`; 0/bo‘sh bo‘lsa hisob yaratilmaydi.
     * Aka-uka chegirmasi: umumiy vasiysi bor faol o‘quvchilar ichida 2-farzanddan boshlab (qabul sanasi bo‘yicha).
     */
    /** Bitta o‘quvchi uchun joriy oy hisobini darhol yaratadi (bor bo‘lsa o‘zgarmaydi). */
    async ensureCurrentInvoice(organizationId: string, studentId: string) {
        return this.generate(organizationId, currentPeriod(), undefined, studentId);
    }

    async generate(organizationId: string, period: string, groupId?: string, studentId?: string) {
        assertPeriod(period);
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { siblingDiscountPercent: true, invoiceDueDay: true },
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');
        if (groupId) {
            const g = await this.prisma.group.findFirst({ where: { id: groupId, organizationId }, select: { id: true } });
            if (!g) throw new NotFoundException('Sinf topilmadi');
        }
        const students = await this.prisma.student.findMany({
            where: {
                organizationId,
                status: { in: BILLABLE_STATUSES },
                ...(groupId ? { groupId } : {}),
                ...(studentId ? { id: studentId } : {}),
                invoices: { none: { period } },
            },
            select: {
                id: true,
                groupId: true,
                monthlyFee: true,
                group: { select: { monthlyFee: true } },
                guardians: { select: { guardianId: true } },
            },
        });
        const billable = students
            .map((s) => ({ ...s, fee: new Prisma.Decimal(s.monthlyFee ?? s.group?.monthlyFee ?? 0) }))
            .filter((s) => s.fee.gt(0));
        if (!billable.length) return { period, created: 0, skipped: students.length };

        const siblingIds = await this.siblingDiscounted(organizationId, billable.flatMap((s) => s.guardians.map((g) => g.guardianId)));
        const pct = Math.min(100, Math.max(0, org.siblingDiscountPercent));
        const dueDate = dueDateFor(period, org.invoiceDueDay);
        const data: Prisma.InvoiceCreateManyInput[] = billable.map((s) => {
            const discount = pct > 0 && siblingIds.has(s.id)
                ? s.fee.mul(pct).div(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
                : new Prisma.Decimal(0);
            return {
                organizationId,
                studentId: s.id,
                groupId: s.groupId,
                period,
                baseAmount: s.fee,
                discountAmount: discount,
                discountReason: discount.gt(0) ? `Aka-uka chegirmasi ${pct}%` : null,
                amount: s.fee.minus(discount),
                dueDate,
            };
        });
        const res = await this.prisma.invoice.createMany({ data, skipDuplicates: true });
        for (const s of billable) await allocateStudentInvoices(this.prisma, s.id);
        return { period, created: res.count, skipped: students.length - res.count };
    }

    /** Chegirma oladigan o‘quvchilar: vasiyning faol farzandlari ichida birinchisi emas. */
    private async siblingDiscounted(organizationId: string, guardianIds: string[]) {
        const result = new Set<string>();
        if (!guardianIds.length) return result;
        const links = await this.prisma.studentGuardian.findMany({
            where: {
                organizationId,
                guardianId: { in: [...new Set(guardianIds)] },
                student: { status: { in: BILLABLE_STATUSES } },
            },
            select: { guardianId: true, student: { select: { id: true, enrolledAt: true, createdAt: true } } },
        });
        const byGuardian = new Map<string, { id: string; at: number }[]>();
        for (const l of links) {
            const list = byGuardian.get(l.guardianId) ?? [];
            list.push({ id: l.student.id, at: (l.student.enrolledAt ?? l.student.createdAt).getTime() });
            byGuardian.set(l.guardianId, list);
        }
        for (const list of byGuardian.values()) {
            list.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
            list.slice(1).forEach((s) => result.add(s.id));
        }
        return result;
    }

    /** Oy bo‘yicha sinflar kesimi: hisoblar soni, summa, to‘langan, qarz; hisobi yo‘q o‘quvchilar soni. */
    async overview(organizationId: string, period: string, branchId?: string) {
        assertPeriod(period);
        const groups = await this.prisma.group.findMany({
            where: { organizationId, isActive: true, ...(branchId ? { branchId } : {}) },
            select: {
                id: true,
                name: true,
                gradeLevel: true,
                letter: true,
                monthlyFee: true,
                _count: { select: { students: { where: { status: { in: BILLABLE_STATUSES } } } } },
            },
            orderBy: [{ gradeLevel: 'asc' }, { letter: 'asc' }, { name: 'asc' }],
        });
        const rows = await this.prisma.invoice.groupBy({
            by: ['groupId', 'status'],
            where: { organizationId, period, ...(branchId ? { group: { branchId } } : {}) },
            _count: { _all: true },
            _sum: { amount: true, paidAmount: true },
        });
        const totals = { invoices: 0, billed: 0, paid: 0, debt: 0, paidCount: 0, partialCount: 0, unpaidCount: 0 };
        const byGroup = new Map<string, typeof totals>();
        for (const r of rows) {
            if (r.status === InvoiceStatus.CANCELLED) continue;
            const key = r.groupId ?? '';
            const t = byGroup.get(key) ?? { invoices: 0, billed: 0, paid: 0, debt: 0, paidCount: 0, partialCount: 0, unpaidCount: 0 };
            const billed = num(r._sum.amount);
            const paid = num(r._sum.paidAmount);
            for (const acc of [t, totals]) {
                acc.invoices += r._count._all;
                acc.billed += billed;
                acc.paid += paid;
                acc.debt += billed - paid;
                if (r.status === InvoiceStatus.PAID) acc.paidCount += r._count._all;
                if (r.status === InvoiceStatus.PARTIAL) acc.partialCount += r._count._all;
                if (r.status === InvoiceStatus.UNPAID) acc.unpaidCount += r._count._all;
            }
            byGroup.set(key, t);
        }
        const classes = groups.map((g) => {
            const t = byGroup.get(g.id);
            return {
                groupId: g.id,
                name: g.name,
                monthlyFee: g.monthlyFee == null ? null : num(g.monthlyFee),
                students: g._count.students,
                invoices: t?.invoices ?? 0,
                billed: t?.billed ?? 0,
                paid: t?.paid ?? 0,
                debt: t?.debt ?? 0,
                paidCount: t?.paidCount ?? 0,
                partialCount: t?.partialCount ?? 0,
                unpaidCount: t?.unpaidCount ?? 0,
            };
        });
        const overallDebt = await this.prisma.invoice.aggregate({
            where: { organizationId, status: { in: [InvoiceStatus.UNPAID, InvoiceStatus.PARTIAL] }, ...(branchId ? { group: { branchId } } : {}) },
            _sum: { amount: true, paidAmount: true },
            _count: { _all: true },
        });
        return {
            period,
            totals,
            classes,
            allDebt: num(overallDebt._sum.amount) - num(overallDebt._sum.paidAmount),
            allDebtInvoices: overallDebt._count._all,
        };
    }

    async list(organizationId: string, q: InvoiceListQueryDto) {
        if (q.period) assertPeriod(q.period);
        const page = Math.max(1, Number(q.page) || 1);
        const limit = Math.min(500, Math.max(1, Number(q.limit) || 100));
        const status = q.status === 'DEBT'
            ? { in: [InvoiceStatus.UNPAID, InvoiceStatus.PARTIAL] }
            : q.status ? { equals: q.status as InvoiceStatus } : undefined;
        const search = q.search?.trim();
        const where: Prisma.InvoiceWhereInput = {
            organizationId,
            ...(q.period ? { period: q.period } : {}),
            ...(q.groupId ? { groupId: q.groupId } : {}),
            ...(q.studentId ? { studentId: q.studentId } : {}),
            ...(status ? { status } : {}),
            ...(q.overdue === 'true' ? { dueDate: { lt: todayUtcDate() }, status: { in: [InvoiceStatus.UNPAID, InvoiceStatus.PARTIAL] } } : {}),
            ...(search ? {
                student: {
                    OR: [
                        { firstName: { contains: search, mode: 'insensitive' } },
                        { lastName: { contains: search, mode: 'insensitive' } },
                        { phone: { contains: search } },
                    ],
                },
            } : {}),
        };
        const [items, total] = await Promise.all([
            this.prisma.invoice.findMany({
                where,
                include: {
                    student: { select: { id: true, firstName: true, lastName: true, phone: true } },
                    group: { select: { id: true, name: true } },
                },
                orderBy: [{ period: 'desc' }, { group: { name: 'asc' } }, { student: { lastName: 'asc' } }],
                skip: (page - 1) * limit,
                take: limit,
            }),
            this.prisma.invoice.count({ where }),
        ]);
        return { items: items.map((i) => this.serialize(i)), total, page, limit };
    }

    /** O‘quvchi kartasi / mobil ilova uchun: hisoblar va qarz. */
    async studentSummary(organizationId: string, studentId: string) {
        const student = await this.prisma.student.findFirst({
            where: { id: studentId, organizationId },
            select: { id: true },
        });
        if (!student) throw new NotFoundException('O‘quvchi topilmadi');
        return this.studentFinance(student.id);
    }

    /** Ichki: o‘quvchining billing ko‘rinishi (tekshiruvsiz — chaqiruvchi ruxsatni tekshirgan). */
    async studentFinance(studentId: string) {
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: { totalFee: true, paidAmount: true, monthlyFee: true, group: { select: { monthlyFee: true } } },
        });
        if (!student) throw new NotFoundException('O‘quvchi topilmadi');
        const invoices = await this.prisma.invoice.findMany({
            where: { studentId },
            include: { group: { select: { id: true, name: true } } },
            orderBy: { period: 'desc' },
            take: 36,
        });
        const billed = num(student.totalFee);
        const paid = num(student.paidAmount);
        const today = todayUtcDate();
        const open = invoices.filter((i) => i.status === InvoiceStatus.UNPAID || i.status === InvoiceStatus.PARTIAL);
        return {
            monthlyFee: student.monthlyFee != null ? num(student.monthlyFee) : student.group?.monthlyFee != null ? num(student.group.monthlyFee) : null,
            ownMonthlyFee: student.monthlyFee != null ? num(student.monthlyFee) : null,
            billed,
            paid,
            debt: Math.max(0, billed - paid),
            /** Avans (ortiqcha to‘lov) — keyingi hisobga tushadi */
            credit: Math.max(0, paid - billed),
            overdueCount: open.filter((i) => i.dueDate < today).length,
            invoices: invoices.map((i) => this.serialize(i)),
        };
    }

    async updateInvoice(organizationId: string, id: string, dto: UpdateInvoiceDto) {
        const inv = await this.prisma.invoice.findFirst({ where: { id, organizationId } });
        if (!inv) throw new NotFoundException('Hisob topilmadi');
        if (inv.status === InvoiceStatus.CANCELLED) throw new BadRequestException('Bekor qilingan hisobni o‘zgartirib bo‘lmaydi');
        const data: Prisma.InvoiceUpdateInput = {};
        if (dto.discountAmount !== undefined) {
            const discount = new Prisma.Decimal(dto.discountAmount);
            if (discount.lt(0) || discount.gt(inv.baseAmount)) throw new BadRequestException('Chegirma 0 va asosiy summa oralig‘ida bo‘lsin');
            data.discountAmount = discount;
            data.amount = new Prisma.Decimal(inv.baseAmount).minus(discount);
        }
        if (dto.discountReason !== undefined) data.discountReason = dto.discountReason?.trim() || null;
        if (dto.note !== undefined) data.note = dto.note?.trim() || null;
        await this.prisma.$transaction(async (tx) => {
            await tx.invoice.update({ where: { id }, data });
            await allocateStudentInvoices(tx, inv.studentId);
        });
        return this.getOne(organizationId, id);
    }

    async cancel(organizationId: string, id: string, reason?: string) {
        const inv = await this.prisma.invoice.findFirst({ where: { id, organizationId } });
        if (!inv) throw new NotFoundException('Hisob topilmadi');
        if (inv.status === InvoiceStatus.CANCELLED) return this.getOne(organizationId, id);
        await this.prisma.$transaction(async (tx) => {
            await tx.invoice.update({
                where: { id },
                data: {
                    status: InvoiceStatus.CANCELLED,
                    paidAmount: 0,
                    paidAt: null,
                    cancelledAt: new Date(),
                    note: reason?.trim() || inv.note,
                },
            });
            // Bu hisobga tushgan to‘lov keyingi hisoblarga (yoki avansga) qayta taqsimlanadi
            await allocateStudentInvoices(tx, inv.studentId);
        });
        return this.getOne(organizationId, id);
    }

    private async getOne(organizationId: string, id: string) {
        const inv = await this.prisma.invoice.findFirstOrThrow({
            where: { id, organizationId },
            include: {
                student: { select: { id: true, firstName: true, lastName: true, phone: true } },
                group: { select: { id: true, name: true } },
            },
        });
        return this.serialize(inv);
    }

    private serialize<T extends {
        amount: Prisma.Decimal; baseAmount: Prisma.Decimal; discountAmount: Prisma.Decimal; paidAmount: Prisma.Decimal;
        status: InvoiceStatus; dueDate: Date;
    }>(i: T) {
        const amount = num(i.amount);
        const paid = num(i.paidAmount);
        const open = i.status === InvoiceStatus.UNPAID || i.status === InvoiceStatus.PARTIAL;
        return {
            ...i,
            baseAmount: num(i.baseAmount),
            discountAmount: num(i.discountAmount),
            amount,
            paidAmount: paid,
            remaining: i.status === InvoiceStatus.CANCELLED ? 0 : Math.max(0, amount - paid),
            dueDate: i.dueDate.toISOString().slice(0, 10),
            overdue: open && i.dueDate < todayUtcDate(),
        };
    }
}
