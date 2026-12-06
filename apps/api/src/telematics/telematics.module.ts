import { Module } from '@nestjs/common';
import { TelematicsService } from './telematics.service';
import { TelematicsRealtimeService } from './telematics-realtime.service';
import { TelematicsController } from './telematics.controller';
import { TelematicsWebhookController } from './telematics-webhook.controller';
import { VehiclesModule } from '../vehicles/vehicles.module';
@Module({
    imports: [VehiclesModule],
    controllers: [TelematicsController, TelematicsWebhookController],
    providers: [TelematicsService, TelematicsRealtimeService],
    exports: [TelematicsService, TelematicsRealtimeService],
})
export class TelematicsModule {
}
