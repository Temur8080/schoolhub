import { Injectable } from '@nestjs/common';
type FrameListener = (buffer: Buffer) => void;
@Injectable()
export class CamerasLiveStreamService {
    private readonly listeners = new Map<string, Set<FrameListener>>();
    subscribe(cameraId: string, listener: FrameListener): () => void {
        if (!this.listeners.has(cameraId)) {
            this.listeners.set(cameraId, new Set());
        }
        this.listeners.get(cameraId)!.add(listener);
        return () => {
            this.listeners.get(cameraId)?.delete(listener);
            if (this.listeners.get(cameraId)?.size === 0) {
                this.listeners.delete(cameraId);
            }
        };
    }
    emit(cameraId: string, buffer: Buffer) {
        const set = this.listeners.get(cameraId);
        if (!set?.size)
            return;
        for (const listener of set) {
            try {
                listener(buffer);
            }
            catch {
            }
        }
    }
}
