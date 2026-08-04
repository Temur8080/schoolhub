'use client';
import { useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { soleBranchId } from '@/lib/branch-ui';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import StaffScheduleModal from '@/components/StaffScheduleModal';
import { ORG_PERMISSIONS, PERMISSION_LABELS, STAFF_ROLE_OPTIONS, ROLE_LABELS, Permission, } from '@/lib/permissions';
interface StaffMember {
    id: string;
    phone: string;
    login?: string;
    firstName: string;
    lastName: string;
    middleName?: string;
    role: string;
    position?: string;
    permissions: Permission[];
    isActive: boolean;
    isAccessLocked: boolean;
    onboardingStatus?: string;
    passportSeries?: string;
    passportNumber?: string;
    branchId?: string | null;
    branch?: {
        id: string;
        name: string;
    } | null;
    profilePhotoBase64?: string | null;
}
interface PendingStaff {
    id: string;
    login?: string;
    firstName: string;
    lastName: string;
    middleName?: string;
    phone: string;
    passportSeries?: string;
    passportNumber?: string;
    role: string;
    position?: string;
    faceIdEnrolled: boolean;
    profilePhotoBase64?: string | null;
    profileCompletedAt?: string;
}
const emptyCreateForm = {
    firstName: '',
    lastName: '',
    phone: '',
    login: '',
    password: '',
    role: 'REGISTRAR',
    position: '',
    branchId: '',
    permissions: [] as Permission[],
};
const emptyEditForm = {
    firstName: '',
    lastName: '',
    middleName: '',
    phone: '',
    role: 'REGISTRAR',
    position: '',
    permissions: [] as Permission[],
    isActive: true,
    isAccessLocked: false,
    newPassword: '',
    branchId: '',
};
export default function StaffPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const [staff, setStaff] = useState<StaffMember[]>([]);
    const [pending, setPending] = useState<PendingStaff[]>([]);
    const [createForm, setCreateForm] = useState(emptyCreateForm);
    const [editForm, setEditForm] = useState(emptyEditForm);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [showAdd, setShowAdd] = useState(false);
    const [editing, setEditing] = useState<StaffMember | null>(null);
    const [scheduleStaff, setScheduleStaff] = useState<StaffMember | null>(null);
    const { branches, activeBranchId, showBranchColumn, createBranchId, } = useBranchContext();
    function load() {
        if (!orgId)
            return;
        const params = activeBranchId ? `?branchId=${activeBranchId}` : '';
        api<StaffMember[]>(`/organizations/${orgId}/staff${params}`).then(setStaff).catch((e) => setError(e.message));
        api<PendingStaff[]>(`/organizations/${orgId}/staff/pending-approval`).then(setPending).catch(console.error);
    }
    useEffect(() => { load(); }, [orgId, activeBranchId]);
    useEffect(() => {
        if (branches.length === 1) {
            setCreateForm((f) => ({ ...f, branchId: soleBranchId(branches) }));
        }
    }, [branches]);
    useEffect(() => {
        if (!showAdd && !editing)
            return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !loading) {
                setShowAdd(false);
                setEditing(null);
            }
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [showAdd, editing, loading]);
    function togglePerm(list: Permission[], p: Permission): Permission[] {
        return list.includes(p) ? list.filter((x) => x !== p) : [...list, p];
    }
    function openCreate() {
        setError('');
        setCreateForm({
            ...emptyCreateForm,
            branchId: branches.length === 1 ? soleBranchId(branches) : '',
        });
        setShowAdd(true);
    }
    function openEdit(s: StaffMember) {
        setError('');
        setEditing(s);
        setEditForm({
            firstName: s.firstName,
            lastName: s.lastName,
            middleName: s.middleName ?? '',
            phone: s.phone,
            role: s.role,
            position: s.position ?? '',
            permissions: [...(s.permissions ?? [])],
            isActive: s.isActive,
            isAccessLocked: s.isAccessLocked,
            newPassword: '',
            branchId: s.branchId ?? s.branch?.id ?? (branches.length === 1 ? soleBranchId(branches) : ''),
        });
    }
    async function handleCreate(e: React.FormEvent) {
        e.preventDefault();
        if (!orgId)
            return;
        setLoading(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/staff`, {
                method: 'POST',
                body: JSON.stringify({
                    firstName: createForm.firstName.trim(),
                    lastName: createForm.lastName.trim(),
                    phone: createForm.phone.trim() || undefined,
                    login: createForm.login,
                    password: createForm.password,
                    role: createForm.role,
                    position: createForm.position || undefined,
                    branchId: createForm.branchId || createBranchId || undefined,
                    permissions: createForm.permissions.length ? createForm.permissions : undefined,
                }),
            });
            setCreateForm(emptyCreateForm);
            setShowAdd(false);
            load();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setLoading(false);
        }
    }
    async function handleUpdate(e: React.FormEvent) {
        e.preventDefault();
        if (!orgId || !editing)
            return;
        setLoading(true);
        setError('');
        try {
            const body: Record<string, unknown> = {
                firstName: editForm.firstName.trim(),
                lastName: editForm.lastName.trim(),
                middleName: editForm.middleName.trim(),
                phone: editForm.phone.trim(),
                role: editForm.role,
                position: editForm.position.trim() || editForm.role,
                permissions: editForm.permissions,
                isActive: editForm.isActive,
                isAccessLocked: editForm.isAccessLocked,
                branchId: editForm.branchId || soleBranchId(branches) || null,
            };
            if (editForm.newPassword.trim().length >= 6) {
                body.password = editForm.newPassword.trim();
            }
            await api(`/organizations/${orgId}/staff/${editing.id}`, {
                method: 'PATCH',
                body: JSON.stringify(body),
            });
            setEditing(null);
            load();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setLoading(false);
        }
    }
    async function approveStaff(staffId: string) {
        if (!orgId)
            return;
        await api(`/organizations/${orgId}/staff/${staffId}/approve`, { method: 'POST' });
        load();
    }
    async function deleteStaff(staffId: string) {
        if (!orgId)
            return;
        if (!confirm("Hodim va unga bog'liq barcha ma'lumotlar o'chiriladi. Davom etasizmi?"))
            return;
        try {
            await api(`/organizations/${orgId}/staff/${staffId}`, { method: 'DELETE' });
            load();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : "O'chirishda xatolik");
        }
    }
    if (!orgId) {
        return <div className="alert-error">Tashkilot topilmadi — direktor hisobi bilan kiring</div>;
    }
    const rows = staff.filter((s) => s.role !== 'DIRECTOR');
    return (<PageShell className="page-shell--flow">
      {error && !showAdd && !editing && (<div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>)}

      {pending.length > 0 && (<div className="card card-pad" style={{ marginBottom: 24, borderColor: '#f59e0b' }}>
          <h3 style={{ marginTop: 0 }}>Tasdiqlash kutilmoqda ({pending.length})</h3>
          {pending.map((p) => (<div key={p.id} style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 0',
                    borderBottom: '1px solid var(--border)',
                }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <PersonCell name={`${p.firstName} ${p.lastName}`} sub={`${p.phone} · ${p.passportSeries ?? ''} ${p.passportNumber ?? ''}`} photoBase64={p.profilePhotoBase64}/>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button className="btn btn-primary btn-sm" type="button" onClick={() => approveStaff(p.id)}>
                  Faollashtirish
                </button>
              </div>
            </div>))}
        </div>)}

      <PageBody>
        <DataTable toolbar={(<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 12 }}>
              <strong>Hodimlar ro&apos;yxati</strong>
              <button type="button" className="btn btn-primary" title="Yangi hodim qo‘shish" onClick={openCreate} style={{
                width: 44,
                height: 44,
                padding: 0,
                borderRadius: 12,
                fontSize: 24,
                lineHeight: 1,
                flexShrink: 0,
            }} aria-label="Hodim qo‘shish">
                +
              </button>
            </div>)} footer={`${rows.length} ta hodim`}>
          <thead>
            <tr>
              <th>Hodim</th>
              <th>Login</th>
              <th>Lavozim</th>
              {showBranchColumn && <th>Filial</th>}
              <th>Huquqlar</th>
              <th>Holat</th>
              <th className="col-actions">Amallar</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (<tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => openEdit(s)}>
                <td>
                  <PersonCell name={`${s.firstName} ${s.lastName}`} sub={s.phone} photoBase64={s.profilePhotoBase64}/>
                </td>
                <td><code>{s.login ?? '—'}</code></td>
                <td>{s.position ?? ROLE_LABELS[s.role as keyof typeof ROLE_LABELS] ?? s.role}</td>
                {showBranchColumn && <td>{s.branch?.name ?? '—'}</td>}
                <td className="cell-muted" style={{ fontSize: 13 }}>
                  {(s.permissions?.length ?? 0) > 0
                ? `${s.permissions.length} ta huquq`
                : 'Standart rol huquqlari'}
                </td>
                <td>
                  <span className={`badge ${s.onboardingStatus === 'PENDING_APPROVAL' ? 'badge-amber'
                : s.isAccessLocked ? 'badge-gray'
                    : s.isActive ? 'badge-green' : 'badge-amber'}`}>
                    {s.onboardingStatus === 'PENDING_APPROVAL' ? 'Kutilmoqda'
                : s.onboardingStatus === 'INVITED' ? "Ro'yxatdan o'tmagan"
                    : s.isAccessLocked ? 'Bloklangan'
                        : s.isActive ? 'Faol' : 'Nofaol'}
                  </span>
                </td>
                <td className="col-actions">
                  <RowActions onEdit={() => openEdit(s)} showSchedule onSchedule={() => setScheduleStaff(s)} onDelete={() => deleteStaff(s.id)}/>
                </td>
              </tr>))}
            {!rows.length && <tr><td colSpan={7} className="empty">Hodimlar yo&apos;q</td></tr>}
          </tbody>
        </DataTable>
      </PageBody>

      {showAdd && (<div className="modal-overlay" onClick={() => !loading && setShowAdd(false)} role="presentation">
          <div className="modal-panel" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="add-staff-title">
            <div className="modal-header">
              <div>
                <h2 id="add-staff-title" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Yangi hodim</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
                  Ism, login va parol — hodim darhol faol bo‘ladi
                </p>
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)} disabled={loading}>✕</button>
            </div>

            <form onSubmit={handleCreate} className="modal-body" style={{ gap: 14 }}>
              {error && <div className="alert alert-error">{error}</div>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">Ism *</label>
                  <input className="input" placeholder="Ism" value={createForm.firstName} onChange={(e) => setCreateForm({ ...createForm, firstName: e.target.value })} required disabled={loading}/>
                </div>
                <div>
                  <label className="field-label">Familiya *</label>
                  <input className="input" placeholder="Familiya" value={createForm.lastName} onChange={(e) => setCreateForm({ ...createForm, lastName: e.target.value })} required disabled={loading}/>
                </div>
              </div>
              <div>
                <label className="field-label">Telefon</label>
                <input className="input" placeholder="+998 90 123 45 67" value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} disabled={loading}/>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">Login *</label>
                  <input className="input" placeholder="login" value={createForm.login} onChange={(e) => setCreateForm({ ...createForm, login: e.target.value })} required disabled={loading}/>
                </div>
                <div>
                  <label className="field-label">Parol *</label>
                  <input className="input" type="password" placeholder="min 6 belgi" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} required disabled={loading}/>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">Rol</label>
                  <select className="select" value={createForm.role} onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })} disabled={loading}>
                    {STAFF_ROLE_OPTIONS.map((r) => (<option key={r.value} value={r.value}>{r.label}</option>))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Lavozim *</label>
                  <input className="input" placeholder="Masalan: Registrator" value={createForm.position} onChange={(e) => setCreateForm({ ...createForm, position: e.target.value })} required disabled={loading}/>
                </div>
              </div>
              {showBranchColumn && (<div>
                  <label className="field-label">Filial</label>
                  <select className="select" value={createForm.branchId} onChange={(e) => setCreateForm({ ...createForm, branchId: e.target.value })} disabled={loading}>
                    <option value="">Tanlanmagan</option>
                    {branches.map((b) => (<option key={b.id} value={b.id}>{b.name}</option>))}
                  </select>
                </div>)}
              <div>
                <div className="field-label" style={{ marginBottom: 8 }}>Huquqlar</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
                  {ORG_PERMISSIONS.filter((p) => user?.permissions?.includes(Permission.PLATFORM_ALL) || user?.permissions?.includes(p)).map((p) => (<label key={p} style={{ display: 'flex', gap: 8, fontSize: 14 }}>
                      <input type="checkbox" checked={createForm.permissions.includes(p)} onChange={() => setCreateForm({ ...createForm, permissions: togglePerm(createForm.permissions, p) })} disabled={loading}/>
                      {PERMISSION_LABELS[p]}
                    </label>))}
                </div>
              </div>
              <button className="btn btn-primary" type="submit" disabled={loading}>
                {loading ? 'Saqlanmoqda...' : 'Qo‘shish'}
              </button>
            </form>
          </div>
        </div>)}

      {editing && (<div className="modal-overlay" onClick={() => !loading && setEditing(null)} role="presentation">
          <div className="modal-panel" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="edit-staff-title">
            <div className="modal-header">
              <div>
                <h2 id="edit-staff-title" style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Hodimni tahrirlash</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
                  {editing.login ? `Login: ${editing.login}` : `${editing.firstName} ${editing.lastName}`}
                </p>
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={loading}>✕</button>
            </div>

            <form onSubmit={handleUpdate} className="modal-body" style={{ gap: 14 }}>
              {error && <div className="alert alert-error">{error}</div>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">Ism *</label>
                  <input className="input" value={editForm.firstName} onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })} required disabled={loading}/>
                </div>
                <div>
                  <label className="field-label">Familiya *</label>
                  <input className="input" value={editForm.lastName} onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })} required disabled={loading}/>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">Otasining ismi</label>
                  <input className="input" value={editForm.middleName} onChange={(e) => setEditForm({ ...editForm, middleName: e.target.value })} disabled={loading}/>
                </div>
                <div>
                  <label className="field-label">Telefon *</label>
                  <input className="input" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} required disabled={loading}/>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">Rol</label>
                  <select className="select" value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value })} disabled={loading}>
                    {STAFF_ROLE_OPTIONS.map((r) => (<option key={r.value} value={r.value}>{r.label}</option>))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Lavozim</label>
                  <input className="input" value={editForm.position} onChange={(e) => setEditForm({ ...editForm, position: e.target.value })} disabled={loading}/>
                </div>
              </div>
              {showBranchColumn && (<div>
                  <label className="field-label">Filial</label>
                  <select className="select" value={editForm.branchId} onChange={(e) => setEditForm({ ...editForm, branchId: e.target.value })} disabled={loading}>
                    <option value="">Tanlanmagan</option>
                    {branches.map((b) => (<option key={b.id} value={b.id}>{b.name}</option>))}
                  </select>
                </div>)}
              <div>
                <label className="field-label">Yangi parol</label>
                <input className="input" type="password" placeholder="Bo'sh = o'zgarmaydi (min 6)" value={editForm.newPassword} onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })} disabled={loading}/>
              </div>
              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                  <input type="checkbox" checked={editForm.isActive} onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })} disabled={loading}/>
                  Faol
                </label>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                  <input type="checkbox" checked={editForm.isAccessLocked} onChange={(e) => setEditForm({ ...editForm, isAccessLocked: e.target.checked })} disabled={loading}/>
                  Bloklangan
                </label>
              </div>
              <div>
                <div className="field-label" style={{ marginBottom: 8 }}>Huquqlar</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
                  {ORG_PERMISSIONS.filter((p) => user?.permissions?.includes(Permission.PLATFORM_ALL) || user?.permissions?.includes(p)).map((p) => (<label key={p} style={{ display: 'flex', gap: 8, fontSize: 14 }}>
                      <input type="checkbox" checked={editForm.permissions.includes(p)} onChange={() => setEditForm({ ...editForm, permissions: togglePerm(editForm.permissions, p) })} disabled={loading}/>
                      {PERMISSION_LABELS[p]}
                    </label>))}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button className="btn btn-primary" type="submit" disabled={loading}>
                  {loading ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={loading}>
                  Bekor
                </button>
              </div>
            </form>
          </div>
        </div>)}

      {scheduleStaff && orgId && (<StaffScheduleModal orgId={orgId} staffId={scheduleStaff.id} staffName={`${scheduleStaff.firstName} ${scheduleStaff.lastName}`} onClose={() => setScheduleStaff(null)}/>)}
    </PageShell>);
}
