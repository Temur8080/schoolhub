import { createHash } from 'crypto';
import { Injectable } from '@nestjs/common';
import { PaymentProvider, PaymentStatus, PracticalWalkInStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformSettingsService } from '../../platform/platform-settings.service';
export type OrgClickCreds = {
    slug: string;
    clickMerchantId: string;
    clickServiceId: string;
    clickMerchantUserId: string | null;
    clickSecretKey: string;
};
@Injectable()
export class ClickPaymentService {
    constructor(private prisma: PrismaService, private settings: PlatformSettingsService) { }
    async resolveOrg(slug: string, branchId?: string | null): Promise<OrgClickCreds | null> {
        const org = await this.prisma.organization.findUnique({
            where: { slug },
            select: {
                id: true,
                slug: true,
                clickMerchantId: true,
                clickServiceId: true,
                clickMerchantUserId: true,
                clickSecretKey: true,
            },
        });
        if (!org)
            return null;
        const ctx = { organizationId: org.id, branchId: branchId || undefined };
        if (branchId) {
            const merchantId = await this.settings.resolve('CLICK_MERCHANT_ID', ctx);
            const serviceId = await this.settings.resolve('CLICK_SERVICE_ID', ctx);
            const secret = await this.settings.resolve('CLICK_SECRET_KEY', ctx);
            if (merchantId && serviceId && secret) {
                return {
                    slug: org.slug,
                    clickMerchantId: merchantId,
                    clickServiceId: serviceId,
                    clickMerchantUserId: (await this.settings.resolve('CLICK_MERCHANT_USER_ID', ctx)) ?? null,
                    clickSecretKey: secret,
                };
            }
        }
        if (org.clickMerchantId && org.clickServiceId && org.clickSecretKey) {
            return {
                slug: org.slug,
                clickMerchantId: org.clickMerchantId,
                clickServiceId: org.clickServiceId,
                clickMerchantUserId: org.clickMerchantUserId,
                clickSecretKey: org.clickSecretKey,
            };
        }
        const merchantId = await this.settings.resolve('CLICK_MERCHANT_ID', {
            organizationId: org.id,
        });
        const serviceId = await this.settings.resolve('CLICK_SERVICE_ID', {
            organizationId: org.id,
        });
        const secret = await this.settings.resolve('CLICK_SECRET_KEY', {
            organizationId: org.id,
        });
        if (merchantId && serviceId && secret) {
            return {
                slug: org.slug,
                clickMerchantId: merchantId,
                clickServiceId: serviceId,
                clickMerchantUserId: (await this.settings.resolve('CLICK_MERCHANT_USER_ID', {
                    organizationId: org.id,
                })) ?? null,
                clickSecretKey: secret,
            };
        }
        return null;
    }
    buildCheckoutUrl(creds: OrgClickCreds, paymentId: string, amountSom: number, returnUrl?: string): string {
        const params = new URLSearchParams({
            service_id: creds.clickServiceId,
            merchant_id: creds.clickMerchantId,
            amount: String(Math.round(amountSom)),
            transaction_param: paymentId,
        });
        if (creds.clickMerchantUserId) {
            params.set('merchant_user_id', creds.clickMerchantUserId);
        }
        if (returnUrl)
            params.set('return_url', returnUrl);
        return `https://my.click.uz/services/pay?${params.toString()}`;
    }
    sign(action: number, attrs: Record<string, string | number>, secret: string): string {
        const amount = attrs.amount;
        if (action === 0) {
            return createHash('md5')
                .update(`${attrs.click_trans_id}${attrs.service_id}${secret}${attrs.merchant_trans_id}${amount}${attrs.action}${attrs.sign_time}`)
                .digest('hex');
        }
        return createHash('md5')
            .update(`${attrs.click_trans_id}${attrs.service_id}${secret}${attrs.merchant_trans_id}${attrs.merchant_prepare_id}${amount}${attrs.action}${attrs.sign_time}`)
            .digest('hex');
    }
    async handleCallback(slug: string, body: Record<string, unknown>) {
        const creds = await this.resolveOrg(slug);
        if (!creds) {
            return { error: -1, error_note: 'Merchant not configured' };
        }
        const action = Number(body.action);
        const clickTransId = String(body.click_trans_id ?? '');
        const serviceId = String(body.service_id ?? '');
        const clickPaydocId = String(body.click_paydoc_id ?? '');
        const merchantTransId = String(body.merchant_trans_id ?? '');
        const amountRaw = body.amount;
        const amount = typeof amountRaw === 'string' || typeof amountRaw === 'number'
            ? Number(amountRaw)
            : NaN;
        const error = Number(body.error ?? 0);
        const errorNote = String(body.error_note ?? '');
        const signTime = String(body.sign_time ?? '');
        const signString = String(body.sign_string ?? '');
        const merchantPrepareId = body.merchant_prepare_id !== undefined && body.merchant_prepare_id !== null
            ? Number(body.merchant_prepare_id)
            : undefined;
        if (serviceId !== creds.clickServiceId) {
            return { error: -3, error_note: 'Invalid service_id' };
        }
        const signPayload: Record<string, string | number> = {
            click_trans_id: clickTransId,
            service_id: serviceId,
            merchant_trans_id: merchantTransId,
            amount: Number.isInteger(amount) ? amount : amount,
            action,
            sign_time: signTime,
        };
        if (action === 1 && merchantPrepareId !== undefined) {
            signPayload.merchant_prepare_id = merchantPrepareId;
        }
        const expected = this.sign(action, signPayload, creds.clickSecretKey);
        if (signString.toLowerCase() !== expected.toLowerCase()) {
            return { error: -1, error_note: 'Incorrect signature' };
        }
        if (action === 0) {
            return this.prepare({
                merchantTransId,
                clickTransId,
                clickPaydocId,
                amount,
                error,
                errorNote,
            });
        }
        if (action === 1) {
            return this.complete({
                merchantTransId,
                clickTransId,
                merchantPrepareId,
                amount,
                error,
                errorNote,
            });
        }
        return { error: -3, error_note: 'Invalid action' };
    }
    private async prepare(params: {
        merchantTransId: string;
        clickTransId: string;
        clickPaydocId: string;
        amount: number;
        error: number;
        errorNote: string;
    }) {
        if (params.error !== 0) {
            return {
                click_trans_id: params.clickTransId,
                merchant_trans_id: params.merchantTransId,
                merchant_prepare_id: 0,
                error: params.error,
                error_note: params.errorNote,
            };
        }
        const payment = await this.prisma.payment.findUnique({
            where: { id: params.merchantTransId },
        });
        if (!payment || payment.provider !== PaymentProvider.CLICK) {
            return { error: -5, error_note: 'Payment not found' };
        }
        if (payment.status === PaymentStatus.COMPLETED) {
            return { error: -4, error_note: 'Already paid' };
        }
        if (payment.status !== PaymentStatus.PENDING) {
            return { error: -6, error_note: 'Payment cancelled' };
        }
        const expected = Number(payment.amount);
        if (Math.round(params.amount) !== Math.round(expected)) {
            return { error: -2, error_note: 'Incorrect amount' };
        }
        const existing = await this.prisma.paymentClickTxn.findFirst({
            where: { paymentId: payment.id, status: 0 },
            orderBy: { id: 'desc' },
        });
        if (existing) {
            return {
                click_trans_id: params.clickTransId,
                merchant_trans_id: payment.id,
                merchant_prepare_id: existing.id,
                error: 0,
                error_note: 'Success',
            };
        }
        const txn = await this.prisma.paymentClickTxn.create({
            data: {
                paymentId: payment.id,
                clickTransId: params.clickTransId,
                clickPaydocId: params.clickPaydocId,
                amount: new Prisma.Decimal(params.amount),
                status: 0,
            },
        });
        return {
            click_trans_id: params.clickTransId,
            merchant_trans_id: payment.id,
            merchant_prepare_id: txn.id,
            error: 0,
            error_note: 'Success',
        };
    }
    private async complete(params: {
        merchantTransId: string;
        clickTransId: string;
        merchantPrepareId?: number;
        amount: number;
        error: number;
        errorNote: string;
    }) {
        if (params.merchantPrepareId === undefined || Number.isNaN(params.merchantPrepareId)) {
            return { error: -8, error_note: 'merchant_prepare_id required' };
        }
        return this.prisma.$transaction(async (tx) => {
            const clickTxn = await tx.paymentClickTxn.findUnique({
                where: { id: params.merchantPrepareId },
                include: { payment: true },
            });
            if (!clickTxn) {
                return { error: -6, error_note: 'Transaction not found' };
            }
            if (clickTxn.status === 1) {
                return {
                    click_trans_id: clickTxn.clickTransId,
                    merchant_trans_id: clickTxn.paymentId,
                    merchant_confirm_id: clickTxn.id,
                    error: -4,
                    error_note: 'Already completed',
                };
            }
            if (params.error !== 0) {
                await tx.paymentClickTxn.update({
                    where: { id: clickTxn.id },
                    data: { status: params.error },
                });
                await tx.payment.update({
                    where: { id: clickTxn.paymentId },
                    data: { status: PaymentStatus.FAILED },
                });
                return {
                    click_trans_id: clickTxn.clickTransId,
                    merchant_trans_id: clickTxn.paymentId,
                    merchant_confirm_id: clickTxn.id,
                    error: params.error,
                    error_note: params.errorNote,
                };
            }
            const expected = Number(clickTxn.payment.amount);
            if (Math.round(params.amount) !== Math.round(expected)) {
                return { error: -2, error_note: 'Incorrect amount' };
            }
            await tx.paymentClickTxn.update({
                where: { id: clickTxn.id },
                data: { status: 1, completeTime: new Date() },
            });
            await tx.payment.update({
                where: { id: clickTxn.paymentId },
                data: {
                    status: PaymentStatus.COMPLETED,
                    externalId: params.clickTransId,
                    paidAt: new Date(),
                },
            });
            const studentId = clickTxn.payment.studentId;
            if (studentId) {
                const sum = await tx.payment.aggregate({
                    where: { studentId, status: PaymentStatus.COMPLETED },
                    _sum: { amount: true },
                });
                await tx.student.update({
                    where: { id: studentId },
                    data: { paidAmount: sum._sum.amount || 0 },
                });
            }
            const walkInId = clickTxn.payment.walkInId;
            if (walkInId) {
                await tx.practicalWalkIn.update({
                    where: { id: walkInId },
                    data: {
                        status: PracticalWalkInStatus.PAID,
                        paidAt: new Date(),
                    },
                });
            }
            return {
                click_trans_id: params.clickTransId || clickTxn.clickTransId,
                merchant_trans_id: clickTxn.paymentId,
                merchant_confirm_id: clickTxn.id,
                error: 0,
                error_note: 'Success',
            };
        });
    }
}
