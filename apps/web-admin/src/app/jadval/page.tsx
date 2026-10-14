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
    departureCleared?: boolean;
    departureClearedAt?: string | null;
    instructor: { id: string; firstName: string; lastName: string };
    createdBy?: { id: string; firstName: string; lastName: string; role?: string } | null;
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

function personName(p?: { firstName?: string; lastName?: string } | null) {
    if (!p) return '';
    return `${p.lastName ?? ''} ${p.firstName ?? ''}`.trim();
}

type Phase = 'live' | 'next' | 'done' | 'cancelled';

/** TV poll — 1 vCPU serverni bo‘g‘maslik uchun 30s */
const REFRESH_MS = 30000;
const PAGE_SIZE = 12;
const FLEET_COLS = 4;
const FLEET_ROWS = 3;
const SIDE_PAGE_SIZE = 5;
const PAGE_MS = 8000;
/** TV/kiosk dizayn canvas — ekranni to‘liq to‘ldirish uchun X/Y alohida scale */
const DESIGN_W = 1920;
const DESIGN_H = 1080;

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
function startOfDay(d: Date) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
}
function endOfDay(d: Date) {
    const x = new Date(d);
    x.setHours(23, 59, 59, 999);
    return x;
}
function addDays(d: Date, n: number) {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
}
function sameLocalDay(iso: string, day: Date) {
    const a = new Date(iso);
    return (
        a.getFullYear() === day.getFullYear() &&
        a.getMonth() === day.getMonth() &&
        a.getDate() === day.getDate()
    );
}
function shortDate(d: Date) {
    return d.toLocaleDateString('uz-UZ', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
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
                        <span className="jadval-students__name">{st.lastName} {st.firstName}</span>
                        {st.group?.name ? <span className="jadval-students__group">{st.group.name}</span> : null}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function SideRow({ session }: { session: PracticalSession }) {
    const v = plateOf(session.vehicle);
    const names = session.students
        .map((st) => `${st.lastName ?? ''} ${st.firstName ?? ''}`.trim())
        .filter(Boolean);
    return (
        <article className="jadval-yrow">
            <div className="jadval-yrow__time">
                <strong>{time(session.startAt)}</strong>
                <span>{time(session.endAt)}</span>
            </div>
            <div className="jadval-yrow__body">
                <div className="jadval-yrow__top">
                    <div className="jadval-yrow__plate">{v.plate}</div>
                    <span className="jadval-yrow__occ">{session.occupancy}/{session.capacity}</span>
                </div>
                <div className="jadval-yrow__who">
                    {personName(session.instructor)}
                    {v.model ? <em>{v.model}</em> : null}
                </div>
                {personName(session.createdBy) ? (
                    <div className="jadval-yrow__added">Qo‘shgan: {personName(session.createdBy)}</div>
                ) : null}
                {names.length ? (
                    <div className="jadval-yrow__students">
                        {names.map((name, i) => (
                            <span key={`${name}-${i}`}>{i + 1}. {name}</span>
                        ))}
                    </div>
                ) : (
                    <div className="jadval-yrow__students jadval-yrow__students--empty">O‘quvchi yo‘q</div>
                )}
            </div>
        </article>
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
                <span className="jadval-car__v">{personName(session.instructor)}</span>
            </div>

            {personName(session.createdBy) ? (
                <div className="jadval-car__row">
                    <span className="jadval-car__k">Qo‘shgan</span>
                    <span className="jadval-car__v">{personName(session.createdBy)}</span>
                </div>
            ) : null}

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
    const [page, setPage] = useState(0);
    const [sidePage, setSidePage] = useState(0);
    const [scale, setScale] = useState({ x: 1, y: 1 });
    const stageRef = useRef<HTMLDivElement>(null);
    const boardRef = useRef<HTMLDivElement>(null);

    const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;

    const load = useCallback(async () => {
        if (!orgId) return;
        const today = startOfDay(new Date());
        const from = startOfDay(today);
        const to = endOfDay(addDays(today, 1));
        try {
            const data = await api<PracticalSession[]>(
                `/organizations/${orgId}/bookings/practical?${new URLSearchParams({
                    from: from.toISOString(),
                    to: to.toISOString(),
                })}`,
                { cache: 'no-store', headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } },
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

    // Yangi kalendar kuniga o‘tganda ro‘yxatni darhol tozalab qayta yuklash
    useEffect(() => {
        setSessions([]);
        setPage(0);
        setSidePage(0);
        void load();
    }, [dayKey, load]);

    useEffect(() => {
        if (!getToken()) {
            router.replace('/login?next=/jadval');
            return;
        }
        if (!orgId) {
            setLoading(false);
            setError('Tashkilot biriktirilmagan');
            return;
        }

        let cancelled = false;
        let timer: number | undefined;
        let runId = 0;

        const tick = async () => {
            const id = ++runId;
            await load();
            if (cancelled || id !== runId) return;
            timer = window.setTimeout(() => {
                void tick();
            }, REFRESH_MS);
        };

        void tick();

        const wake = () => {
            if (document.visibilityState === 'hidden') return;
            runId += 1;
            if (timer !== undefined) window.clearTimeout(timer);
            void tick();
        };
        document.addEventListener('visibilitychange', wake);
        window.addEventListener('focus', wake);
        window.addEventListener('online', wake);

        return () => {
            cancelled = true;
            runId += 1;
            if (timer !== undefined) window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', wake);
            window.removeEventListener('focus', wake);
            window.removeEventListener('online', wake);
        };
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

    useEffect(() => {
        const stage = stageRef.current;
        if (!stage || document.fullscreenElement) return;
        const tryFs = () => {
            void stage.requestFullscreen?.().catch(() => {
                /* kiosk/user-gesture cheklovi — Firefox --kiosk da allaqachon to‘liq */
            });
        };
        tryFs();
        const onFirst = () => {
            tryFs();
            window.removeEventListener('pointerdown', onFirst);
            window.removeEventListener('keydown', onFirst);
        };
        window.addEventListener('pointerdown', onFirst, { once: true });
        window.addEventListener('keydown', onFirst, { once: true });
        return () => {
            window.removeEventListener('pointerdown', onFirst);
            window.removeEventListener('keydown', onFirst);
        };
    }, []);

    useEffect(() => {
        const fit = () => {
            const stage = stageRef.current;
            const w = stage?.clientWidth || window.innerWidth;
            const h = stage?.clientHeight || window.innerHeight;
            const x = w / DESIGN_W;
            const y = h / DESIGN_H;
            setScale({
                x: Number.isFinite(x) && x > 0 ? x : 1,
                y: Number.isFinite(y) && y > 0 ? y : 1,
            });
        };
        fit();
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
        if (stageRef.current && ro) ro.observe(stageRef.current);
        window.addEventListener('resize', fit);
        window.addEventListener('orientationchange', fit);
        return () => {
            ro?.disconnect();
            window.removeEventListener('resize', fit);
            window.removeEventListener('orientationchange', fit);
        };
    }, []);

    const todayStart = startOfDay(now);
    const tomorrowStart = startOfDay(addDays(todayStart, 1));

    const enriched = useMemo(
        () => sessions.map((s) => ({ ...s, phase: phaseOf(s, now) })),
        [sessions, now],
    );
    const todaySessions = useMemo(
        () => enriched.filter((s) => sameLocalDay(s.startAt, todayStart)),
        [enriched, todayStart.getTime()],
    );
    const tomorrowSessions = useMemo(
        () =>
            enriched
                .filter((s) => sameLocalDay(s.startAt, tomorrowStart))
                .sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt)),
        [enriched, tomorrowStart.getTime()],
    );
    const live = useMemo(() => todaySessions.filter((s) => s.phase === 'live'), [todaySessions]);
    const upcoming = useMemo(() => todaySessions.filter((s) => s.phase === 'next'), [todaySessions]);
    const done = useMemo(() => todaySessions.filter((s) => s.phase === 'done'), [todaySessions]);
    /** Tugash vaqtidan keyin (masalan 12:00) yashirinadi; yo‘lga chiqqanlar ko‘rinib turadi */
    const ordered = useMemo(
        () => [...live, ...upcoming],
        [live, upcoming],
    );
    const pageCount = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
    const safePage = page % pageCount;
    const board = ordered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
    const orderKey = ordered.map((s) => s.id).join('|');
    useEffect(() => {
        setPage(0);
    }, [orderKey]);
    useEffect(() => {
        if (pageCount <= 1) return;
        const id = window.setInterval(() => {
            setPage((p) => (p + 1) % pageCount);
        }, PAGE_MS);
        return () => window.clearInterval(id);
    }, [pageCount, orderKey]);
    const tomorrowKey = tomorrowSessions.map((s) => s.id).join('|');
    const sideCount = Math.max(1, Math.ceil(tomorrowSessions.length / SIDE_PAGE_SIZE));
    const safeSide = sidePage % sideCount;
    const sideBoard = tomorrowSessions.slice(safeSide * SIDE_PAGE_SIZE, safeSide * SIDE_PAGE_SIZE + SIDE_PAGE_SIZE);
    const tomorrowSpan = useMemo(() => {
        if (!tomorrowSessions.length) return '';
        const start = tomorrowSessions[0].startAt;
        const end = tomorrowSessions.reduce((latest, s) =>
            +new Date(s.endAt) > +new Date(latest) ? s.endAt : latest, tomorrowSessions[0].endAt);
        return `${time(start)}–${time(end)}`;
    }, [tomorrowKey]);
    useEffect(() => {
        setSidePage(0);
    }, [tomorrowKey]);
    useEffect(() => {
        if (sideCount <= 1) return;
        const id = window.setInterval(() => {
            setSidePage((p) => (p + 1) % sideCount);
        }, PAGE_MS);
        return () => window.clearInterval(id);
    }, [sideCount, tomorrowKey]);
    const vehicleCount = useMemo(
        () => new Set(todaySessions.map((s) => s.vehicle?.id).filter(Boolean)).size,
        [todaySessions],
    );
    const liveStudents = live.reduce((n, s) => n + s.students.length, 0);
    const doneCount = done.length;
    const tomorrowStudents = tomorrowSessions.reduce((n, s) => n + s.students.length, 0);

    async function toggleFullscreen() {
        const el = stageRef.current;
        if (!el) return;
        try {
            if (!document.fullscreenElement) await el.requestFullscreen();
            else await document.exitFullscreen();
        } catch {}
    }

    return (
        <div className="jadval-stage" ref={stageRef}>
            <div
                className="jadval-board"
                ref={boardRef}
                style={{
                    width: DESIGN_W,
                    height: DESIGN_H,
                    transform: `scale(${scale.x}, ${scale.y})`,
                }}
            >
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
                ) : (
                    <div className="jadval-body">
                        <aside className="jadval-yesterday" aria-label="Ertangi jadval">
                            <div className="jadval-yesterday__head">
                                <div>
                                    <strong>Ertaga</strong>
                                    <span suppressHydrationWarning>
                                        {shortDate(tomorrowStart)}
                                        {tomorrowSpan ? ` · ${tomorrowSpan}` : ''}
                                    </span>
                                </div>
                                <em>
                                    {tomorrowSessions.length
                                        ? `${tomorrowSessions.length} dars · ${tomorrowStudents}`
                                        : 'Bo‘sh'}
                                </em>
                            </div>
                            {!tomorrowSessions.length ? (
                                <div className="jadval-yesterday__empty">Ertaga mashg‘ulot yo‘q</div>
                            ) : (
                                <>
                                    <div className="jadval-yesterday__list">
                                        {sideBoard.map((session) => (
                                            <SideRow key={session.id} session={session} />
                                        ))}
                                    </div>
                                    {sideCount > 1 && (
                                        <div className="jadval-yesterday__pages">
                                            {safeSide * SIDE_PAGE_SIZE + 1}–{Math.min(tomorrowSessions.length, safeSide * SIDE_PAGE_SIZE + sideBoard.length)} / {tomorrowSessions.length}
                                        </div>
                                    )}
                                </>
                            )}
                        </aside>

                        <section className="jadval-fleet" aria-label="Bugungi mashinalar">
                            <div className="jadval-fleet__bar">
                                <strong>
                                    {!todaySessions.length
                                        ? 'Bugun mashg‘ulot rejalashtirilmagan'
                                        : live.length
                                            ? `Bugun · ${live.length} hozir · ${upcoming.length} keyingi · ${doneCount} yakun`
                                            : upcoming.length
                                                ? `Bugun · ${upcoming.length} keyingi · ${doneCount} yakun`
                                                : `Bugun · ${doneCount} yakunlangan`}
                                </strong>
                                {pageCount > 1 && (
                                    <span className="jadval-fleet__pages">
                                        {safePage * PAGE_SIZE + 1}–{Math.min(ordered.length, safePage * PAGE_SIZE + board.length)} / {ordered.length}
                                    </span>
                                )}
                            </div>
                            {!todaySessions.length && !loading ? (
                                <div className="jadval-board__empty">Bugun amaliy mashg&apos;ulot rejalashtirilmagan</div>
                            ) : !board.length ? (
                                <div className="jadval-board__empty">Faol yoki keyingi dars yo‘q</div>
                            ) : (
                                <div
                                    className={`jadval-fleet__grid${board.length <= 2 ? ` jadval-fleet__grid--n${board.length}` : ''}${board.length > FLEET_COLS ? ' jadval-fleet__grid--dense' : ''}${board.length > FLEET_COLS * 2 ? ' jadval-fleet__grid--rows3' : ''}`}
                                    style={{
                                        ['--jadval-fleet-cols' as string]: Math.min(FLEET_COLS, board.length),
                                        ['--jadval-fleet-rows' as string]: board.length > FLEET_COLS * 2 ? FLEET_ROWS : 2,
                                    }}
                                >
                                    {board.map((session, i) => (
                                        <LiveCarCard key={session.id} session={session} index={i} />
                                    ))}
                                </div>
                            )}
                        </section>
                    </div>
                )}
            </div>
        </div>
    );
}
