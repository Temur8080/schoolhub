import { Module } from '@nestjs/common';
import { CamerasService } from './cameras.service';
import { CamerasController, CamerasAgentController } from './cameras.controller';
import { CamerasRealtimeService } from './cameras-realtime.service';
import { CamerasHlsProxyService } from './cameras-hls-proxy.service';
import { CamerasLiveStreamService } from './cameras-live-stream.service';
import { CamerasSnapshotStore } from './cameras-snapshot.store';
@Module({
    controllers: [CamerasController, CamerasAgentController],
    providers: [
        CamerasService,
        CamerasRealtimeService,
        CamerasSnapshotStore,
        CamerasLiveStreamService,
        CamerasHlsProxyService,
    ],
    exports: [CamerasService],
})
export class CamerasModule {
}
