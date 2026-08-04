import { Module } from '@nestjs/common';
import { VehiclesService } from './vehicles.service';
import { LicenseCategoriesController, VehiclesController } from './vehicles.controller';
import { NotificationsModule } from '../notifications/notifications.module';
@Module({
    imports: [NotificationsModule],
    controllers: [VehiclesController, LicenseCategoriesController],
    providers: [VehiclesService],
    exports: [VehiclesService],
})
export class VehiclesModule {
}
