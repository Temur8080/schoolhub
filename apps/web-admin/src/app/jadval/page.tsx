'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken, getUser } from '@/lib/api';
import { APP_BRAND } from '@/lib/brand';

interface PracticalSession {
    id: string;
    startAt: string;
    endAt: string;
    status: string;
    occupancy: number;
    capacity: number;
    instructor: { id: string; firstName: string; lastName: string };
    vehicle?: {
        id: string;
        plateNumber: string;
        brand?: string;
        model?: string;
        studentCapacity: number;
    } | null;
    students: Array<{
        id: string;
        firstName: string;
        lastName: string;
        group?: { id: string; name: string } | null;
    }>;
    tracking?: {
        reached: boolean;
        insideNow: boolean;
        enteredAt: string | null;
        dwellMinutes: number;
        totalKm: number;
        inAreaKm: number;
    };
}

type Phase = 'live' | 'next' | 'done' | 'cancelled';

const REFRESH_MS = 20000;
const MAX_LIVE = 15;

function pad(n: number) {
    return String(n).padStart(2, '0');
}
function clock(d: Date) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function time(iso: string) {
    const d = new Date(iso);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function longDate(d: Date) {
    return d.toLocaleDateString('uz-UZ', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
}
function phaseOf(s: PracticalSession, now: Date): Phase {
    if (s.status === 'CANCELLED') return 'cancelled';
    const t = now.getTime();
    const start = new Date(s.startAt).getTime();
    const end = new Date(s.endAt).getTime();
    if (s.status === 'COMPLETED' || t >= end) return 'done';
    if (t >= start && t < end) return 'live';
    return 'next';
}
function phaseLabel(p: Phase) {
    return p === 'live' ? 'Hozir' : p === 'next' ? 'Keyingi' : p === 'done' ? 'Yakunlangan' : 'Bekor';
}
function plateOf(v?: PracticalSession['vehicle'] | null) {
    if (!v) return { plate: 'Mashinasiz', model: '' };
    return { plate: v.plateNumber, model: [v.brand, v.model].filter(Boolean).join(' ') };
}

function SessionStudents({ students }: { students: PracticalSession['students'] }) {
    if (!students.length)
        return <div className="jadval-students jadval-students--empty">O‘quvchi yo‘q</div>;
    return (
        <div className="jadval-students">
            <div className="jadval-students__label">O‘quvchilar · {students.length}</div>
            <ul className="jadval-students__list">
                {students.map((st) => (
                    <li key={st.id} className="jadval-students__item">
                        <span className="jadval-students__name">{st.firstName} {st.lastName}</span>
                        {st.group?.name ? <span className="jadval-students__group">{st.group.name}</span> : null}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function LiveCarCard({ session, index }: { session: PracticalSession & { phase: Phase }; index: number }) {
    const v = plateOf(session.vehicle);
    const tr = session.tracking;
    const gpsOk = Boolean(
        tr && (tr.reached || tr.insideNow || tr.enteredAt || tr.totalKm > 0 || tr.inAreaKm > 0),
    );
    const gpsWait = session.phase === 'live' && !gpsOk;

    return (
        <article className={`jadval-car jadval-car--${session.phase}`}>
            <header className="jadval-car__top">
                <div className="jadval-car__index">{index + 1}</div>
                <div className="jadval-car__plate-block">
                    <div className="jadval-car__plate">{v.plate}</div>
                    {v.model ? <div className="jadval-car__model">{v.model}</div> : null}
                </div>
                <div className="jadval-car__top-end">
                    {gpsWait && (
                        <span className="jadval-car__gps-wait" title="GPS kutilmoqda" aria-label="GPS kutilmoqda">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                                <circle cx="12" cy="12" r="3" fill="currentColor" />
                                <path
                                    d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                />
                            </svg>
                        </span>
                    )}
                    <span className={`jadval-badge jadval-badge--${session.phase}`}>{phaseLabel(session.phase)}</span>
                </div>
            </header>

            <div className="jadval-car__when">
                {time(session.startAt)}–{time(session.endAt)}
                <span>{session.occupancy}/{session.capacity}</span>
            </div>

            <div className="jadval-car__row">
                <span className="jadval-car__k">Instruktor</span>
                <span className="jadval-car__v">
                    {session.instructor.firstName} {session.instructor.lastName}
                </span>
            </div>

            {tr && gpsOk && (
                <div className="jadval-car__track">
                    {tr.reached ? (
                        <>
                            <strong>{tr.insideNow ? 'Poligonda' : 'Poligonga yetgan'}</strong>
                            {tr.enteredAt ? ` · ${time(tr.enteredAt)}` : ''}
                            {` · ${tr.dwellMinutes} daq · ${tr.totalKm} km`}
                        </>
                    ) : (
                        <>Yo‘lda · {tr.totalKm} km</>
                    )}
                </div>
            )}

            <SessionStudents students={session.students} />
        </article>
    );
}

export default function JadvalBoardPage() {
    const router = useRouter();
    const user = getUser();
    const orgId = user?.organizationId;
    const [now, setNow] = useState(() => new Date());
    const [sessions, setSessions] = useState<PracticalSession[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [isFullscreen, setIsFullscreen] = useState(false);
    const boardRef = useRef<HTMLDivElement>(null);

    const load = useCallback(async () => {
        if (!orgId) return;
        const from = new Date();
        from.setHours(0, 0, 0, 0);
        const to = new Date();
        to.setHours(23, 59, 59, 999);
        try {
            const data = await api<PracticalSession[]>(
                `/organizations/${orgId}/bookings/practical?${new URLSearchParams({
                    from: from.toISOString(),
                    to: to.toISOString(),
                })}`,
            );
            setSessions(
                data
                    .filter((s) => s.status !== 'CANCELLED')
                    .sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt)),
            );
            setError('');
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklashda xatolik');
        } finally {
            setLoading(false);
        }
    }, [orgId]);

    useEffect(() => {
        if (!getToken()) {
            router.replace('/login');
            return;
        }
        if (!orgId) {
            setLoading(false);
            setError('Tashkilot biriktirilmagan');
            return;
        }
        void load();
        const id = window.setInterval(() => void load(), REFRESH_MS);
        return () => window.clearInterval(id);
    }, [orgId, load, router]);

    useEffect(() => {
        setNow(new Date());
        const id = window.setInterval(() => setNow(new Date()), 1000);
        return () => window.clearInterval(id);
    }, []);

    useEffect(() => {
        const onFs = () => {
            setIsFullscreen(Boolean(document.fullscreenElement));
            window.setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
        };
        document.addEventListener('fullscreenchange', onFs);
        return () => document.removeEventListener('fullscreenchange', onFs);
    }, []);

    const enriched = useMemo(
        () => sessions.map((s) => ({ ...s, phase: phaseOf(s, now) })),
        [sessions, now],
    );
    const live = useMemo(() => enriched.filter((s) => s.phase === 'live').slice(0, MAX_LIVE), [enriched]);
    const upcoming = useMemo(() => enriched.filter((s) => s.phase === 'next'), [enriched]);
    const board = live.length ? live : upcoming.slice(0, MAX_LIVE);
    const vehicleCount = useMemo(
        () => new Set(enriched.map((s) => s.vehicle?.id).filter(Boolean)).size,
        [enriched],
    );
    const liveStudents = live.reduce((n, s) => n + s.students.length, 0);
    const doneCount = enriched.filter((s) => s.phase === 'done').length;

    async function toggleFullscreen() {
        const el = boardRef.current;
        if (!el) return;
        try {
            if (!document.fullscreenElement) await el.requestFullscreen();
            else await document.exitFullscreen();
        } catch {}
    }

    return (
        <div className="jadval-board" ref={boardRef}>
            <header className="jadval-board__top">
                <div className="jadval-board__brand">
                    <img src={APP_BRAND.logoSrc} alt="" className="jadval-board__logo" />
                    <div className="jadval-board__brand-text">
                        <div className="jadval-board__org">{user?.organizationName || APP_BRAND.name}</div>
                        <a className="jadval-board__subtitle jadval-board__site" href={APP_BRAND.websiteUrl} target="_blank" rel="noreferrer">
                            {APP_BRAND.domain}
                        </a>
                    </div>
                </div>

                <div className="jadval-board__center">
                    <div className="jadval-metrics" aria-label="Statistika">
                        <div className={`jadval-metric${live.length ? ' is-live' : ''}`}>
                            <strong>{live.length}</strong><span>Hozir</span>
                        </div>
                        <div className={`jadval-metric${liveStudents ? ' is-live' : ''}`}>
                            <strong>{liveStudents}</strong><span>O‘quvchi</span>
                        </div>
                        <div className={`jadval-metric${upcoming.length ? ' is-next' : ''}`}>
                            <strong>{upcoming.length}</strong><span>Keyingi</span>
                        </div>
                        <div className="jadval-metric">
                            <strong>{doneCount}</strong><span>Yakun</span>
                        </div>
                        <div className="jadval-metric">
                            <strong>{vehicleCount}</strong><span>Mashina</span>
                        </div>
                    </div>
                </div>

                <div className="jadval-board__actions">
                    <button
                        type="button"
                        className="jadval-fullscreen-btn"
                        onClick={() => void toggleFullscreen()}
                        title={isFullscreen ? 'To‘liq ekrandan chiqish (Esc)' : 'To‘liq ekran'}
                        aria-pressed={isFullscreen}
                    >
                        {isFullscreen ? (
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                                <path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        ) : (
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                                <path d="M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        )}
                    </button>
                    <div className="jadval-board__timeblock">
                        <div className="jadval-board__clock" aria-live="polite" suppressHydrationWarning>{clock(now)}</div>
                        <div className="jadval-board__date" suppressHydrationWarning>{longDate(now)}</div>
                    </div>
                </div>
            </header>

            {error && <div className="jadval-board__error">{error}</div>}

            {loading && !enriched.length ? (
                <div className="jadval-board__empty">Yuklanmoqda...</div>
            ) : !enriched.length ? (
                <div className="jadval-board__empty">Bugun amaliy mashg&apos;ulot rejalashtirilmagan</div>
            ) : (
                <section className="jadval-fleet" aria-label="Jonli mashinalar">
                    <div className="jadval-fleet__bar">
                        <strong>
                            {live.length
                                ? `Hozir yo‘lda · ${live.length} / ${MAX_LIVE} mashina`
                                : upcoming.length
                                    ? `Keyingi chiqishlar · ${Math.min(upcoming.length, MAX_LIVE)}`
                                    : 'Hozircha faol mashina yo‘q'}
                        </strong>
                    </div>
                    {!board.length ? (
                        <div className="jadval-board__empty">Faol yoki keyingi dars yo‘q</div>
                    ) : (
                        <div
                            className="jadval-fleet__grid"
                            style={{ ['--jadval-fleet-cols' as string]: Math.min(5, Math.max(3, board.length)) }}
                        >
                            {board.map((session, i) => (
                                <LiveCarCard key={session.id} session={session} index={i} />
                            ))}
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}
