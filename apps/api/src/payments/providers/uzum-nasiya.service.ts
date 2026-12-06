import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformSettingsService } from '../../platform/platform-settings.service';
import { allocateStudentInvoices } from '../../billing/invoice-allocation.util';
export type OrgNasiyaCreds = {
    slug: string;
    token: string;
    baseUrl: string;
};
type NasiyaPlan = {
    tariffId: string;
    periodMonths: number;
    total: number;
    monthly: number;
    isAvailable: boolean;
    raw: Record<string, unknown>;
};
@Injectable()
export class UzumNasiyaService {
    private readonly logger = new Logger(UzumNasiyaService.name);
    constructor(private prisma: PrismaService, private settings: PlatformSettingsService) { }
    async resolveOrg(slug: string, branchId?: string | null): Promise<OrgNasiyaCreds | null> {
        const org = await this.prisma.organization.findUnique({
            where: { slug },
            select: { id: true, slug: true, nasiyaToken: true, nasiyaBaseUrl: true },
        });
        if (!org)
            return null;
        const ctx = { organizationId: org.id, branchId: branchId || undefined };
        if (branchId) {
            const token = await this.settings.resolve('UZUM_NASIYA_TOKEN', ctx);
            if (token) {
                const base = (await this.settings.resolve('NASIYA_BASE_URL', ctx)) ||
                    (await this.defaultBaseUrl());
                return { slug: org.slug, token, baseUrl: base.replace(/\/$/, '') };
            }
        }
        if (org.nasiyaToken) {
            return {
                slug: org.slug,
                token: org.nasiyaToken,
                baseUrl: (org.nasiyaBaseUrl || (await this.defaultBaseUrl())).replace(/\/$/, ''),
            };
        }
        const token = await this.settings.resolve('UZUM_NASIYA_TOKEN', {
            organizationId: org.id,
        });
        if (token) {
            return {
                slug: org.slug,
                token,
                baseUrl: await this.defaultBaseUrl(),
            };
        }
        return null;
    }
    private async defaultBaseUrl() {
        return ((await this.settings.get('UZUM_NASIYA_BASE_URL')) ||
            'https://merchants-api.uzumnasiya.uz').replace(/\/$/, '');
    }
    private async isMock() {
        return ((await this.settings.getBool('UZUM_NASIYA_MOCK', false)) ||
            (await this.settings.getBool('UZUM_MOCK', false)));
    }
    private digits(phone: string) {
        return phone.replace(/\D/g, '');
    }
    private async call(creds: OrgNasiyaCreds, path: string, payload: Record<string, unknown>): Promise<{
        status: number;
        body: Record<string, unknown>;
    }> {
        const res = await fetch(`${creds.baseUrl}${path}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${creds.token}`,
            },
            body: JSON.stringify(payload),
        });
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        return { status: res.status, body };
    }
    private data(body: Record<string, unknown>): Record<string, unknown> | unknown[] {
        const d = body.data;
        if (Array.isArray(d) || (d && typeof d === 'object'))
            return d as Record<string, unknown> | unknown[];
        return {};
    }
    async startInstallment(opts: {
        slug: string;
        paymentId: string;
        phone: string;
        amountSom: number;
        productName: string;
        preferredPeriodMonths?: number;
        returnUrl?: string;
    }): Promise<{
        paymentUrl: string;
        contractId?: number;
        plans?: NasiyaPlan[];
        needsRegistration?: boolean;
    }> {
        const creds = await this.resolveOrg(opts.slug);
        const mock = await this.isMock();
        if (!creds && !mock) {
            throw new BadRequestException('Uzum Nasiya sozlanmagan. Platformada nasiyaToken kiriting.');
        }
        if (!creds || mock) {
            const publicUrl = ((await this.settings.get('APP_PUBLIC_URL')) || '').replace(/\/$/, '');
            const mockUrl = publicUrl
                ? `${publicUrl}/api/v1/payments/nasiya/mock-complete?paymentId=${opts.paymentId}`
                : `mock://nasiya/${opts.paymentId}`;
            await this.prisma.paymentNasiyaTxn.create({
                data: {
                    paymentId: opts.paymentId,
                    buyerId: 0,
                    contractId: 0,
                    orderId: 0,
                    period: String(opts.preferredPeriodMonths || 3),
                    amount: new Prisma.Decimal(opts.amountSom),
                    webviewPath: mockUrl,
                    status: 'PENDING',
                },
            });
            return { paymentUrl: mockUrl, contractId: 0 };
        }
        const phone = this.digits(opts.phone);
        if (phone.length < 9) {
            throw new BadRequestException('Telefon raqami Nasiya uchun noto‘g‘ri');
        }
        const check = await this.call(creds, '/api/v1/buyers/check-status', {
            phone: Number(phone),
        });
        if (check.status < 200 || check.status >= 300) {
            this.logger.error(`Nasiya check-status: ${JSON.stringify(check.body)}`);
            throw new BadRequestException((check.body.message as string) || 'Nasiya mijoz tekshiruvi muvaffaqiyatsiz');
        }
        const checkData = this.data(check.body) as Record<string, unknown>;
        if (checkData.blocked || checkData.is_blocked) {
            throw new BadRequestException('Uzum Nasiya: mijoz bloklangan');
        }
        const webviewReg = (checkData.webview_path as string) ||
            (checkData.webview_url as string) ||
            (checkData.registration_url as string);
        const buyerId = Number(checkData.user_id ?? checkData.buyer_id ?? checkData.id ?? 0);
        if ((!buyerId || checkData.must_register || checkData.need_register) && webviewReg) {
            const regUrl = await this.absolutizeWebview(webviewReg);
            await this.prisma.paymentNasiyaTxn.create({
                data: {
                    paymentId: opts.paymentId,
                    amount: new Prisma.Decimal(opts.amountSom),
                    webviewPath: regUrl,
                    status: 'REGISTRATION',
                },
            });
            return {
                paymentUrl: regUrl,
                needsRegistration: true,
            };
        }
        if (!buyerId) {
            throw new BadRequestException('Nasiya buyer_id olinmadi — avval ro‘yxatdan o‘ting');
        }
        const calc = await this.call(creds, '/api/v1/orders/calculate', {
            user_id: buyerId,
            products: [
                {
                    product_id: 1,
                    price: opts.amountSom,
                    amount: 1,
                },
            ],
        });
        if (calc.status < 200 || calc.status >= 300) {
            throw new BadRequestException((calc.body.message as string) || 'Nasiya tarif hisoblash xatosi');
        }
        const tariffs = (this.data(calc.body) as unknown[]) || [];
        const plans: NasiyaPlan[] = tariffs.map((t) => {
            const row = t as Record<string, unknown>;
            return {
                tariffId: String(row.tariff ?? row.period ?? ''),
                periodMonths: Number(row.period_months ?? row.period ?? 0),
                total: Number(row.total ?? opts.amountSom),
                monthly: Number(row.month ?? row.monthly ?? 0),
                isAvailable: row.is_available !== false,
                raw: row,
            };
        }).filter((p) => p.tariffId && p.isAvailable);
        if (!plans.length) {
            throw new BadRequestException('Uzum Nasiya: mavjud muddatli to‘lov tarifi yo‘q');
        }
        const preferred = opts.preferredPeriodMonths
            ? plans.find((p) => p.periodMonths === opts.preferredPeriodMonths)
            : undefined;
        const plan = preferred || plans[0];
        const orderBody: Record<string, unknown> = {
            user_id: buyerId,
            period: plan.tariffId,
            products: [
                {
                    name: opts.productName.slice(0, 120),
                    price: opts.amountSom,
                    amount: 1,
                    category: 1,
                    unit_id: 1,
                },
            ],
            ext_order_id: opts.paymentId,
        };
        if (opts.returnUrl)
            orderBody.callback = opts.returnUrl;
        const created = await this.call(creds, '/api/v1/orders', orderBody);
        if (created.status < 200 || created.status >= 300) {
            this.logger.error(`Nasiya create order: ${JSON.stringify(created.body)}`);
            throw new BadRequestException((created.body.message as string) || 'Nasiya shartnoma yaratilmadi');
        }
        const data = this.data(created.body) as Record<string, unknown>;
        const client = (data.paymart_client as Record<string, unknown>) ||
            (data.client as Record<string, unknown>) ||
            {};
        const contractId = Number(client.contract_id ?? data.contract_id ?? 0) || null;
        const orderId = Number(client.order ?? data.order_id ?? 0) || null;
        const webviewPath = String(data.webview_path || data.webview_url || data.web_view_path || '');
        if (!webviewPath) {
            throw new BadRequestException('Nasiya WebView URL olinmadi');
        }
        const absolute = await this.absolutizeWebview(webviewPath);
        await this.prisma.paymentNasiyaTxn.create({
            data: {
                paymentId: opts.paymentId,
                buyerId,
                contractId,
                orderId,
                period: plan.tariffId,
                amount: new Prisma.Decimal(opts.amountSom),
                webviewPath: absolute,
                status: 'PENDING',
            },
        });
        return {
            paymentUrl: absolute,
            contractId: contractId ?? undefined,
            plans,
        };
    }
    private async absolutizeWebview(path: string) {
        if (/^https?:\/\//i.test(path))
            return path;
        const webBase = (await this.settings.get('UZUM_NASIYA_WEB_URL')) || 'https://uzumnasiya.uz';
        return `${webBase.replace(/\/$/, '')}${path.startsWith('/') ? '' : '/'}${path}`;
    }
    async confirmAndComplete(paymentId: string) {
        const txn = await this.prisma.paymentNasiyaTxn.findFirst({
            where: { paymentId },
            include: { payment: { include: { organization: { select: { slug: true } } } } },
            orderBy: { id: 'desc' },
        });
        if (!txn)
            throw new BadRequestException('Nasiya tranzaksiyasi topilmadi');
        if (txn.payment.status === PaymentStatus.COMPLETED) {
            return { ok: true, already: true };
        }
        if (await this.isMock()) {
            return this.markCompleted(txn.id, txn.paymentId, txn.payment.studentId);
        }
        if (!txn.contractId || txn.contractId <= 0) {
            throw new BadRequestException('Nasiya tasdiqlash uchun contract_id yo‘q');
        }
        const creds = await this.resolveOrg(txn.payment.organization.slug);
        if (!creds) {
            throw new BadRequestException('Nasiya sozlanmagan');
        }
        const statusRes = await this.call(creds, '/api/v1/contracts/check-status', {
            contract_id: txn.contractId,
        });
        const statusData = this.data(statusRes.body) as Record<string, unknown>;
        const statusStr = String(statusData.status ?? statusData.contract_status ?? statusData.state ?? '').toLowerCase();
        const signed = statusStr.includes('sign') ||
            statusStr.includes('confirm') ||
            statusStr.includes('active') ||
            statusStr === 'ok' ||
            statusData.signed === true ||
            statusData.is_signed === true;
        if (!signed && statusRes.status >= 200 && statusRes.status < 300) {
        }
        const confirm = await this.call(creds, '/api/v1/contracts/confirm', {
            contract_id: txn.contractId,
        });
        if (confirm.status === 401 || confirm.status === 403) {
            throw new BadRequestException('Nasiya autentifikatsiya xatosi');
        }
        const responseCode = Number((confirm.body as {
            response_code?: number;
        }).response_code ??
            (this.data(confirm.body) as Record<string, unknown>).response_code ??
            confirm.status);
        if (confirm.status >= 400 && responseCode >= 400) {
            this.logger.warn(`Nasiya confirm pending/fail: ${JSON.stringify(confirm.body)}`);
            throw new BadRequestException((confirm.body.message as string) ||
                'Shartnoma hali imzolanmagan yoki tasdiqlanmadi. WebView’dan qaytib qayta urinib ko‘ring.');
        }
        return this.markCompleted(txn.id, txn.paymentId, txn.payment.studentId, String(txn.contractId));
    }
    async mockComplete(paymentId: string) {
        if (!(await this.isMock()))
            return { ok: false, error: 'Mock disabled' };
        const txn = await this.prisma.paymentNasiyaTxn.findFirst({
            where: { paymentId },
            include: { payment: true },
            orderBy: { id: 'desc' },
        });
        if (!txn)
            return { ok: false, error: 'Not found' };
        return this.markCompleted(txn.id, txn.paymentId, txn.payment.studentId);
    }
    private async markCompleted(txnId: number, paymentId: string, studentId: string | null, externalId?: string) {
        if (!studentId) {
            return { ok: false, error: 'Student required' };
        }
        await this.prisma.$transaction(async (tx) => {
            await tx.paymentNasiyaTxn.update({
                where: { id: txnId },
                data: { status: 'CONFIRMED', confirmedAt: new Date() },
            });
            await tx.payment.update({
                where: { id: paymentId },
                data: {
                    status: PaymentStatus.COMPLETED,
                    externalId: externalId,
                    paidAt: new Date(),
                },
            });
            const sum = await tx.payment.aggregate({
                where: { studentId, status: PaymentStatus.COMPLETED },
                _sum: { amount: true },
            });
            await tx.student.update({
                where: { id: studentId },
                data: { paidAmount: sum._sum.amount || 0 },
            });
            await allocateStudentInvoices(tx, studentId);
        });
        return { ok: true, completed: true };
    }
}
