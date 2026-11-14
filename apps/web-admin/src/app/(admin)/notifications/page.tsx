'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { Spinner } from '@/components/ui/Spinner';
import { formatDateTime } from '@/lib/format';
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
    return (<PageShell>
      <PageHeader title="Bildirishnomalar" description={unreadCount ? `${unreadCount} ta o‘qilmagan` : 'Hammasi o‘qilgan'} actions={<button type="button" className="btn btn-secondary" disabled={markingAll || unreadCount === 0} onClick={() => markAllRead()}>
            {markingAll ? 'Saqlanmoqda…' : 'Barchasini o‘qilgan'}
          </button>}>
        {typeCounts.length > 1 && (<div className="notif-filters" role="group" aria-label="Turi bo‘yicha filtr">
            <button type="button" className={`notif-chip${!typeFilter ? ' is-active' : ''}`} onClick={() => setTypeFilter('')}>
              Hammasi <span>{items.length}</span>
            </button>
            {typeCounts.map(([title, count]) => (<button key={title} type="button" className={`notif-chip${typeFilter === title ? ' is-active' : ''}`} onClick={() => setTypeFilter(typeFilter === title ? '' : title)}>
                {title} <span>{count}</span>
              </button>))}
            <label className="notif-unread-toggle">
              <input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)}/>
              Faqat o‘qilmaganlar
            </label>
          </div>)}
      </PageHeader>

      {error && <div className="alert alert-error">{error}</div>}

      <PageBody>
        {loading ? (<div className="loading-shell">
            <Spinner size={32} label="Yuklanmoqda..."/>
          </div>) : (<DataTable footer={visible.length === items.length ? `${items.length} ta` : `${visible.length} / ${items.length} ta`}>
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Sarlavha</th>
                <th>Matn</th>
                <th>Vaqt</th>
                <th>Holat</th>
                <th className="col-actions">Amal</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item, i) => {
                const unread = !item.readAt;
                const alertId = gpsAlertIdOf(item);
                const isGps = item.type === 'GPS_ALERT' || Boolean(alertId);
                const resolved = alertId ? resolvedIds.has(alertId) : false;
                return (<tr key={item.id} className={`notif-row${unread ? ' notif-row--unread' : ''}`} onClick={() => markRead(item)} role="button" tabIndex={0} onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            markRead(item);
                        }
                    }}>
                    <td className="col-no">{i + 1}</td>
                    <td>
                      <span className="cell-primary">{item.title}</span>
                      {isGps && (<div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                          GPS
                        </div>)}
                    </td>
                    <td>
                      <span className="cell-muted notif-body">{item.body}</span>
                    </td>
                    <td className="cell-muted cell-date">{formatTime(item.createdAt)}</td>
                    <td>
                      {unread ? (<span className="badge badge-amber">Yangi</span>) : (<span className="badge badge-gray">O‘qilgan</span>)}
                      {resolved && (<span className="badge badge-green" style={{ marginLeft: 6 }}>
                          Hal qilindi
                        </span>)}
                    </td>
                    <td className="col-actions" onClick={(e) => e.stopPropagation()}>
                      {isGps && alertId && !resolved ? (<button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '4px 10px' }} disabled={resolvingId === item.id} onClick={(e) => resolveGps(item, e)}>
                          {resolvingId === item.id ? '…' : 'Hal qilindi'}
                        </button>) : (<span className="cell-muted">—</span>)}
                    </td>
                  </tr>);
            })}
              {!visible.length && (<tr>
                  <td colSpan={6} className="empty empty--state">
                    {items.length ? 'Filtr bo‘yicha bildirishnoma yo‘q' : 'Bildirishnomalar yo‘q'}
                  </td>
                </tr>)}
            </tbody>
          </DataTable>)}
      </PageBody>
    </PageShell>);
}
