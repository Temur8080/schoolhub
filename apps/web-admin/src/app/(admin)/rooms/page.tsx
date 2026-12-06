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
import { formatGroupName } from '@/lib/format-text';

interface EquipmentItem {
  name: string;
  qty: number;
}

interface RoomEquipment {
  items?: EquipmentItem[];
  /** Eski format */
  extras?: EquipmentItem[];
  desks?: number;
  tables?: number;
  chairs?: number;
  boards?: number;
  cabinets?: number;
  computers?: number;
  projectors?: number;
}

type RoomKind = 'CLASSROOM' | 'LAB' | 'GYM' | 'OTHER';

const ROOM_KIND_LABELS: Record<RoomKind, string> = {
  CLASSROOM: 'Sinf xonasi',
  LAB: 'Laboratoriya',
  GYM: 'Sport zal',
  OTHER: 'Boshqa',
};

interface Room {
  id: string;
  name: string;
  kind: RoomKind;
  capacity?: number | null;
  equipment?: RoomEquipment | null;
  classes: Array<{ id: string; name: string }>;
  responsibleStaff?: {
    id: string;
    firstName: string;
    lastName: string;
    middleName?: string | null;
    role?: string;
    position?: string | null;
  } | null;
  camera?: {
    id: string;
    name: string;
    ipAddress?: string;
    credentialsSet: boolean;
    isOnline: boolean;
  } | null;
}

interface CameraOption {
  id: string;
  name: string;
  ipAddress?: string | null;
}

interface StaffOption {
  id: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  role: string;
  position?: string | null;
  isActive?: boolean;
}

const DEFAULT_EQUIPMENT_NAMES = [
  'Parta',
  'Stol',
  'Stul',
  'Doska',
  'Shkaf',
  'Kompyuter',
  'Proyektor',
] as const;

const LEGACY_KEYS: Array<{ key: keyof RoomEquipment; label: string }> = [
  { key: 'desks', label: 'Parta' },
  { key: 'tables', label: 'Stol' },
  { key: 'chairs', label: 'Stul' },
  { key: 'boards', label: 'Doska' },
  { key: 'cabinets', label: 'Shkaf' },
  { key: 'computers', label: 'Kompyuter' },
  { key: 'projectors', label: 'Proyektor' },
];

function defaultItems(): EquipmentItem[] {
  return DEFAULT_EQUIPMENT_NAMES.map((name) => ({ name, qty: 0 }));
}

function parseItems(raw?: RoomEquipment | null): EquipmentItem[] {
  if (!raw) return defaultItems();

  if (Array.isArray(raw.items) && raw.items.length > 0) {
    return raw.items.map((item) => ({
      name: String(item?.name ?? '').trim().slice(0, 80),
      qty: Math.min(Math.max(0, Math.floor(Number(item?.qty) || 0)), 9999),
    })).filter((item) => item.name.length > 0);
  }

  const fromLegacy: EquipmentItem[] = [];
  for (const { key, label } of LEGACY_KEYS) {
    const n = Number(raw[key]);
    if (Number.isFinite(n) && n > 0) {
      fromLegacy.push({ name: label, qty: Math.min(Math.floor(n), 9999) });
    }
  }
  if (Array.isArray(raw.extras)) {
    for (const item of raw.extras) {
      const name = String(item?.name ?? '').trim().slice(0, 80);
      const qty = Math.min(Math.max(0, Math.floor(Number(item?.qty) || 0)), 9999);
      if (name) fromLegacy.push({ name, qty });
    }
  }

  if (fromLegacy.length === 0) return defaultItems();

  const byName = new Map<string, EquipmentItem>();
  for (const name of DEFAULT_EQUIPMENT_NAMES) {
    byName.set(name.toLocaleLowerCase('uz'), { name, qty: 0 });
  }
  for (const item of fromLegacy) {
    const key = item.name.toLocaleLowerCase('uz');
    byName.set(key, { name: item.name, qty: item.qty });
  }
  return [...byName.values()];
}

function equipmentTypeCount(eq?: RoomEquipment | null): number {
  return parseItems(eq).filter((item) => item.qty > 0).length;
}

