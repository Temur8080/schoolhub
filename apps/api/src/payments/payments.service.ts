import { Injectable, NotFoundException, BadRequestException, } from '@nestjs/common';
import { PaymentProvider, PaymentStatus } from '@prisma/client';
import { toDataURL as qrToDataUrl } from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformSettingsService } from '../platform/platform-settings.service';
import { recordStudentBalanceAdjustment } from './student-balance.util';
import { tashkentDateTime, tashkentParts } from '../common/geo.util';
import { CreatePaymentDto, CreateInstallmentPlanDto, InitiateStudentPaymentDto, } from './payments.dto';
import { ClickPaymentService } from './providers/click.service';
import { PaymePaymentService } from './providers/payme.service';
import { UzumCheckoutService } from './providers/uzum-checkout.service';
import { UzumNasiyaService } from './providers/uzum-nasiya.service';
const GATEWAY_PROVIDERS: PaymentProvider[] = [
    PaymentProvider.PAYME,
    PaymentProvider.CLICK,
    PaymentProvider.UZUM,
    PaymentProvider.UZUM_NASIYA,
];
/** Kutilayotgan (PENDING) onlayn to‘lov ro‘yxatda shu muddatdan keyin ko‘rinmaydi */
const PENDING_LIST_TTL_MS = 60_000;
@Injectable()
export class PaymentsService {
    constructor(private prisma: PrismaService, private settings: PlatformSettingsService, private click: ClickPaymentService, private payme: PaymePaymentService, private uzum: UzumCheckoutService, private nasiya: UzumNasiyaService) { }
    async create(organizationId: string, dto: CreatePaymentDto) {
        const student = await this.prisma.student.findFirst({
            where: { id: dto.studentId, organizationId },
        });
        if (!student)
            throw new NotFoundException("O'quvchi topilmadi");
        if (!Number.isFinite(dto.amount) || dto.amount <= 0) {
            throw new BadRequestException("Summa noto'g'ri");
        }
        const payment = await this.createPaymentRecord(
            organizationId,
            dto.studentId,
            dto.amount,
            dto.provider,
            dto.description,
            student.phone,
            undefined,
            dto.paidAt,
        );
        const refreshed = await this.prisma.student.findUniqueOrThrow({
            where: { id: dto.studentId },
            select: { id: true, totalFee: true, paidAmount: true },
        });
        return {
            ...payment,
            student: {
                id: refreshed.id,
                totalFee: Number(refreshed.totalFee),
                paidAmount: Number(refreshed.paidAmount),
                debt: Math.max(0, Number(refreshed.totalFee) - Number(refreshed.paidAmount)),
            },
        };
    }
    async initiateForStudent(organizationId: string, studentId: string, dto: InitiateStudentPaymentDto) {
        if (!GATEWAY_PROVIDERS.includes(dto.provider)) {
            throw new BadRequestException('Faqat Click, Payme, Uzum yoki Uzum Nasiya orqali onlayn to‘lov mumkin');
        }
        const student = await this.prisma.student.findFirst({
            where: { id: studentId, organizationId },
            select: { id: true, totalFee: true, paidAmount: true, phone: true },
        });
        if (!student)
            throw new NotFoundException("O'quvchi topilmadi");
        const debt = Math.max(0, Number(student.totalFee) - Number(student.paidAmount));
        if (debt <= 0)
            throw new BadRequestException("Qarz yo'q");
        const pending = await this.prisma.payment.aggregate({
            where: {
                studentId,
                status: PaymentStatus.PENDING,
                provider: { in: GATEWAY_PROVIDERS },
            },
            _sum: { amount: true },
        });
        const pendingSum = Number(pending._sum.amount || 0);
        const available = Math.max(0, debt - pendingSum);
        if (available <= 0) {
            throw new BadRequestException('Jarayondagi onlayn to‘lovlar bor. Avval ularni yakunlang yoki bekor qiling.');
        }
        const amount = dto.amount != null ? Number(dto.amount) : available;
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new BadRequestException("Summa noto'g'ri");
        }
        if (amount > available + 0.01) {
            throw new BadRequestException(`Maksimal summa ${available.toLocaleString()} so‘m (qarz minus kutilayotgan to‘lovlar)`);
        }
        return this.createPaymentRecord(organizationId, studentId, amount, dto.provider, dto.description ??
            (dto.provider === PaymentProvider.UZUM_NASIYA
                ? 'Uzum Nasiya — bo‘lib to‘lash'
                : 'Onlayn to‘lov'), student.phone, dto.nasiyaPeriodMonths);
    }
    private async createPaymentRecord(organizationId: string, studentId: string, amount: number, provider: PaymentProvider, description?: string, phone?: string | null, nasiyaPeriodMonths?: number, paidAt?: string) {
        const offline = provider === PaymentProvider.CASH || provider === PaymentProvider.CARD;
        let paidAtDate: Date | null = null;
        if (offline) {
            if (paidAt) {
                let parsed: Date;
                if (/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) {
                    // Faqat sana kelsa: bugun bo‘lsa haqiqiy hozirgi vaqt, o‘tgan kun uchun vaqt noma’lum — 12:00
                    const [y, m, d] = paidAt.split('-').map(Number);
                    const today = tashkentParts();
                    const isToday = today.year === y && today.month === m && today.day === d;
                    parsed = isToday ? new Date() : tashkentDateTime(y, m, d, 12);
                }
                else {
                    parsed = new Date(paidAt);
                }
                if (Number.isNaN(parsed.getTime())) {
                    throw new BadRequestException('To‘lov sanasi noto‘g‘ri');
                }
                paidAtDate = parsed;
            }
            else {
                paidAtDate = new Date();
            }
        }
        // Naqd/karta ham, onlayn (keyin COMPLETED bo‘ladigan) to‘lov ham: avval qo‘lda kiritilgan balansni saqlab qo‘yamiz.
        await this.recordManualBalanceGap(organizationId, studentId);
        const payment = await this.prisma.payment.create({
            data: {
                organizationId,
                studentId,
                amount,
                provider,
                description,
                status: offline ? PaymentStatus.COMPLETED : PaymentStatus.PENDING,
                paidAt: paidAtDate,
            },
        });
        if (payment.status === PaymentStatus.COMPLETED) {
            await this.updateStudentPaidAmount(studentId);
            return payment;
        }
        if (GATEWAY_PROVIDERS.includes(provider)) {
            try {
                const checkout = await this.buildCheckout(organizationId, provider, payment.id, Number(payment.amount), studentId, description, phone, nasiyaPeriodMonths);
                return { ...payment, ...checkout };
            }
            catch (e) {
                await this.prisma.payment.update({
                    where: { id: payment.id },
                    data: { status: PaymentStatus.FAILED },
                });
                if (e instanceof BadRequestException)
                    throw e;
                const msg = e instanceof Error ? e.message : 'To‘lov boshlanmadi';
                if (msg === 'UZUM_NOT_CONFIGURED') {
                    throw new BadRequestException('Uzum Checkout sozlanmagan. Platformada terminal/API key kiriting.');
                }
                throw new BadRequestException(msg);
            }
        }
        if (provider === PaymentProvider.APELSIN) {
            throw new BadRequestException('Apelsin hali ulanmagan');
        }
        return payment;
    }
    private async buildCheckout(organizationId: string, provider: PaymentProvider, paymentId: string, amountSom: number, studentId: string, description?: string, phone?: string | null, nasiyaPeriodMonths?: number) {
        const org = await this.prisma.organization.findUniqueOrThrow({
            where: { id: organizationId },
            select: { slug: true, name: true },
        });
        const publicUrl = ((await this.settings.get('APP_PUBLIC_URL')) || '').replace(/\/$/, '');
        const returnUrl = publicUrl
            ? `${publicUrl}/api/v1/payments/return?paymentId=${paymentId}`
            : undefined;
        if (provider === PaymentProvider.CLICK) {
            const creds = await this.click.resolveOrg(org.slug);
            if (!creds) {
                throw new BadRequestException('Click sozlanmagan. Platformada Click merchant ma’lumotlarini kiriting.');
            }
            return {
                paymentUrl: this.click.buildCheckoutUrl(creds, paymentId, amountSom, returnUrl),
            };
        }
        if (provider === PaymentProvider.PAYME) {
            const creds = await this.payme.resolveOrg(org.slug);
            if (!creds) {
                throw new BadRequestException('Payme sozlanmagan. Platformada Payme merchant ma’lumotlarini kiriting.');
            }
            return {
                paymentUrl: this.payme.buildCheckoutUrl(creds, paymentId, amountSom),
            };
        }
        if (provider === PaymentProvider.UZUM) {
            const registered = await this.uzum.registerPayment({
                slug: org.slug,
                paymentId,
                studentId,
                amountSom,
                description,
                successUrl: returnUrl,
                failureUrl: returnUrl,
            });
            return {
                paymentUrl: registered.paymentUrl,
                uzumOrderId: registered.uzumOrderId,
            };
        }
        if (provider === PaymentProvider.UZUM_NASIYA) {
            if (!phone) {
                throw new BadRequestException('Nasiya uchun o‘quvchi telefoni kerak');
            }
            const started = await this.nasiya.startInstallment({
                slug: org.slug,
                paymentId,
                phone,
                amountSom,
                productName: `${org.name} — kurs to‘lovi`,
                preferredPeriodMonths: nasiyaPeriodMonths,
                returnUrl,
            });
            return {
                paymentUrl: started.paymentUrl,
                contractId: started.contractId,
                needsRegistration: started.needsRegistration,
                plans: started.plans,
            };
        }
        throw new BadRequestException('Provider qo‘llab-quvvatlanmaydi');
    }
    async confirmNasiya(organizationId: string, paymentId: string, studentId?: string) {
        const payment = await this.prisma.payment.findFirst({
            where: {
                id: paymentId,
                organizationId,
                provider: PaymentProvider.UZUM_NASIYA,
                ...(studentId ? { studentId } : {}),
            },
        });
        if (!payment)
            throw new NotFoundException("To'lov topilmadi");
        return this.nasiya.confirmAndComplete(paymentId);
    }
    async syncUzum(organizationId: string, paymentId: string, studentId?: string) {
        const payment = await this.prisma.payment.findFirst({
            where: {
                id: paymentId,
                organizationId,
                provider: PaymentProvider.UZUM,
                ...(studentId ? { studentId } : {}),
            },
        });
        if (!payment)
            throw new NotFoundException("To'lov topilmadi");
        return this.uzum.syncStatus(paymentId);
    }
    async createInstallmentPlan(dto: CreateInstallmentPlanDto) {
        const student = await this.prisma.student.findUnique({ where: { id: dto.studentId } });
        if (!student)
            throw new NotFoundException("O'quvchi topilmadi");
        const installmentAmount = dto.totalAmount / dto.installments;
        const records = [];
        for (let i = 0; i < dto.installments; i++) {
            const dueDate = new Date(dto.startDate);
            dueDate.setMonth(dueDate.getMonth() + i);
            records.push(await this.prisma.paymentInstallment.create({
                data: {
                    studentId: dto.studentId,
                    amount: installmentAmount,
                    dueDate,
                    status: PaymentStatus.PENDING,
                },
            }));
        }
        await this.prisma.student.update({
            where: { id: dto.studentId },
            data: { totalFee: dto.totalAmount },
        });
        return records;
    }
    async findByOrg(organizationId: string, page = 1, limit = 20, opts?: {
        status?: string;
        provider?: string;
        from?: string;
        to?: string;
        q?: string;
        branchId?: string;
        studentId?: string;
    }) {
        const skip = (page - 1) * limit;
        const from = opts?.from ? this.parseDay(opts.from) : undefined;
        const to = opts?.to ? this.parseDay(opts.to, true) : undefined;
        const q = opts?.q?.trim();
        const studentWhere: Record<string, unknown> = {};
        if (opts?.branchId) {
            studentWhere.OR = [{ branchId: opts.branchId }, { branchId: null }];
        }
        if (q) {
            const nameOrPhone = [
                { firstName: { contains: q, mode: 'insensitive' } },
                { lastName: { contains: q, mode: 'insensitive' } },
                { phone: { contains: q } },
            ];
            if (studentWhere.OR) {
                studentWhere.AND = [{ OR: studentWhere.OR }, { OR: nameOrPhone }];
                delete studentWhere.OR;
            }
            else {
                studentWhere.OR = nameOrPhone;
            }
        }
        const dateFilter = from || to
            ? {
                OR: [
                    { paidAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } },
                    { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } },
                ],
            }
            : {};
        const where: Record<string, unknown> = {
            organizationId,
            ...(opts?.studentId ? { studentId: opts.studentId } : {}),
            ...(opts?.status ? { status: opts.status as PaymentStatus } : {}),
            ...(opts?.provider ? { provider: opts.provider as PaymentProvider } : {}),
            ...dateFilter,
            ...(Object.keys(studentWhere).length ? { student: studentWhere } : {}),
        };
        // Kutilayotgan onlayn to‘lovlar: 1 daqiqadan keyin ro‘yxatdan chiqadi
        where.NOT = {
            status: PaymentStatus.PENDING,
            createdAt: { lt: new Date(Date.now() - PENDING_LIST_TTL_MS) },
        };
        // syncBalanceGaps list yo‘lida chaqirilmaydi — sekinlashtirardi (N+1).
        // Tartib ekranda ko‘rinadigan vaqt bo‘yicha (paidAt, bo‘lmasa createdAt).
        // Prisma orderBy paidAt da null qiymatlarni tepaga chiqaradi, shuning uchun xotirada saralaymiz.
        const rows = await this.prisma.payment.findMany({
            where,
            select: { id: true, paidAt: true, createdAt: true },
        });
        rows.sort((a, b) => {
            const diff = (b.paidAt ?? b.createdAt).getTime() - (a.paidAt ?? a.createdAt).getTime();
            return diff !== 0 ? diff : b.createdAt.getTime() - a.createdAt.getTime();
        });
        const total = rows.length;
        const pageIds = rows.slice(skip, skip + limit).map((r) => r.id);
        const fetched = pageIds.length
            ? await this.prisma.payment.findMany({
                where: { id: { in: pageIds } },
                include: {
                    student: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            phone: true,
                            group: { select: { name: true } },
                        },
                    },
                },
            })
            : [];
        const byId = new Map(fetched.map((p) => [p.id, p]));
        const data = pageIds.map((id) => byId.get(id)).filter((p): p is (typeof fetched)[number] => Boolean(p));
        return { data, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
    }

    async getStudentPayments(organizationId: string, studentId: string) {
        const student = await this.prisma.student.findFirst({
            where: { id: studentId, organizationId },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                totalFee: true,
                paidAmount: true,
                payToken: true,
                group: { select: { id: true, name: true } },
            },
        });
        if (!student)
            throw new NotFoundException("O'quvchi topilmadi");
        const payments = await this.prisma.payment.findMany({
            where: { organizationId, studentId },
            orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
            take: 100,
        });
        const totalFee = Number(student.totalFee);
        const paidAmount = Number(student.paidAmount);
        const publicUrl = ((await this.settings.get('APP_PUBLIC_URL')) || '').replace(/\/$/, '');
        const payUrl = publicUrl
            ? `${publicUrl}/pay/s/${student.payToken}`
            : `/pay/s/${student.payToken}`;
        const qrDataUrl = await qrToDataUrl(payUrl, {
            errorCorrectionLevel: 'M',
            margin: 1,
            width: 220,
            color: { dark: '#111111', light: '#ffffff' },
        });
        return {
            student: {
                id: student.id,
                firstName: student.firstName,
                lastName: student.lastName,
                phone: student.phone,
                group: student.group,
                totalFee,
                paidAmount,
                debt: Math.max(0, totalFee - paidAmount),
                payToken: student.payToken,
                payUrl,
                qrDataUrl,
            },
            payments: payments.map((p) => ({
                id: p.id,
                amount: Number(p.amount),
                provider: p.provider,
                status: p.status,
                description: p.description,
                paidAt: p.paidAt,
                createdAt: p.createdAt,
            })),
        };
    }

    private async syncBalanceGaps(organizationId: string) {
        const students = await this.prisma.student.findMany({
            where: { organizationId, paidAmount: { gt: 0 } },
            select: { id: true, paidAmount: true },
        });
        let created = 0;
        for (const s of students) {
            const agg = await this.prisma.payment.aggregate({
                where: { studentId: s.id, status: PaymentStatus.COMPLETED },
                _sum: { amount: true },
            });
            const recorded = Number(agg._sum.amount || 0);
            const target = Number(s.paidAmount);
            const gap = Math.round((target - recorded) * 100) / 100;
            if (gap > 0) {
                await this.prisma.payment.create({
                    data: {
                        organizationId,
                        studentId: s.id,
                        amount: gap,
                        provider: PaymentProvider.CASH,
                        status: PaymentStatus.COMPLETED,
                        paidAt: new Date(),
                        description: 'Balansdan sinxronlash',
                    },
                });
                created += 1;
            }
        }
        return created;
    }

    async getSummary(organizationId: string, fromStr?: string, toStr?: string, branchId?: string) {
        const from = fromStr ? this.parseDay(fromStr) : undefined;
        const to = toStr ? this.parseDay(toStr, true) : undefined;
        const dateFilter = from || to
            ? {
                OR: [
                    { paidAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } },
                    { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } },
                ],
            }
            : {};
        const studentFilter = branchId
            ? { student: { OR: [{ branchId }, { branchId: null }] } }
            : {};
        const baseWhere = { organizationId, ...dateFilter, ...studentFilter };

        const [completedAgg, byStatus, byProvider, debtStats, pendingCount] = await Promise.all([
            this.prisma.payment.aggregate({
                where: { ...baseWhere, status: PaymentStatus.COMPLETED },
                _sum: { amount: true },
                _count: true,
            }),
            this.prisma.payment.groupBy({
                by: ['status'],
                where: baseWhere,
                _count: { _all: true },
                _sum: { amount: true },
            }),
            this.prisma.payment.groupBy({
                by: ['provider'],
                where: { ...baseWhere, status: PaymentStatus.COMPLETED },
                _count: { _all: true },
                _sum: { amount: true },
            }),
            this.getDebtStats(organizationId, branchId),
            this.prisma.payment.count({
                where: {
                    organizationId,
                    status: PaymentStatus.PENDING,
                    createdAt: { gte: new Date(Date.now() - PENDING_LIST_TTL_MS) },
                    ...studentFilter,
                },
            }),
        ]);

        return {
            period: {
                from: fromStr ?? null,
                to: toStr ?? null,
            },
            completedAmount: Number(completedAgg._sum.amount || 0),
            completedCount: completedAgg._count,
            pendingCount,
            debtorsCount: debtStats.debtorsCount,
            totalDebt: debtStats.totalDebt,
            byStatus: byStatus.map((r) => ({
                status: r.status,
                count: r._count._all,
                amount: Number(r._sum.amount || 0),
            })),
            byProvider: byProvider.map((r) => ({
                provider: r.provider,
                count: r._count._all,
                amount: Number(r._sum.amount || 0),
            })),
            generatedAt: new Date().toISOString(),
        };
    }

    /** Faqat summary uchun — ism/join yo‘q. */
    private async getDebtStats(organizationId: string, branchId?: string) {
        const rows = await this.prisma.student.findMany({
            where: {
                organizationId,
                status: { in: ['ENROLLED', 'ACTIVE'] },
                ...(branchId ? { branchId } : {}),
            },
            select: { totalFee: true, paidAmount: true },
        });
        let debtorsCount = 0;
        let totalDebt = 0;
        for (const s of rows) {
            const debt = Number(s.totalFee) - Number(s.paidAmount);
            if (debt > 0) {
                debtorsCount += 1;
                totalDebt += debt;
            }
        }
        return { debtorsCount, totalDebt };
    }

    async getDebtors(organizationId: string, branchId?: string) {
        return this.prisma.student
            .findMany({
            where: {
                organizationId,
                status: { in: ['ENROLLED', 'ACTIVE'] },
                ...(branchId ? { branchId } : {}),
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                totalFee: true,
                paidAmount: true,
                group: { select: { name: true } },
            },
        })
            .then((students) => students
            .map((s) => ({
            ...s,
            totalFee: Number(s.totalFee),
            paidAmount: Number(s.paidAmount),
            debt: Number(s.totalFee) - Number(s.paidAmount),
        }))
            .filter((s) => s.debt > 0)
            .sort((a, b) => b.debt - a.debt));
    }

    async getGroupBalances(organizationId: string, branchId?: string) {
        const branchWhere = branchId
            ? { OR: [{ branchId }, { branchId: null }] }
            : {};
        const [groups, students] = await Promise.all([
            this.prisma.group.findMany({
                where: { organizationId, ...branchWhere },
                select: { id: true, name: true, category: true, isActive: true },
                orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
            }),
            this.prisma.student.findMany({
                where: {
                    organizationId,
                    status: { in: ['ENROLLED', 'ACTIVE', 'SUSPENDED', 'GRADUATED'] },
                    ...branchWhere,
                },
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    phone: true,
                    totalFee: true,
                    paidAmount: true,
                    groupId: true,
                },
                orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
            }),
        ]);

        const byGroup = new Map<string, typeof students>();
        const ungrouped: typeof students = [];
        for (const student of students) {
            if (!student.groupId) {
                ungrouped.push(student);
                continue;
            }
            const list = byGroup.get(student.groupId) ?? [];
            list.push(student);
            byGroup.set(student.groupId, list);
        }

        const mapStudent = (s: (typeof students)[number]) => {
            const totalFee = Number(s.totalFee);
            const paidAmount = Number(s.paidAmount);
            const debt = Math.max(0, totalFee - paidAmount);
            const payStatus = debt <= 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID';
            return {
                id: s.id,
                firstName: s.firstName,
                lastName: s.lastName,
                phone: s.phone,
                totalFee,
                paidAmount,
                debt,
                payStatus,
            };
        };

        const summarize = (id: string, name: string, category: string | null, isActive: boolean, rows: typeof students) => {
            const list = rows.map(mapStudent);
            const debtors = list.filter((s) => s.debt > 0).length;
            const partial = list.filter((s) => s.payStatus === 'PARTIAL').length;
            const paid = list.filter((s) => s.payStatus === 'PAID').length;
            const totalDebt = list.reduce((sum, s) => sum + s.debt, 0);
            return {
                id,
                name,
                category,
                isActive,
                studentCount: list.length,
                debtors,
                partial,
                paid,
                totalDebt,
                students: list.sort((a, b) => b.debt - a.debt || a.lastName.localeCompare(b.lastName, 'uz')),
            };
        };

        const result = groups.map((g) => summarize(g.id, g.name, g.category, g.isActive, byGroup.get(g.id) ?? []));
        if (ungrouped.length) {
            result.push(summarize('__none__', 'Guruhsiz', null, true, ungrouped));
        }
        return { groups: result };
    }

    private parseDay(dateStr: string, endOfDay = false): Date {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
        const d = m
            ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
            : (() => {
                const parsed = new Date(dateStr);
                return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
            })();
        if (endOfDay)
            d.setHours(23, 59, 59, 999);
        else
            d.setHours(0, 0, 0, 0);
        return d;
    }

    async getAvailableProviders(organizationId: string) {
        const org = await this.prisma.organization.findUniqueOrThrow({
            where: { id: organizationId },
            select: { slug: true },
        });
        const [click, payme, uzum, nasiya] = await Promise.all([
            this.click.resolveOrg(org.slug),
            this.payme.resolveOrg(org.slug),
            this.uzum.resolveOrg(org.slug),
            this.nasiya.resolveOrg(org.slug),
        ]);
        const mockUzum = await this.settings.getBool('UZUM_MOCK', false);
        const mockNasiya = (await this.settings.getBool('UZUM_NASIYA_MOCK', false)) || mockUzum;
        return {
            click: Boolean(click),
            payme: Boolean(payme),
            uzum: Boolean(uzum) || mockUzum,
            nasiya: Boolean(nasiya) || mockNasiya,
            providers: [
                ...(click ? [PaymentProvider.CLICK] : []),
                ...(payme ? [PaymentProvider.PAYME] : []),
                ...(uzum || mockUzum ? [PaymentProvider.UZUM] : []),
                ...(nasiya || mockNasiya ? [PaymentProvider.UZUM_NASIYA] : []),
            ],
        };
    }
    /**
     * O‘quvchi kartasidagi "To‘langan" summa to‘lov yozuvlaridan farq qilsa (qo‘lda kiritilgan
     * yoki o‘zgartirilgan), farqni tuzatish yozuvi sifatida saqlaydi. Aks holda keyingi to‘lovda
     * `updateStudentPaidAmount` qo‘lda kiritilgan qismni yo‘qotardi. Yangi to‘lov yozuvi
     * yaratilishidan OLDIN chaqiriladi.
     */
    private async recordManualBalanceGap(organizationId: string, studentId: string) {
        const student = await this.prisma.student.findUnique({
            where: { id: studentId },
            select: { createdAt: true },
        });
        if (!student)
            return;
        await recordStudentBalanceAdjustment(this.prisma, {
            organizationId,
            studentId,
            increaseLabel: 'Boshlang‘ich balans (qo‘lda kiritilgan)',
            increasePaidAt: student.createdAt,
        });
    }
    private async updateStudentPaidAmount(studentId: string) {
        const result = await this.prisma.payment.aggregate({
            where: { studentId, status: PaymentStatus.COMPLETED },
            _sum: { amount: true },
        });
        await this.prisma.student.update({
            where: { id: studentId },
            data: { paidAmount: result._sum.amount || 0 },
        });
    }
}
