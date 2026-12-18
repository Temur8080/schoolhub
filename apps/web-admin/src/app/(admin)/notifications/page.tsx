'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { FilterSelect, PageHeader, Toolbar } from '@/components/ui/PageHeader';
import { PageBody, PageShell } from '@/components/ui/DataTable';
import { Spinner } from '@/components/ui/Spinner';
import { formatDateTime } from '@/lib/format';
import './notifications2.css';
interface AppNotification {
    id: string;
    type: string;
    title: string;
    body: string;
    payload?: {
        href?: string;
        gpsAlertId?: string;
        alertType?: string;
        vehicleId?: string | null;
        [key: string]: unknown;
    } | null;
    gpsAlertId?: string | null;
    readAt?: string | null;
    createdAt: string;
}
function formatTime(iso: string) {
    try {
        return formatDateTime(iso);
    }
    catch {
        return iso;
    }
}
type DayGroup = 'today' | 'yesterday' | 'earlier';
const GROUP_LABEL: Record<DayGroup, string> = { today: 'Bugun', yesterday: 'Kecha', earlier: 'Avvalroq' };
function dayGroupOf(iso: string): DayGroup {
    const t = new Date(iso).getTime();
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    if (t >= start.getTime())
        return 'today';
    if (t >= start.getTime() - 86400000)
        return 'yesterday';
    return 'earlier';
}
function timeOnly(iso: string) {
    try {
        return new Date(iso).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', hour12: false });
    }
    catch {
        return iso;
    }
}
function toneOf(item: AppNotification, isGps: boolean): 'danger' | 'warning' | 'info' | 'primary' {
    const t = `${item.type} ${item.title}`.toLowerCase();
    if (isGps || /alert|tezlik|ogohlant|xato|error|fail/.test(t))
        return 'danger';
    if (/payment|to.?lov|qarz|debt/.test(t))
        return 'warning';
    if (/lead|crm|ariza/.test(t))
        return 'info';
    return 'primary';
}
function gpsAlertIdOf(item: AppNotification): string | null {
    if (item.gpsAlertId)
        return item.gpsAlertId;
    const fromPayload = item.payload?.gpsAlertId;
    return typeof fromPayload === 'string' ? fromPayload : null;
}
export default function NotificationsPage() {
    const orgId = getUser()?.organizationId;
    const [items, setItems] = useState<AppNotification[]>([]);
    const [resolvedIds, setResolvedIds] = useState<Set<string>>(new Set());
    const [loading, setLoading] = useState(true);
    const [markingAll, setMarkingAll] = useState(false);
    const [resolvingId, setResolvingId] = useState<string | null>(null);
    const [error, setError] = useState('');
    const [typeFilter, setTypeFilter] = useState('');
    const [onlyUnread, setOnlyUnread] = useState(false);
    const [serverUnread, setServerUnread] = useState<number | null>(null);
    const load = useCallback(async () => {
        try {
            const [data, unread] = await Promise.all([
                api<AppNotification[]>('/app/notifications?limit=100'),
                api<{ count: number }>('/app/notifications/unread-count').catch(() => null),
            ]);
            setItems(data);
            setServerUnread(unread?.count ?? null);
            setError('');
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklashda xatolik');
        }
        finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => {
        load();
        const id = window.setInterval(load, 45000);
        const onFocus = () => load();
        window.addEventListener('focus', onFocus);
        return () => {
            window.clearInterval(id);
            window.removeEventListener('focus', onFocus);
        };
    }, [load]);
    function notifyUnreadChanged() {
        window.dispatchEvent(new Event('notifications:changed'));
    }
    async function markRead(item: AppNotification) {
        if (!item.readAt) {
            try {
                await api(`/app/notifications/${item.id}/read`, { method: 'PATCH' });
                setItems((prev) => prev.map((n) => n.id === item.id ? { ...n, readAt: new Date().toISOString() } : n));
                notifyUnreadChanged();
            }
            catch (e) {
                console.error(e);
            }
        }
    }
    async function resolveGps(item: AppNotification, e: React.MouseEvent) {
        e.stopPropagation();
        const alertId = gpsAlertIdOf(item);
        if (!orgId || !alertId)
            return;
        setResolvingId(item.id);
        try {
            await api(`/organizations/${orgId}/telematics/alerts/${alertId}/resolve`, {
                method: 'PATCH',
            });
            setResolvedIds((prev) => new Set(prev).add(alertId));
            await markRead(item);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Hal qilishda xatolik');
        }
        finally {
            setResolvingId(null);
        }
    }
    async function markAllRead() {
        setMarkingAll(true);
        try {
            await api('/app/notifications/read-all', { method: 'POST' });
            setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
            setServerUnread(0);
            notifyUnreadChanged();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setMarkingAll(false);
        }
    }
    const unreadCount = serverUnread ?? items.filter((i) => !i.readAt).length;
    // Turi bo'yicha guruhlash: sarlavha (masalan "Yoqilg'i punkti", "Tezlik oshishi") — soni bilan.
    const typeCounts = useMemo(() => {
        const map = new Map<string, number>();
        for (const n of items)
            map.set(n.title, (map.get(n.title) ?? 0) + 1);
        return [...map.entries()].sort((a, b) => b[1] - a[1]);
    }, [items]);
    const visible = useMemo(() => items.filter((n) => (!typeFilter || n.title === typeFilter) && (!onlyUnread || !n.readAt)), [items, typeFilter, onlyUnread]);
    const grouped = useMemo(() => {
        const groups: Array<{ key: DayGroup; items: AppNotification[] }> = [];
        for (const n of visible) {
            const key = dayGroupOf(n.createdAt);
            let g = groups.find((x) => x.key === key);
            if (!g) {
                g = { key, items: [] };
                groups.push(g);
            }
            g.items.push(n);
        }
        const order: DayGroup[] = ['today', 'yesterday', 'earlier'];
        return groups.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    }, [visible]);
    const localUnread = items.filter((i) => !i.readAt).length;
    const todayCount = items.filter((i) => dayGroupOf(i.createdAt) === 'today').length;
    return (<PageShell className="page-shell--notif">
      <PageHeader title="Bildirishnomalar" description={unreadCount ? `${unreadCount} ta o‘qilmagan xabar` : 'Hammasi o‘qilgan'} actions={<button type="button" className="btn btn-secondary" disabled={markingAll || unreadCount === 0} onClick={() => markAllRead()}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m2 12 5 5L17 7"/><path d="m12 16 1 1 9-10"/></svg>
            <span>{markingAll ? 'Saqlanmoqda…' : 'Barchasini o‘qilgan'}</span>
          </button>} stats={[
            { label: 'Jami', value: items.length, hint: 'So‘nggi 100 ta', tone: 'primary' },
            { label: 'O‘qilmagan', value: unreadCount, hint: unreadCount ? 'Ko‘rib chiqing' : 'Hammasi ko‘rilgan', tone: unreadCount ? 'warning' : 'success' },
            { label: 'Bugun', value: todayCount, tone: 'info' },
            { label: 'Turlar', value: typeCounts.length, tone: 'neutral' },
        ]} tabs={[
            { value: 'all', label: 'Barchasi', count: items.length },
            { value: 'unread', label: 'O‘qilmagan', count: localUnread },
        ]} tab={onlyUnread ? 'unread' : 'all'} onTab={(t) => setOnlyUnread(t === 'unread')}/>

      {error && <div className="alert alert-error">{error}</div>}

      <PageBody>
        <section className="panel notif-panel">
          <Toolbar end={typeFilter ? <button type="button" className="tb__clear" onClick={() => setTypeFilter('')}>Filtrlarni tozalash</button> : undefined}>
            <FilterSelect label="Turi" value={typeFilter} onChange={setTypeFilter}>
              <option value="">Barchasi ({items.length})</option>
              {typeCounts.map(([title, count]) => <option key={title} value={title}>{title} ({count})</option>)}
            </FilterSelect>
            {typeCounts.length > 1 && (<div className="notif-quick" role="group" aria-label="Tez filtr">
                {typeCounts.slice(0, 4).map(([title, count]) => (<button key={title} type="button" className={`notif-pill${typeFilter === title ? ' is-active' : ''}`} onClick={() => setTypeFilter(typeFilter === title ? '' : title)}>
                    {title} <span>{count}</span>
                  </button>))}
              </div>)}
          </Toolbar>

          {loading ? (<div className="loading-shell">
              <Spinner size={32} label="Yuklanmoqda..."/>
            </div>) : !visible.length ? (<div className="notif-empty">
              <div className="notif-empty__icon" aria-hidden>
                <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
              </div>
              <div className="notif-empty__title">{items.length ? 'Filtr bo‘yicha bildirishnoma yo‘q' : 'Bildirishnomalar yo‘q'}</div>
              {(typeFilter || onlyUnread) && items.length > 0 && (<button type="button" className="btn btn-secondary btn-sm" onClick={() => { setTypeFilter(''); setOnlyUnread(false); }}>
                  Hammasini ko‘rsatish
                </button>)}
            </div>) : (<div className="notif-feed">
              {grouped.map((g) => (<div key={g.key} className="notif-group">
                  <div className="notif-group__head">
                    <span>{GROUP_LABEL[g.key]}</span>
                    <span className="notif-group__count">{g.items.length}</span>
                  </div>
                  <ul className="notif-list">
                    {g.items.map((item) => {
                const unread = !item.readAt;
                const alertId = gpsAlertIdOf(item);
                const isGps = item.type === 'GPS_ALERT' || Boolean(alertId);
                const resolved = alertId ? resolvedIds.has(alertId) : false;
                const tone = toneOf(item, isGps);
                return (<li key={item.id} className={`notif-card notif-card--${tone}${unread ? ' is-unread' : ''}`} onClick={() => markRead(item)} role="button" tabIndex={0} onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            markRead(item);
                        }
                    }}>
                          <span className="notif-card__icon" aria-hidden>
                            {isGps ? (<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>) : (<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>)}
                          </span>
                          <div className="notif-card__main">
                            <div className="notif-card__top">
                              <span className="notif-card__title">{item.title}</span>
                              {isGps && <span className="badge badge-gray">GPS</span>}
                              {resolved && <span className="badge badge-green">Hal qilindi</span>}
                              <time className="notif-card__time" dateTime={item.createdAt} title={formatTime(item.createdAt)}>
                                {g.key === 'earlier' ? formatTime(item.createdAt) : timeOnly(item.createdAt)}
                              </time>
                            </div>
                            {item.body && <p className="notif-card__body">{item.body}</p>}
                          </div>
                          <div className="notif-card__side" onClick={(e) => e.stopPropagation()}>
                            {isGps && alertId && !resolved && (<button type="button" className="btn btn-secondary btn-sm" disabled={resolvingId === item.id} onClick={(e) => resolveGps(item, e)}>
                                {resolvingId === item.id ? '…' : 'Hal qilindi'}
                              </button>)}
                            {unread && <span className="notif-card__dot" title="O‘qilmagan" aria-label="O‘qilmagan"/>}
                          </div>
                        </li>);
            })}
                  </ul>
                </div>))}
            </div>)}
          {!loading && items.length > 0 && (<div className="notif-foot">
              {visible.length === items.length ? `${items.length} ta` : `${visible.length} / ${items.length} ta`}
            </div>)}
        </section>
      </PageBody>
    </PageShell>);
}
