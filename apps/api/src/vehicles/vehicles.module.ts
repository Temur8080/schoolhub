import { Module } from '@nestjs/common';
import { VehiclesService } from './vehicles.service';
import { VehiclesController } from './vehicles.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { FuelPrepaidModule } from '../fuel-prepaid/fuel-prepaid.module';
@Module({
    imports: [NotificationsModule, FuelPrepaidModule],
    controllers: [VehiclesController],
    providers: [VehiclesService],
    exports: [VehiclesService],
})
export class VehiclesModule {
}
