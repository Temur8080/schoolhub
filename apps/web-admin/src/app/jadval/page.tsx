'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken, getUser } from '@/lib/api';
import { APP_BRAND } from '@/lib/brand';
import { formatLongDate } from '@/lib/format';
import { THEME_BOOT_SCRIPT } from '@/lib/theme-boot';
import './jadval.css';

interface Period { number: number; startTime: string; endTime: string }
interface Entry {
    id: string;
    periodNumber: number;
    subject: { id: string; name: string; shortName?: string | null; color?: string | null };
    teacher?: { firstName: string; lastName: string } | null;
    room?: { name: string } | null;
    group: { id: string; name: string; gradeLevel?: number | null; letter?: string | null };
}
interface TodayResponse {
    date: string;
    dayOfWeek: number;
    dayName: string;
    now: string;
    currentPeriod: number | null;
    nextPeriod: number | null;
    periods: Period[];
    entries: Entry[];
}

/** TV poll — serverni bo‘g‘maslik uchun 30 s. */
const REFRESH_MS = 30_000;
/** Bir ekranda nechta sinf; ko‘p bo‘lsa sahifalar avtomatik almashadi. */
const ROWS_PER_PAGE = 10;
const PAGE_MS = 10_000;
const DESIGN_W = 1920;
const DESIGN_H = 1080;

function pad(n: number) {
    return String(n).padStart(2, '0');
}

function teacherShort(t?: { firstName: string; lastName: string } | null) {
    if (!t) return '';
    return `${t.lastName} ${t.firstName ? `${t.firstName[0]}.` : ''}`.trim();
}

function minutes(hhmm: string) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
}

