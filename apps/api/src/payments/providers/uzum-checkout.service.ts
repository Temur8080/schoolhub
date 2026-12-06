import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentProvider, PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformSettingsService } from '../../platform/platform-settings.service';
import { allocateStudentInvoices } from '../../billing/invoice-allocation.util';
export type OrgUzumCreds = {
    slug: string;
    terminalId: string;
    apiKey: string;
    baseUrl: string;
};
@Injectable()
export class UzumCheckoutService {
    private readonly logger = new Logger(UzumCheckoutService.name);
    constructor(private prisma: PrismaService, private config: ConfigService, private settings: PlatformSettingsService) { }
    async resolveOrg(slug: string, branchId?: string | null): Promise<OrgUzumCreds | null> {
        const org = await this.prisma.organization.findUnique({
            where: { slug },
            select: {
                id: true,
                slug: true,
                uzumTerminalId: true,
                uzumApiKey: true,
                uzumBaseUrl: true,
            },
        });
        if (!org)
            return null;
        const ctx = { organizationId: org.id, branchId: branchId || undefined };
        if (branchId) {
            const terminalId = (await this.settings.resolve('UZUM_TERMINAL_ID', ctx)) ||
                (await this.settings.resolve('UZUM_MERCHANT_ID', ctx));
            const apiKey = await this.settings.resolve('UZUM_API_KEY', ctx);
            if (terminalId && apiKey) {
                const base = (await this.settings.resolve('UZUM_BASE_URL', ctx)) ||
                    (await this.defaultBaseUrl());
                return {
                    slug: org.slug,
                    terminalId,
                    apiKey,
                    baseUrl: base.replace(/\/$/, ''),
                };
            }
        }
        if (org.uzumTerminalId && org.uzumApiKey) {
            return {
                slug: org.slug,
                terminalId: org.uzumTerminalId,
                apiKey: org.uzumApiKey,
                baseUrl: (org.uzumBaseUrl || (await this.defaultBaseUrl())).replace(/\/$/, ''),
            };
        }
        const terminalId = (await this.settings.resolve('UZUM_TERMINAL_ID', { organizationId: org.id })) ||
            (await this.settings.resolve('UZUM_MERCHANT_ID', { organizationId: org.id }));
        const apiKey = await this.settings.resolve('UZUM_API_KEY', {
            organizationId: org.id,
        });
        if (terminalId && apiKey) {
            return {
                slug: org.slug,
                terminalId,
                apiKey,
                baseUrl: await this.defaultBaseUrl(),
            };
        }
        return null;
    }
    private async defaultBaseUrl() {
        return ((await this.settings.get('UZUM_CHECKOUT_BASE_URL')) ||
            'https://checkout-key.inplat-tech.com').replace(/\/$/, '');
    }
    private async isMock() {
        return this.settings.getBool('UZUM_MOCK', false);
    }
    async registerPayment(opts: {
        slug: string;
        paymentId: string;
        studentId: string;
        amountSom: number;
        description?: string;
        successUrl?: string;
        failureUrl?: string;
    }): Promise<{
        paymentUrl: string;
        uzumOrderId?: string;
    }> {
        const creds = await this.resolveOrg(opts.slug);
        const mock = await this.isMock();
        if (!creds && !mock) {
            throw new Error('UZUM_NOT_CONFIGURED');
        }
        const amountTiyin = Math.round(opts.amountSom * 100);
        const orderNumber = opts.paymentId;
        if (!creds || mock) {
            const publicUrl = ((await this.settings.get('APP_PUBLIC_URL')) || '').replace(/\/$/, '');
            const mockUrl = publicUrl
                ? `${publicUrl}/api/v1/payments/uzum/mock-complete?orderNumber=${orderNumber}`
                : `mock://uzum/${orderNumber}`;
            await this.prisma.paymentUzumTxn.create({
                data: {
                    paymentId: opts.paymentId,
                    orderNumber,
                    amount: new Prisma.Decimal(opts.amountSom),
                    status: 'REGISTERED',
                    redirectUrl: mockUrl,
                    uzumOrderId: `mock-${orderNumber}`,
                },
            });
            return { paymentUrl: mockUrl, uzumOrderId: `mock-${orderNumber}` };
        }
        const body = {
            amount: amountTiyin,
            clientId: opts.studentId,
            currency: 860,
            paymentDetails: opts.description || `To‘lov #${orderNumber.slice(0, 8)}`,
            orderNumber,
            successUrl: opts.successUrl,
            failureUrl: opts.failureUrl,
            viewType: 'REDIRECT',
            sessionTimeoutSecs: 1800,
            paymentParams: {
                payType: 'ONE_STEP',
                operationType: 'PAYMENT',
            },
        };
        const res = await fetch(`${creds.baseUrl}/api/v1/payment/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Language': 'uz',
                'X-Terminal-Id': creds.terminalId,
                'X-API-Key': creds.apiKey,
            },
            body: JSON.stringify(body),
        });
        const json = (await res.json().catch(() => ({}))) as {
            errorCode?: number;
            errorCodeDescription?: string;
            result?: {
                orderId?: string;
                paymentRedirectUrl?: string;
            };
        };
        if (!res.ok || json.errorCode !== 0 || !json.result?.paymentRedirectUrl) {
            this.logger.error(`Uzum register failed: ${res.status} ${JSON.stringify(json)}`);
            throw new Error(json.errorCodeDescription || 'Uzum Checkout register xatosi');
        }
        await this.prisma.paymentUzumTxn.create({
            data: {
                paymentId: opts.paymentId,
                uzumOrderId: json.result.orderId,
                orderNumber,
                amount: new Prisma.Decimal(opts.amountSom),
                status: 'REGISTERED',
                redirectUrl: json.result.paymentRedirectUrl,
            },
        });
        return {
            paymentUrl: json.result.paymentRedirectUrl,
            uzumOrderId: json.result.orderId,
        };
    }
    async handleCallback(body: Record<string, unknown>, authHeader?: string) {
        const expected = await this.settings.get('UZUM_CALLBACK_SECRET');
        if (expected) {
            const got = (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
                ? authHeader.slice(7)
                : undefined) ||
                String(body.secret ?? body.apiKey ?? '');
            if (got !== expected) {
                return { ok: false, error: 'Unauthorized callback' };
            }
        }
        else if (this.config.get('NODE_ENV') === 'production') {
            this.logger.error('UZUM_CALLBACK_SECRET productionda majburiy');
            return { ok: false, error: 'Callback secret not configured' };
        }
        const orderNumber = String(body.orderNumber ?? '');
        const operationState = String(body.operationState ?? '');
        const operationType = String(body.operationType ?? '');
        const uzumOrderId = body.orderId ? String(body.orderId) : undefined;
        if (!orderNumber) {
            return { ok: false, error: 'orderNumber required' };
        }
        const txn = await this.prisma.paymentUzumTxn.findUnique({
            where: { orderNumber },
            include: { payment: true },
        });
        if (!txn) {
            return { ok: false, error: 'Transaction not found' };
        }
        if (txn.payment.status === PaymentStatus.COMPLETED) {
            return { ok: true, already: true };
        }
        const success = operationState === 'SUCCESS' &&
            (operationType === 'COMPLETE' ||
                operationType === 'AUTHORIZE' ||
                operationType === 'TOP_UP_COMPLETED');
        if (!success) {
            await this.prisma.paymentUzumTxn.update({
                where: { id: txn.id },
                data: { status: operationState === 'FAIL' ? 'DECLINED' : operationState || 'FAIL' },
            });
            if (operationState === 'FAIL') {
                await this.prisma.payment.update({
                    where: { id: txn.paymentId },
                    data: { status: PaymentStatus.FAILED },
                });
            }
            return { ok: true, completed: false };
        }
        await this.prisma.$transaction(async (tx) => {
            await tx.paymentUzumTxn.update({
                where: { id: txn.id },
                data: {
                    status: 'COMPLETED',
                    uzumOrderId: uzumOrderId || txn.uzumOrderId,
                    completedAt: new Date(),
                },
            });
            await tx.payment.update({
                where: { id: txn.paymentId },
                data: {
                    status: PaymentStatus.COMPLETED,
                    externalId: uzumOrderId || txn.uzumOrderId,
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
        return { ok: true, completed: true };
    }
    async mockComplete(orderNumber: string) {
        if (!(await this.isMock())) {
            return { ok: false, error: 'Mock disabled' };
        }
        return this.handleCallback({
            orderNumber,
            orderId: `mock-${orderNumber}`,
            operationState: 'SUCCESS',
            operationType: 'COMPLETE',
        });
    }
    async syncStatus(paymentId: string) {
        const txn = await this.prisma.paymentUzumTxn.findFirst({
            where: { paymentId },
            include: { payment: { include: { organization: { select: { slug: true } } } } },
            orderBy: { id: 'desc' },
        });
        if (!txn?.uzumOrderId || !txn.payment.organization)
            return null;
        if (txn.payment.status === PaymentStatus.COMPLETED)
            return txn.payment;
        const creds = await this.resolveOrg(txn.payment.organization.slug);
        if (!creds)
            return null;
        const res = await fetch(`${creds.baseUrl}/api/v1/payment/getOrderStatus`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Language': 'uz',
                'X-Terminal-Id': creds.terminalId,
                'X-API-Key': creds.apiKey,
            },
            body: JSON.stringify({ orderId: txn.uzumOrderId }),
        });
        const json = (await res.json().catch(() => ({}))) as {
            errorCode?: number;
            result?: {
                status?: string;
            };
        };
        const status = json.result?.status;
        if (status === 'COMPLETED' || status === 'AUTHORIZED') {
            await this.handleCallback({
                orderNumber: txn.orderNumber,
                orderId: txn.uzumOrderId,
                operationState: 'SUCCESS',
                operationType: status === 'AUTHORIZED' ? 'AUTHORIZE' : 'COMPLETE',
            });
        }
        return this.prisma.payment.findUnique({ where: { id: paymentId } });
    }
}
