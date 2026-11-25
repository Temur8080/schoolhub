import { Injectable, Logger } from '@nestjs/common';
import {
    PaymentProvider,
    PaymentStatus,
    PracticalWalkInStatus,
    Prisma,
    Student,
    WalkInPaymentMethod,
} from '@prisma/client';
import { normalizePhone } from '@avtomaktab/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformSettingsService } from '../../platform/platform-settings.service';

/**
 * Paynet merchant API (JSON-RPC 2.0, HTTP Basic auth).
 *
 * Model: ko'p martalik to'lov (balansni to'ldirish). Mijoz Paynet terminali/ilovasida
 * o'quvchi telefon raqamini (yoki o'quvchi ID) kiritadi; har bir PerformTransaction
 * o'quvchiga yangi COMPLETED Payment yaratadi va paidAmount shu summaga oshiriladi.
 * paidAmount qayta hisoblanmaydi: u qo'lda kiritilgan summalarni ham o'z ichiga olishi mumkin.
 *
 * Summalar tiyinda keladi va qaytariladi. Vaqt formati: "yyyy-MM-dd HH:mm:ss" (Toshkent).
 * ChangePassword: Paynet birinchi ulanishda parolni almashtiradi; yangi parol
 * tashkilotning PAYNET_PASSWORD sozlamasiga saqlanadi (eski parol shu zahoti ishlamaydi).
 */

export type OrgPaynetCreds = {
    organizationId: string;
    slug: string;
    username: string;
    password: string;
    serviceId: number | null;
    /** Paynet ilovasini ochadigan havola (masalan https://app.paynet.uz/?m=55243) */
    appUrl: string | null;
};

type RpcBody = {
    jsonrpc?: string;
    id?: number | string | null;
    method?: string;
    params?: Record<string, unknown>;
};

/** Paynet xato kodlari */
export const PAYNET_ERR = {
    SYSTEM: 102,
    UNKNOWN: 103,
    TRN_EXISTS: 201,
    TRN_ALREADY_CANCELLED: 202,
    TRN_NOT_FOUND: 203,
    CLIENT_NOT_FOUND: 302,
    PARAM_VALIDATION_1: 401,
    SERVICE_NOT_FOUND: 305,
    MISSING_PARAMS: 411,
    INVALID_LOGIN: 412,
    INVALID_AMOUNT: 413,
    INVALID_DATE: 414,
    METHOD_NOT_FOUND: -32601,
    INVALID_REQUEST: -32600,
} as const;

/** Paynet orqali to'lanadigan tashqi amaliy chek (walk-in) */
type PaynetWalkIn = {
    id: string;
    amount: Prisma.Decimal;
    receiptNumber: string;
    customerName: string;
    customerPhone: string | null;
};

const UUID_RE =/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TASHKENT_OFFSET_MS = 5 * 3600 * 1000;

class PaynetError extends Error {
    constructor(public code: number, message: string) {
        super(message);
    }
}

@Injectable()
export class PaynetPaymentService {
    private readonly logger = new Logger(PaynetPaymentService.name);

    constructor(private prisma: PrismaService, private settings: PlatformSettingsService) { }

    async resolveOrg(slug: string): Promise<OrgPaynetCreds | null> {
        const org = await this.prisma.organization.findUnique({
            where: { slug },
            select: { id: true, slug: true },
        });
        if (!org) return null;
        const ctx = { organizationId: org.id };
        const username = await this.settings.resolve('PAYNET_USERNAME', ctx);
        const password = await this.settings.resolve('PAYNET_PASSWORD', ctx);
        if (!username || !password) return null;
        const sid = await this.settings.resolve('PAYNET_SERVICE_ID', ctx);
        const serviceId = sid && /^\d+$/.test(sid.trim()) ? Number(sid.trim()) : null;
        const appUrl = PaynetPaymentService.safeAppUrl(await this.settings.resolve('PAYNET_APP_URL', ctx));
        return { organizationId: org.id, slug: org.slug, username, password, serviceId, appUrl };
    }

    /** Faqat https://*.paynet.uz havolalarini qabul qilamiz (boshqa saytga yo'naltirib bo'lmasin) */
    static safeAppUrl(raw: string | null | undefined): string | null {
        if (!raw?.trim()) return null;
        try {
            const u = new URL(raw.trim());
            if (u.protocol !== 'https:') return null;
            if (u.hostname !== 'paynet.uz' && !u.hostname.endsWith('.paynet.uz')) return null;
            return u.toString();
        } catch {
            return null;
        }
    }

