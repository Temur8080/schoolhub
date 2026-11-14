'use client';
import { useEffect, useRef, useState } from 'react';
import { getCameraHlsUrl, getCameraLiveUrl } from '@/lib/api';
import { Spinner } from '@/components/ui/Spinner';

/** Shu vaqt ichida oqim boshlanmasa — "ulanib bo'lmadi" holati ko'rsatiladi. */
const CONNECT_TIMEOUT_MS = 20000;

export function CameraHlsPlayer({ orgId, cameraId, enabled, offline = false, className, }: {
    orgId: string;
    cameraId: string;
    enabled: boolean;
    /** Kamera oflayn bo'lsa oqimga ulanmaymiz (serverga ortiqcha so'rov yubormaslik uchun). */
    offline?: boolean;
    className?: string;
}) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [error, setError] = useState(false);
    const [loading, setLoading] = useState(true);
    const [useMjpeg, setUseMjpeg] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const active = enabled && !offline;
    const mjpegUrl = active ? getCameraLiveUrl(orgId, cameraId) : null;

    function retry() {
        setError(false);
        setUseMjpeg(false);
        setLoading(true);
        setAttempt((a) => a + 1);
    }

    useEffect(() => {
        if (!active || useMjpeg) {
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
        const timeout = window.setTimeout(() => {
            if (destroyed)
                return;
            hls?.destroy();
            setError(true);
            setLoading(false);
        }, CONNECT_TIMEOUT_MS);
        void import('hls.js').then(({ default: Hls }) => {
            if (destroyed)
                return;
            const fallbackMjpeg = () => {
                window.clearTimeout(timeout);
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
            const started = () => {
                window.clearTimeout(timeout);
                setLoading(false);
                void video.play().catch(() => { });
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
                instance.on(Hls.Events.MANIFEST_PARSED, started);
                instance.on(Hls.Events.ERROR, (_, data) => {
                    if (data.fatal)
                        fallbackMjpeg();
                });
                return;
            }
            if (video.canPlayType('application/vnd.apple.mpegurl')) {
                video.src = url;
                video.onloadeddata = started;
                video.onerror = () => fallbackMjpeg();
                return;
            }
            fallbackMjpeg();
        }).catch(() => {
            window.clearTimeout(timeout);
            setUseMjpeg(true);
            setLoading(false);
        });
        return () => {
            destroyed = true;
            window.clearTimeout(timeout);
            hls?.destroy();
            video.removeAttribute('src');
            video.load();
        };
    }, [orgId, cameraId, active, useMjpeg, attempt]);

    if (!enabled) {
        return (<div className="camera-tile-placeholder">
        <span className="camera-tile-placeholder__icon">🔐</span>
        Login va parol kiriting
      </div>);
    }
    if (offline) {
        return (<div className="camera-tile-placeholder">
        <span className="camera-tile-placeholder__icon">📴</span>
        Kamera oflayn
      </div>);
    }
    if (error) {
        return (<div className="camera-error" onClick={(e) => e.stopPropagation()}>
        <strong>Ulanib bo‘lmadi</strong>
        <span>Kamera yoki PC agent javob bermayapti</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
          Qayta urinish
        </button>
      </div>);
    }
    if (useMjpeg && mjpegUrl) {
        return (<img
          key={attempt}
          src={mjpegUrl}
          alt="Kamera"
          className={className}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          onError={() => setError(true)}
        />);
    }
    return (<>
      {loading && (<div className="camera-tile-placeholder">
          <Spinner size={28}/>
          <span>Ulanmoqda…</span>
        </div>)}
      <video ref={videoRef} className={className} controls autoPlay muted playsInline style={{ opacity: loading ? 0 : 1 }}/>
    </>);
}
