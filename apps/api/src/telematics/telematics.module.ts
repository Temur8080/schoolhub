import { Module } from '@nestjs/common';
import { TelematicsService } from './telematics.service';
import { TelematicsRealtimeService } from './telematics-realtime.service';
import { TelematicsController } from './telematics.controller';
import { TelematicsWebhookController } from './telematics-webhook.controller';
@Module({
    controllers: [TelematicsController, TelematicsWebhookController],
    providers: [TelematicsService, TelematicsRealtimeService],
    exports: [TelematicsService, TelematicsRealtimeService],
})
export class TelematicsModule {
}
