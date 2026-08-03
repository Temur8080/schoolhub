import { Injectable } from '@nestjs/common';
import { Subject, Observable, filter, map, merge, interval } from 'rxjs';

export interface StudentLessonLiveUpdate {
    type: 'student_gps' | 'attendance' | 'ping';
    organizationId: string;
    instructorId: string;
    studentId: string;
    scheduleId?: string | null;
    bookingId?: string | null;
    lat?: number | null;
    lng?: number | null;
    accuracyMeters?: number | null;
    recordedAt?: string | null;
    distanceMeters?: number | null;
    trackStatus?: 'NEARBY' | 'FAR' | 'NO_GPS' | 'STALE';
    attendanceStatus?: string | null;
    firstName?: string;
    lastName?: string;
}

@Injectable()
export class StudentLocationRealtimeService {
    private readonly updates$ = new Subject<StudentLessonLiveUpdate>();

    emit(update: StudentLessonLiveUpdate) {
        this.updates$.next(update);
    }

    stream(organizationId: string, instructorId: string): Observable<StudentLessonLiveUpdate> {
        return this.updates$.pipe(
            filter((u) => u.organizationId === organizationId && u.instructorId === instructorId),
        );
    }

    streamAsSse(organizationId: string, instructorId: string): Observable<{ data: string }> {
        const updates = this.stream(organizationId, instructorId).pipe(
            map((u) => ({ data: JSON.stringify(u) })),
        );
        const ping = interval(25000).pipe(
            map(() => ({
                data: JSON.stringify({
                    type: 'ping',
                    organizationId,
                    instructorId,
                    studentId: '',
                } satisfies StudentLessonLiveUpdate),
            })),
        );
        return merge(updates, ping);
    }
}
