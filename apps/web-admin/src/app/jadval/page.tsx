'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { api, getToken, getUser } from '@/lib/api';
import { APP_BRAND } from '@/lib/brand';
const GpsFleetMap = dynamic(() => import('@/components/GpsFleetMap'), {
    ssr: false,
    loading: () => <div className="jadval-board__empty">Xarita yuklanmoqda...</div>,
});
interface PracticalSession {
    id: string;
    startAt: string;
    endAt: string;
    status: string;
    occupancy: number;
    capacity: number;
    instructor: {
        id: string;
        firstName: string;
        lastName: string;
    };
    route?: {
        id: string;
        name: string;
    } | null;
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
        phone: string;
        group?: {
            id: string;
            name: string;
        } | null;
    }>;
    tracking?: {
        reached: boolean;
        insideNow: boolean;
        enteredAt: string | null;
        exitedAt: string | null;
        dwellMinutes: number;
        totalKm: number;
        inAreaKm: number;
        areaName: string | null;
    };
}
type Phase = 'live' | 'next' | 'done' | 'cancelled';
const DAY_START_HOUR = 7;
const DAY_END_HOUR = 21;
const REFRESH_MS = 30000;
const CLOCK_MS = 1000;
const TIMELINE_PAD_HOURS = 2;
function startOfLocalDay(d = new Date()) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
}
function endOfLocalDay(d = new Date()) {
    const x = new Date(d);
    x.setHours(23, 59, 59, 999);
    return x;
}
function pad2(n: number) {
    return String(n).padStart(2, '0');
}
function formatClock(d: Date) {
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}
function formatTime(iso: string) {
    const d = new Date(iso);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function formatLongDate(d: Date) {
    return d.toLocaleDateString('uz-UZ', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
}
function phaseOf(session: PracticalSession, now: Date): Phase {
    if (session.status === 'CANCELLED')
        return 'cancelled';
    const start = new Date(session.startAt).getTime();
    const end = new Date(session.endAt).getTime();
    const t = now.getTime();
    if (session.status === 'COMPLETED' || t >= end)
        return 'done';
    if (t >= start && t < end)
        return 'live';
    return 'next';
}
function phaseLabel(phase: Phase) {
    switch (phase) {
        case 'live':
            return 'Hozir';
        case 'next':
            return 'Keyingi';
        case 'done':
            return 'Yakunlangan';
        case 'cancelled':
            return 'Bekor';
    }
}
function minutesOfDay(iso: string) {
    const d = new Date(iso);
    return d.getHours() * 60 + d.getMinutes();
}
function hourMarksInWindow(startMin: number, endMin: number) {
    const marks: number[] = [];
    const first = Math.ceil(startMin / 60);
    const last = Math.floor(endMin / 60);
    for (let h = first; h <= last; h += 1)
        marks.push(h);
    return marks;
}
function timelineWindowFor(sessions: Array<{
    startAt: string;
    endAt: string;
}>) {
    if (!sessions.length) {
        return {
            startMin: DAY_START_HOUR * 60,
            endMin: DAY_END_HOUR * 60,
        };
    }
    let earliest = Infinity;
    let latest = -Infinity;
    for (const s of sessions) {
        earliest = Math.min(earliest, minutesOfDay(s.startAt));
        latest = Math.max(latest, minutesOfDay(s.endAt));
    }
    const pad = TIMELINE_PAD_HOURS * 60;
    let startMin = Math.max(0, earliest - pad);
    let endMin = Math.min(24 * 60, latest + pad);
    const minSpan = Math.max(4 * 60, latest - earliest + pad * 2);
    if (endMin - startMin < minSpan) {
        const mid = (earliest + latest) / 2;
        startMin = Math.max(0, Math.floor(mid - minSpan / 2));
        endMin = Math.min(24 * 60, startMin + minSpan);
        startMin = Math.max(0, endMin - minSpan);
    }
    startMin = Math.floor(startMin / 60) * 60;
    endMin = Math.ceil(endMin / 60) * 60;
    if (endMin <= startMin)
        endMin = startMin + 60;
    return { startMin, endMin };
}
function buildVehicleColumns<T extends {
    id: string;
    startAt: string;
    endAt: string;
    vehicle?: {
        id: string;
        plateNumber: string;
    } | null;
    instructor: {
        firstName: string;
        lastName: string;
    };
}>(sessions: T[]) {
    type Col = {
        key: string;
        label: string;
        sub?: string;
    };
    const map = new Map<string, Col>();
    for (const s of sessions) {
        const key = s.vehicle?.id ?? `none:${s.instructor.firstName}:${s.instructor.lastName}`;
        if (map.has(key))
            continue;
        map.set(key, {
            key,
            label: s.vehicle?.plateNumber ?? 'Mashinasiz',
            sub: s.vehicle
                ? undefined
                : `${s.instructor.firstName} ${s.instructor.lastName}`.trim(),
        });
    }
    const columns = [...map.values()].sort((a, b) => a.label.localeCompare(b.label, 'uz'));
    const indexByKey = new Map(columns.map((c, i) => [c.key, i]));
    const items = sessions.map((s) => {
        const key = s.vehicle?.id ?? `none:${s.instructor.firstName}:${s.instructor.lastName}`;
        return {
            ...s,
            columnIndex: indexByKey.get(key) ?? 0,
        };
    });
    return { columns, items };
}
export default function JadvalBoardPage() {
    const router = useRouter();
    const user = getUser();
    const orgId = user?.organizationId;
    const [now, setNow] = useState(() => new Date());
    const [sessions, setSessions] = useState<PracticalSession[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
    const [boardView, setBoardView] = useState<'timeline' | 'map'>('timeline');
    const [isFullscreen, setIsFullscreen] = useState(false);
    const boardRef = useRef<HTMLDivElement>(null);
    const load = useCallback(async () => {
        if (!orgId)
            return;
        const from = startOfLocalDay().toISOString();
        const to = endOfLocalDay().toISOString();
        const params = new URLSearchParams({ from, to });
        try {
            const data = await api<PracticalSession[]>(`/organizations/${orgId}/bookings/practical?${params.toString()}`);
            const visible = data
                .filter((s) => s.status !== 'CANCELLED')
                .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
            setSessions(visible);
            setError('');
            setUpdatedAt(new Date());
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklashda xatolik');
        }
        finally {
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
        const refreshId = window.setInterval(() => void load(), REFRESH_MS);
        return () => window.clearInterval(refreshId);
    }, [orgId, load, router]);
    useEffect(() => {
        setNow(new Date());
        const id = window.setInterval(() => setNow(new Date()), CLOCK_MS);
        return () => window.clearInterval(id);
    }, []);
    const enriched = useMemo(() => sessions.map((s) => ({
        ...s,
        phase: phaseOf(s, now),
    })), [sessions, now]);
    const { columns, items: columnItems } = useMemo(() => buildVehicleColumns(enriched), [enriched]);
    const columnCount = Math.max(1, columns.length);
    const dense = columnCount >= 5;
    const live = enriched.filter((s) => s.phase === 'live');
    const upcoming = enriched.filter((s) => s.phase === 'next');
    const nextUp = upcoming[0] ?? null;
    const mapVehicleIds = useMemo(() => {
        const liveIds = live
            .map((s) => s.vehicle?.id)
            .filter((id): id is string => Boolean(id));
        if (liveIds.length > 0)
            return [...new Set(liveIds)];
        return [
            ...new Set(enriched
                .map((s) => s.vehicle?.id)
                .filter((id): id is string => Boolean(id))),
        ];
    }, [live, enriched]);
    const { startMin: winStart, endMin: winEnd } = useMemo(() => timelineWindowFor(enriched), [enriched]);
    const totalMinutes = Math.max(60, winEnd - winStart);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const nowInWindow = nowMin >= winStart && nowMin <= winEnd;
    const nowOffset = nowInWindow ? nowMin - winStart : null;
    const hourMarks = hourMarksInWindow(winStart, winEnd);
    const headsScrollRef = useRef<HTMLDivElement>(null);
    const trackScrollRef = useRef<HTMLDivElement>(null);
    const syncingScroll = useRef(false);
    const syncScroll = useCallback((from: 'heads' | 'track') => {
        if (syncingScroll.current)
            return;
        const heads = headsScrollRef.current;
        const track = trackScrollRef.current;
        if (!heads || !track)
            return;
        syncingScroll.current = true;
        if (from === 'heads')
            track.scrollLeft = heads.scrollLeft;
        else
            heads.scrollLeft = track.scrollLeft;
        requestAnimationFrame(() => {
            syncingScroll.current = false;
        });
    }, []);
    const toggleFullscreen = useCallback(async () => {
        const el = boardRef.current;
        if (!el)
            return;
        try {
            if (!document.fullscreenElement) {
                await el.requestFullscreen();
            }
            else {
                await document.exitFullscreen();
            }
        }
        catch {
        }
    }, []);
    useEffect(() => {
        const onFs = () => {
            setIsFullscreen(Boolean(document.fullscreenElement));
            window.setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
        };
        document.addEventListener('fullscreenchange', onFs);
        return () => document.removeEventListener('fullscreenchange', onFs);
    }, []);
    const doneCount = enriched.filter((s) => s.phase === 'done').length;
    const focusLine = live[0]
        ? {
            kind: 'live' as const,
            time: `${formatTime(live[0].startAt)}–${formatTime(live[0].endAt)}`,
            plate: live[0].vehicle?.plateNumber ?? 'Mashinasiz',
            person: `${live[0].instructor.firstName} ${live[0].instructor.lastName}`,
        }
        : nextUp
            ? {
                kind: 'next' as const,
                time: formatTime(nextUp.startAt),
                plate: nextUp.vehicle?.plateNumber ?? 'Mashinasiz',
                person: `${nextUp.instructor.firstName} ${nextUp.instructor.lastName}`,
            }
            : null;
    return (<div className="jadval-board" ref={boardRef}>
      <header className="jadval-board__top">
        <div className="jadval-board__brand">
          <img src={APP_BRAND.logoSrc} alt="" className="jadval-board__logo"/>
          <div className="jadval-board__brand-text">
            <div className="jadval-board__org">
              {user?.organizationName || APP_BRAND.name}
            </div>
            <div className="jadval-board__subtitle" suppressHydrationWarning>
              {formatLongDate(now)}
            </div>
          </div>
        </div>

        <div className="jadval-board__center">
          <div className="jadval-metrics" aria-label="Statistika">
            <div className={`jadval-metric${live.length ? ' is-live' : ''}`}>
              <strong>{live.length}</strong>
              <span>Hozir</span>
            </div>
            <div className={`jadval-metric${upcoming.length ? ' is-next' : ''}`}>
              <strong>{upcoming.length}</strong>
              <span>Keyingi</span>
            </div>
            <div className="jadval-metric">
              <strong>{doneCount}</strong>
              <span>Yakun</span>
            </div>
            <div className="jadval-metric">
              <strong>{columnCount}</strong>
              <span>Mashina</span>
            </div>
          </div>

          {focusLine && (<div className={`jadval-focus jadval-focus--${focusLine.kind}`} title={`${focusLine.time} · ${focusLine.plate} · ${focusLine.person}`}>
              <em>{focusLine.kind === 'live' ? 'Hozir' : 'Keyingi'}</em>
              <strong>{focusLine.time}</strong>
              <span className="jadval-focus__plate">{focusLine.plate}</span>
              <span className="jadval-focus__person">{focusLine.person}</span>
            </div>)}
        </div>

        <div className="jadval-board__actions">
          <div className="jadval-view-toggle" role="tablist" aria-label="Ko‘rinish">
            <button type="button" role="tab" aria-selected={boardView === 'timeline'} className={boardView === 'timeline' ? 'is-active' : undefined} onClick={() => setBoardView('timeline')}>
              Taqvim
            </button>
            <button type="button" role="tab" aria-selected={boardView === 'map'} className={boardView === 'map' ? 'is-active' : undefined} onClick={() => setBoardView('map')}>
              Xarita
            </button>
          </div>

          <button type="button" className="jadval-fullscreen-btn" onClick={() => void toggleFullscreen()} title={isFullscreen ? 'To‘liq ekrandan chiqish (Esc)' : 'To‘liq ekran'} aria-pressed={isFullscreen} aria-label={isFullscreen ? 'To‘liq ekrandan chiqish' : 'To‘liq ekran'}>
            {isFullscreen ? (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>) : (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>)}
          </button>

          <div className="jadval-board__clock" aria-live="polite" suppressHydrationWarning>
            {formatClock(now)}
          </div>
        </div>
      </header>

      {error && <div className="jadval-board__error">{error}</div>}

      {loading && !enriched.length ? (<div className="jadval-board__empty">Yuklanmoqda...</div>) : !enriched.length ? (<div className="jadval-board__empty">
          Bugun amaliy mashg&apos;ulot rejalashtirilmagan
        </div>) : boardView === 'map' ? (<section className="jadval-map" aria-label="Jonli xarita">
          <div className="jadval-map__hint">
            {live.length > 0
                ? `Hozir darsdagi ${mapVehicleIds.length} mashina — joylashuv va tezlik real-time`
                : `Bugungi dars mashinalari (${mapVehicleIds.length}) — chiqishi bilan xaritada ko‘rinadi`}
          </div>
          {mapVehicleIds.length === 0 ? (<div className="jadval-board__empty">
              Mashina biriktirilgan dars yo‘q — GPS kuzatuv uchun mashina tanlang
            </div>) : (<div className="jadval-map__canvas">
              <GpsFleetMap compact height="100%" vehicleIds={mapVehicleIds} showStaff={false} showFuel={false} showRoutes/>
            </div>)}
        </section>) : (<section className="jadval-timeline" aria-label="Kunlik taqvim">
          <div className="jadval-timeline__legend">
            <span>
              <i className="jadval-dot jadval-dot--live"/> Hozir
            </span>
            <span>
              <i className="jadval-dot jadval-dot--next"/> Keyingi
            </span>
            <span>
              <i className="jadval-dot jadval-dot--done"/> Yakunlangan
            </span>
            {updatedAt && (<span className="jadval-timeline__updated">
                · {formatClock(updatedAt)}
              </span>)}
          </div>

          <div className={`jadval-timeline__frame${dense ? ' is-dense' : ''}`}>
            <div className="jadval-timeline__corner" aria-hidden/>
            <div className="jadval-timeline__heads-scroll" ref={headsScrollRef} onScroll={() => syncScroll('heads')}>
              <div className="jadval-timeline__cols" style={{
                ['--jadval-cols' as string]: columnCount,
                ['--jadval-col-min' as string]: dense ? '148px' : '200px',
            }}>
                {columns.map((col) => (<div key={col.key} className="jadval-timeline__col-head" title={col.label}>
                    <strong>{col.label}</strong>
                    {col.sub && <span>{col.sub}</span>}
                  </div>))}
              </div>
            </div>

            <div className="jadval-timeline__hours" aria-hidden>
              {hourMarks.map((h) => (<div key={h} className="jadval-timeline__hour" style={{ top: `${((h * 60 - winStart) / totalMinutes) * 100}%` }}>
                  <span>{pad2(h)}:00</span>
                </div>))}
            </div>

            <div className="jadval-timeline__track-scroll" ref={trackScrollRef} onScroll={() => syncScroll('track')}>
              <div className="jadval-timeline__track" style={{
                ['--jadval-cols' as string]: columnCount,
                ['--jadval-col-min' as string]: dense ? '148px' : '200px',
            }}>
                {columns.map((col) => (<div key={`lane-${col.key}`} className="jadval-timeline__lane"/>))}

                {nowOffset != null && (<div className="jadval-now-line" style={{ top: `${(nowOffset / totalMinutes) * 100}%` }} title="Hozirgi vaqt">
                    <span>
                      {pad2(now.getHours())}:{pad2(now.getMinutes())}
                    </span>
                  </div>)}

                {columnItems.map((session) => {
                const startMin = minutesOfDay(session.startAt) - winStart;
                const endMin = minutesOfDay(session.endAt) - winStart;
                const durationMin = Math.max(25, endMin - startMin);
                const top = Math.max(0, (startMin / totalMinutes) * 100);
                const height = Math.max(7, (durationMin / totalMinutes) * 100);
                const plate = session.vehicle?.plateNumber ?? 'Mashinasiz';
                return (<article key={session.id} className={`jadval-slot jadval-slot--${session.phase}`} style={{
                        top: `${top}%`,
                        height: `${height}%`,
                        gridColumn: session.columnIndex + 1,
                    }}>
                      <div className="jadval-slot__head">
                        <strong className="jadval-slot__when">
                          {formatTime(session.startAt)}–{formatTime(session.endAt)}
                        </strong>
                        <span className={`jadval-badge jadval-badge--${session.phase}`}>
                          {phaseLabel(session.phase)}
                        </span>
                      </div>

                      <div className="jadval-slot__crew">
                        <div className="jadval-slot__plate" title={plate}>
                          {plate}
                        </div>
                        <div className="jadval-slot__staff">
                          <span className="jadval-slot__staff-label">Instruktor</span>
                          <span className="jadval-slot__instructor">
                            {session.instructor.firstName} {session.instructor.lastName}
                          </span>
                          {(session.route?.name || session.occupancy > 0) && (<span className="jadval-slot__meta">
                              {session.route?.name ? `${session.route.name} · ` : ''}
                              {session.occupancy}/{session.capacity}
                            </span>)}
                          {session.tracking?.reached && (<span className="jadval-slot__meta">
                              {session.tracking.insideNow ? 'Poligonda' : 'Poligon'}
                              {session.tracking.enteredAt
                ? ` · ${formatTime(session.tracking.enteredAt)}`
                : ''}
                              {` · ${session.tracking.dwellMinutes} daq · ${session.tracking.totalKm} km`}
                            </span>)}
                          {!session.tracking?.reached && session.tracking && session.tracking.totalKm > 0 && (<span className="jadval-slot__meta">
                              {session.tracking.totalKm} km · poligonga yetmagan
                            </span>)}
                        </div>
                      </div>

                      {session.students.length > 0 && (<div className="jadval-slot__students">
                          <span className="jadval-slot__students-label">
                            O‘quvchilar · {session.students.length}
                          </span>
                          <div className="jadval-slot__students-list">
                            {session.students.map((st) => (<span key={st.id} className="jadval-slot__student">
                                {st.firstName} {st.lastName}
                                {st.group?.name ? (<small>{st.group.name}</small>) : null}
                              </span>))}
                          </div>
                        </div>)}
                    </article>);
            })}
              </div>
            </div>
          </div>
        </section>)}
    </div>);
}
