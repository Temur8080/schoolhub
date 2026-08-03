'use client';
import { useEffect, useRef, useState } from 'react';
import { getCameraHlsUrl, getCameraLiveUrl } from '@/lib/api';
import { Spinner } from '@/components/ui/Spinner';
export function CameraHlsPlayer({ orgId, cameraId, enabled, className, }: {
    orgId: string;
    cameraId: string;
    enabled: boolean;
    className?: string;
}) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [error, setError] = useState(false);
    const [loading, setLoading] = useState(true);
    const [useMjpeg, setUseMjpeg] = useState(false);
    const mjpegUrl = enabled ? getCameraLiveUrl(orgId, cameraId) : null;
    useEffect(() => {
        if (!enabled || useMjpeg) {
            setLoading(false);
            return;
        }
        const url = getCameraHlsUrl(orgId, cameraId);
        const video = videoRef.current;
        if (!url || !video) {
            setLoading(false);
            return;
        }
        setLoading(true);
        setError(false);
        let destroyed = false;
        let hls: {
            destroy: () => void;
        } | null = null;
        void import('hls.js').then(({ default: Hls }) => {
            if (destroyed)
                return;
            const fallbackMjpeg = () => {
                if (getCameraLiveUrl(orgId, cameraId)) {
                    hls?.destroy();
                    setUseMjpeg(true);
                    setLoading(false);
                    setError(false);
                }
                else {
                    setError(true);
                    setLoading(false);
                }
            };
            if (Hls.isSupported()) {
                const instance = new Hls({
                    enableWorker: true,
                    lowLatencyMode: true,
                    backBufferLength: 30,
                    manifestLoadingMaxRetry: 4,
                    manifestLoadingRetryDelay: 1500,
                });
                hls = instance;
                instance.loadSource(url);
                instance.attachMedia(video);
                instance.on(Hls.Events.MANIFEST_PARSED, () => {
                    setLoading(false);
                    void video.play().catch(() => { });
                });
                instance.on(Hls.Events.ERROR, (_, data) => {
                    if (data.fatal)
                        fallbackMjpeg();
                });
                return;
            }
            if (video.canPlayType('application/vnd.apple.mpegurl')) {
                video.src = url;
                video.onloadeddata = () => {
                    setLoading(false);
                    void video.play().catch(() => { });
                };
                video.onerror = () => fallbackMjpeg();
                return;
            }
            fallbackMjpeg();
        }).catch(() => {
            setUseMjpeg(true);
            setLoading(false);
        });
        return () => {
            destroyed = true;
            hls?.destroy();
            video.removeAttribute('src');
            video.load();
        };
    }, [orgId, cameraId, enabled, useMjpeg]);
    if (!enabled) {
        return (<div className="camera-tile-placeholder">
        <span className="camera-tile-placeholder__icon">🔐</span>
        Login va parol kiriting
      </div>);
    }
    if (useMjpeg && mjpegUrl) {
        return (<img src={mjpegUrl} alt="Kamera" className={className} style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>);
    }
    if (error) {
        return (<div className="camera-tile-placeholder">
        <span className="camera-tile-placeholder__icon">📡</span>
        RTSP oqim yo&apos;q — Python agent (EXE) ishga tushiring
      </div>);
    }
    return (<>
      {loading && (<div className="camera-tile-placeholder">
          <Spinner size={28}/>
          <span>RTSP ulanmoqda...</span>
        </div>)}
      <video ref={videoRef} className={className} controls autoPlay muted playsInline style={{ opacity: loading ? 0 : 1 }}/>
    </>);
}
