import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { PublicPayController } from './public-pay.controller';
import { PublicPayService } from './public-pay.service';

@Module({
    imports: [PaymentsModule],
    controllers: [PublicPayController],
    providers: [PublicPayService],
    exports: [PublicPayService],
})
export class PublicPayModule {}
