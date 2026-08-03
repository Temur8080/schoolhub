'use client';
import { useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext, type Branch } from '@/lib/branch-context';
import { PageHeader } from '@/components/ui/PageHeader';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { StatusBadge } from '@/components/ui/PageHeader';
const emptyForm = { name: '', address: '', phone: '' };
export default function BranchesPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const { refreshBranches } = useBranchContext();
    const [branches, setBranches] = useState<Branch[]>([]);
    const [creating, setCreating] = useState(false);
    const [editing, setEditing] = useState<Branch | null>(null);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    function load() {
        if (!orgId)
            return;
        api<Branch[]>(`/organizations/${orgId}/branches?includeInactive=true`)
            .then(setBranches)
            .catch((e) => setError(e.message));
    }
    useEffect(() => { load(); }, [orgId]);
    useEffect(() => {
        if (!creating && !editing)
            return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setCreating(false);
                setEditing(null);
            }
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [creating, editing]);
    function openCreate() {
        setForm(emptyForm);
        setError('');
        setCreating(true);
    }
    function openEdit(b: Branch) {
        setEditing(b);
        setForm({
            name: b.name,
            address: b.address ?? '',
            phone: b.phone ?? '',
        });
        setError('');
    }
    async function saveCreate() {
        if (!orgId || !form.name.trim())
            return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/branches`, {
                method: 'POST',
                body: JSON.stringify({
                    name: form.name.trim(),
                    address: form.address.trim() || undefined,
                    phone: form.phone.trim() || undefined,
                }),
            });
            setCreating(false);
            load();
            await refreshBranches();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function saveEdit() {
        if (!orgId || !editing || !form.name.trim())
            return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/branches/${editing.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    name: form.name.trim(),
                    address: form.address.trim() || undefined,
                    phone: form.phone.trim() || undefined,
                }),
            });
            setEditing(null);
            load();
            await refreshBranches();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function toggleActive(b: Branch) {
        if (!orgId)
            return;
        const next = !(b.isActive !== false);
        const label = next ? 'faollashtirish' : 'o‘chirish (nofaol)';
        if (!confirm(`«${b.name}» filialini ${label}?`))
            return;
        setError('');
        try {
            await api(`/organizations/${orgId}/branches/${b.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ isActive: next }),
            });
            load();
            await refreshBranches();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
    }
    if (!orgId) {
        return <div className="alert-error">Tashkilot topilmadi — direktor hisobi bilan kiring</div>;
    }
    return (<PageShell>
      <PageHeader title="Filiallar" description="Tashkilot filiallarini boshqarish" actions={<button type="button" className="btn btn-primary" onClick={openCreate}>
            + Filial qo&apos;shish
          </button>}/>

      {error && !creating && !editing && <div className="alert-error">{error}</div>}

      <PageBody>
        <DataTable footer={`${branches.length} ta filial`}>
          <thead>
            <tr>
              <th>Nomi</th>
              <th>Manzil</th>
              <th>Telefon</th>
              <th>O&apos;quvchilar</th>
              <th>Guruhlar</th>
              <th>Hodimlar</th>
              <th>Holat</th>
              <th className="col-actions">Amallar</th>
            </tr>
          </thead>
          <tbody>
            {branches.map((b) => {
            const active = b.isActive !== false;
            return (<tr key={b.id}>
                  <td><span className="cell-primary">{b.name}</span></td>
                  <td>{b.address || '—'}</td>
                  <td>{b.phone || '—'}</td>
                  <td>{b._count?.students ?? 0}</td>
                  <td>{b._count?.groups ?? 0}</td>
                  <td>{b._count?.users ?? 0}</td>
                  <td>
                    <StatusBadge status={active ? 'ACTIVE' : 'INACTIVE'}/>
                  </td>
                  <td className="col-actions">
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggleActive(b)}>
                        {active ? 'Nofaol' : 'Faollashtirish'}
                      </button>
                      <RowActions onEdit={() => openEdit(b)}/>
                    </div>
                  </td>
                </tr>);
        })}
            {!branches.length && (<tr><td colSpan={8} className="empty">Filiallar yo&apos;q</td></tr>)}
          </tbody>
        </DataTable>
      </PageBody>

      {(creating || editing) && (<div className="modal-overlay" onClick={() => { setCreating(false); setEditing(null); }} role="presentation">
          <div className="modal-panel" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={creating ? 'Yangi filial' : 'Filialni tahrirlash'}>
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                {creating ? 'Yangi filial' : 'Filialni tahrirlash'}
              </h2>
              <button type="button" className="btn btn-secondary" onClick={() => { setCreating(false); setEditing(null); }}>
                ✕
              </button>
            </div>
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {error && <div className="alert alert-error">{error}</div>}
              <div>
                <label className="field-label">Nomi</label>
                <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Masalan: Chilonzor filiali"/>
              </div>
              <div>
                <label className="field-label">Manzil</label>
                <input className="input" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} placeholder="Ko‘cha, tuman"/>
              </div>
              <div>
                <label className="field-label">Telefon</label>
                <input className="input" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+998901234567"/>
              </div>
              <button type="button" className="btn btn-primary" onClick={creating ? saveCreate : saveEdit} disabled={saving || !form.name.trim()}>
                {saving ? 'Saqlanmoqda...' : creating ? 'Yaratish' : 'Saqlash'}
              </button>
            </div>
          </div>
        </div>)}
    </PageShell>);
}
