import { Controller, Get, Headers, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { Public } from '../../common/decorators';
import { ClickPaymentService } from './click.service';
import { PaymePaymentService } from './payme.service';
import { UzumCheckoutService } from './uzum-checkout.service';
import { UzumNasiyaService } from './uzum-nasiya.service';
import { PaynetPaymentService } from './paynet.service';
@ApiTags('payment-gateways')
@ApiExcludeController()
@Public()
@Controller('payments')
export class PaymentGatewayController {
    constructor(private click: ClickPaymentService, private payme: PaymePaymentService, private uzum: UzumCheckoutService, private nasiya: UzumNasiyaService, private paynet: PaynetPaymentService) { }
    @Post('click/:slug')
    @ApiOperation({ summary: 'Click merchant prepare/complete callback' })
    async clickCallback(
    @Param('slug')
    slug: string, 
    @Req()
    req: Request) {
        return this.click.handleCallback(slug, (req.body || {}) as Record<string, unknown>);
    }
    @Post('payme/:slug')
    @ApiOperation({ summary: 'Payme merchant JSON-RPC endpoint' })
    async paymeCallback(
    @Param('slug')
    slug: string, 
    @Headers('authorization')
    authorization: string | undefined, 
    @Req()
    req: Request) {
        return this.payme.handleRpc(slug, authorization, (req.body || {}) as Record<string, unknown>);
    }
    @Post('paynet/:slug')
    @HttpCode(200)
    @ApiOperation({ summary: 'Paynet merchant JSON-RPC endpoint' })
    async paynetCallback(
    @Param('slug')
    slug: string, 
    @Headers('authorization')
    authorization: string | undefined, 
    @Req()
    req: Request) {
        return this.paynet.handleRpc(slug, authorization, (req.body || {}) as Record<string, unknown>);
    }
    @Post('uzum/:slug')
    @ApiOperation({ summary: 'Uzum Checkout acquiring callback' })
    async uzumCallback(
    @Param('slug')
    _slug: string, 
    @Headers('authorization')
    authorization: string | undefined, 
    @Req()
    req: Request) {
        return this.uzum.handleCallback((req.body || {}) as Record<string, unknown>, authorization);
    }
    @Get('return')
    @ApiOperation({ summary: 'To‘lovdan qaytish sahifasi' })
    async paymentReturn(
    @Query('paymentId')
    paymentId: string, 
    @Res()
    res: Response) {
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>To‘lov</title>
<style>body{font-family:system-ui;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#f6f7fb;margin:0}
.card{background:#fff;padding:28px 32px;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.08);max-width:420px;text-align:center}
h1{font-size:20px;margin:0 0 8px}p{color:#555;margin:0 0 16px;line-height:1.45}</style></head>
<body><div class="card"><h1>To‘lov jarayoni</h1>
<p>Agar to‘lov muvaffaqiyatli bo‘lsa, bir necha soniyada holat yangilanadi. Ilovaga qayting va sahifani yangilang.</p>
<p style="font-size:12px;color:#888">ID: ${paymentId ? String(paymentId).replace(/[<>&"']/g, '') : '—'}</p>
</div></body></html>`;
        return res.status(200).type('html').send(html);
    }
    @Get('uzum/mock-complete')
    @ApiOperation({ summary: 'Uzum mock complete (UZUM_MOCK=true)' })
    async uzumMock(
    @Query('orderNumber')
    orderNumber: string, 
    @Res()
    res: Response) {
        if (process.env.NODE_ENV === 'production') {
            return res.status(404).json({ ok: false, error: 'Not found' });
        }
        const result = await this.uzum.mockComplete(orderNumber);
        if (result.ok) {
            return res.status(200).send('<html><body><h2>Uzum to‘lov (mock) muvaffaqiyatli</h2><p>Ilovaga qayting va yangilang.</p></body></html>');
        }
        return res.status(400).json(result);
    }
    @Get('nasiya/mock-complete')
    @ApiOperation({ summary: 'Nasiya mock complete' })
    async nasiyaMock(
    @Query('paymentId')
    paymentId: string, 
    @Res()
    res: Response) {
        if (process.env.NODE_ENV === 'production') {
            return res.status(404).json({ ok: false, error: 'Not found' });
        }
        const result = await this.nasiya.mockComplete(paymentId);
        if (result.ok) {
            return res.status(200).send('<html><body><h2>Uzum Nasiya (mock) tasdiqlandi</h2><p>Ilovaga qayting va yangilang.</p></body></html>');
        }
        return res.status(400).json(result);
    }
}
