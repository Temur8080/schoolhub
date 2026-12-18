'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { DataTable } from '@/components/ui/DataTable';
import { Spinner } from '@/components/ui/Spinner';
import { FormSection, Modal } from '@/components/ui/Modal';
import { CameraHlsPlayer } from '@/components/CameraHlsPlayer';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { formatDateTime } from '@/lib/format';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import { CloseIcon } from '@/components/ui/Modal';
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
        return (<span className="camera-badge camera-badge--warn">
        <span className="camera-status__dot" style={{ width: 6, height: 6, background: '#f59e0b' }}/>
        Parol kerak
      </span>);
    }
    return (<span className={`camera-badge ${online ? 'camera-badge--live' : 'camera-badge--offline'}`}>
      <span className="camera-status__dot" style={{ width: 6, height: 6, background: online ? '#22c55e' : '#94a3b8' }}/>
      {online ? 'Jonli' : 'Offline'}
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
    return (<div className="modal-overlay" onClick={onClose} role="presentation">
      <div className="modal-panel camera-viewer-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={camera.name}>
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{cameraDisplayName(camera)}</h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              {camera.room?.name && <>🏫 {camera.room.name} · </>}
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
    </div>);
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
function CameraFeed({ orgId, camera, onExpand, }: {
    orgId: string;
    camera: CameraItem;
    onExpand?: () => void;
}) {
    const canExpand = camera.credentialsSet && !!onExpand;
    return (<div className="camera-tile">
      <div className="camera-tile-header">
        <div>
          <div className="camera-tile-name">{cameraDisplayName(camera)}</div>
          {camera.room && <div className="camera-tile-meta">🏫 {camera.room.name}</div>}
          {camera.ipAddress && <div className="camera-tile-meta">{camera.ipAddress}</div>}
        </div>
        <span className={`camera-status ${camera.isOnline ? 'online' : camera.credentialsSet ? 'offline' : 'warn'}`}>
          <span className="camera-status__dot"/>
          {camera.isOnline ? 'Jonli' : camera.credentialsSet ? 'Offline' : 'Kutilmoqda'}
        </span>
      </div>
      <div className={`camera-tile-view${canExpand ? ' camera-tile-view--clickable' : ''}`} onClick={canExpand ? onExpand : undefined} onKeyDown={canExpand ? (e) => { if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onExpand();
    } } : undefined} role={canExpand ? 'button' : undefined} tabIndex={canExpand ? 0 : undefined} aria-label={canExpand ? `${camera.name} — kattalashtirish` : undefined}>
        {camera.isOnline && camera.credentialsSet && (<span className="camera-tile-rec">
            <span className="camera-tile-rec__dot"/>
            Live
          </span>)}
        {canExpand && (<span className="camera-tile-expand-hint">Kattalashtirish</span>)}
        <CameraHlsPlayer orgId={orgId} cameraId={camera.id} enabled={camera.credentialsSet} offline={!camera.isOnline} className="camera-hls-video"/>
      </div>
      {camera.branch && (<div className="camera-tile-footer">
          <span>{camera.branch.name}</span>
          {camera.vendor && <span className="camera-badge camera-badge--vendor">{camera.vendor}</span>}
        </div>)}
    </div>);
}
function EmptyBlock({ icon, title, text, action }: {
    icon: string;
    title: string;
    text: string;
    action?: ReactNode;
}) {
    return (<div className="card">
      <div className="camera-empty">
        <div className="camera-empty__icon">{icon}</div>
        <div className="camera-empty__title">{title}</div>
        <p className="camera-empty__text">{text}</p>
        {action}
      </div>
    </div>);
}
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
    if (!orgId) {
        return <div className="card card-pad">Tashkilot topilmadi</div>;
    }
    return (<div>
      <PageHeader
        title="Kameralar"
        actions={canManage && tab === 'agent' ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setShowAgentModal(true);
              setNewAgentName('');
              setNewAgentWgIp('10.67.0.');
            }}
          >
            Yangi agent
          </button>
        ) : undefined}
      >
        <div className="page-head__stats">
          <div className="page-head__stat"><strong>{loading ? <span className="skeleton">0</span> : cameras.length}</strong><span>Jami kamera</span></div>
          <div className="page-head__stat"><strong>{loading ? <span className="skeleton">0</span> : onlineCount}</strong><span>Jonli</span></div>
          <div className="page-head__stat"><strong>{loading ? <span className="skeleton">0</span> : needsAuth}</strong><span>Parol kutilmoqda</span></div>
          <div className="page-head__stat"><strong>{loading ? <span className="skeleton">0</span> : roomCount}</strong><span><Link href="/rooms">Kamerali xona</Link></span></div>
        </div>
        <div className="sch-tabs" role="tablist" aria-label="Kameralar">
          <button type="button" role="tab" className={`sch-tab${tab === 'live' ? ' is-active' : ''}`} onClick={() => setTab('live')}>Jonli ko‘rish</button>
          <button type="button" role="tab" className={`sch-tab${tab === 'devices' ? ' is-active' : ''}`} onClick={() => setTab('devices')}>Qurilmalar</button>
          <button type="button" role="tab" className={`sch-tab${tab === 'agent' ? ' is-active' : ''}`} onClick={() => setTab('agent')}>PC agent</button>
        </div>
      </PageHeader>

      {loading ? (<div className="card card-pad" style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
          <Spinner size={36} label="Yuklanmoqda..."/>
        </div>) : tab === 'live' ? (liveCameras.length === 0 ? (<EmptyBlock icon="📹" title="Jonli kamera yo'q" text="PC agentni ishga tushiring, kameralar avtomatik topiladi. Keyin login/parol kiriting." action={canManage && (<button type="button" className="btn" onClick={() => setTab('devices')}>
                  Qurilmalarni ko'rish
                </button>)}/>) : (<div className="camera-grid">
            {liveCameras.map((c) => (<CameraFeed key={c.id} orgId={orgId} camera={c} onExpand={() => setExpandedCamera(c)}/>))}
          </div>)) : tab === 'devices' ? (<>
          {discoverMsg && (
            <div className="card card-pad" style={{ marginBottom: 12, fontSize: 13, color: 'var(--muted, #64748b)' }}>
              {discoverMsg}
            </div>
          )}
          {cameras.length === 0 ? (<EmptyBlock icon="🔍" title="Kamera topilmadi" text="SSDP tugmasi bilan filial tarmog‘ini skanerlang — Hikvision, Dahua, ONVIF va boshqa modellarni topadi." action={canManage && (<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button type="button" className="btn" disabled={discovering} onClick={() => void runSsdpDiscover()}>
                    {discovering ? 'Qidirilmoqda…' : 'SSDP qidirish'}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setTab('agent')}>
                    Agent sozlash
                  </button>
                </div>)}/>) : (<DataTable toolbar={<div className="attendance-table-toolbar">
                <span className="attendance-table-toolbar__meta">{cameras.length} ta kamera</span>
                {needsAuth > 0 && (<span className="text-warn">{needsAuth} tasiga parol kerak</span>)}
                {canManage && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ marginLeft: 'auto', fontSize: 13, padding: '6px 14px' }}
                    disabled={discovering}
                    onClick={() => void runSsdpDiscover()}
                  >
                    {discovering ? 'SSDP…' : 'SSDP qidirish'}
                  </button>
                )}
              </div>}>
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Nomi</th>
                <th>IP manzil</th>
                <th>Vendor</th>
                <th>Holat</th>
                {canManage && <th style={{ width: 120 }}>Amallar</th>}
              </tr>
            </thead>
            <tbody>
              {cameras.map((c, i) => (<tr key={c.id}>
                  <td className="col-no">{i + 1}</td>
                  <td>
                    <div className="cell-primary">{cameraDisplayName(c)}</div>
                    {c.isDiscovered && (<span className="camera-badge camera-badge--discovered" style={{ marginTop: 4 }}>
                        Avtomatik topilgan
                      </span>)}
                  </td>
                  <td>
                    <code style={{ fontSize: 13 }}>{c.ipAddress ?? '—'}</code>
                  </td>
                  <td>
                    {c.vendor ? (<span className="camera-badge camera-badge--vendor">{c.vendor}</span>) : '—'}
                  </td>
                  <td>
                    {c.credentialsSet ? (<StatusBadge online={c.isOnline}/>) : (<StatusBadge warn/>)}
                  </td>
                  {canManage && (<td>
                      <button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => {
                        setCredCamera(c);
                        setCredError(null);
                        setCredForm({
                            username: 'admin',
                            password: '',
                            vendor: c.vendor ?? 'HIKVISION',
                            channel: 1,
                        });
                    }}>
                        🔑 Login
                      </button>
                    </td>)}
                </tr>))}
            </tbody>
          </DataTable>)}
        </>) : (<>
          <div className="camera-agent-panel">
            <div className="camera-agent-panel__summary">
              <div>
                <div className="camera-agent-panel__title">Filial PC agentlari</div>
                <div className="camera-agent-panel__subtitle">
                  {agents.length === 0
                    ? 'Hali agent yo‘q'
                    : `${agentsOnline} / ${agents.length} onlayn`}
                </div>
              </div>
            </div>

            {agents.length === 0 ? (
              <div className="camera-agent-empty">
                <p>Filial PC WireGuard IP sini kiriting — server agent holatini shu IP orqali tekshiradi. Token kerak emas.</p>
                {canManage && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setShowAgentModal(true);
                      setNewAgentName('');
                      setNewAgentWgIp('10.67.0.');
                    }}
                  >
                    Yangi agent
                  </button>
                )}
              </div>
            ) : (
              <div className="camera-agent-list">
                {agents.map((a, i) => (
                  <div
                    key={a.id}
                    className={`camera-agent-row${a.isOnline ? ' is-online' : ''}${a.isActive === false ? ' is-inactive' : ''}`}
                  >
                    <div className="camera-agent-row__main">
                      <div className="camera-agent-row__top">
                        <div className="camera-agent-row__name"><span className="list-no">{i + 1}</span>{a.name}</div>
                        {a.isActive === false ? (
                          <span className="camera-badge camera-badge--offline">O‘chirilgan</span>
                        ) : (
                          <StatusBadge online={a.isOnline}/>
                        )}
                      </div>
                      <div className="camera-agent-row__meta">
                        <span className="camera-agent-row__url">{a.wgIp || 'WG IP yo‘q'}</span>
                        {a.hostname && <span>{a.hostname}</span>}
                        {a.version && <span>v{a.version}</span>}
                        <span>{a.cameraCount} kamera</span>
                        {a.branch?.name && <span>{a.branch.name}</span>}
                      </div>
                      <div className="camera-agent-row__meta camera-agent-row__meta--secondary">
                        <span>{formatSeenAt(a.lastSeenAt)}</span>
                        {a.publicUrl && <span className="camera-agent-row__url">{a.publicUrl}</span>}
                      </div>
                    </div>
                    {canManage && (
                      <div className="camera-agent-row__actions">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyAgentId === a.id}
                          onClick={() => rotateAgentToken(a.id, a.name)}
                        >
                          Yangi token
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyAgentId === a.id}
                          onClick={() => deleteAgent(a.id, a.name)}
                        >
                          O‘chirish
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>)}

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
    </div>);
}
