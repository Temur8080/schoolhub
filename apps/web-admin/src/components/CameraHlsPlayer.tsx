'use client';
import { useEffect, useRef, useState } from 'react';
import { getCameraHlsUrl, getCameraLiveUrl } from '@/lib/api';
import { Spinner } from '@/components/ui/Spinner';

/** Shu vaqt ichida oqim boshlanmasa — "ulanib bo'lmadi" holati ko'rsatiladi. */
const CONNECT_TIMEOUT_MS = 20000;

interface QualityLevel {
    index: number;
    label: string;
}

export function CameraHlsPlayer({ orgId, cameraId, enabled, offline = false, className, qualityMenu, sound, }: {
    orgId: string;
    cameraId: string;
    enabled: boolean;
    /** Kamera oflayn bo'lsa oqimga ulanmaymiz (serverga ortiqcha so'rov yubormaslik uchun). */
    offline?: boolean;
    className?: string;
    /** Sifat menyusi (YouTube kabi: Avto / Yuqori / Past). Standart: faqat kattalashtirilgan ko'rinishda. */
    qualityMenu?: boolean;
    /** Ovoz bilan boshlash. Standart: faqat kattalashtirilgan ko'rinishda (grid'dagi ko'p katak birdan ovoz chiqarmasin). */
    sound?: boolean;
}) {
    const isModal = Boolean(className?.includes('--modal'));
    const showQualityMenu = qualityMenu ?? isModal;
    const startWithSound = sound ?? isModal;
    const videoRef = useRef<HTMLVideoElement>(null);
    const hlsRef = useRef<{
        currentLevel: number;
    } | null>(null);
    const [levels, setLevels] = useState<QualityLevel[]>([]);
    const [selectedLevel, setSelectedLevel] = useState(-1);
    const [activeLevel, setActiveLevel] = useState(-1);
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
        setLevels([]);
        setSelectedLevel(-1);
        setActiveLevel(-1);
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
                video.muted = !startWithSound;
                // Brauzer ovozli avto-ijroni to'sib qo'ysa — ovozsiz boshlaymiz; foydalanuvchi pleyerdagi tugma bilan yoqadi.
                void video.play().catch(() => {
                    video.muted = true;
                    void video.play().catch(() => { });
                });
            };
            if (Hls.isSupported()) {
                const instance = new Hls({
                    enableWorker: true,
                    // Playlist oddiy HLS (LL-HLS emas) — lowLatencyMode pleyerni bo'sh bufer bilan qoldiradi.
                    lowLatencyMode: false,
                    // YouTube kabi moslashuvchan sifat: eng pastdan boshlaymiz (tez ochiladi),
                    // internet yetsa yuqoriga ko'tariladi, sekinlashsa pastga tushadi (uzilmaydi).
                    startLevel: 0,
                    abrEwmaDefaultEstimate: 1000000,
                    abrBandWidthFactor: 0.85,
                    abrBandWidthUpFactor: 0.75,
                    // Tezlik o'lchovi tez moslashsin: sekinlashsa tez tushadi, tiklansa tez ko'tariladi.
                    abrEwmaFastLive: 2,
                    abrEwmaSlowLive: 6,
                    // Kichik katakda (grid) keraksiz yuqori sifat yuklamaymiz.
                    capLevelToPlayerSize: true,
                    // Jonli chekdan ~3 segment orqada o'ynaymiz: proksidagi kichik kechikish qotirmaydi.
                    liveSyncDurationCount: 3,
                    // Juda orqada qolsa (>8 segment) jonli chekka sakrab o'tadi.
                    liveMaxLatencyDurationCount: 8,
                    maxBufferLength: 12,
                    maxMaxBufferLength: 24,
                    backBufferLength: 10,
                    manifestLoadingMaxRetry: 4,
                    manifestLoadingRetryDelay: 1500,
                    levelLoadingMaxRetry: 6,
                    levelLoadingRetryDelay: 1000,
                    fragLoadingMaxRetry: 6,
                    fragLoadingRetryDelay: 500,
                });
                hls = instance;
                hlsRef.current = instance;
                let recoveries = 0;
                instance.loadSource(url);
                instance.attachMedia(video);
                instance.on(Hls.Events.MANIFEST_PARSED, () => {
                    setLevels(instance.levels.map((level, index) => ({
                        index,
                        label: level.name || (level.height ? `${level.height}p` : `${index + 1}`),
                    })));
                    started();
                });
                instance.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
                    setActiveLevel(data.level);
                });
                instance.on(Hls.Events.ERROR, (_, data) => {
                    if (!data.fatal)
                        return;
                    // Birdaniga MJPEG ga o'tmaymiz: avval oqimni o'zini tiklashga urinamiz.
                    recoveries += 1;
                    if (recoveries > 5) {
                        fallbackMjpeg();
                        return;
                    }
                    if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                        window.setTimeout(() => {
                            if (!destroyed)
                                instance.startLoad();
                        }, 1000);
                    }
                    else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                        instance.recoverMediaError();
                    }
                    else {
                        fallbackMjpeg();
                    }
                });
                // Oqim yaxshi ketayotgan bo'lsa, hisoblagich nolga tushadi.
                instance.on(Hls.Events.FRAG_BUFFERED, () => {
                    recoveries = 0;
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
            hlsRef.current = null;
            video.removeAttribute('src');
            video.load();
        };
    }, [orgId, cameraId, active, useMjpeg, attempt, startWithSound]);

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
      <video ref={videoRef} className={className} controls autoPlay muted={!startWithSound} playsInline style={{ opacity: loading ? 0 : 1 }}/>
      {showQualityMenu && levels.length > 1 && (<select aria-label="Video sifati" title="Video sifati" value={selectedLevel} onClick={(e) => e.stopPropagation()} onChange={(e) => {
            const next = Number(e.target.value);
            setSelectedLevel(next);
            // -1 = avto (internet tezligiga qarab), aks holda tanlangan sifat qotib turadi.
            if (hlsRef.current)
                hlsRef.current.currentLevel = next;
        }} style={{
            position: 'absolute',
            top: 10,
            right: 10,
            zIndex: 5,
            padding: '3px 6px',
            borderRadius: 6,
            border: '1px solid color-mix(in srgb, var(--surface) 25%, transparent)',
            background: 'rgba(0,0,0,0.6)',
            color: '#fff',
            fontSize: 12,
        }}>
          <option value={-1}>
            Avto{selectedLevel === -1 && levels[activeLevel] ? ` (${levels[activeLevel].label})` : ''}
          </option>
          {[...levels].reverse().map((level) => (<option key={level.index} value={level.index}>{level.label}</option>))}
        </select>)}
    </>);
}