function hasAnyEquipment(eq?: RoomEquipment | null): boolean {
  return equipmentTypeCount(eq) > 0;
}

function staffLabel(s: { firstName: string; lastName: string; middleName?: string | null }): string {
  return [s.firstName, s.lastName, s.middleName].filter(Boolean).join(' ').trim();
}

const emptyForm = {
  name: '',
  kind: 'CLASSROOM' as RoomKind,
  capacity: '',
  cameraId: '',
  responsibleStaffId: '',
  items: defaultItems(),
};

function CameraStatus({ online, needsAuth }: {
  online: boolean;
  needsAuth?: boolean;
}) {
  if (needsAuth) {
    return <span className="camera-badge camera-badge--warn">Parol kerak</span>;
  }
  return (
    <span className={`camera-badge ${online ? 'camera-badge--live' : 'camera-badge--offline'}`}>
      {online ? '● Jonli' : '○ Offline'}
    </span>
  );
}

export default function RoomsPage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const canManage = ['DIRECTOR', 'MODERATOR', 'HEAD_TEACHER', 'SUPER_ADMIN'].includes(user?.role || '');
  const { branchQuery, createBranchId } = useBranchContext();
  const branchQ = branchQuery;
  const [rooms, setRooms] = useState<Room[]>([]);
  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditingRoom] = useState<Room | null>(null);
  const [viewing, setViewing] = useState<Room | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!orgId) return;
    // Kamera/xodim ro‘yxatini ko‘rish huquqi bo‘lmasa ham xonalar ochilaversin.
    const [rms, cams, staffList] = await Promise.all([
      api<Room[]>(`/organizations/${orgId}/rooms${branchQ}`),
      api<CameraOption[]>(`/organizations/${orgId}/cameras${branchQ}`).catch(() => [] as CameraOption[]),
      api<StaffOption[]>(`/organizations/${orgId}/staff${branchQ}`).catch(() => [] as StaffOption[]),
    ]);
    setRooms(rms);
    setCameras(cams);
    setStaff(staffList.filter((s) => s.isActive !== false));
    setLoading(false);
  }, [orgId, branchQ]);

  useEffect(() => {
    setLoading(true);
    load().catch(console.error);
  }, [load]);

  useEffect(() => {
    if (!showModal) return;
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

  const openModal = (room?: Room) => {
    setViewing(null);
    setEditingRoom(room ?? null);
    setForm({
      name: room?.name ?? '',
      kind: room?.kind ?? 'CLASSROOM',
      capacity: room?.capacity ? String(room.capacity) : '',
      cameraId: room?.camera?.id ?? '',
      responsibleStaffId: room?.responsibleStaff?.id ?? '',
      items: parseItems(room?.equipment),
    });
    setError('');
    setShowModal(true);
  };

  const openView = (room: Room) => {
    if (showModal || saving) return;
    setViewing(room);
  };

  const closeModal = () => {
    if (saving) return;
    setShowModal(false);
    setEditingRoom(null);
    setError('');
  };

  const addItem = () => {
    setForm((prev) => ({
      ...prev,
      items: [...prev.items, { name: '', qty: 0 }],
    }));
  };

  const updateItem = (index: number, patch: Partial<EquipmentItem>) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));
  };

  const removeItem = (index: number) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const save = async () => {
    if (!orgId || !form.name.trim() || saving) return;
    setSaving(true);
    setError('');
    const body = {
      name: form.name.trim(),
      kind: form.kind,
      ...(form.capacity ? { capacity: Number(form.capacity) } : {}),
      cameraId: form.cameraId,
      responsibleStaffId: form.responsibleStaffId,
      ...(editing ? {} : { branchId: createBranchId || undefined }),
      equipment: {
        items: form.items
          .map((item) => ({
            name: item.name.trim().slice(0, 80),
            qty: item.qty,
          }))
          .filter((item) => item.name.length > 0 && item.qty > 0),
      },
    };
    try {
      if (editing) {
        await api(`/organizations/${orgId}/rooms/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      } else {
        await api(`/organizations/${orgId}/rooms`, {
          method: 'POST',
          body: JSON.stringify(body),
        });
      }
      setShowModal(false);
      setEditingRoom(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Saqlashda xatolik');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!orgId) return;
    try {
      await api(`/organizations/${orgId}/rooms/${id}`, { method: 'DELETE' });
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'O‘chirib bo‘lmadi');
    }
    await load();
  };

  const withCamera = rooms.filter((r) => r.camera).length;
  const withGroup = rooms.filter((r) => r.classes.length > 0).length;
  const withEquipment = rooms.filter((r) => hasAnyEquipment(r.equipment)).length;

  if (!orgId) {
    return <div className="card card-pad">Tashkilot topilmadi</div>;
  }

  return (
    <div>
      <PageHeader
        title="Xonalar"
        actions={canManage ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal()}>
            Xona qo‘shish
          </button>
        ) : undefined}
      >
        <div className="page-head__stats">
          <div className="page-head__stat"><strong>{rooms.length}</strong><span>Jami xona</span></div>
          <div className="page-head__stat"><strong>{withGroup}</strong><span>Sinf bog‘langan</span></div>
          <div className="page-head__stat"><strong>{withCamera}</strong><span>Kamera bog‘langan</span></div>
          <div className="page-head__stat"><strong>{withEquipment}</strong><span>Jihoz yozilgan</span></div>
        </div>
      </PageHeader>

      {loading ? (
        <div className="card card-pad" style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
          <Spinner size={36} label="Yuklanmoqda..." />
        </div>
      ) : rooms.length === 0 ? (
        <div className="card">
          <div className="camera-empty">
            <div className="camera-empty__icon">🏫</div>
            <div className="camera-empty__title">Xona yo&apos;q</div>
            <p className="camera-empty__text">
              Xona yarating. Sinfga xonani «Sinflar» bo‘limida biriktirasiz, kamerani esa shu yerda.
            </p>
            {canManage && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal()}>
                Xona qo‘shish
              </button>
            )}
          </div>
        </div>
      ) : (
        <DataTable toolbar={(
          <div className="attendance-table-toolbar">
            <span className="attendance-table-toolbar__meta">{rooms.length} ta xona</span>
          </div>
        )}
        >
          <thead>
            <tr>
              <th className="col-no">№</th>
              <th>Xona</th>
              <th>Turi</th>
              <th>Sig‘im</th>
              <th>Sinf</th>
              <th>Mas’ul</th>
              <th>Jihozlar</th>
              <th>Kamera</th>
              <th>Holat</th>
              {canManage && <th style={{ width: 100 }}>Amallar</th>}
            </tr>
          </thead>
          <tbody>
            {rooms.map((r, i) => {
              const typeCount = equipmentTypeCount(r.equipment);
              return (
              <tr
                key={r.id}
                className="attendance-row-clickable"
                onClick={() => openView(r)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openView(r);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <td className="col-no">{i + 1}</td>
                <td>
                  <div className="camera-room-name">
                    <span className="camera-room-name__icon">🏫</span>
                    <span className="cell-primary">{r.name}</span>
                  </div>
                </td>
                <td>{ROOM_KIND_LABELS[r.kind] ?? r.kind}</td>
                <td>{r.capacity ?? <span className="text-muted">—</span>}</td>
                <td>
                  {r.classes.length ? (
                    r.classes.map((c) => (
                      <span key={c.id} className="camera-badge camera-badge--vendor" style={{ marginRight: 4 }}>{formatGroupName(c.name)}</span>
                    ))
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td>
                  {r.responsibleStaff ? (
                    <span className="cell-primary">{staffLabel(r.responsibleStaff)}</span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td>
                  {typeCount > 0 ? (
                    <span className="cell-primary">{typeCount}</span>
                  ) : (
                    <span className="text-muted">0</span>
                  )}
                </td>
                <td>
                  {r.camera ? (
                    <div>
                      <div className="cell-primary">{r.camera.name}</div>
                      {r.camera.ipAddress && (
                        <code style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.camera.ipAddress}</code>
                      )}
                    </div>
                  ) : (
                    <span className="text-muted">Kamera tanlanmagan</span>
                  )}
                </td>
                <td>
                  {r.camera ? (
                    <CameraStatus online={r.camera.isOnline} needsAuth={!r.camera.credentialsSet} />
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                {canManage && (
                  <td onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    <RowActions
                      onEdit={() => openModal(r)}
                      onDelete={() => remove(r.id)}
                      confirmMessage={`"${r.name}" xonasini o‘chirasizmi? Unga bog‘langan sinflar xonasiz qoladi.`}
                    />
                  </td>
                )}
              </tr>
              );
            })}
          </tbody>
        </DataTable>
      )}

      {viewing && !showModal && (
        <Modal
          title={viewing.name}
          subtitle="Xona ma’lumotlari"
          onClose={() => setViewing(null)}
          size="md"
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setViewing(null)}>Yopish</button>
              {canManage && (
                <button type="button" className="btn btn-primary" onClick={() => openModal(viewing)}>
                  Tahrirlash
                </button>
              )}
            </>
          )}
        >
          <FormSection title="Asosiy">
            <div className="org-modal__info-grid">
              <div className="org-modal__info-item">
                <span className="org-modal__info-label">Xona</span>
                <span className="org-modal__info-value">{viewing.name}</span>
              </div>
              <div className="org-modal__info-item">
                <span className="org-modal__info-label">Turi</span>
                <span className="org-modal__info-value">{ROOM_KIND_LABELS[viewing.kind] ?? viewing.kind}</span>
              </div>
              <div className="org-modal__info-item">
                <span className="org-modal__info-label">Sig‘im</span>
                <span className="org-modal__info-value">{viewing.capacity ?? '—'}</span>
              </div>
              <div className="org-modal__info-item">
                <span className="org-modal__info-label">Sinf</span>
                <span className="org-modal__info-value">{viewing.classes.map((c) => formatGroupName(c.name)).join(', ') || '—'}</span>
              </div>
              <div className="org-modal__info-item">
                <span className="org-modal__info-label">Mas’ul xodim</span>
                <span className="org-modal__info-value">
                  {viewing.responsibleStaff ? staffLabel(viewing.responsibleStaff) : '—'}
                </span>
              </div>
              <div className="org-modal__info-item">
                <span className="org-modal__info-label">Lavozim</span>
                <span className="org-modal__info-value">
                  {viewing.responsibleStaff?.position || '—'}
                </span>
              </div>
            </div>
          </FormSection>

          <FormSection title="Kamera">
            {viewing.camera ? (
              <div className="org-modal__info-grid">
                <div className="org-modal__info-item">
                  <span className="org-modal__info-label">Nomi</span>
                  <span className="org-modal__info-value">{viewing.camera.name}</span>
                </div>
                <div className="org-modal__info-item">
                  <span className="org-modal__info-label">IP</span>
                  <span className="org-modal__info-value">
                    {viewing.camera.ipAddress ? (
                      <code style={{ fontSize: 13 }}>{viewing.camera.ipAddress}</code>
                    ) : '—'}
                  </span>
                </div>
                <div className="org-modal__info-item">
                  <span className="org-modal__info-label">Holat</span>
                  <span className="org-modal__info-value">
                    <CameraStatus
                      online={viewing.camera.isOnline}
                      needsAuth={!viewing.camera.credentialsSet}
                    />
                  </span>
                </div>
              </div>
            ) : (
              <p className="form-modal__hint" style={{ margin: 0 }}>Kamera tanlanmagan</p>
            )}
          </FormSection>

          <FormSection title="Jihozlar">
            {(() => {
              const items = parseItems(viewing.equipment).filter((item) => item.qty > 0);
              if (items.length === 0) {
                return <p className="form-modal__hint" style={{ margin: 0 }}>Jihoz yozilmagan</p>;
              }
              return (
                <div className="room-equip-extras__list">
                  {items.map((item) => (
                    <div key={item.name} className="room-view-equip-row">
                      <span>{item.name}</span>
                      <strong>{item.qty}</strong>
                    </div>
                  ))}
                </div>
              );
            })()}
          </FormSection>
        </Modal>
      )}

      {showModal && (
        <Modal
          title={editing ? 'Xonani tahrirlash' : 'Yangi xona'}
          subtitle={editing ? editing.name : 'Nom, tur, sig‘im, mas’ul, kamera va jihozlarni kiriting.'}
          onClose={closeModal}
          size="md"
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
              <input
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Masalan: 204-xona"
                autoFocus
                disabled={saving}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void save();
                }}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label className="field-label">Turi</label>
                <select
                  className="select"
                  value={form.kind}
                  onChange={(e) => setForm({ ...form, kind: e.target.value as RoomKind })}
                  disabled={saving}
                >
                  {(Object.keys(ROOM_KIND_LABELS) as RoomKind[]).map((k) => (
                    <option key={k} value={k}>{ROOM_KIND_LABELS[k]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">Sig‘im (o‘rin)</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={500}
                  value={form.capacity}
                  onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                  disabled={saving}
                />
              </div>
            </div>
            <p className="form-modal__hint" style={{ margin: 0 }}>
              Sinfni xonaga{' '}
              <Link href="/groups" className="camera-link-btn" onClick={closeModal}>Sinflar</Link>
              {' '}bo‘limida, sinf oynasidagi «Xona» maydonidan biriktirasiz.
            </p>
            <div>
              <label className="field-label">Mas’ul xodim</label>
              <select
                className="select"
                value={form.responsibleStaffId}
                onChange={(e) => setForm({ ...form, responsibleStaffId: e.target.value })}
                disabled={saving || staff.length === 0}
              >
                <option value="">{staff.length ? 'Tanlanmagan' : 'Avval xodim qo‘shing'}</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {staffLabel(s)}{s.position ? ` — ${s.position}` : ''}
                  </option>
                ))}
              </select>
              {staff.length === 0 && (
                <p className="form-modal__hint">
                  Xodim yo&apos;q.{' '}
                  <Link href="/staff" className="camera-link-btn" onClick={closeModal}>
                    Xodimlar →
                  </Link>
                </p>
              )}
            </div>
            <div>
              <label className="field-label">Kamera</label>
              <select
                className="select"
                value={form.cameraId}
                onChange={(e) => setForm({ ...form, cameraId: e.target.value })}
                disabled={saving || cameras.length === 0}
              >
                <option value="">{cameras.length ? 'Tanlanmagan' : 'Avval kamera ulang'}</option>
                {cameras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.ipAddress ? ` (${c.ipAddress})` : ''}
                  </option>
                ))}
              </select>
              {cameras.length === 0 && (
                <p className="form-modal__hint">
                  Kamera yo&apos;q.{' '}
                  <Link href="/cameras" className="camera-link-btn" onClick={closeModal}>
                    Kameralar →
                  </Link>
                </p>
              )}
            </div>
          </FormSection>

          <FormSection title="Xona jihozlari">
            <div className="room-equip-extras">
              <div className="room-equip-extras__head">
                <p className="form-modal__hint" style={{ margin: 0 }}>
                  Jihoz nomini va sonini yozing. Keraksizini o‘chirish mumkin.
                </p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addItem} disabled={saving}>
                  + Jihoz qo‘shish
                </button>
              </div>
              <div className="room-equip-extras__list">
                {form.items.map((item, index) => (
                  <div key={index} className="room-equip-extra-row">
                    <input
                      className="input"
                      value={item.name}
                      placeholder="Jihoz nomi"
                      disabled={saving}
                      onChange={(e) => updateItem(index, { name: e.target.value })}
                    />
                    <input
                      className="input room-equip-extra-row__qty"
                      inputMode="numeric"
                      value={item.qty || ''}
                      placeholder="0"
                      disabled={saving}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '');
                        updateItem(index, { qty: digits === '' ? 0 : Math.min(Number(digits), 9999) });
                      }}
                    />
                    <button
                      type="button"
                      className="icon-btn icon-btn-delete"
                      title="O‘chirish"
                      aria-label="O‘chirish"
                      disabled={saving}
                      onClick={() => removeItem(index)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </FormSection>
        </Modal>
      )}
    </div>
  );
}
