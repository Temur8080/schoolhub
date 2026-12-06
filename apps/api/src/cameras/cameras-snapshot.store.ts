import { Injectable } from '@nestjs/common';
export interface SnapshotEntry {
    buffer: Buffer;
    updatedAt: Date;
    contentType: string;
}
@Injectable()
export class CamerasSnapshotStore {
    private readonly snapshots = new Map<string, SnapshotEntry>();
    set(cameraId: string, buffer: Buffer, contentType = 'image/jpeg') {
        this.snapshots.set(cameraId, { buffer, updatedAt: new Date(), contentType });
    }
    get(cameraId: string): SnapshotEntry | undefined {
        return this.snapshots.get(cameraId);
    }
    delete(cameraId: string) {
        this.snapshots.delete(cameraId);
    }
}
