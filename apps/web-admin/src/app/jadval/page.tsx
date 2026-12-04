'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken, getUser } from '@/lib/api';
import { APP_BRAND } from '@/lib/brand';
import { formatLongDate } from '@/lib/format';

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
    const [scale, setScale] = useState({ x: 1, y: 1 });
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

    useEffect(() => {
        const id = window.setInterval(() => setNow(new Date()), 1000);
        return () => window.clearInterval(id);
    }, []);

    useEffect(() => {
        const fit = () => setScale({ x: window.innerWidth / DESIGN_W, y: window.innerHeight / DESIGN_H });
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
    const current = periods.find((p) => minutes(p.startTime) <= nowMin && nowMin < minutes(p.endTime)) ?? null;
    const next = periods.find((p) => minutes(p.startTime) > nowMin) ?? null;
    const status = current
        ? `Hozir ${current.number}-dars · ${current.startTime}–${current.endTime}`
        : next
            ? `Tanaffus · keyingi ${next.number}-dars ${next.startTime} da`
            : periods.length ? 'Bugungi darslar tugadi' : '';
    const visible = classes.slice(page * ROWS_PER_PAGE, (page + 1) * ROWS_PER_PAGE);
    const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

    function toggleFullscreen() {
        const el = stageRef.current;
        if (!el) return;
        if (document.fullscreenElement) void document.exitFullscreen();
        else void el.requestFullscreen?.();
    }

    return (
        <div ref={stageRef} onDoubleClick={toggleFullscreen} style={{ position: 'fixed', inset: 0, background: '#0c1a24', overflow: 'hidden', color: '#e2e8f0' }}>
            <div style={{ width: DESIGN_W, height: DESIGN_H, transform: `scale(${scale.x}, ${scale.y})`, transformOrigin: '0 0', padding: '36px 48px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 24, fontFamily: 'inherit' }}>
                <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                        <div style={{ fontSize: 22, color: '#94a3b8', letterSpacing: 1 }}>{APP_BRAND.name} · Dars jadvali</div>
                        <div style={{ fontSize: 40, fontWeight: 800 }}>{formatLongDate(now)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 72, fontWeight: 800, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>{clock}</div>
                        <div style={{ fontSize: 26, color: current ? '#34d399' : '#fbbf24', marginTop: 8 }}>{status}</div>
                    </div>
                </header>

                {error && <div style={{ fontSize: 28, color: '#fca5a5' }}>{error}</div>}

                {!error && data && classes.length === 0 && (
                    <div style={{ flex: 1, display: 'grid', placeItems: 'center', fontSize: 44, color: '#94a3b8' }}>
                        {data.dayOfWeek === 0 ? 'Bugun dam olish kuni' : 'Bugun jadvalda dars yo‘q'}
                    </div>
                )}

                {classes.length > 0 && (
                    <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: `160px repeat(${periods.length}, 1fr)`, gridAutoRows: `minmax(0, 1fr)`, gap: 10, gridTemplateRows: `64px repeat(${ROWS_PER_PAGE}, minmax(0, 1fr))` }}>
                        <div />
                        {periods.map((p) => {
                            const isNow = current?.number === p.number;
                            return (
                                <div key={p.number} style={{ borderRadius: 12, padding: '8px 14px', background: isNow ? '#059669' : '#13293a', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                                    <div style={{ fontSize: 24, fontWeight: 800 }}>{p.number}-dars</div>
                                    <div style={{ fontSize: 18, color: isNow ? '#d1fae5' : '#94a3b8' }}>{p.startTime}–{p.endTime}</div>
                                </div>
                            );
                        })}
                        {visible.map((c) => (
                            <div key={c.id} style={{ display: 'contents' }}>
                                <div style={{ borderRadius: 12, background: '#13293a', display: 'grid', placeItems: 'center', fontSize: 40, fontWeight: 800 }}>{c.name}</div>
                                {periods.map((p) => {
                                    const e = c.byPeriod.get(p.number);
                                    const isNow = current?.number === p.number;
                                    const past = !isNow && minutes(p.endTime) <= nowMin;
                                    return (
                                        <div key={p.number} style={{
                                            borderRadius: 12,
                                            padding: '8px 14px',
                                            background: e ? `${e.subject.color || '#64748b'}33` : 'transparent',
                                            borderLeft: e ? `6px solid ${e.subject.color || '#64748b'}` : '1px dashed #1e3a4f',
                                            outline: isNow && e ? '3px solid #34d399' : undefined,
                                            opacity: past ? 0.45 : 1,
                                            overflow: 'hidden',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            justifyContent: 'center',
                                        }}>
                                            {e && (
                                                <>
                                                    <div style={{ fontSize: 26, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.subject.name}</div>
                                                    <div style={{ fontSize: 18, color: '#cbd5e1', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                        {teacherShort(e.teacher)}{e.room ? `${e.teacher ? ' · ' : ''}${e.room.name}` : ''}
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                )}

                <footer style={{ display: 'flex', justifyContent: 'space-between', fontSize: 18, color: '#64748b' }}>
                    <span>{classes.length} ta sinf · {data?.entries.length ?? 0} ta dars</span>
                    {pages > 1 && <span>{page + 1} / {pages}</span>}
                    <span>To‘liq ekran: ikki marta bosing</span>
                </footer>
            </div>
        </div>
    );
}