    private checkBasicAuth(authHeader: string | undefined, creds: OrgPaynetCreds): boolean {
        if (!authHeader?.startsWith('Basic ')) return false;
        try {
            const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
            const idx = decoded.indexOf(':');
            if (idx < 0) return false;
            return decoded.slice(0, idx) === creds.username && decoded.slice(idx + 1) === creds.password;
        } catch {
            return false;
        }
    }

    async handleRpc(slug: string, authHeader: string | undefined, body: RpcBody) {
        const id = body?.id ?? null;
        if (!body || typeof body !== 'object' || typeof body.method !== 'string') {
            return this.error(id, PAYNET_ERR.INVALID_REQUEST, 'Invalid Request');
        }
        const creds = await this.resolveOrg(slug);
        if (!creds || !this.checkBasicAuth(authHeader, creds)) {
            return this.error(id, PAYNET_ERR.INVALID_LOGIN, 'Invalid login or password');
        }
        const params = (body.params && typeof body.params === 'object' ? body.params : {}) as Record<string, unknown>;
        try {
            let result: unknown;
            switch (body.method) {
                case 'GetInformation':
                    result = await this.getInformation(creds, params);
                    break;
                case 'PerformTransaction':
                    result = await this.performTransaction(creds, params);
                    break;
                case 'CheckTransaction':
                    result = await this.checkTransaction(creds, params);
                    break;
                case 'CancelTransaction':
                    result = await this.cancelTransaction(creds, params);
                    break;
                case 'GetStatement':
                    result = await this.getStatement(creds, params);
                    break;
                case 'ChangePassword':
                    result = await this.changePassword(creds, params);
                    break;
                default:
                    return this.error(id, PAYNET_ERR.METHOD_NOT_FOUND, 'Method not found');
            }
            return { jsonrpc: '2.0', id, result };
        } catch (e) {
            if (e instanceof PaynetError) return this.error(id, e.code, e.message);
            this.logger.error(`Paynet ${body.method} failed: ${(e as Error).message}`);
            return this.error(id, PAYNET_ERR.SYSTEM, 'System error');
        }
    }

    // ---------- methods ----------

    private async getInformation(creds: OrgPaynetCreds, params: Record<string, unknown>) {
        this.checkService(creds, params, true);
        const payee = await this.findPayee(creds, params.fields);
        return {
            status: '0',
            timestamp: this.ts(new Date()),
            fields: payee.kind === 'walkIn'
                ? this.walkInFields(payee.walkIns[0])
                : await this.studentFields(payee.student),
        };
    }

