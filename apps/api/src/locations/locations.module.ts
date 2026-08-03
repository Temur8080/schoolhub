import { Module } from '@nestjs/common';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';
import { StudentLocationRealtimeService } from './student-location-realtime.service';
@Module({
    controllers: [LocationsController],
    providers: [LocationsService, StudentLocationRealtimeService],
    exports: [LocationsService, StudentLocationRealtimeService],
})
export class LocationsModule {
}
