'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { DataTable } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { Spinner } from '@/components/ui/Spinner';
import { FormSection, Modal } from '@/components/ui/Modal';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
interface CameraRoom {
    id: string;
    name: string;
    group?: {
        id: string;
        name: string;
    } | null;
    camera?: {
        id: string;
        name: string;
        ipAddress?: string;
        credentialsSet: boolean;
        isOnline: boolean;
    } | null;
}
interface GroupOption {
    id: string;
    name: string;
}
interface CameraOption {
    id: string;
    name: string;
    ipAddress?: string | null;
}
const emptyForm = { name: '', groupId: '', cameraId: '' };
function CameraStatus({ online, needsAuth }: {
    online: boolean;
    needsAuth?: boolean;
}) {
    if (needsAuth) {
        return <span className="camera-badge camera-badge--warn">Parol kerak</span>;
    }
    return (<span className={`camera-badge ${online ? 'camera-badge--live' : 'camera-badge--offline'}`}>
      {online ? '● Jonli' : '○ Offline'}
    </span>);
}
export default function CameraRoomsPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = ['DIRECTOR', 'MODERATOR', 'SUPER_ADMIN'].includes(user?.role || '');
    const { branchQuery, createBranchId } = useBranchContext();
    const branchQ = branchQuery;
    const [rooms, setRooms] = useState<CameraRoom[]>([]);
    const [groups, setGroups] = useState<GroupOption[]>([]);
    const [cameras, setCameras] = useState<CameraOption[]>([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [editing, setEditingRoom] = useState<CameraRoom | null>(null);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        if (!orgId)
            return;
        const [rms, grps, cams] = await Promise.all([
            api<CameraRoom[]>(`/organizations/${orgId}/cameras/rooms/list${branchQ}`),
            api<GroupOption[]>(`/organizations/${orgId}/groups${branchQ}`),
            api<CameraOption[]>(`/organizations/${orgId}/cameras${branchQ}`),
        ]);
        setRooms(rms);
        setGroups(grps);
        setCameras(cams);
        setLoading(false);
    }, [orgId, branchQ]);
    useEffect(() => {
        setLoading(true);
        load().catch(console.error);
    }, [load]);
    useEffect(() => {
        if (!showModal)
            return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !saving) {
                setShowModal(false);
                setEditingRoom(null);
                setError('');
            }
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [showModal, saving]);
    const openModal = (room?: CameraRoom) => {
        setEditingRoom(room ?? null);
        setForm({
            name: room?.name ?? '',
            groupId: room?.group?.id ?? '',
            cameraId: room?.camera?.id ?? '',
        });
        setError('');
        setShowModal(true);
    };
    const closeModal = () => {
        if (saving)
            return;
        setShowModal(false);
        setEditingRoom(null);
        setError('');
    };
    const save = async () => {
        if (!orgId || !form.name.trim() || saving)
            return;
        setSaving(true);
        setError('');
        const body = {
            name: form.name.trim(),
            groupId: form.groupId || undefined,
            cameraId: form.cameraId || undefined,
            branchId: createBranchId || undefined,
        };
        try {
            if (editing) {
                await api(`/organizations/${orgId}/cameras/rooms/${editing.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify(body),
                });
            }
            else {
                await api(`/organizations/${orgId}/cameras/rooms`, {
                    method: 'POST',
                    body: JSON.stringify(body),
                });
            }
            setShowModal(false);
            setEditingRoom(null);
            await load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlashda xatolik');
        }
        finally {
            setSaving(false);
        }
    };
    const remove = async (id: string) => {
        if (!orgId)
            return;
        await api(`/organizations/${orgId}/cameras/rooms/${id}`, { method: 'DELETE' });
        await load();
    };
    const withCamera = rooms.filter((r) => r.camera).length;
    const withGroup = rooms.filter((r) => r.group).length;
    const liveRooms = rooms.filter((r) => r.camera?.isOnline).length;
    if (!orgId) {
        return <div className="card card-pad">Tashkilot topilmadi</div>;
    }
    return (<div>
      <PageHeader title="Xonalar" description="Dars xonalari — guruh va kamera bog'lash"/>

      <div className="camera-stats">
        <div className="camera-stat camera-stat--blue">
          <div className="camera-stat__value">{rooms.length}</div>
          <div className="camera-stat__label">Jami xona</div>
        </div>
        <div className="camera-stat camera-stat--slate">
          <div className="camera-stat__value">{withGroup}</div>
          <div className="camera-stat__label">Guruh bog&apos;langan</div>
        </div>
        <div className="camera-stat camera-stat--amber">
          <div className="camera-stat__value">{withCamera}</div>
          <div className="camera-stat__label">Kamera bog&apos;langan</div>
        </div>
        <div className="camera-stat camera-stat--green">
          <div className="camera-stat__value">{liveRooms}</div>
          <div className="camera-stat__label">Jonli kuzatuv</div>
        </div>
      </div>

      <div className="camera-page-top">
        <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)' }}>
          Har bir xonaga o&apos;quv <strong>guruh</strong> va <strong>kamera</strong> biriktiring.
          {' '}
          <Link href="/cameras" className="camera-link-btn">Kameralar →</Link>
        </p>
        <div className="camera-page-top__actions">
          {canManage && (<button type="button" className="btn" onClick={() => openModal()}>
              + Xona qo&apos;shish
            </button>)}
        </div>
      </div>

      {loading ? (<div className="card card-pad" style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
          <Spinner size={36} label="Yuklanmoqda..."/>
        </div>) : rooms.length === 0 ? (<div className="card">
          <div className="camera-empty">
            <div className="camera-empty__icon">🏫</div>
            <div className="camera-empty__title">Xona yo&apos;q</div>
            <p className="camera-empty__text">
              Avval PC agent orqali kameralarni toping, keyin xona yarating va guruh bilan bog&apos;lang.
            </p>
            {canManage && (<button type="button" className="btn" onClick={() => openModal()}>
                Birinchi xonani qo&apos;shish
              </button>)}
          </div>
        </div>) : (<DataTable toolbar={<div className="attendance-table-toolbar">
              <span className="attendance-table-toolbar__meta">{rooms.length} ta xona</span>
            </div>}>
          <thead>
            <tr>
              <th>Xona</th>
              <th>Guruh</th>
              <th>Kamera</th>
              <th>Holat</th>
              {canManage && <th style={{ width: 100 }}>Amallar</th>}
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (<tr key={r.id}>
                <td>
                  <div className="camera-room-name">
                    <span className="camera-room-name__icon">🏫</span>
                    <span className="cell-primary">{r.name}</span>
                  </div>
                </td>
                <td>
                  {r.group ? (<span className="camera-badge camera-badge--vendor">{r.group.name}</span>) : (<span className="text-muted">—</span>)}
                </td>
                <td>
                  {r.camera ? (<div>
                      <div className="cell-primary">{r.camera.name}</div>
                      {r.camera.ipAddress && (<code style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.camera.ipAddress}</code>)}
                    </div>) : (<span className="text-muted">Kamera tanlanmagan</span>)}
                </td>
                <td>
                  {r.camera ? (<CameraStatus online={r.camera.isOnline} needsAuth={!r.camera.credentialsSet}/>) : (<span className="text-muted">—</span>)}
                </td>
                {canManage && (<td>
                    <RowActions onEdit={() => openModal(r)} onDelete={() => remove(r.id)} confirmMessage={`"${r.name}" xonasini o'chirasizmi?`}/>
                  </td>)}
              </tr>))}
          </tbody>
        </DataTable>)}

      {showModal && (
        <Modal
          title={editing ? 'Xonani tahrirlash' : 'Yangi xona'}
          subtitle={editing ? editing.name : 'Nom, guruh va kamerani tanlang.'}
          onClose={closeModal}
          size="sm"
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={closeModal} disabled={saving}>Bekor</button>
              <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving || !form.name.trim()}>
                {saving ? 'Saqlanmoqda...' : editing ? 'Saqlash' : 'Xona yaratish'}
              </button>
            </>
          )}
        >
          {error && <div className="alert alert-error">{error}</div>}
          <FormSection title="Asosiy">
            <div>
              <label className="field-label">Xona nomi</label>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Masalan: Dars xonasi 1" autoFocus disabled={saving} onKeyDown={(e) => {
                  if (e.key === 'Enter')
                      void save();
              }}/>
            </div>
            <div>
              <label className="field-label">Guruh</label>
              <select className="select" value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} disabled={saving || groups.length === 0}>
                <option value="">{groups.length ? 'Tanlanmagan' : 'Avval guruh yarating'}</option>
                {groups.map((g) => (<option key={g.id} value={g.id}>{g.name}</option>))}
              </select>
              {groups.length === 0 && (<p className="form-modal__hint">
                  Guruh yo&apos;q.{' '}
                  <Link href="/groups" className="camera-link-btn" onClick={closeModal}>
                    Guruhlar →
                  </Link>
                </p>)}
            </div>
            <div>
              <label className="field-label">Kamera</label>
              <select className="select" value={form.cameraId} onChange={(e) => setForm({ ...form, cameraId: e.target.value })} disabled={saving || cameras.length === 0}>
                <option value="">{cameras.length ? 'Tanlanmagan' : 'Avval kamera ulang'}</option>
                {cameras.map((c) => (<option key={c.id} value={c.id}>
                    {c.name}{c.ipAddress ? ` (${c.ipAddress})` : ''}
                  </option>))}
              </select>
              {cameras.length === 0 && (<p className="form-modal__hint">
                  Kamera yo&apos;q.{' '}
                  <Link href="/cameras" className="camera-link-btn" onClick={closeModal}>
                    Kameralar →
                  </Link>
                </p>)}
            </div>
          </FormSection>
        </Modal>
      )}
    </div>);
}
