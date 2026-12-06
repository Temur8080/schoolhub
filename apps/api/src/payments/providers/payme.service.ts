import { Injectable } from '@nestjs/common';
import { PaymentProvider, PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformSettingsService } from '../../platform/platform-settings.service';
import { allocateStudentInvoices } from '../../billing/invoice-allocation.util';
const PAYME_TIMEOUT_MS = 12 * 3600 * 1000;
export type OrgPaymeCreds = {
    slug: string;
    paymeMerchantId: string;
    paymeUsername: string;
    paymePassword: string;
};
type PaymeRpcBody = {
    id?: number | string;
    method?: string;
    params?: Record<string, unknown>;
};
@Injectable()
export class PaymePaymentService {
    constructor(private prisma: PrismaService, private settings: PlatformSettingsService) { }
    async resolveOrg(slug: string, branchId?: string | null): Promise<OrgPaymeCreds | null> {
        const org = await this.prisma.organization.findUnique({
            where: { slug },
            select: {
                id: true,
                slug: true,
                paymeMerchantId: true,
                paymeUsername: true,
                paymePassword: true,
            },
        });
        if (!org)
            return null;
        if (branchId) {
            const mid = await this.settings.resolve('PAYME_MERCHANT_ID', {
                organizationId: org.id,
                branchId,
            });
            const user = await this.settings.resolve('PAYME_USERNAME', {
                organizationId: org.id,
                branchId,
            });
            const pass = await this.settings.resolve('PAYME_PASSWORD', {
                organizationId: org.id,
                branchId,
            });
            if (mid && user && pass) {
                return {
                    slug: org.slug,
                    paymeMerchantId: mid,
                    paymeUsername: user,
                    paymePassword: pass,
                };
            }
        }
        if (org.paymeMerchantId && org.paymeUsername && org.paymePassword) {
            return {
                slug: org.slug,
                paymeMerchantId: org.paymeMerchantId,
                paymeUsername: org.paymeUsername,
                paymePassword: org.paymePassword,
            };
        }
        const merchantId = await this.settings.resolve('PAYME_MERCHANT_ID', {
            organizationId: org.id,
        });
        const username = (await this.settings.resolve('PAYME_USERNAME', { organizationId: org.id })) ||
            'Paycom';
        const password = await this.settings.resolve('PAYME_PASSWORD', {
            organizationId: org.id,
        });
        if (merchantId && password) {
            return {
                slug: org.slug,
                paymeMerchantId: merchantId,
                paymeUsername: username,
                paymePassword: password,
            };
        }
        return null;
    }
    buildCheckoutUrl(creds: OrgPaymeCreds, paymentId: string, amountSom: number): string {
        const amountTiyin = Math.round(amountSom * 100);
        const payload = `m=${creds.paymeMerchantId};ac.order_id=${paymentId};a=${amountTiyin}`;
        return `https://checkout.paycom.uz/${Buffer.from(payload).toString('base64')}`;
    }
    checkBasicAuth(authHeader: string | undefined, creds: OrgPaymeCreds): boolean {
        if (!authHeader?.startsWith('Basic '))
            return false;
        try {
            const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
            const idx = decoded.indexOf(':');
            if (idx < 0)
                return false;
            const user = decoded.slice(0, idx);
            const pass = decoded.slice(idx + 1);
            return user === creds.paymeUsername && pass === creds.paymePassword;
        }
        catch {
            return false;
        }
    }
    async handleRpc(slug: string, authHeader: string | undefined, body: PaymeRpcBody) {
        const creds = await this.resolveOrg(slug);
        if (!creds) {
            return this.error(body.id, -32400, 'Merchant not configured');
        }
        if (!this.checkBasicAuth(authHeader, creds)) {
            return this.error(body.id, -32504, 'Insufficient privilege');
        }
        const method = body.method;
        const params = body.params || {};
        try {
            switch (method) {
                case 'CheckPerformTransaction':
                    return { id: body.id, result: await this.checkPerform(params) };
                case 'CreateTransaction':
                    return { id: body.id, result: await this.createTransaction(params) };
                case 'PerformTransaction':
                    return { id: body.id, result: await this.performTransaction(params) };
                case 'CancelTransaction':
                    return { id: body.id, result: await this.cancelTransaction(params) };
                case 'CheckTransaction':
                    return { id: body.id, result: await this.checkTransaction(params) };
                case 'GetStatement':
                    return { id: body.id, result: await this.getStatement(params) };
                default:
                    return this.error(body.id, -32601, 'Method not found');
            }
        }
        catch (e) {
            const err = e as {
                code?: number;
                message?: string;
            };
            return this.error(body.id, err.code ?? -31008, err.message ?? 'Error');
        }
    }
    private error(id: number | string | undefined, code: number, message: string) {
        return {
            id,
            error: { code, message: { uz: message, ru: message, en: message } },
        };
    }
    private fail(code: number, message: string): never {
        const err = new Error(message) as Error & {
            code: number;
        };
        err.code = code;
        throw err;
    }
    private orderIdFromAccount(account: unknown): string {
        if (!account || typeof account !== 'object')
            this.fail(-31050, 'Invalid account');
        const a = account as Record<string, unknown>;
        const orderId = a.order_id ?? a.payment_id;
        if (!orderId)
            this.fail(-31050, 'order_id required');
        return String(orderId);
    }
    private amountSom(params: Record<string, unknown>): number {
        const tiyin = Number(params.amount);
        if (!Number.isFinite(tiyin))
            this.fail(-31001, 'Invalid amount');
        return Math.round(tiyin) / 100;
    }
    private async loadPayment(orderId: string) {
        const payment = await this.prisma.payment.findUnique({ where: { id: orderId } });
        if (!payment || payment.provider !== PaymentProvider.PAYME) {
            this.fail(-31050, 'Payment not found');
        }
        return payment;
    }
    private async checkPerform(params: Record<string, unknown>) {
        const orderId = this.orderIdFromAccount(params.account);
        const amount = this.amountSom(params);
        const payment = await this.loadPayment(orderId);
        if (payment.status === PaymentStatus.COMPLETED) {
            this.fail(-31051, 'Already paid');
        }
        if (payment.status !== PaymentStatus.PENDING) {
            this.fail(-31008, 'Payment not available');
        }
        if (Math.round(amount * 100) !== Math.round(Number(payment.amount) * 100)) {
            this.fail(-31001, 'Incorrect amount');
        }
        return { allow: true };
    }
    private async createTransaction(params: Record<string, unknown>) {
        const orderId = this.orderIdFromAccount(params.account);
        const amount = this.amountSom(params);
        const paymeId = String(params.id ?? '');
        if (!paymeId)
            this.fail(-31008, 'Invalid payme id');
        const payment = await this.loadPayment(orderId);
        if (payment.status === PaymentStatus.COMPLETED) {
            this.fail(-31051, 'Already paid');
        }
        if (payment.status !== PaymentStatus.PENDING) {
            this.fail(-31008, 'Payment not available');
        }
        if (Math.round(amount * 100) !== Math.round(Number(payment.amount) * 100)) {
            this.fail(-31001, 'Incorrect amount');
        }
        const existing = await this.prisma.paymentPaymeTxn.findUnique({ where: { paymeId } });
        if (existing) {
            if (existing.paymentId !== payment.id)
                this.fail(-31050, 'Invalid payment');
            if (existing.state !== 1)
                this.fail(-31008, 'Invalid state');
            if (Date.now() - existing.createTime.getTime() >= PAYME_TIMEOUT_MS) {
                await this.cancelTxn(existing.id, 4);
                this.fail(-31008, 'Timeout');
            }
            return {
                create_time: existing.createTime.getTime(),
                transaction: String(existing.id),
                state: existing.state,
                receivers: null,
            };
        }
        const open = await this.prisma.paymentPaymeTxn.findFirst({
            where: { paymentId: payment.id, state: 1 },
            orderBy: { id: 'desc' },
        });
        if (open && open.paymeId !== paymeId) {
            this.fail(-31099, 'Transaction in progress');
        }
        const txn = await this.prisma.paymentPaymeTxn.create({
            data: {
                paymentId: payment.id,
                paymeId,
                amount: new Prisma.Decimal(amount),
                state: 1,
            },
        });
        return {
            create_time: txn.createTime.getTime(),
            transaction: String(txn.id),
            state: txn.state,
            receivers: null,
        };
    }
    private async performTransaction(params: Record<string, unknown>) {
        const paymeId = String(params.id ?? '');
        const txn = await this.prisma.paymentPaymeTxn.findUnique({
            where: { paymeId },
            include: { payment: true },
        });
        if (!txn)
            this.fail(-31003, 'Transaction not found');
        if (txn.state === 1) {
            if (Date.now() - txn.createTime.getTime() >= PAYME_TIMEOUT_MS) {
                await this.cancelTxn(txn.id, 4);
                this.fail(-31008, 'Timeout');
            }
            await this.prisma.$transaction(async (tx) => {
                await tx.paymentPaymeTxn.update({
                    where: { id: txn.id },
                    data: { state: 2, performTime: new Date() },
                });
                await tx.payment.update({
                    where: { id: txn.paymentId },
                    data: {
                        status: PaymentStatus.COMPLETED,
                        externalId: paymeId,
                        paidAt: new Date(),
                    },
                });
                const studentId = txn.payment.studentId;
                if (studentId) {
                    const sum = await tx.payment.aggregate({
                        where: { studentId, status: PaymentStatus.COMPLETED },
                        _sum: { amount: true },
                    });
                    await tx.student.update({
                        where: { id: studentId },
                        data: { paidAmount: sum._sum.amount || 0 },
                    });
                    await allocateStudentInvoices(tx, studentId);
                }
            });
            const updated = await this.prisma.paymentPaymeTxn.findUniqueOrThrow({ where: { id: txn.id } });
            return {
                transaction: String(updated.id),
                perform_time: updated.performTime!.getTime(),
                state: updated.state,
            };
        }
        if (txn.state === 2) {
            return {
                transaction: String(txn.id),
                perform_time: txn.performTime?.getTime() ?? 0,
                state: txn.state,
            };
        }
        this.fail(-31008, 'Transaction cancelled');
    }
    private async cancelTransaction(params: Record<string, unknown>) {
        const paymeId = String(params.id ?? '');
        const reason = Number(params.reason ?? 4);
        const txn = await this.prisma.paymentPaymeTxn.findUnique({
            where: { paymeId },
            include: { payment: true },
        });
        if (!txn)
            this.fail(-31003, 'Transaction not found');
        if (txn.state > 0) {
            await this.cancelTxn(txn.id, reason, txn.payment.studentId ?? undefined, txn.state === 2);
        }
        const updated = await this.prisma.paymentPaymeTxn.findUniqueOrThrow({ where: { id: txn.id } });
        return {
            transaction: String(updated.id),
            cancel_time: updated.cancelTime?.getTime() ?? 0,
            state: updated.state,
        };
    }
    private async cancelTxn(txnId: number, reason: number, studentId?: string, wasPerformed = false) {
        await this.prisma.$transaction(async (tx) => {
            const txn = await tx.paymentPaymeTxn.findUniqueOrThrow({ where: { id: txnId } });
            if (txn.state <= 0)
                return;
            await tx.paymentPaymeTxn.update({
                where: { id: txnId },
                data: {
                    state: -Math.abs(txn.state),
                    reason,
                    cancelTime: new Date(),
                },
            });
            await tx.payment.update({
                where: { id: txn.paymentId },
                data: {
                    status: wasPerformed || txn.state === 2 ? PaymentStatus.REFUNDED : PaymentStatus.FAILED,
                    paidAt: wasPerformed || txn.state === 2 ? null : undefined,
                },
            });
            const sid =
                studentId ??
                (await tx.payment.findUniqueOrThrow({ where: { id: txn.paymentId } })).studentId;
            if (sid) {
                const sum = await tx.payment.aggregate({
                    where: { studentId: sid, status: PaymentStatus.COMPLETED },
                    _sum: { amount: true },
                });
                await tx.student.update({
                    where: { id: sid },
                    data: { paidAmount: sum._sum.amount || 0 },
                });
                await allocateStudentInvoices(tx, sid);
            }
        });
    }
    private async checkTransaction(params: Record<string, unknown>) {
        const paymeId = String(params.id ?? '');
        const txn = await this.prisma.paymentPaymeTxn.findUnique({ where: { paymeId } });
        if (!txn)
            this.fail(-31003, 'Transaction not found');
        return {
            create_time: txn.createTime.getTime(),
            perform_time: txn.performTime?.getTime() ?? 0,
            cancel_time: txn.cancelTime?.getTime() ?? 0,
            transaction: String(txn.id),
            state: txn.state,
            reason: txn.reason ?? null,
        };
    }
    private async getStatement(params: Record<string, unknown>) {
        const from = Number(params.from);
        const to = Number(params.to);
        if (!Number.isFinite(from) || !Number.isFinite(to)) {
            this.fail(-31008, 'Invalid period');
        }
        const rows = await this.prisma.paymentPaymeTxn.findMany({
            where: {
                createTime: {
                    gte: new Date(from),
                    lte: new Date(to),
                },
            },
            orderBy: { id: 'asc' },
        });
        return {
            transactions: rows.map((row) => ({
                id: row.paymeId,
                time: row.createTime.getTime(),
                amount: Math.round(Number(row.amount) * 100),
                account: { order_id: row.paymentId },
                create_time: row.createTime.getTime(),
                perform_time: row.performTime?.getTime() ?? 0,
                cancel_time: row.cancelTime?.getTime() ?? 0,
                transaction: String(row.id),
                state: row.state,
                reason: row.reason ?? null,
                receivers: null,
            })),
        };
    }
}
