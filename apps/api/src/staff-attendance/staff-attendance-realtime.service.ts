import { Injectable } from '@nestjs/common';
import { Subject, Observable, filter, map, merge, interval } from 'rxjs';
import { StaffCheckType } from '@prisma/client';
export interface StaffAttendanceLiveUpdate {
    type: 'check';
    organizationId: string;
    date: string;
    branchId?: string | null;
    userId: string;
    firstName: string;
    lastName: string;
    checkType: StaffCheckType;
    checkedAt: string;
    scheduleDeltaMinutes: number;
    summaryText: string;
    verifyMethod?: string | null;
    source: 'STAFF' | 'ADMIN';
}
@Injectable()
export class StaffAttendanceRealtimeService {
    private readonly updates$ = new Subject<StaffAttendanceLiveUpdate>();
    emit(update: StaffAttendanceLiveUpdate) {
        this.updates$.next(update);
    }
    stream(organizationId: string, opts?: {
        date?: string;
        branchId?: string;
    }): Observable<StaffAttendanceLiveUpdate> {
        return this.updates$.pipe(filter((u) => u.organizationId === organizationId), filter((u) => !opts?.date || u.date === opts.date), filter((u) => !opts?.branchId || u.branchId === opts.branchId));
    }
    streamAsSse(organizationId: string, opts?: {
        date?: string;
        branchId?: string;
    }): Observable<{
        data: string;
    }> {
        const checks = this.stream(organizationId, opts).pipe(map((u) => ({ data: JSON.stringify(u) })));
        const ping = interval(30000).pipe(map(() => ({ data: JSON.stringify({ type: 'ping' }) })));
        return merge(checks, ping);
    }
}
