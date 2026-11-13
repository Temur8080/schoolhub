import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { PaymentGatewayController } from './providers/payment-gateway.controller';
import { ClickPaymentService } from './providers/click.service';
import { PaymePaymentService } from './providers/payme.service';
import { UzumCheckoutService } from './providers/uzum-checkout.service';
import { UzumNasiyaService } from './providers/uzum-nasiya.service';
import { PaynetPaymentService } from './providers/paynet.service';
@Module({
    controllers: [PaymentsController, PaymentGatewayController],
    providers: [
        PaymentsService,
        ClickPaymentService,
        PaymePaymentService,
        UzumCheckoutService,
        UzumNasiyaService,
        PaynetPaymentService,
    ],
    exports: [PaymentsService, ClickPaymentService, PaynetPaymentService],
})
export class PaymentsModule {
}
