import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { FuelPrepaidService } from './fuel-prepaid.service';
import { FuelPrepaidController } from './fuel-prepaid.controller';

@Module({
    imports: [NotificationsModule],
    controllers: [FuelPrepaidController],
    providers: [FuelPrepaidService],
    exports: [FuelPrepaidService],
})
export class FuelPrepaidModule {}
