import { createHash, randomUUID } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { PaymentProvider, PaymentStatus, PracticalWalkInStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformSettingsService } from '../../platform/platform-settings.service';

export type OrgClickCreds = {
    organizationId: string;
    slug: string;
    clickMerchantId: string;
    clickServiceId: string;
    clickMerchantUserId: string | null;
    clickSecretKey: string;
};

const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class ClickPaymentService {
    private readonly logger = new Logger(ClickPaymentService.name);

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
        if (!org) return null;
        const ctx = { organizationId: org.id, branchId: branchId || undefined };
        if (branchId) {
            const merchantId = await this.settings.resolve('CLICK_MERCHANT_ID', ctx);
            const serviceId = await this.settings.resolve('CLICK_SERVICE_ID', ctx);
            const secret = await this.settings.resolve('CLICK_SECRET_KEY', ctx);
            if (merchantId && serviceId && secret) {
                return {
                    organizationId: org.id,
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
                organizationId: org.id,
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
                organizationId: org.id,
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
        if (returnUrl) params.set('return_url', returnUrl);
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
            return this.finishCallback(slug, body, null, { error: -1, error_note: 'Merchant not configured' });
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
            return this.finishCallback(slug, body, creds.organizationId, { error: -3, error_note: 'Invalid service_id' });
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
            return this.finishCallback(slug, body, creds.organizationId, { error: -1, error_note: 'Incorrect signature' });
        }
        if (action === 0) {
            const result = await this.prepare({
                creds,
                merchantTransId,
                clickTransId,
                clickPaydocId,
                amount,
                error,
                errorNote,
            });
            return this.finishCallback(slug, body, creds.organizationId, result);
        }
        if (action === 1) {
            const result = await this.complete({
                merchantTransId,
                clickTransId,
                merchantPrepareId,
                amount,
                error,
                errorNote,
            });
            return this.finishCallback(slug, body, creds.organizationId, result);
        }
        return this.finishCallback(slug, body, creds.organizationId, { error: -3, error_note: 'Invalid action' });
    }

    private async finishCallback(
        slug: string,
        body: Record<string, unknown>,
        organizationId: string | null,
        result: Record<string, unknown>,
    ) {
        const responseError = typeof result.error === 'number' ? result.error : null;
        const paymentId = typeof result.merchant_trans_id === 'string'
            ? result.merchant_trans_id
            : typeof body.merchant_trans_id === 'string'
                ? body.merchant_trans_id
                : null;
        try {
            await this.prisma.paymentClickEvent.create({
                data: {
                    organizationId: organizationId || undefined,
                    slug,
                    action: body.action !== undefined ? Number(body.action) : null,
                    clickTransId: body.click_trans_id != null ? String(body.click_trans_id) : null,
                    clickPaydocId: body.click_paydoc_id != null ? String(body.click_paydoc_id) : null,
                    merchantTransId: body.merchant_trans_id != null ? String(body.merchant_trans_id) : null,
                    merchantPrepareId: body.merchant_prepare_id !== undefined && body.merchant_prepare_id !== null
                        ? Number(body.merchant_prepare_id)
                        : null,
                    amount: body.amount !== undefined && body.amount !== null && Number.isFinite(Number(body.amount))
                        ? new Prisma.Decimal(Number(body.amount))
                        : null,
                    requestError: body.error !== undefined ? Number(body.error) : null,
                    responseError,
                    responseNote: typeof result.error_note === 'string' ? result.error_note : null,
                    paymentId: paymentId || undefined,
                    rawBody: body as Prisma.InputJsonValue,
                },
            });
        } catch (e) {
            this.logger.warn(`Click event audit yozilmadi: ${(e as Error).message}`);
        }
        if (responseError && responseError !== 0) {
            this.logger.warn(
                `Click callback error slug=${slug} action=${body.action} merchant=${body.merchant_trans_id} click=${body.click_trans_id} => ${responseError} ${result.error_note}`,
            );
        } else {
            this.logger.log(
                `Click callback ok slug=${slug} action=${body.action} merchant=${body.merchant_trans_id} click=${body.click_trans_id}`,
            );
        }
        return result;
    }

    private async prepare(params: {
        creds: OrgClickCreds;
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

        // Idempotent: same click_trans_id already prepared/completed
        const byClick = await this.prisma.paymentClickTxn.findUnique({
            where: { clickTransId: params.clickTransId },
            include: { payment: true },
        });
        if (byClick) {
            return {
                click_trans_id: byClick.clickTransId,
                merchant_trans_id: byClick.paymentId,
                merchant_prepare_id: byClick.id,
                error: 0,
                error_note: 'Success',
            };
        }

        let payment = params.merchantTransId
            ? await this.prisma.payment.findUnique({ where: { id: params.merchantTransId } })
            : null;

        if (payment && payment.provider !== PaymentProvider.CLICK) {
            return { error: -5, error_note: 'Payment not found' };
        }

        // Click to‘lovi tizimda yo‘q bo‘lsa ham pul yo‘qolmasin — org ostida yozuv yaratamiz
        if (!payment) {
            if (!Number.isFinite(params.amount) || params.amount <= 0) {
                return { error: -2, error_note: 'Incorrect amount' };
            }
            const paymentId = UUID_RE.test(params.merchantTransId) ? params.merchantTransId : randomUUID();
            this.logger.warn(
                `Click prepare: payment topilmadi, orphan yaratiladi id=${paymentId} org=${params.creds.organizationId} amount=${params.amount} click=${params.clickTransId}`,
            );
            payment = await this.prisma.payment.create({
                data: {
                    id: paymentId,
                    organizationId: params.creds.organizationId,
                    amount: new Prisma.Decimal(Math.round(params.amount)),
                    provider: PaymentProvider.CLICK,
                    status: PaymentStatus.PENDING,
                    description: `Click callback (merchant_trans_id=${params.merchantTransId || '—'}; auto-recovered)`,
                    externalId: params.clickTransId || undefined,
                },
            });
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
            if (existing.clickTransId !== params.clickTransId) {
                await this.prisma.paymentClickTxn.update({
                    where: { id: existing.id },
                    data: {
                        clickTransId: params.clickTransId,
                        clickPaydocId: params.clickPaydocId || existing.clickPaydocId,
                    },
                });
            }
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
            // Fallback: complete by click_trans_id if prepare_id missing
            if (params.clickTransId) {
                const byClick = await this.prisma.paymentClickTxn.findUnique({
                    where: { clickTransId: params.clickTransId },
                });
                if (byClick) {
                    params = { ...params, merchantPrepareId: byClick.id };
                }
            }
        }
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
            if (
                params.merchantTransId &&
                params.merchantTransId !== clickTxn.paymentId &&
                params.merchantTransId !== clickTxn.payment.id
            ) {
                this.logger.warn(
                    `Click complete merchant_trans_id mismatch: body=${params.merchantTransId} payment=${clickTxn.paymentId}`,
                );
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
            if (clickTxn.payment.status === PaymentStatus.COMPLETED) {
                // Boshqa usul (masalan Paynet) bilan allaqachon to'langan: ikkinchi marta yozmaymiz
                return {
                    click_trans_id: clickTxn.clickTransId,
                    merchant_trans_id: clickTxn.paymentId,
                    merchant_confirm_id: clickTxn.id,
                    error: -4,
                    error_note: 'Already paid',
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
                data: {
                    status: 1,
                    completeTime: new Date(),
                    clickTransId: params.clickTransId || clickTxn.clickTransId,
                },
            });
            await tx.payment.update({
                where: { id: clickTxn.paymentId },
                data: {
                    status: PaymentStatus.COMPLETED,
                    externalId: params.clickTransId || clickTxn.clickTransId,
                    paidAt: new Date(),
                },
            });
            const studentId = clickTxn.payment.studentId;
            if (studentId) {
                // Qo'shiladi, qayta hisoblanmaydi: qo'lda kiritilgan paidAmount saqlanib qoladi
                await tx.student.update({
                    where: { id: studentId },
                    data: { paidAmount: { increment: clickTxn.payment.amount } },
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
