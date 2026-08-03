'use client';
import { useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { LicenseCategorySelect } from '@/components/LicenseCategorySelect';
interface Group {
    id: string;
    name: string;
    category: string;
    maxStudents: number;
    _count: {
        students: number;
    };
    theoryTeacher?: {
        firstName: string;
        lastName: string;
    };
    leader?: {
        id: string;
        firstName: string;
        lastName: string;
    };
}
interface LeaderCandidate {
    id: string;
    firstName: string;
    lastName: string;
}
const emptyCreate = { name: '', category: 'B', maxStudents: 24, leaderId: '' };
export default function GroupsPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = ['DIRECTOR', 'MODERATOR', 'SUPER_ADMIN'].includes(user?.role ?? '');
    const { branchQuery, createBranchId, } = useBranchContext();
    const [groups, setGroups] = useState<Group[]>([]);
    const [leaders, setLeaders] = useState<LeaderCandidate[]>([]);
    const [creating, setCreating] = useState(false);
    const [editing, setEditing] = useState<Group | null>(null);
    const [createForm, setCreateForm] = useState(emptyCreate);
    const [form, setForm] = useState({ name: '', maxStudents: 24, leaderId: '' });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    function load() {
        if (!orgId)
            return;
        api<Group[]>(`/organizations/${orgId}/groups${branchQuery}`).then(setGroups).catch(console.error);
        if (canManage) {
            api<LeaderCandidate[]>(`/organizations/${orgId}/groups/leader-candidates${branchQuery}`)
                .then(setLeaders)
                .catch(console.error);
        }
    }
    useEffect(() => { load(); }, [orgId, branchQuery]);
    function openCreate() {
        setCreating(true);
        setCreateForm(emptyCreate);
        setError('');
    }
    function openEdit(g: Group) {
        setEditing(g);
        setForm({ name: g.name, maxStudents: g.maxStudents, leaderId: g.leader?.id ?? '' });
        setError('');
    }
    async function saveCreate() {
        if (!orgId)
            return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/groups`, {
                method: 'POST',
                body: JSON.stringify({
                    name: createForm.name.trim(),
                    category: createForm.category,
                    maxStudents: createForm.maxStudents,
                    leaderId: createForm.leaderId || undefined,
                    branchId: createBranchId || undefined,
                }),
            });
            setCreating(false);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function saveEdit() {
        if (!orgId || !editing)
            return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/groups/${editing.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ ...form, leaderId: form.leaderId || undefined }),
            });
            setEditing(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function deleteGroup(id: string) {
        if (!orgId)
            return;
        await api(`/organizations/${orgId}/groups/${id}`, { method: 'DELETE' });
        load();
    }
    return (<PageShell>
      <div className="attendance-top">
        <div className="attendance-top__head">
          <h1 className="attendance-top__title">Guruhlar</h1>
          <div className="attendance-top__filters">
            {canManage && (<button type="button" className="btn btn-primary" onClick={openCreate}>
                + Guruh qo&apos;shish
              </button>)}
          </div>
        </div>
        <p className="page-desc" style={{ margin: '4px 0 0' }}>Faol o&apos;quv guruhlari</p>
      </div>
      <PageBody>
        <DataTable footer={`${groups.length} ta guruh`}>
          <thead>
            <tr>
              <th>Guruh</th>
              <th>Toifa</th>
              <th>To&apos;ldirilganlik</th>
              <th>O&apos;qituvchi</th>
              <th>Guruh rahbari</th>
              <th className="col-actions">Amallar</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
            const pct = Math.round((g._count.students / g.maxStudents) * 100);
            return (<tr key={g.id}>
                  <td><span className="cell-primary">{g.name}</span></td>
                  <td><span className="badge badge-blue">{g.category}</span></td>
                  <td style={{ minWidth: 200 }}>
                    <div className="progress-bar">
                      <div className="progress-fill" style={{ width: `${pct}%` }}/>
                    </div>
                    <div className="cell-muted" style={{ marginTop: 6 }}>
                      {g._count.students} / {g.maxStudents} o&apos;quvchi ({pct}%)
                    </div>
                  </td>
                  <td>
                    {g.theoryTeacher
                    ? `${g.theoryTeacher.firstName} ${g.theoryTeacher.lastName}`
                    : '—'}
                  </td>
                  <td>
                    {g.leader
                    ? `${g.leader.firstName} ${g.leader.lastName}`
                    : 'Biriktirilmagan'}
                  </td>
                  <td className="col-actions">
                    {canManage ? (<RowActions onEdit={() => openEdit(g)} onDelete={() => deleteGroup(g.id)}/>) : '—'}
                  </td>
                </tr>);
        })}
            {!groups.length && <tr><td colSpan={6} className="empty">Guruhlar yo&apos;q</td></tr>}
          </tbody>
        </DataTable>
      </PageBody>

      {creating && (<div className="modal-overlay" onClick={() => setCreating(false)} role="presentation">
          <div className="modal-panel" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Yangi guruh</h2>
              <button type="button" className="btn btn-secondary" onClick={() => setCreating(false)}>✕</button>
            </div>
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {error && <div className="alert alert-error">{error}</div>}
              <div>
                <label className="field-label">Nomi</label>
                <input className="input" value={createForm.name} onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))} placeholder="Masalan: B-12"/>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="field-label">Toifa</label>
                  <LicenseCategorySelect
                    value={createForm.category}
                    onChange={(category) => setCreateForm((f) => ({ ...f, category }))}
                  />
                </div>
                <div>
                  <label className="field-label">Maks. o&apos;quvchilar</label>
                  <input className="input" type="number" min={1} max={24} value={createForm.maxStudents} onChange={(e) => setCreateForm((f) => ({ ...f, maxStudents: Number(e.target.value) }))}/>
                </div>
              </div>
              <div>
                <label className="field-label">Guruh rahbari</label>
                <select className="select" value={createForm.leaderId} onChange={(e) => setCreateForm((f) => ({ ...f, leaderId: e.target.value }))}>
                  <option value="">Biriktirilmagan</option>
                  {leaders.map((leader) => (<option key={leader.id} value={leader.id}>
                      {leader.firstName} {leader.lastName}
                    </option>))}
                </select>
              </div>
              <button type="button" className="btn btn-primary" onClick={saveCreate} disabled={saving || !createForm.name.trim()}>
                {saving ? 'Saqlanmoqda...' : 'Guruhni yaratish'}
              </button>
            </div>
          </div>
        </div>)}

      {editing && (<div className="modal-overlay" onClick={() => setEditing(null)} role="presentation">
          <div className="modal-panel" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Guruhni tahrirlash</h2>
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>✕</button>
            </div>
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {error && <div className="alert alert-error">{error}</div>}
              <div>
                <label className="field-label">Nomi</label>
                <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}/>
              </div>
              <div>
                <label className="field-label">Maks. o&apos;quvchilar</label>
                <input className="input" type="number" min={1} max={24} value={form.maxStudents} onChange={(e) => setForm((f) => ({ ...f, maxStudents: Number(e.target.value) }))}/>
              </div>
              <div>
                <label className="field-label">Guruh rahbari</label>
                <select className="select" value={form.leaderId} onChange={(e) => setForm((f) => ({ ...f, leaderId: e.target.value }))}>
                  <option value="">Biriktirilmagan</option>
                  {leaders.map((leader) => (<option key={leader.id} value={leader.id}>
                      {leader.firstName} {leader.lastName}
                    </option>))}
                </select>
              </div>
              <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={saving}>
                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </div>
          </div>
        </div>)}
    </PageShell>);
}
