'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { DataTable } from '@/components/ui/DataTable';
import { Spinner } from '@/components/ui/Spinner';
import { FormSection, Modal } from '@/components/ui/Modal';
import { CameraHlsPlayer } from '@/components/CameraHlsPlayer';
import { api, getApiUrl, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { ToolbarAddButton } from '@/components/ui/ToolbarIcons';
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
    hostname?: string | null;
    cameraCount: number;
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
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{camera.name}</h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              {camera.room?.name && <>🏫 {camera.room.name} · </>}
              {camera.ipAddress ?? 'IP noma\'lum'}
              {camera.branch && <> · {camera.branch.name}</>}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <StatusBadge online={camera.isOnline} warn={!camera.credentialsSet}/>
            <button type="button" className="btn btn-secondary" onClick={onClose} aria-label="Yopish">
              ✕
            </button>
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
function CameraFeed({ orgId, camera, onExpand, }: {
    orgId: string;
    camera: CameraItem;
    onExpand?: () => void;
}) {
    const canExpand = camera.credentialsSet && !!onExpand;
    return (<div className="camera-tile">
      <div className="camera-tile-header">
        <div>
          <div className="camera-tile-name">{camera.name}</div>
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
        <CameraHlsPlayer orgId={orgId} cameraId={camera.id} enabled={camera.credentialsSet} className="camera-hls-video"/>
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
    const [createdToken, setCreatedToken] = useState<string | null>(null);
    const [credCamera, setCredCamera] = useState<CameraItem | null>(null);
    const [expandedCamera, setExpandedCamera] = useState<CameraItem | null>(null);
    const [credForm, setCredForm] = useState({ username: 'admin', password: '', vendor: 'HIKVISION', channel: 1 });
    const load = useCallback(async () => {
        if (!orgId)
            return;
        const [cams, ags, rooms] = await Promise.all([
            api<CameraItem[]>(`/organizations/${orgId}/cameras${branchQ}`),
            canManage ? api<CameraAgent[]>(`/organizations/${orgId}/cameras/agents/list`) : Promise.resolve([]),
            api<unknown[]>(`/organizations/${orgId}/cameras/rooms/list${branchQ}`),
        ]);
        setCameras(cams);
        setAgents(ags);
        setRoomCount(rooms.length);
        setLoading(false);
    }, [orgId, branchQ, canManage]);
    useEffect(() => {
        setLoading(true);
        load().catch(console.error);
        const t = setInterval(() => load().catch(console.error), 15000);
        return () => clearInterval(t);
    }, [load]);
    const createAgent = async () => {
        if (!orgId || !newAgentName.trim())
            return;
        const res = await api<{
            token: string;
        }>(`/organizations/${orgId}/cameras/agents`, {
            method: 'POST',
            body: JSON.stringify({ name: newAgentName.trim(), branchId: createBranchId || undefined }),
        });
        setCreatedToken(res.token);
        setNewAgentName('');
        await load();
    };
    const saveCredentials = async () => {
        if (!orgId || !credCamera || !credForm.password)
            return;
        await api(`/organizations/${orgId}/cameras/${credCamera.id}/credentials`, {
            method: 'PATCH',
            body: JSON.stringify(credForm),
        });
        setCredCamera(null);
        await load();
    };
    const liveCameras = cameras.filter((c) => c.credentialsSet);
    const onlineCount = cameras.filter((c) => c.isOnline).length;
    const needsAuth = cameras.filter((c) => !c.credentialsSet).length;
    const agentsOnline = agents.filter((a) => a.isOnline).length;
    if (!orgId) {
        return <div className="card card-pad">Tashkilot topilmadi</div>;
    }
    return (<div>
      <PageHeader title="Kameralar" description="Real vaqt kuzatuv · Avtomatik topish · PC agent"/>

      <div className="camera-stats">
        <div className="camera-stat camera-stat--blue">
          <div className="camera-stat__value">{cameras.length}</div>
          <div className="camera-stat__label">Jami kamera</div>
        </div>
        <div className="camera-stat camera-stat--green">
          <div className="camera-stat__value">{onlineCount}</div>
          <div className="camera-stat__label">Jonli</div>
        </div>
        <div className="camera-stat camera-stat--amber">
          <div className="camera-stat__value">{needsAuth}</div>
          <div className="camera-stat__label">Parol kutilmoqda</div>
        </div>
        <div className="camera-stat camera-stat--slate">
          <div className="camera-stat__value">{roomCount}</div>
          <div className="camera-stat__label">
            <Link href="/camera-rooms" className="camera-link-btn">Xonalar →</Link>
          </div>
        </div>
      </div>

      <div className="camera-page-top">
        <div className="tabs">
          <button type="button" className={`tab${tab === 'live' ? ' active' : ''}`} onClick={() => setTab('live')}>
            📺 Jonli ko&apos;rish
          </button>
          <button type="button" className={`tab${tab === 'devices' ? ' active' : ''}`} onClick={() => setTab('devices')}>
            📹 Qurilmalar
          </button>
          <button type="button" className={`tab${tab === 'agent' ? ' active' : ''}`} onClick={() => setTab('agent')}>
            💻 PC agent
          </button>
        </div>
        <div className="camera-page-top__actions">
          {canManage && tab === 'agent' && (
            <ToolbarAddButton
              label="Agent token"
              onClick={() => { setShowAgentModal(true); setCreatedToken(null); }}
            />
          )}
        </div>
      </div>

      {loading ? (<div className="card card-pad" style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
          <Spinner size={36} label="Yuklanmoqda..."/>
        </div>) : tab === 'live' ? (liveCameras.length === 0 ? (<EmptyBlock icon="📹" title="Jonli kamera yo'q" text="PC agentni ishga tushiring, kameralar avtomatik topiladi. Keyin login/parol kiriting." action={canManage && (<button type="button" className="btn" onClick={() => setTab('devices')}>
                  Qurilmalarni ko'rish
                </button>)}/>) : (<div className="camera-grid">
            {liveCameras.map((c) => (<CameraFeed key={c.id} orgId={orgId} camera={c} onExpand={() => setExpandedCamera(c)}/>))}
          </div>)) : tab === 'devices' ? (cameras.length === 0 ? (<EmptyBlock icon="🔍" title="Kamera topilmadi" text="Filial PC da agent ishga tushiring — tarmoq avtomatik skanerlanadi (ONVIF / Hikvision)." action={canManage && (<button type="button" className="btn" onClick={() => setTab('agent')}>
                  Agent sozlash
                </button>)}/>) : (<DataTable toolbar={<div className="attendance-table-toolbar">
                <span className="attendance-table-toolbar__meta">{cameras.length} ta kamera</span>
                {needsAuth > 0 && (<span className="text-warn">{needsAuth} tasiga parol kerak</span>)}
              </div>}>
            <thead>
              <tr>
                <th>Nomi</th>
                <th>IP manzil</th>
                <th>Vendor</th>
                <th>Holat</th>
                {canManage && <th style={{ width: 120 }}>Amallar</th>}
              </tr>
            </thead>
            <tbody>
              {cameras.map((c) => (<tr key={c.id}>
                  <td>
                    <div className="cell-primary">{c.name}</div>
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
          </DataTable>)) : (<>
          {agents.length > 0 && (<div className="camera-agent-grid">
              {agents.map((a) => (<div key={a.id} className="camera-agent-card">
                  <div className="camera-agent-card__head">
                    <div>
                      <div className="camera-agent-card__name">💻 {a.name}</div>
                      <div className="camera-agent-card__meta">
                        {a.hostname ?? 'Hostname noma\'lum'}
                      </div>
                    </div>
                    <StatusBadge online={a.isOnline}/>
                  </div>
                  <div className="camera-agent-card__stats">
                    <span>📹 {a.cameraCount} kamera</span>
                  </div>
                </div>))}
            </div>)}

          {agents.length === 0 && (<EmptyBlock icon="💻" title="Agent o'rnatilmagan" text="Filial kompyuterida agent ishga tushiring. Token yarating va config.json ga qo'ying." action={canManage && (<button type="button" className="btn" onClick={() => { setShowAgentModal(true); setCreatedToken(null); }}>
                    Token yaratish
                  </button>)}/>)}

          <div className="camera-setup">
            <div className="camera-setup__head">O&apos;rnatish yo&apos;riqnomasi</div>
            <pre className="camera-setup__code">{`# Python agent (tavsiya — Windows EXE)
cd apps/camera-agent/python
copy config.example.json config.json

# config.json
{
  "apiUrl": "${getApiUrl()}",
  "agentToken": "<webdan_olgan_token>"
}

python -m avtomaktab_camera_agent

# EXE yig'ish: build.bat → release/AvtomaktabCameraAgent.exe`}</pre>
          </div>
          {agentsOnline > 0 && (<p style={{ marginTop: 12, fontSize: 13, color: 'var(--text-muted)' }}>
              {agentsOnline}/{agents.length} agent hozir onlayn
            </p>)}
        </>)}

      {expandedCamera && (<CameraViewerModal orgId={orgId} camera={expandedCamera} onClose={() => setExpandedCamera(null)}/>)}

      {showAgentModal && (
        <Modal
          title="PC agent token"
          subtitle={createdToken ? 'Token faqat bir marta ko‘rsatiladi.' : 'Agent nomini kiriting.'}
          onClose={() => setShowAgentModal(false)}
          footer={createdToken ? (
            <button type="button" className="btn btn-primary" onClick={() => setShowAgentModal(false)}>Yopish</button>
          ) : (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowAgentModal(false)}>Bekor</button>
              <button type="button" className="btn btn-primary" onClick={createAgent} disabled={!newAgentName.trim()}>Yaratish</button>
            </>
          )}
        >
          {createdToken ? (
            <FormSection title="Token">
              <p className="form-modal__hint">Nusxalab saqlang:</p>
              <textarea className="input" readOnly value={createdToken} rows={3} style={{ fontFamily: 'monospace', fontSize: 12 }}/>
            </FormSection>
          ) : (
            <FormSection title="Asosiy">
              <div>
                <label className="field-label">Agent nomi</label>
                <input className="input" value={newAgentName} onChange={(e) => setNewAgentName(e.target.value)} placeholder="Asosiy ofis PC" autoFocus/>
              </div>
            </FormSection>
          )}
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
              <button type="button" className="btn btn-primary" onClick={saveCredentials} disabled={!credForm.password}>Saqlash</button>
            </>
          )}
        >
          <FormSection title="Kirish">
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
