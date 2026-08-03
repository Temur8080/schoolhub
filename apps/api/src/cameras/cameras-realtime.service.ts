import { Injectable } from '@nestjs/common';
import { CameraStatus } from '@prisma/client';
import { Subject, Observable, filter, map, merge, interval } from 'rxjs';
export interface CameraLiveUpdate {
    type: 'camera';
    organizationId: string;
    cameraId: string;
    status: CameraStatus;
    lastSeenAt?: string;
}
export interface AgentLiveUpdate {
    type: 'agent';
    organizationId: string;
    agentId: string;
    lastSeenAt: string;
}
export type CamerasLiveUpdate = CameraLiveUpdate | AgentLiveUpdate | {
    type: 'ping';
};
@Injectable()
export class CamerasRealtimeService {
    private readonly updates$ = new Subject<CamerasLiveUpdate>();
    emit(update: CamerasLiveUpdate) {
        this.updates$.next(update);
    }
    stream(organizationId: string): Observable<Exclude<CamerasLiveUpdate, {
        type: 'ping';
    }>> {
        return this.updates$.pipe(filter((u): u is Exclude<CamerasLiveUpdate, {
            type: 'ping';
        }> => u.type !== 'ping' && u.organizationId === organizationId));
    }
    streamAsSse(organizationId: string): Observable<{
        data: string;
    }> {
        const events = this.stream(organizationId).pipe(map((u) => ({ data: JSON.stringify(u) })));
        const ping = interval(30000).pipe(map(() => ({ data: JSON.stringify({ type: 'ping' }) })));
        return merge(events, ping);
    }
}