export default function JadvalBoardPage() {
    const router = useRouter();
    const user = getUser();
    const orgId = user?.organizationId;
    const [now, setNow] = useState(() => new Date());
    const [data, setData] = useState<TodayResponse | null>(null);
    const [error, setError] = useState('');
    const [page, setPage] = useState(0);
    const [scale, setScale] = useState(1);
    const stageRef = useRef<HTMLDivElement>(null);

    const load = useCallback(async () => {
        if (!orgId) return;
        try {
            const res = await api<TodayResponse>(`/organizations/${orgId}/timetable/today`, {
                cache: 'no-store',
                headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
            });
            setData(res);
            setError('');
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklashda xatolik');
        }
    }, [orgId]);

    useEffect(() => {
        if (!getToken()) {
            router.replace('/login?next=/jadval');
            return;
        }
        if (!orgId) {
            setError('Tashkilot biriktirilmagan');
            return;
        }
        let cancelled = false;
        let timer: number | undefined;
        const tick = async () => {
            await load();
            if (!cancelled) timer = window.setTimeout(() => void tick(), REFRESH_MS);
        };
        void tick();
        const wake = () => {
            if (document.visibilityState === 'hidden') return;
            if (timer !== undefined) window.clearTimeout(timer);
            void tick();
        };
        document.addEventListener('visibilitychange', wake);
        window.addEventListener('online', wake);
        return () => {
            cancelled = true;
            if (timer !== undefined) window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', wake);
            window.removeEventListener('online', wake);
        };
    }, [orgId, load, router]);

    /** Admin panelda tema o‘zgarsa, ochiq turgan monitor ham darhol yangilanadi. */
    useEffect(() => {
        const sync = () => new Function(THEME_BOOT_SCRIPT)();
        window.addEventListener('storage', sync);
        return () => window.removeEventListener('storage', sync);
    }, []);

    useEffect(() => {
        const id = window.setInterval(() => setNow(new Date()), 1000);
        return () => window.clearInterval(id);
    }, []);

    useEffect(() => {
        // Bir xil masshtab — matn cho‘zilmasin; ortiqcha joy fon bilan to‘ladi.
        const fit = () => setScale(Math.min(window.innerWidth / DESIGN_W, window.innerHeight / DESIGN_H));
        fit();
        window.addEventListener('resize', fit);
        return () => window.removeEventListener('resize', fit);
    }, []);

    /** Sinflar (darsi bor) — daraja va harf bo‘yicha. */
    const classes = useMemo(() => {
        const map = new Map<string, { id: string; name: string; grade: number; letter: string; byPeriod: Map<number, Entry> }>();
        for (const e of data?.entries ?? []) {
            let row = map.get(e.group.id);
            if (!row) {
                row = { id: e.group.id, name: e.group.name, grade: e.group.gradeLevel ?? 99, letter: e.group.letter ?? '', byPeriod: new Map() };
                map.set(e.group.id, row);
            }
            row.byPeriod.set(e.periodNumber, e);
        }
        return [...map.values()].sort((a, b) => a.grade - b.grade || a.letter.localeCompare(b.letter) || a.name.localeCompare(b.name));
    }, [data]);

    const pages = Math.max(1, Math.ceil(classes.length / ROWS_PER_PAGE));
    useEffect(() => {
        setPage(0);
        if (pages <= 1) return;
        const id = window.setInterval(() => setPage((p) => (p + 1) % pages), PAGE_MS);
        return () => window.clearInterval(id);
    }, [pages]);

    const periods = data?.periods ?? [];
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const nowSec = nowMin * 60 + now.getSeconds();
    const current = periods.find((p) => minutes(p.startTime) <= nowMin && nowMin < minutes(p.endTime)) ?? null;
    const next = periods.find((p) => minutes(p.startTime) > nowMin) ?? null;
    const prevEnd = next ? periods.filter((p) => minutes(p.endTime) <= minutes(next.startTime)).at(-1)?.endTime : undefined;
    const left = (hhmm: string) => {
        const m = Math.max(0, Math.ceil((minutes(hhmm) * 60 - nowSec) / 60));
        return m >= 60 ? <><b>{Math.floor(m / 60)}</b> soat <b>{m % 60}</b> daq</> : <><b>{m}</b> daq</>;
    };
    const progress = current
        ? (nowSec - minutes(current.startTime) * 60) / ((minutes(current.endTime) - minutes(current.startTime)) * 60)
        : next && prevEnd
            ? (nowSec - minutes(prevEnd) * 60) / ((minutes(next.startTime) - minutes(prevEnd)) * 60)
            : 0;
    const state: 'lesson' | 'break' | 'before' | 'done' | 'none' = current ? 'lesson' : !periods.length ? 'none' : next ? (prevEnd ? 'break' : 'before') : 'done';
    const visible = classes.slice(page * ROWS_PER_PAGE, (page + 1) * ROWS_PER_PAGE);
    const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

    function toggleFullscreen() {
        const el = stageRef.current;
        if (!el) return;
        if (document.fullscreenElement) void document.exitFullscreen();
        else void el.requestFullscreen?.();
    }

    return (
        <div ref={stageRef} className="jb" onDoubleClick={toggleFullscreen}>
            <div className="jb__stage" style={{ width: DESIGN_W, height: DESIGN_H, transform: `translate(-50%, -50%) scale(${scale})` }}>
                <header className="jb__head">
                    <div className="jb__brand">
                        <span className="jb__logo" aria-hidden>
                            <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
                        </span>
                        <div>
                            <div className="jb__eyebrow">{APP_BRAND.name} · Dars jadvali</div>
                            <div className="jb__date">{formatLongDate(now)}</div>
                        </div>
                    </div>

                    {state !== 'none' && (
                        <div className={`jb__status is-${state}`}>
                            <span className="jb__status-dot" />
                            <div className="jb__status-body">
                                <div className="jb__status-title">
                                    {state === 'lesson' && <>{current!.number}-dars davom etmoqda</>}
                                    {state === 'break' && <>Tanaffus · keyingi {next!.number}-dars</>}
                                    {state === 'before' && <>Darslar {next!.startTime} da boshlanadi</>}
                                    {state === 'done' && <>Bugungi darslar tugadi</>}
                                </div>
                                {(state === 'lesson' || state === 'break') && (
                                    <div className="jb__bar"><span style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }} /></div>
                                )}
                            </div>
                            {state === 'lesson' && <div className="jb__status-left">{left(current!.endTime)} qoldi</div>}
                            {(state === 'break' || state === 'before') && <div className="jb__status-left">{left(next!.startTime)} qoldi</div>}
                        </div>
                    )}

                    <div className="jb__clock">
                        {hhmm}<span>{pad(now.getSeconds())}</span>
                    </div>
                </header>

                {error && <div className="jb__error">{error}</div>}

                {!error && data && classes.length === 0 && (
                    <div className="jb__empty">
                        <div className="jb__empty-icon" aria-hidden>☀</div>
                        {data.dayOfWeek === 0 ? 'Bugun dam olish kuni' : 'Bugun jadvalda dars yo‘q'}
                    </div>
                )}

                {classes.length > 0 && (
                    <div className="jb__grid" style={{ gridTemplateColumns: `150px repeat(${periods.length}, minmax(0, 1fr))`, gridTemplateRows: `92px repeat(${visible.length}, minmax(0, 132px))` }}>
                        <div className="jb__corner">Sinf</div>
                        {periods.map((p) => {
                            const isNow = current?.number === p.number;
                            const past = !isNow && minutes(p.endTime) <= nowMin;
                            return (
                                <div key={p.number} className={`jb__period${isNow ? ' is-now' : ''}${past ? ' is-past' : ''}`}>
                                    <span className="jb__period-num">{p.number}</span>
                                    <div>
                                        <div className="jb__period-label">{isNow ? 'Hozir' : `${p.number}-dars`}</div>
                                        <div className="jb__period-time">{p.startTime} – {p.endTime}</div>
                                    </div>
                                    {isNow && <span className="jb__period-bar" style={{ width: `${Math.min(100, progress * 100)}%` }} />}
                                </div>
                            );
                        })}
                        {visible.map((c) => (
                            <div key={c.id} style={{ display: 'contents' }}>
                                <div className="jb__class">{c.name}</div>
                                {periods.map((p) => {
                                    const e = c.byPeriod.get(p.number);
                                    const isNow = current?.number === p.number;
                                    const past = !isNow && minutes(p.endTime) <= nowMin;
                                    if (!e) return <div key={p.number} className={`jb__cell is-empty${isNow ? ' is-now' : ''}${past ? ' is-past' : ''}`} />;
                                    return (
                                        <div key={p.number} className={`jb__cell${isNow ? ' is-now' : ''}${past ? ' is-past' : ''}`} style={{ '--c': e.subject.color || '#64748b' } as React.CSSProperties}>
                                            <div className="jb__subject">{e.subject.name}</div>
                                            {e.teacher && <div className="jb__meta">{teacherShort(e.teacher)}</div>}
                                            {e.room && <div className="jb__room">{e.room.name}</div>}
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                )}

                <footer className="jb__foot">
                    <div className="jb__chips">
                        <span className="jb__chip"><b>{classes.length}</b> ta sinf</span>
                        <span className="jb__chip"><b>{data?.entries.length ?? 0}</b> ta dars</span>
                        {periods.length > 0 && <span className="jb__chip">{periods[0].startTime} – {periods[periods.length - 1].endTime}</span>}
                    </div>
                    {pages > 1 && (
                        <div className="jb__dots">
                            {Array.from({ length: pages }, (_, i) => <span key={i} className={i === page ? 'is-active' : undefined} />)}
                        </div>
                    )}
                    <span className="jb__hint">To‘liq ekran: ikki marta bosing</span>
                </footer>
            </div>
        </div>
    );
}