    private async performTransaction(creds: OrgPaynetCreds, params: Record<string, unknown>) {
        const trnId = this.requireTrnId(params);
        const serviceId = this.checkService(creds, params, true);
        const amountTiyin = Number(params.amount);
        if (params.amount === undefined || params.amount === null || params.amount === '') {
            throw new PaynetError(PAYNET_ERR.MISSING_PARAMS, 'amount is required');
        }
        if (!Number.isFinite(amountTiyin) || amountTiyin <= 0 || !Number.isInteger(amountTiyin)) {
            throw new PaynetError(PAYNET_ERR.INVALID_AMOUNT, 'Invalid amount');
        }
        const trnTime = this.parseTime(params.transactionTime, false);

        const existing = await this.prisma.paymentPaynetTxn.findUnique({
            where: { organizationId_paynetTrnId: { organizationId: creds.organizationId, paynetTrnId: trnId } },
        });
        if (existing) throw new PaynetError(PAYNET_ERR.TRN_EXISTS, 'Transaction already exists');

        // Avval to'lanmagan tashqi amaliy chek: shu telefonda summasi aynan mos keladigan (eng eski) chek.
        // Telefon o'quvchiga ham tegishli bo'lsa ham, summa chek summasiga teng bo'lsa to'lov chekka yoziladi;
        // aks holda o'quvchi hisobiga tushadi.
        const walkIns = await this.findWalkIns(creds, params.fields);
        const walkIn = walkIns.find((w) => Math.round(Number(w.amount) * 100) === amountTiyin);
        if (walkIn) {
            return this.performWalkInTransaction(creds, walkIn, trnId, serviceId, amountTiyin, trnTime);
        }
        const student = await this.findStudentOrNull(creds, params.fields);
        if (!student) {
            // Telefonda kutilayotgan chek bor, lekin summa mos emas
            if (walkIns.length > 0) throw new PaynetError(PAYNET_ERR.INVALID_AMOUNT, 'Invalid amount');
            throw new PaynetError(PAYNET_ERR.CLIENT_NOT_FOUND, 'Client not found');
        }
        const amountSom = new Prisma.Decimal(amountTiyin).div(100);

        try {
            const txn = await this.prisma.$transaction(async (tx) => {
                const payment = await tx.payment.create({
                    data: {
                        organizationId: creds.organizationId,
                        studentId: student.id,
                        amount: amountSom,
                        provider: PaymentProvider.PAYNET,
                        status: PaymentStatus.COMPLETED,
                        externalId: trnId,
                        description: 'Paynet',
                        paidAt: new Date(),
                    },
                });
                const created = await tx.paymentPaynetTxn.create({
                    data: {
                        organizationId: creds.organizationId,
                        paymentId: payment.id,
                        paynetTrnId: trnId,
                        serviceId,
                        amount: amountSom,
                        state: 1,
                        transactionTime: trnTime,
                    },
                });
                await tx.student.update({
                    where: { id: student.id },
                    data: { paidAmount: { increment: amountSom } },
                });
                return created;
            });
            const fresh = await this.prisma.student.findUniqueOrThrow({ where: { id: student.id } });
            return {
                timestamp: this.ts(txn.createTime),
                providerTrnId: txn.id,
                fields: await this.studentFields(fresh),
            };
        } catch (e) {
            // parallel duplicate: unique (organizationId, paynetTrnId)
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                throw new PaynetError(PAYNET_ERR.TRN_EXISTS, 'Transaction already exists');
            }
            throw e;
        }
    }

    /**
     * Tashqi amaliy chek (walk-in) Paynet orqali to'lanadi: summa chek summasiga aynan teng bo'lishi shart.
     * Chek PENDING_PAYMENT dan PAID ga o'tadi va to'lov usuli PAYNET bo'ladi (chekda "Jami (Paynet)").
     * Kutilayotgan Click to'lov yozuvi (walkInId unikal) bo'lsa, shu yozuv Paynet to'loviga aylantiriladi.
     */
    private async performWalkInTransaction(
        creds: OrgPaynetCreds,
        walkIn: PaynetWalkIn,
        trnId: string,
        serviceId: number | null,
        amountTiyin: number,
        trnTime: Date | null,
    ) {
        const expectedTiyin = Math.round(Number(walkIn.amount) * 100);
        if (amountTiyin !== expectedTiyin) {
            throw new PaynetError(PAYNET_ERR.INVALID_AMOUNT, 'Invalid amount');
        }
        const amountSom = new Prisma.Decimal(walkIn.amount);
        const paidAt = new Date();
        try {
            const txn = await this.prisma.$transaction(async (tx) => {
                // Parallel to'lovlardan himoya: faqat hali to'lanmagan chek "egallanadi"
                const claimed = await tx.practicalWalkIn.updateMany({
                    where: { id: walkIn.id, status: PracticalWalkInStatus.PENDING_PAYMENT },
                    data: {
                        status: PracticalWalkInStatus.PAID,
                        paidAt,
                        paymentMethod: WalkInPaymentMethod.PAYNET,
                    },
                });
                if (claimed.count !== 1) {
                    throw new PaynetError(PAYNET_ERR.CLIENT_NOT_FOUND, 'Client not found');
                }
                const data = {
                    organizationId: creds.organizationId,
                    amount: amountSom,
                    provider: PaymentProvider.PAYNET,
                    status: PaymentStatus.COMPLETED,
                    externalId: trnId,
                    description: `Tashqi amaliy ${walkIn.receiptNumber} — ${walkIn.customerName} (Paynet)`,
                    paidAt,
                };
                const payment = await tx.payment.upsert({
                    where: { walkInId: walkIn.id },
                    update: data,
                    create: { ...data, walkInId: walkIn.id },
                });
                return tx.paymentPaynetTxn.create({
                    data: {
                        organizationId: creds.organizationId,
                        paymentId: payment.id,
                        paynetTrnId: trnId,
                        serviceId,
                        amount: amountSom,
                        state: 1,
                        transactionTime: trnTime,
                    },
                });
            });
            return {
                timestamp: this.ts(txn.createTime),
                providerTrnId: txn.id,
                fields: this.walkInFields(walkIn, true),
            };
        } catch (e) {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                throw new PaynetError(PAYNET_ERR.TRN_EXISTS, 'Transaction already exists');
            }
            throw e;
        }
    }

    private async checkTransaction(creds: OrgPaynetCreds, params: Record<string, unknown>) {
        const trnId = this.requireTrnId(params);
        this.checkService(creds, params, false);
        const txn = await this.findTxn(creds, trnId);
        return {
            transactionState: txn.state,
            timestamp: this.ts(txn.state === 2 && txn.cancelTime ? txn.cancelTime : txn.createTime),
            providerTrnId: txn.id,
        };
    }

    private async cancelTransaction(creds: OrgPaynetCreds, params: Record<string, unknown>) {
        const trnId = this.requireTrnId(params);
        this.checkService(creds, params, false);
        const txn = await this.findTxn(creds, trnId);
        if (txn.state === 2) {
            throw new PaynetError(PAYNET_ERR.TRN_ALREADY_CANCELLED, 'Transaction already cancelled');
        }
        const cancelled = await this.prisma.$transaction(async (tx) => {
            const updated = await tx.paymentPaynetTxn.update({
                where: { id: txn.id },
                data: { state: 2, cancelTime: new Date() },
            });
            const payment = await tx.payment.update({
                where: { id: txn.paymentId },
                data: { status: PaymentStatus.REFUNDED, paidAt: null },
            });
            if (payment.studentId) await this.decrementPaid(tx, payment.studentId, txn.amount);
            if (payment.walkInId) {
                // Tashqi amaliy chek yana to'lanmagan holatga qaytadi (QR orqali qayta to'lash mumkin)
                await tx.practicalWalkIn.updateMany({
                    where: { id: payment.walkInId, status: PracticalWalkInStatus.PAID },
                    data: {
                        status: PracticalWalkInStatus.PENDING_PAYMENT,
                        paidAt: null,
                        paymentMethod: WalkInPaymentMethod.CLICK,
                    },
                });
            }
            return updated;
        });
        return {
            providerTrnId: cancelled.id,
            timestamp: this.ts(cancelled.cancelTime ?? new Date()),
            transactionState: 2,
        };
    }

    private async getStatement(creds: OrgPaynetCreds, params: Record<string, unknown>) {
        this.checkService(creds, params, false);
        const from = this.parseTime(params.dateFrom, true)!;
        const to = this.parseTime(params.dateTo, true)!;
        const rows = await this.prisma.paymentPaynetTxn.findMany({
            where: {
                organizationId: creds.organizationId,
                state: 1,
                createTime: { gte: from, lte: to },
            },
            orderBy: { id: 'asc' },
        });
        const onlyIds = params.onlyTransactionId === true;
        return {
            statements: rows.map((r) =>
                onlyIds
                    ? { transactionId: this.trnIdOut(r.paynetTrnId) }
                    : {
                        amount: Math.round(Number(r.amount) * 100),
                        providerTrnId: r.id,
                        transactionId: this.trnIdOut(r.paynetTrnId),
                        timestamp: this.ts(r.createTime),
                    }),
        };
    }

    private async changePassword(creds: OrgPaynetCreds, params: Record<string, unknown>) {
        const raw = params.password ?? params.newPassword;
        if (raw === undefined || raw === null || String(raw) === '') {
            throw new PaynetError(PAYNET_ERR.MISSING_PARAMS, 'password is required');
        }
        const password = String(raw);
        if (password.length < 8 || password.length > 128 || password.includes(':')) {
            // Basic auth "user:pass" formatida ':' parolda bo'lmasligi kerak
            throw new PaynetError(PAYNET_ERR.PARAM_VALIDATION_1, 'Invalid password');
        }
        await this.settings.updateMany('ORGANIZATION', creds.organizationId, { PAYNET_PASSWORD: password }, 'paynet:ChangePassword');
        this.logger.log(`Paynet password changed for org ${creds.slug}`);
        return 'success';
    }

    // ---------- helpers ----------

    private error(id: unknown, code: number, message: string) {
        return { jsonrpc: '2.0', id, error: { code, message } };
    }

    private requireTrnId(params: Record<string, unknown>): string {
        const raw = params.transactionId;
        if (raw === undefined || raw === null || String(raw).trim() === '') {
            throw new PaynetError(PAYNET_ERR.MISSING_PARAMS, 'transactionId is required');
        }
        return String(raw).trim();
    }

    /** Paynet transactionId odatda son; raqamli bo'lsa son qilib qaytaramiz */
    private trnIdOut(v: string): string | number {
        return /^\d{1,15}$/.test(v) ? Number(v) : v;
    }

    private checkService(creds: OrgPaynetCreds, params: Record<string, unknown>, required: boolean): number | null {
        const raw = params.serviceId;
        if (raw === undefined || raw === null || raw === '') {
            if (required) throw new PaynetError(PAYNET_ERR.MISSING_PARAMS, 'serviceId is required');
            return null;
        }
        const sid = Number(raw);
        if (!Number.isInteger(sid)) throw new PaynetError(PAYNET_ERR.SERVICE_NOT_FOUND, 'Service not found');
        if (creds.serviceId !== null && sid !== creds.serviceId) {
            throw new PaynetError(PAYNET_ERR.SERVICE_NOT_FOUND, 'Service not found');
        }
        return sid;
    }

    private async findTxn(creds: OrgPaynetCreds, trnId: string) {
        const txn = await this.prisma.paymentPaynetTxn.findUnique({
            where: { organizationId_paynetTrnId: { organizationId: creds.organizationId, paynetTrnId: trnId } },
        });
        if (!txn) throw new PaynetError(PAYNET_ERR.TRN_NOT_FOUND, 'Transaction not found');
        return txn;
    }

    /** fields ichidagi bo'sh bo'lmagan qiymatlar (telefon, o'quvchi ID yoki chek raqami) */
    private fieldValues(fields: unknown): string[] {
        if (!fields || typeof fields !== 'object') {
            throw new PaynetError(PAYNET_ERR.MISSING_PARAMS, 'fields is required');
        }
        const values = Object.values(fields as Record<string, unknown>)
            .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
            .map((v) => String(v).trim());
        if (values.length === 0) throw new PaynetError(PAYNET_ERR.MISSING_PARAMS, 'Client identifier is required');
        return values;
    }

    /**
     * Avval o'quvchi (telefon/ID), topilmasa to'lanmagan tashqi amaliy chek (mijoz telefoni).
     * Eslatma: telefon o'quvchiga ham tegishli bo'lsa, to'lov o'quvchi hisobiga tushadi (o'quvchi ustun).
     */
    private async findPayee(
        creds: OrgPaynetCreds,
        fields: unknown,
    ): Promise<
        | { kind: 'student'; student: Student }
        | { kind: 'walkIn'; walkIns: PaynetWalkIn[] }
    > {
        const student = await this.findStudentOrNull(creds, fields);
        if (student) return { kind: 'student', student };
        const walkIns = await this.findWalkIns(creds, fields);
        if (walkIns.length > 0) return { kind: 'walkIn', walkIns };
        throw new PaynetError(PAYNET_ERR.CLIENT_NOT_FOUND, 'Client not found');
    }

    /**
     * Paynet mijoz ID — 12 xonali telefon (998XXXXXXXXX). Shu telefondagi hali to'lanmagan
     * (PENDING_PAYMENT) cheklar eskisidan boshlab qaytariladi. To'langan chek uchun "mijoz topilmadi".
     * Telefon bazada turli ko'rinishda bo'lishi mumkin (+998.., 90 123 ..), shuning uchun normallashtirib solishtiriladi.
     */
    private async findWalkIns(creds: OrgPaynetCreds, fields: unknown): Promise<PaynetWalkIn[]> {
        const wanted = new Set<string>();
        for (const value of this.fieldValues(fields)) {
            const id = PaynetPaymentService.walkInClientId(value);
            if (id) wanted.add(id);
        }
        if (wanted.size === 0) return [];
        const pending = await this.prisma.practicalWalkIn.findMany({
            where: {
                organizationId: creds.organizationId,
                status: PracticalWalkInStatus.PENDING_PAYMENT,
                customerPhone: { not: null },
            },
            orderBy: { createdAt: 'asc' },
            select: { id: true, amount: true, receiptNumber: true, customerName: true, customerPhone: true },
        });
        return pending.filter((w) => {
            const id = PaynetPaymentService.walkInClientId(w.customerPhone);
            return id !== null && wanted.has(id);
        });
    }

    /** Telefondan Paynet mijoz ID (12 raqam): "+998 33 240 80 80" → "998332408080"; noto'g'ri bo'lsa null */
    static walkInClientId(phone: string | null | undefined): string | null {
        if (!phone) return null;
        try {
            return normalizePhone(phone).replace(/\D/g, '');
        } catch {
            return null;
        }
    }

    private walkInFields(w: PaynetWalkIn, paid = false) {
        const due = paid ? 0 : Math.round(Number(w.amount));
        return {
            name: w.customerName.trim().toUpperCase().slice(0, 60),
            contract: w.receiptNumber,
            balance: -due,
            amount_due: `${String(due).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so'm`,
        };
    }

    /** fields ichidagi birinchi bo'sh bo'lmagan qiymat: telefon yoki o'quvchi ID */
    private async findStudentOrNull(creds: OrgPaynetCreds, fields: unknown) {
        const values = this.fieldValues(fields);

        for (const value of values) {
            if (UUID_RE.test(value)) {
                const s = await this.prisma.student.findFirst({
                    where: { id: value, organizationId: creds.organizationId },
                });
                if (s) return s;
                continue;
            }
            let phone: string | null = null;
            try {
                phone = normalizePhone(value);
            } catch {
                phone = null;
            }
            if (phone) {
                const s = await this.prisma.student.findUnique({
                    where: { organizationId_phone: { organizationId: creds.organizationId, phone } },
                });
                if (s) return s;
            }
        }
        return null;
    }

    /**
     * Paynet'ga qaytariladigan mijoz maydonlari:
     *  name       — "FAMILIYA I."
     *  contract   — oxirgi shartnoma raqami (bo'lmasa bo'sh)
     *  balance    — paidAmount - totalFee, SO'MDA (manfiy = qarz). To'lovdan keyin to'lov summasiga (so'mda) oshadi.
     *  Eslatma: PerformTransaction'da amount TIYINDA qabul qilinadi.
     *  amount_due — qolgan qarz, "1 774 460 so'm" ko'rinishida
     */
    private async studentFields(s: {
        id: string;
        firstName: string;
        lastName: string;
        totalFee: Prisma.Decimal;
        paidAmount: Prisma.Decimal;
    }) {
        const total = Number(s.totalFee);
        const paid = Number(s.paidAmount);
        const debt = Math.max(0, total - paid);
        const contract = await this.prisma.contract.findFirst({
            where: { studentId: s.id },
            orderBy: { createdAt: 'desc' },
            select: { number: true },
        });
        return {
            name: `${s.lastName} ${s.firstName.charAt(0)}.`.trim().toUpperCase(),
            contract: contract?.number ?? '',
            balance: Math.round((paid - total) * 100) / 100,
            // Serverdagi ICU'ga bog'liq bo'lmasligi uchun minglik ajratuvchi qo'lda qo'yiladi
            amount_due: `${String(Math.round(debt)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so'm`,
        };
    }

    /** Bekor qilingan to'lov summasini ayiradi (0 dan pastga tushirmaydi) */
    private async decrementPaid(tx: Prisma.TransactionClient, studentId: string, amount: Prisma.Decimal) {
        const st = await tx.student.update({
            where: { id: studentId },
            data: { paidAmount: { decrement: amount } },
            select: { paidAmount: true },
        });
        if (Number(st.paidAmount) < 0) {
            await tx.student.update({ where: { id: studentId }, data: { paidAmount: 0 } });
        }
    }

    /** "yyyy-MM-dd HH:mm:ss" Toshkent vaqti */
    private ts(d: Date): string {
        return new Date(d.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ');
    }

    private parseTime(raw: unknown, required: boolean): Date | null {
        if (raw === undefined || raw === null || raw === '') {
            if (required) throw new PaynetError(PAYNET_ERR.MISSING_PARAMS, 'Date is required');
            return null;
        }
        const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(String(raw).trim());
        if (!m) throw new PaynetError(PAYNET_ERR.INVALID_DATE, 'Invalid date format');
        const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - TASHKENT_OFFSET_MS;
        if (!Number.isFinite(utc)) throw new PaynetError(PAYNET_ERR.INVALID_DATE, 'Invalid date format');
        return new Date(utc);
    }
}
