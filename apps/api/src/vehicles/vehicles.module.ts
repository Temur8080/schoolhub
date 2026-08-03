import { Module } from '@nestjs/common';
import { VehiclesService } from './vehicles.service';
import { LicenseCategoriesController, VehiclesController } from './vehicles.controller';
@Module({
    controllers: [VehiclesController, LicenseCategoriesController],
    providers: [VehiclesService],
    exports: [VehiclesService],
})
export class VehiclesModule {
}
