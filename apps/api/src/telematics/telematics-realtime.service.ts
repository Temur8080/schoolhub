import { Injectable } from '@nestjs/common';
import { Subject, Observable, filter, map, merge, interval } from 'rxjs';
export interface GpsLiveUpdate {
    type?: 'gps' | 'staff' | 'ping';
    organizationId: string;
    deviceId?: string | null;
    vehicleId?: string | null;
    plateNumber?: string | null;
    staffId?: string | null;
    staffName?: string | null;
    lat: number;
    lng: number;
    speed?: number | null;
    speedKmh?: number | null;
    heading?: number | null;
    lastSeenAt: string;
    trackingSource?: string | null;
    inVehicle?: boolean;
}
@Injectable()
export class TelematicsRealtimeService {
    private readonly updates$ = new Subject<GpsLiveUpdate>();
    emit(update: GpsLiveUpdate) {
        this.updates$.next({ type: update.type ?? 'gps', ...update });
    }
    stream(organizationId: string): Observable<GpsLiveUpdate> {
        return this.updates$.pipe(filter((u) => u.organizationId === organizationId));
    }
    streamAsSse(organizationId: string): Observable<{
        data: string;
    }> {
        const updates = this.stream(organizationId).pipe(map((u) => ({ data: JSON.stringify(u) })));
        const ping = interval(25000).pipe(map(() => ({
            data: JSON.stringify({
                type: 'ping',
                organizationId,
                lat: 0,
                lng: 0,
                lastSeenAt: new Date().toISOString(),
            } satisfies GpsLiveUpdate),
        })));
        return merge(updates, ping);
    }
}
