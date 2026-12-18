'use client';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { FilterSelect, PageHeader, Panel, SearchInput, Toolbar, type HeaderStat, type HeaderTab } from '@/components/ui/PageHeader';
import { DataTable, PageShell } from '@/components/ui/DataTable';
import { Spinner } from '@/components/ui/Spinner';
import { FormSection, Modal } from '@/components/ui/Modal';
import { CameraHlsPlayer } from '@/components/CameraHlsPlayer';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { formatDateTime } from '@/lib/format';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import { CloseIcon } from '@/components/ui/Modal';
import './cameras2.css';
type Tab = 'live' | 'devices' | 'agent';
interface CameraItem {
    id: string;
    name: string;
    location?: string | null;
    ipAddress?: string | null;
    vendor?: string;
    branch?: {
        id: string;
        name: string;
    } | null;
    room?: {
        id: string;
        name: string;
    } | null;
    status: string;
    isOnline: boolean;
    credentialsSet: boolean;
    isDiscovered: boolean;
    hasSnapshot: boolean;
}
interface CameraAgent {
    id: string;
    name: string;
    isOnline: boolean;
    isActive?: boolean;
    wgIp?: string | null;
    streamPort?: number;
    hostname?: string | null;
    version?: string | null;
    publicUrl?: string | null;
    lastSeenAt?: string | null;
    cameraCount: number;
    branch?: {
        id: string;
        name: string;
    } | null;
}
function formatSeenAt(iso?: string | null) {
    if (!iso)
        return 'Hali ulanmagan';
    const ms = Date.now() - new Date(iso).getTime();
    if (ms < 60_000)
        return 'Hozirgina';
    if (ms < 3_600_000)
        return `${Math.floor(ms / 60_000)} daqiqa oldin`;
    if (ms < 86_400_000)
        return `${Math.floor(ms / 3_600_000)} soat oldin`;
    return formatDateTime(iso);
}
function StatusBadge({ online, warn }: {
    online?: boolean;
    warn?: boolean;
}) {
    if (warn) {
        return (<span className="chip chip--warning cam2-chip">
        <span className="cam2-dot cam2-dot--warn" aria-hidden/>
        Parol kerak
      </span>);
    }
    return (<span className={`chip cam2-chip${online ? ' chip--success' : ''}`}>
      <span className={`cam2-dot ${online ? 'cam2-dot--online' : 'cam2-dot--offline'}`} aria-hidden/>
      {online ? 'Jonli' : 'Oflayn'}
    </span>);
}
function CameraViewerModal({ orgId, camera, onClose, }: {
    orgId: string;
    camera: CameraItem;
    onClose: () => void;
}) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape')
                onClose();
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [onClose]);
    return (createPortal(<div className="modal-overlay" onClick={onClose} role="presentation">
      <div className="modal-panel camera-viewer-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={camera.name}>
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{cameraDisplayName(camera)}</h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              {camera.room?.name && <>{camera.room.name} · </>}
              {camera.ipAddress ?? 'IP noma\'lum'}
              {camera.branch && <> · {camera.branch.name}</>}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <StatusBadge online={camera.isOnline} warn={!camera.credentialsSet}/>
            <button type="button" className="modal-close" onClick={onClose} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
          </div>
        </div>
        <div className="camera-viewer-body camera-viewer-body--video">
          {camera.isOnline && camera.credentialsSet && (<span className="camera-tile-rec">
              <span className="camera-tile-rec__dot"/>
              RTSP Live
            </span>)}
          <CameraHlsPlayer orgId={orgId} cameraId={camera.id} enabled={camera.credentialsSet} className="camera-hls-video camera-hls-video--modal"/>
        </div>
      </div>
    </div>, document.body));
}
/** Avtomatik nom ("GENERIC 192.168.1.8") o'rniga tushunarli nom; IP pastda alohida ko'rsatiladi. */
function cameraDisplayName(camera: CameraItem) {
    const auto = /^(generic|hikvision|dahua|onvif)\s+\d{1,3}(\.\d{1,3}){3}$/i.test(camera.name.trim());
    if (!auto)
        return camera.name;
    if (camera.room?.name)
        return `${camera.room.name} kamerasi`;
    const tail = camera.ipAddress?.split('.').slice(-1)[0];
    return tail ? `Kamera #${tail}` : 'Nomsiz kamera';
}
type CamState = 'online' | 'offline' | 'warn';
function cameraState(camera: CameraItem): CamState {
    return camera.isOnline ? 'online' : camera.credentialsSet ? 'offline' : 'warn';
}
function cameraMatches(camera: CameraItem, q: string) {
    if (!q)
        return true;
    const hay = [cameraDisplayName(camera), camera.name, camera.room?.name, camera.ipAddress, camera.vendor, camera.branch?.name]
        .filter(Boolean).join(' ').toLowerCase();
    return hay.includes(q);
}
function CameraFeed({ orgId, camera, onExpand, }: {
    orgId: string;
    camera: CameraItem;
    onExpand?: () => void;
}) {
    const canExpand = camera.credentialsSet && !!onExpand;
    const state = cameraState(camera);
    return (<article className={`cam2-card cam2-card--${state}`}>
      <div className={`cam2-card__view${canExpand ? ' is-clickable' : ''}`} onClick={canExpand ? onExpand : undefined} onKeyDown={canExpand ? (e) => { if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onExpand();
    } } : undefined} role={canExpand ? 'button' : undefined} tabIndex={canExpand ? 0 : undefined} aria-label={canExpand ? `${camera.name} — kattalashtirish` : undefined}>
        {camera.isOnline && camera.credentialsSet && (<span className="cam2-live">
            <span className="cam2-live__dot"/>
            Live
          </span>)}
        {canExpand && (<span className="cam2-card__expand" aria-hidden>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
          </span>)}
        <CameraHlsPlayer orgId={orgId} cameraId={camera.id} enabled={camera.credentialsSet} offline={!camera.isOnline} className="camera-hls-video"/>
      </div>
      <div className="cam2-card__body">
        <div className="cam2-card__head">
          <span className={`cam2-dot cam2-dot--${state}`} aria-hidden/>
          <div className="cam2-card__titles">
            <div className="cam2-card__name" title={camera.name}>{cameraDisplayName(camera)}</div>
            <div className="cam2-card__room">{camera.room?.name ?? 'Xonaga biriktirilmagan'}</div>
          </div>
          <span className={`cam2-state cam2-state--${state}`}>
            {state === 'online' ? 'Onlayn' : state === 'offline' ? 'Oflayn' : 'Parolsiz'}
          </span>
        </div>
        {(camera.ipAddress || camera.branch || camera.vendor) && (<div className="cam2-card__meta">
            {camera.ipAddress && <code>{camera.ipAddress}</code>}
            {camera.branch && <span>{camera.branch.name}</span>}
            {camera.vendor && <span className="cam2-card__vendor">{camera.vendor}</span>}
          </div>)}
      </div>
    </article>);
}
function EmptyBlock({ icon, title, text, action }: {
    icon: ReactNode;
    title: string;
    text: string;
    action?: ReactNode;
}) {
    return (<div className="panel cam2-empty">
      <div className="cam2-empty__icon" aria-hidden>{icon}</div>
      <div className="cam2-empty__title">{title}</div>
      <p className="cam2-empty__text">{text}</p>
      {action}
    </div>);
}
const CamIcon = (<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10 6-3.5v11l-6-3.5"/></svg>);
const SearchIcon = (<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>);
const PcIcon = (<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>);
export default function CamerasPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = ['DIRECTOR', 'MODERATOR', 'SUPER_ADMIN'].includes(user?.role || '');
    const { branchQuery, createBranchId } = useBranchContext();
    const branchQ = branchQuery;
    const [tab, setTab] = useState<Tab>('live');
    const [cameras, setCameras] = useState<CameraItem[]>([]);
    const [agents, setAgents] = useState<CameraAgent[]>([]);
    const [roomCount, setRoomCount] = useState(0);
    const [loading, setLoading] = useState(true);
    const [showAgentModal, setShowAgentModal] = useState(false);
    const [newAgentName, setNewAgentName] = useState('');
    const [newAgentWgIp, setNewAgentWgIp] = useState('10.67.0.');
    const [creatingAgent, setCreatingAgent] = useState(false);
    const [busyAgentId, setBusyAgentId] = useState<string | null>(null);
    const [tokenReveal, setTokenReveal] = useState<{ name: string; token: string } | null>(null);
    const [credCamera, setCredCamera] = useState<CameraItem | null>(null);
    const [expandedCamera, setExpandedCamera] = useState<CameraItem | null>(null);
    const [credForm, setCredForm] = useState({ username: 'admin', password: '', vendor: 'HIKVISION', channel: 1 });
    const [credError, setCredError] = useState<string | null>(null);
    const [credSaving, setCredSaving] = useState(false);
    const [discovering, setDiscovering] = useState(false);
    const [discoverMsg, setDiscoverMsg] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<CamState | ''>('');
    const load = useCallback(async () => {
        if (!orgId)
            return;
        const [cams, ags, rooms] = await Promise.all([
            api<CameraItem[]>(`/organizations/${orgId}/cameras${branchQ}`),
            canManage ? api<CameraAgent[]>(`/organizations/${orgId}/cameras/agents/list`) : Promise.resolve([]),
            api<Array<{ camera?: unknown }>>(`/organizations/${orgId}/rooms${branchQ}`).catch(() => []),
        ]);
        setCameras(cams);
        setAgents(ags);
        setRoomCount(rooms.filter((r) => r.camera).length);
        setLoading(false);
    }, [orgId, branchQ, canManage]);
    useEffect(() => {
        setLoading(true);
        load().catch(console.error);
        const t = setInterval(() => load().catch(console.error), 15000);
        return () => clearInterval(t);
    }, [load]);
    const createAgent = async () => {
        if (!orgId || !newAgentName.trim() || !newAgentWgIp.trim())
            return;
        setCreatingAgent(true);
        try {
            const created = await api<{ name: string; token: string }>(`/organizations/${orgId}/cameras/agents`, {
                method: 'POST',
                body: JSON.stringify({
                    name: newAgentName.trim(),
                    wgIp: newAgentWgIp.trim(),
                    branchId: createBranchId || undefined,
                }),
            });
            setShowAgentModal(false);
            setTokenReveal({ name: created.name, token: created.token });
            setNewAgentName('');
            setNewAgentWgIp('10.67.0.');
            await load();
        }
        finally {
            setCreatingAgent(false);
        }
    };
    const rotateAgentToken = async (agentId: string, name: string) => {
        if (!orgId)
            return;
        if (!await confirmDialog(`“${name}” agenti uchun yangi token yaratilsinmi? Eski token darhol ishlamay qoladi — agent PC dagi config.json ni yangilash kerak bo‘ladi.`))
            return;
        setBusyAgentId(agentId);
        try {
            const res = await api<{ token: string }>(`/organizations/${orgId}/cameras/agents/${agentId}/rotate-token`, { method: 'POST' });
            setTokenReveal({ name, token: res.token });
        }
        finally {
            setBusyAgentId(null);
        }
    };
    const deleteAgent = async (agentId: string, name: string) => {
        if (!orgId)
            return;
        if (!await confirmDialog(`“${name}” agentini o‘chirasizmi?`))
            return;
        setBusyAgentId(agentId);
        try {
            await api(`/organizations/${orgId}/cameras/agents/${agentId}`, { method: 'DELETE' });
            await load();
        }
        finally {
            setBusyAgentId(null);
        }
    };
    const saveCredentials = async () => {
        if (!orgId || !credCamera || !credForm.password || credSaving)
            return;
        setCredSaving(true);
        setCredError(null);
        try {
            // Server parolni kamera orqali tekshiradi; noto‘g‘ri bo‘lsa saqlamaydi va xato qaytaradi.
            await api(`/organizations/${orgId}/cameras/${credCamera.id}/credentials`, {
                method: 'PATCH',
                body: JSON.stringify(credForm),
            });
            setCredCamera(null);
            await load();
        }
        catch (e) {
            setCredError(e instanceof Error ? e.message : 'Parol saqlanmadi');
        }
        finally {
            setCredSaving(false);
        }
    };
    const runSsdpDiscover = async () => {
        if (!orgId || discovering)
            return;
        setDiscovering(true);
        setDiscoverMsg(null);
        try {
            const res = await api<{ message?: string }>(`/organizations/${orgId}/cameras/discover`, {
                method: 'POST',
            });
            setDiscoverMsg(res.message || 'Qidiruv boshlandi…');
            // Full /24 skan ~30–90s — bir necha marta yangilaymiz
            window.setTimeout(() => load().catch(console.error), 8000);
            window.setTimeout(() => load().catch(console.error), 25000);
            window.setTimeout(() => {
                load().catch(console.error);
                setDiscovering(false);
                setDiscoverMsg((m) => m ? `${m} Ro‘yxat yangilandi.` : 'Qidiruv tugadi.');
            }, 45000);
        }
        catch (err) {
            setDiscovering(false);
            setDiscoverMsg(err instanceof Error ? err.message : 'SSDP ishga tushmadi');
        }
    };
    // Jonli ko'rish: bir IP ikki marta topilgan bo'lsa — bittasini (jonlisini) qoldiramiz, jonlilar birinchi.
    const liveCameras = (() => {
        const byIp = new Map<string, CameraItem>();
        const rest: CameraItem[] = [];
        for (const c of cameras.filter((x) => x.credentialsSet)) {
            const key = c.ipAddress ?? '';
            if (!key) {
                rest.push(c);
                continue;
            }
            const prev = byIp.get(key);
            if (!prev || (!prev.isOnline && c.isOnline))
                byIp.set(key, c);
        }
        return [...byIp.values(), ...rest].sort((a, b) => Number(b.isOnline) - Number(a.isOnline));
    })();
    const onlineCount = cameras.filter((c) => c.isOnline).length;
    const needsAuth = cameras.filter((c) => !c.credentialsSet).length;
    const agentsOnline = agents.filter((a) => a.isOnline).length;
    const offlineCount = cameras.filter((c) => !c.isOnline && c.credentialsSet).length;
    const q = query.trim().toLowerCase();
    const liveVisible = liveCameras.filter((c) => cameraMatches(c, q)
        && (statusFilter === '' || cameraState(c) === statusFilter));
    const devicesVisible = cameras.filter((c) => cameraMatches(c, q)
        && (statusFilter === '' || cameraState(c) === statusFilter));
    const hasFilters = q !== '' || statusFilter !== '';
    const clearFilters = () => { setQuery(''); setStatusFilter(''); };
    const switchTab = (t: Tab) => {
        setTab(t);
        if (t === 'live' && statusFilter === 'warn')
            setStatusFilter('');
    };
    const toggleStatus = (s: CamState, toTab: Tab) => {
        if (tab === toTab && statusFilter === s) {
            setStatusFilter('');
            return;
        }
        setTab(toTab);
        setStatusFilter(s);
    };
    const openAgentModal = () => {
        setShowAgentModal(true);
        setNewAgentName('');
        setNewAgentWgIp('10.67.0.');
    };
    if (!orgId) {
        return <div className="panel cam2-empty">Tashkilot topilmadi</div>;
    }
    const sk = (v: ReactNode) => (loading ? <span className="skeleton">0</span> : v);
    const stats: HeaderStat[] = [
        { label: 'Jami kamera', value: sk(cameras.length), hint: `${roomCount} ta kamerali xona`, tone: 'primary', active: tab !== 'agent' && statusFilter === '', onClick: () => { setStatusFilter(''); if (tab === 'agent') setTab('live'); } },
        { label: 'Onlayn', value: sk(onlineCount), hint: cameras.length ? `${Math.round((onlineCount / cameras.length) * 100)}% ishlayapti` : undefined, tone: 'success', active: tab !== 'agent' && statusFilter === 'online', onClick: () => toggleStatus('online', tab === 'devices' ? 'devices' : 'live') },
        { label: 'Oflayn', value: sk(offlineCount), hint: 'Aloqa yo‘q', tone: 'danger', active: tab !== 'agent' && statusFilter === 'offline', onClick: () => toggleStatus('offline', tab === 'devices' ? 'devices' : 'live') },
        { label: 'Parolsiz', value: sk(needsAuth), hint: 'Login/parol kerak', tone: 'warning', active: tab === 'devices' && statusFilter === 'warn', onClick: () => toggleStatus('warn', 'devices') },
    ];
    if (canManage) {
        stats.push({ label: 'PC agentlar', value: sk(<>{agentsOnline}<small>/ {agents.length}</small></>), hint: 'onlayn', tone: 'info', active: tab === 'agent', onClick: () => setTab('agent') });
    }
    const tabs: HeaderTab<Tab>[] = [
        { value: 'live', label: 'Jonli ko‘rish', count: loading ? null : liveCameras.length },
        { value: 'devices', label: 'Qurilmalar', count: loading ? null : cameras.length },
        ...(canManage ? [{ value: 'agent' as Tab, label: 'PC agent', count: loading ? null : agents.length }] : []),
    ];
    const statusSelect = (withAuth: boolean) => (<FilterSelect label="Holat" value={statusFilter} onChange={(v) => setStatusFilter(v as CamState | '')}>
        <option value="">Barchasi</option>
        <option value="online">Onlayn</option>
        <option value="offline">Oflayn</option>
        {withAuth && <option value="warn">Parol kerak</option>}
      </FilterSelect>);
    const clearBtn = hasFilters ? <button type="button" className="tb__clear" onClick={clearFilters}>Filtrlarni tozalash</button> : undefined;
    return (<PageShell className="page-shell--flow cam2">
      <PageHeader<Tab>
        title="Kameralar"
        description="Filial kameralarini jonli kuzatish, qurilmalar va PC agentlarni boshqarish"
        actions={(<>
            <Link href="/rooms" className="btn btn-ghost btn-sm"><span>Kamerali xonalar</span></Link>
            {canManage && tab === 'devices' && (<button type="button" className="btn btn-secondary btn-sm" disabled={discovering} onClick={() => void runSsdpDiscover()}>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                <span>{discovering ? 'Qidirilmoqda…' : 'SSDP qidirish'}</span>
              </button>)}
            {canManage && tab === 'agent' && (<button type="button" className="btn btn-primary btn-sm" onClick={openAgentModal}>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14"/></svg>
                <span>Yangi agent</span>
              </button>)}
          </>)}
        stats={stats}
        tabs={tabs}
        tab={tab}
        onTab={switchTab}
      />

      {discoverMsg && tab === 'devices' && (<div className="alert alert-info cam2-alert" role="status">{discoverMsg}</div>)}

      {loading ? (<div className="panel cam2-empty">
          <Spinner size={36} label="Yuklanmoqda..."/>
        </div>) : tab === 'live' ? (liveCameras.length === 0 ? (<EmptyBlock icon={CamIcon} title="Jonli kamera yo‘q" text="PC agentni ishga tushiring, kameralar avtomatik topiladi. Keyin login/parol kiriting." action={canManage && (<button type="button" className="btn btn-primary" onClick={() => setTab('devices')}>
                  <span>Qurilmalarni ko‘rish</span>
                </button>)}/>) : (<Panel className="cam2-live-panel" title="Jonli ko‘rish" sub={`${liveVisible.length} ta kamera · har 15 soniyada yangilanadi`} flush actions={(<>
              {clearBtn}
              <SearchInput value={query} onChange={setQuery} placeholder="Kamera, xona yoki IP…"/>
              {statusSelect(false)}
            </>)}>
            {liveVisible.length === 0 ? (<div className="cam2-none">
                Filtrga mos kamera topilmadi.
                <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}><span>Tozalash</span></button>
              </div>) : (<div className="cam2-grid">
                {liveVisible.map((c) => (<CameraFeed key={c.id} orgId={orgId} camera={c} onExpand={() => setExpandedCamera(c)}/>))}
              </div>)}
          </Panel>)) : tab === 'devices' ? (cameras.length === 0 ? (<EmptyBlock icon={SearchIcon} title="Kamera topilmadi" text="SSDP tugmasi bilan filial tarmog‘ini skanerlang — Hikvision, Dahua, ONVIF va boshqa modellarni topadi." action={canManage && (<div className="cam2-empty__actions">
                  <button type="button" className="btn btn-primary" disabled={discovering} onClick={() => void runSsdpDiscover()}>
                    <span>{discovering ? 'Qidirilmoqda…' : 'SSDP qidirish'}</span>
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setTab('agent')}>
                    <span>Agent sozlash</span>
                  </button>
                </div>)}/>) : (<DataTable toolbar={(<Toolbar end={clearBtn}>
                <SearchInput value={query} onChange={setQuery} placeholder="Nomi, xona, IP yoki vendor…"/>
                {statusSelect(true)}
              </Toolbar>)} footer={(<div className="pager">
                <span className="pager__info">
                  {devicesVisible.length} ta ko‘rsatilmoqda · jami {cameras.length} ta kamera
                  {needsAuth > 0 && <> · <span className="text-warn">{needsAuth} tasiga parol kerak</span></>}
                </span>
              </div>)}>
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Kamera</th>
                <th>Xona</th>
                <th>IP manzil</th>
                <th>Vendor</th>
                <th>Holat</th>
                {canManage && <th style={{ width: 120 }}>Amallar</th>}
              </tr>
            </thead>
            <tbody>
              {devicesVisible.length === 0 && (<tr><td className="empty" colSpan={canManage ? 7 : 6}>Filtrga mos kamera topilmadi</td></tr>)}
              {devicesVisible.map((c, i) => (<tr key={c.id}>
                  <td className="col-no">{i + 1}</td>
                  <td>
                    <div className="cam2-cell">
                      <span className={`cam2-cell__icon cam2-cell__icon--${cameraState(c)}`} aria-hidden>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10 6-3.5v11l-6-3.5"/></svg>
                      </span>
                      <div>
                        <div className="cell-primary">{cameraDisplayName(c)}</div>
                        {c.isDiscovered && (<span className="cam2-cell__sub">Avtomatik topilgan</span>)}
                      </div>
                    </div>
                  </td>
                  <td>{c.room?.name ?? <span className="cam2-muted">—</span>}</td>
                  <td>
                    <code className="cam2-code">{c.ipAddress ?? '—'}</code>
                  </td>
                  <td>
                    {c.vendor ? (<span className="cam2-card__vendor">{c.vendor}</span>) : '—'}
                  </td>
                  <td>
                    {c.credentialsSet ? (<StatusBadge online={c.isOnline}/>) : (<StatusBadge warn/>)}
                  </td>
                  {canManage && (<td>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
                        setCredCamera(c);
                        setCredError(null);
                        setCredForm({
                            username: 'admin',
                            password: '',
                            vendor: c.vendor ?? 'HIKVISION',
                            channel: 1,
                        });
                    }}>
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 9.2-9.2M17 6l3 3M15 8l2 2"/></svg>
                        <span>Login</span>
                      </button>
                    </td>)}
                </tr>))}
            </tbody>
          </DataTable>)) : (<Panel title="Filial PC agentlari" sub={agents.length === 0 ? 'Hali agent yo‘q' : `${agentsOnline} / ${agents.length} onlayn · server agentni WireGuard IP orqali tekshiradi`}>
          {agents.length === 0 ? (<div className="cam2-empty cam2-empty--inner">
              <div className="cam2-empty__icon" aria-hidden>{PcIcon}</div>
              <div className="cam2-empty__title">Agent qo‘shilmagan</div>
              <p className="cam2-empty__text">Filial PC WireGuard IP sini kiriting — server agent holatini shu IP orqali tekshiradi. Token kerak emas.</p>
              {canManage && (<button type="button" className="btn btn-primary" onClick={openAgentModal}>
                  <span>Yangi agent</span>
                </button>)}
            </div>) : (<div className="cam2-agents">
              {agents.map((a) => (<div key={a.id} className={`cam2-agent${a.isOnline ? ' is-online' : ''}${a.isActive === false ? ' is-inactive' : ''}`}>
                  <div className="cam2-agent__head">
                    <span className="cam2-agent__icon" aria-hidden>{PcIcon}</span>
                    <div className="cam2-agent__titles">
                      <div className="cam2-agent__name">{a.name}</div>
                      <div className="cam2-agent__sub">{formatSeenAt(a.lastSeenAt)}</div>
                    </div>
                    {a.isActive === false ? (<span className="chip cam2-chip">O‘chirilgan</span>) : (<StatusBadge online={a.isOnline}/>)}
                  </div>
                  <dl className="cam2-agent__kv">
                    <div><dt>WG IP</dt><dd><code className="cam2-code">{a.wgIp || 'yo‘q'}</code></dd></div>
                    <div><dt>Kameralar</dt><dd>{a.cameraCount} ta</dd></div>
                    {a.hostname && <div><dt>Host</dt><dd>{a.hostname}</dd></div>}
                    {a.version && <div><dt>Versiya</dt><dd>v{a.version}</dd></div>}
                    {a.branch?.name && <div><dt>Filial</dt><dd>{a.branch.name}</dd></div>}
                    {a.publicUrl && <div className="cam2-agent__wide"><dt>Public URL</dt><dd><code className="cam2-code">{a.publicUrl}</code></dd></div>}
                  </dl>
                  {canManage && (<div className="cam2-agent__actions">
                      <button type="button" className="btn btn-secondary btn-sm" disabled={busyAgentId === a.id} onClick={() => rotateAgentToken(a.id, a.name)}>
                        <span>Yangi token</span>
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm cam2-danger" disabled={busyAgentId === a.id} onClick={() => deleteAgent(a.id, a.name)}>
                        <span>O‘chirish</span>
                      </button>
                    </div>)}
                </div>))}
            </div>)}
        </Panel>)}

      {expandedCamera && (<CameraViewerModal orgId={orgId} camera={expandedCamera} onClose={() => setExpandedCamera(null)}/>)}

      {showAgentModal && (
        <Modal
          title="Yangi PC agent"
          subtitle="Yaratilgandan so‘ng agent tokeni ko‘rsatiladi — uni PC dagi config.json ga yozing."
          onClose={() => setShowAgentModal(false)}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowAgentModal(false)}>Bekor</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={createAgent}
                disabled={creatingAgent || !newAgentName.trim() || !newAgentWgIp.trim()}
              >
                {creatingAgent ? 'Tekshirilmoqda…' : 'Qo‘shish'}
              </button>
            </>
          )}
        >
          <FormSection title="Bog‘lanish">
            <div>
              <label className="field-label">Agent nomi</label>
              <input
                className="input"
                value={newAgentName}
                onChange={(e) => setNewAgentName(e.target.value)}
                placeholder="Asosiy filial PC"
                autoFocus
              />
            </div>
            <div>
              <label className="field-label">WireGuard IP</label>
              <input
                className="input"
                value={newAgentWgIp}
                onChange={(e) => setNewAgentWgIp(e.target.value)}
                placeholder="10.67.0.2"
                inputMode="decimal"
              />
              <p className="form-modal__hint" style={{ marginTop: 8 }}>
                Misol: 10.67.0.2 — VPS agentni shu IP dagi :9191 /health orqali tekshiradi.
              </p>
            </div>
          </FormSection>
        </Modal>
      )}

      {tokenReveal && (
        <Modal
          title={`Agent tokeni — ${tokenReveal.name}`}
          subtitle="Token faqat hozir ko‘rsatiladi. Maxfiy saqlang va hech kimga yubormang."
          onClose={() => setTokenReveal(null)}
          footer={(
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => navigator.clipboard.writeText(tokenReveal.token)}
              >
                Nusxalash
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setTokenReveal(null)}>Tayyor</button>
            </>
          )}
        >
          <FormSection title="config.json">
            <div>
              <label className="field-label">agentToken</label>
              <input className="input" readOnly value={tokenReveal.token} onFocus={(e) => e.currentTarget.select()}/>
              <p className="form-modal__hint" style={{ marginTop: 8 }}>
                Agent PC da <code>/opt/schoolhub/camera-agent/config.json</code> ichidagi <code>&quot;agentToken&quot;</code> maydoniga yozing,
                so‘ng <code>systemctl restart schoolhub-camera-agent</code>.
              </p>
            </div>
          </FormSection>
        </Modal>
      )}

      {credCamera && (
        <Modal
          title={credCamera.name}
          subtitle={`IP: ${credCamera.ipAddress ?? '—'}`}
          onClose={() => setCredCamera(null)}
          size="sm"
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setCredCamera(null)}>Bekor</button>
              <button type="button" className="btn btn-primary" onClick={saveCredentials} disabled={!credForm.password || credSaving}>{credSaving ? 'Tekshirilmoqda…' : 'Saqlash'}</button>
            </>
          )}
        >
          <FormSection title="Kirish">
            {credError && (<div className="alert alert-error" role="alert">{credError}</div>)}
            <div>
              <label className="field-label">Login</label>
              <input className="input" value={credForm.username} onChange={(e) => setCredForm({ ...credForm, username: e.target.value })}/>
            </div>
            <div>
              <label className="field-label">Parol</label>
              <input className="input" type="password" value={credForm.password} onChange={(e) => setCredForm({ ...credForm, password: e.target.value })} autoFocus/>
            </div>
            <div>
              <label className="field-label">Kamera turi</label>
              <select className="select" value={credForm.vendor} onChange={(e) => setCredForm({ ...credForm, vendor: e.target.value })}>
                <option value="HIKVISION">Hikvision</option>
                <option value="DAHUA">Dahua</option>
                <option value="ONVIF">ONVIF</option>
                <option value="GENERIC">Boshqa</option>
              </select>
            </div>
          </FormSection>
        </Modal>
      )}
    </PageShell>);
}
