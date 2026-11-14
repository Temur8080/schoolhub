'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { IconEdit, IconDelete } from '@/components/ui/ToolbarIcons';
import { PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';
import { formatDate } from '@/lib/format';
import { CloseIcon } from '@/components/ui/Modal';
interface OrgRow {
    id: string;
    name: string;
    slug: string;
    phone?: string;
    address?: string;
    region?: {
        name: string;
    };
    district?: {
        name: string;
    };
    users: Array<{
        id: string;
        firstName: string;
        lastName: string;
        phone: string;
        login?: string;
        isAccessLocked: boolean;
    }>;
    branches?: Array<{
        id: string;
        name: string;
        address?: string | null;
        phone?: string | null;
    }>;
    _count: {
        students: number;
        users: number;
    };
    subscriptionEndDate?: string | null;
    subscriptionNote?: string | null;
}
function subStatus(org: OrgRow): {
    label: string;
    cls: string;
} {
    if (!org.subscriptionEndDate)
        return { label: 'Belgilanmagan', cls: 'sub--none' };
    const end = new Date(org.subscriptionEndDate);
    const days = Math.ceil((end.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (days < 0)
        return { label: `Tugagan (${Math.abs(days)} kun oldin)`, cls: 'sub--expired' };
    if (days <= 5)
        return { label: `${days} kun qoldi`, cls: 'sub--warning' };
    return { label: `${days} kun qoldi`, cls: 'sub--ok' };
}
type ModalType = 'create' | 'subscription' | 'edit' | 'block' | 'delete';
interface ModalState {
    type: ModalType;
    org?: OrgRow;
}
interface Region {
    id: string;
    name: string;
}
export default function OrganizationsListPage() {
    const [orgs, setOrgs] = useState<OrgRow[]>([]);
    const [error, setError] = useState('');
    const [modal, setModal] = useState<ModalState | null>(null);
    function load() {
        api<OrgRow[]>('/platform/organizations')
            .then(setOrgs)
            .catch((e) => setError(e.message));
    }
    useEffect(() => { load(); }, []);
    useEffect(() => {
        try {
            if (sessionStorage.getItem('openCreateOrg') === '1') {
                sessionStorage.removeItem('openCreateOrg');
                setModal({ type: 'create' });
            }
        }
        catch {
        }
    }, []);
    return (<PageShell className="page-shell--flow">
      <PageHeader title="Tashkilotlar" description="Avtomaktablar · obuna · direktor. To‘lov/CRM kalitlari — Sozlamalar" actions={(
          <>
            <Link href="/platform/settings" className="btn btn-secondary btn-sm">
              Platform sozlamalari
            </Link>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal({ type: 'create' })}>
              Yangi tashkilot
            </button>
          </>
        )}/>

      {error && <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>}

      <PageBody>
        <DataTable footer={`${orgs.length} ta tashkilot`}>
          <thead>
            <tr>
              <th className="col-no">№</th>
              <th>Tashkilot</th>
              <th>Slug</th>
              <th>Obuna</th>
              <th>Filiallar</th>
              <th>Direktor</th>
              <th style={{ textAlign: 'center' }}>Amallar</th>
            </tr>
          </thead>
          <tbody>
            {orgs.map((o, i) => {
            const director = o.users[0];
            return (<tr key={o.id}>
                  <td className="col-no">{i + 1}</td>
                  <td>
                    <strong>{o.name}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {o._count.students} o&apos;quvchi · {o._count.users} xodim
                    </div>
                  </td>
                  <td>
                    <code style={{ fontSize: 13, cursor: 'pointer' }} title="Nusxalash" onClick={() => { navigator.clipboard.writeText(o.slug); }}>
                      {o.slug}
                    </code>
                  </td>
                  <td>
                    {(() => {
                    const s = subStatus(o);
                    return (<div>
                          <span className={`sub-badge ${s.cls}`}>{s.label}</span>
                          {o.subscriptionEndDate && (<div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                              {formatDate(o.subscriptionEndDate)}
                            </div>)}
                        </div>);
                })()}
                  </td>
                  <td className="cell-muted" style={{ fontSize: 13, maxWidth: 200 }}>
                    {(o.branches ?? []).length
                    ? (o.branches ?? []).map((b) => b.name).join(', ')
                    : '—'}
                  </td>
                  <td>
                    {director ? (<>
                        {director.firstName} {director.lastName}
                        <div style={{ fontSize: 12 }}>Login: <code>{director.login ?? '—'}</code></div>
                        <div style={{ fontSize: 12 }}>{director.phone}</div>
                      </>) : '—'}
                  </td>
                  <td>
                    <div className="org-actions">
                      <button type="button" className="org-action-btn org-action--sub" title="Obuna" aria-label="Obuna" onClick={() => setModal({ type: 'subscription', org: o })}>
                        ★
                      </button>
                      <button type="button" className="icon-btn icon-btn-edit" title="Tahrirlash" aria-label="Tahrirlash" onClick={() => setModal({ type: 'edit', org: o })}>
                        <IconEdit />
                      </button>
                      <button type="button" className={`org-action-btn ${director?.isAccessLocked ? 'org-action--unlock' : 'org-action--block'}`} title={director?.isAccessLocked ? 'Blokdan ochish' : 'Bloklash'} aria-label={director?.isAccessLocked ? 'Blokdan ochish' : 'Bloklash'} onClick={() => setModal({ type: 'block', org: o })}>
                        {director?.isAccessLocked ? '🔓' : '🔒'}
                      </button>
                      <button type="button" className="icon-btn icon-btn-delete" title="O'chirish" aria-label="O'chirish" onClick={() => setModal({ type: 'delete', org: o })}>
                        <IconDelete />
                      </button>
                    </div>
                  </td>
                </tr>);
        })}
            {!orgs.length && (<tr><td colSpan={8} className="empty empty--state">Tashkilotlar yo&apos;q</td></tr>)}
          </tbody>
        </DataTable>
      </PageBody>

      {modal?.type === 'create' && (<CreateOrgModal onClose={() => setModal(null)} onDone={() => { setModal(null); load(); }}/>)}
      {modal?.type === 'subscription' && modal.org && (<SubscriptionModal org={modal.org} onClose={() => setModal(null)} onDone={() => { setModal(null); load(); }}/>)}
      {modal?.type === 'edit' && modal.org && (<EditOrgModal org={modal.org} onClose={() => { setModal(null); load(); }} onDone={() => { setModal(null); load(); }}/>)}
      {modal?.type === 'block' && modal.org && (<BlockModal org={modal.org} onClose={() => setModal(null)} onDone={() => { setModal(null); load(); }}/>)}
      {modal?.type === 'delete' && modal.org && (<DeleteModal org={modal.org} onClose={() => setModal(null)} onDone={() => { setModal(null); load(); }}/>)}
    </PageShell>);
}
function slugToLogin(slug: string) {
    const s = slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return s ? `${s}-admin` : '';
}
const emptyCreateForm = {
    name: '',
    slug: '',
    phone: '',
    address: '',
    regionId: '',
    districtName: '',
    directorPhone: '',
    directorFirstName: '',
    directorLastName: '',
    directorLogin: '',
    directorPassword: '',
    branchNames: '',
};
function CreateOrgModal({ onClose, onDone }: {
    onClose: () => void;
    onDone: () => void;
}) {
    const [regions, setRegions] = useState<Region[]>([]);
    const [form, setForm] = useState(emptyCreateForm);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    useEffect(() => {
        api<Region[]>('/platform/regions').then(setRegions).catch(console.error);
    }, []);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !loading)
                onClose();
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [onClose, loading]);
    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const { districtName, branchNames, ...rest } = form;
            await api('/platform/organizations', {
                method: 'POST',
                body: JSON.stringify({
                    ...rest,
                    regionId: form.regionId || undefined,
                    districtName: districtName.trim() || undefined,
                    phone: phonePayload(form.phone) || undefined,
                    directorPhone: phonePayload(form.directorPhone),
                    directorLogin: form.directorLogin.trim() || undefined,
                    branches: branchNames
                        .split('\n')
                        .map((s) => s.trim())
                        .filter(Boolean)
                        .map((name) => ({ name })),
                }),
            });
            onDone();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : "Tashkilot yaratib bo'lmadi");
            setLoading(false);
        }
    }
    return (<div className="modal-overlay" onClick={onClose} role="presentation">
      <div className="modal-panel form-modal form-modal--lg" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Yangi tashkilot">
        <div className="modal-header">
          <div>
            <h2>Yangi tashkilot</h2>
            <p className="form-modal__sub">Tashkilot + direktor + filiallar</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
          <div className="form-modal__body">
          {error && <div className="alert alert-error">{error}</div>}

          <section className="form-modal__section">
          <h3 className="form-modal__section-title">Tashkilot</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Nomi <span className="req">*</span></label>
              <input className="input" placeholder="Mashal MCHJ" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required disabled={loading}/>
            </div>
            <div>
              <label className="field-label">Slug <span className="req">*</span></label>
              <input className="input" placeholder="mashal-mchj" value={form.slug} onChange={(e) => {
            const slug = e.target.value;
            const autoLogin = slugToLogin(slug);
            const prevAuto = slugToLogin(form.slug);
            const shouldAuto = !form.directorLogin || form.directorLogin === prevAuto;
            setForm({
                ...form,
                slug,
                directorLogin: shouldAuto ? autoLogin : form.directorLogin,
            });
        }} required disabled={loading}/>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Viloyat</label>
              <select className="select" value={form.regionId} onChange={(e) => setForm({ ...form, regionId: e.target.value })} disabled={loading}>
                <option value="">Tanlang</option>
                {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label">Tuman</label>
              <input className="input" placeholder="Masalan: Chilonzor tumani" value={form.districtName} onChange={(e) => setForm({ ...form, districtName: e.target.value })} disabled={loading}/>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Telefon</label>
              <PhoneInput value={form.phone} onChange={(phone) => setForm({ ...form, phone })} disabled={loading}/>
            </div>
            <div>
              <label className="field-label">Manzil</label>
              <input className="input" placeholder="Manzil" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} disabled={loading}/>
            </div>
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: 0 }}/>
          </section>
          <section className="form-modal__section">
          <h3 className="form-modal__section-title">Direktor</h3>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Ism <span className="req">*</span></label>
              <input className="input" placeholder="Ism" value={form.directorFirstName} onChange={(e) => setForm({ ...form, directorFirstName: e.target.value })} required disabled={loading}/>
            </div>
            <div>
              <label className="field-label">Familiya <span className="req">*</span></label>
              <input className="input" placeholder="Familiya" value={form.directorLastName} onChange={(e) => setForm({ ...form, directorLastName: e.target.value })} required disabled={loading}/>
            </div>
            <div>
              <label className="field-label">Telefon <span className="req">*</span></label>
              <PhoneInput value={form.directorPhone} onChange={(directorPhone) => setForm({ ...form, directorPhone })} required disabled={loading}/>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Panel login</label>
              <input className="input" name="new-org-director-login" autoComplete="off" placeholder="Bo'sh — slug-admin" value={form.directorLogin} onChange={(e) => setForm({ ...form, directorLogin: e.target.value })} disabled={loading}/>
            </div>
            <div>
              <label className="field-label">Parol <span className="req">*</span></label>
              <input className="input" type="password" name="new-org-director-password" autoComplete="new-password" placeholder="Kamida 6 belgi" value={form.directorPassword} onChange={(e) => setForm({ ...form, directorPassword: e.target.value })} required disabled={loading}/>
            </div>
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: 0 }}/>
          </section>
          <section className="form-modal__section">
          <h3 className="form-modal__section-title">Filiallar</h3>

          <div>
            <label className="field-label">Filial nomlari (har qator — bitta)</label>
            <textarea className="input" rows={3} placeholder={'Jonboy MCHJ\nYangiyer MCHJ\nAsosiy filial'} value={form.branchNames} onChange={(e) => setForm({ ...form, branchNames: e.target.value })} style={{ resize: 'vertical', fontFamily: 'inherit' }} disabled={loading}/>
            <p className="form-modal__hint">
              Bo&apos;sh qoldirsangiz — «Asosiy filial» yaratiladi
            </p>
          </div>
          </section>
          </div>
          <div className="form-modal__footer">
            <button type="button" className="modal-close" onClick={onClose} disabled={loading}>
              Bekor qilish
            </button>
            <button className="btn btn-primary" type="submit" disabled={loading}>
              {loading ? 'Yaratilmoqda...' : 'Tashkilot yaratish'}
            </button>
          </div>
        </form>
      </div>
    </div>);
}
function SubscriptionModal({ org, onClose, onDone }: {
    org: OrgRow;
    onClose: () => void;
    onDone: () => void;
}) {
    function toLocalInput(iso?: string | null) {
        if (!iso)
            return '';
        const d = new Date(iso);
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    const [endDate, setEndDate] = useState(toLocalInput(org.subscriptionEndDate));
    const [note, setNote] = useState(org.subscriptionNote ?? '');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const status = subStatus(org);
    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            await api(`/platform/organizations/${org.id}/subscription`, {
                method: 'PATCH',
                body: JSON.stringify({
                    endDate: endDate ? new Date(endDate).toISOString() : null,
                    note: note.trim() || undefined,
                }),
            });
            onDone();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik yuz berdi');
        }
        finally {
            setLoading(false);
        }
    }
    async function handleClear() {
        setLoading(true);
        try {
            await api(`/platform/organizations/${org.id}/subscription`, {
                method: 'PATCH',
                body: JSON.stringify({ endDate: null, note: '' }),
            });
            onDone();
        }
        catch {
            setLoading(false);
        }
    }
    return (<div className="modal-overlay" onClick={onClose}>
      <div className="modal-content org-modal" onClick={(e) => e.stopPropagation()}>
        <div className="org-modal__header">
          <h3>★ Obuna — {org.name}</h3>
          <button type="button" className="org-modal__close" onClick={onClose} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
        </div>
        <form onSubmit={handleSave}>
          <div className="org-modal__body">
            {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

            <div className="sub-status-card">
              <span className={`sub-badge sub-badge--lg ${status.cls}`}>{status.label}</span>
              {org.subscriptionNote && (<p className="sub-status-note">{org.subscriptionNote}</p>)}
            </div>

            <div style={{ marginTop: 16 }}>
              <label className="field-label">Obuna tugash sanasi va vaqti</label>
              <input type="datetime-local" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)}/>
              <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                Shu sanaga 5 kun qolganda har kuni ogohlantirish beriladi. Muddat tugagach tashkilot avtomatik bloklanadi.
              </p>
            </div>

            <div style={{ marginTop: 12 }}>
              <label className="field-label">Bildirish matni (ixtiyoriy)</label>
              <textarea className="input" rows={3} placeholder="Masalan: To'lov 500,000 so'm. Hisob raqami: 1234..." value={note} onChange={(e) => setNote(e.target.value)} style={{ resize: 'vertical', fontFamily: 'inherit' }}/>
            </div>
          </div>
          <div className="org-modal__footer">
            {org.subscriptionEndDate && (<button type="button" className="modal-close" onClick={handleClear} disabled={loading} style={{ marginRight: 'auto' }}>
                Tozalash
              </button>)}
            <button type="button" className="btn btn-secondary" onClick={onClose}>Bekor qilish</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </div>
    </div>);
}
function EditOrgModal({ org, onClose, onDone }: {
    org: OrgRow;
    onClose: () => void;
    onDone: () => void;
}) {
    const director = org.users[0];
    const [form, setForm] = useState({
        name: org.name,
        phone: org.phone ?? '',
        address: org.address ?? '',
        directorLogin: director?.login ?? '',
        directorPassword: '',
    });
    const [branchForm, setBranchForm] = useState({ name: '', address: '', phone: '' });
    const [branches, setBranches] = useState(org.branches ?? []);
    const [addingBranch, setAddingBranch] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    async function handleAddBranch() {
        if (!branchForm.name.trim())
            return;
        setAddingBranch(true);
        setError('');
        try {
            const created = await api<{
                id: string;
                name: string;
                address?: string | null;
                phone?: string | null;
            }>(`/organizations/${org.id}/branches`, {
                method: 'POST',
                body: JSON.stringify({
                    name: branchForm.name.trim(),
                    address: branchForm.address.trim() || undefined,
                    phone: phonePayload(branchForm.phone) || undefined,
                }),
            });
            setBranches((list) => [...list, created]);
            setBranchForm({ name: '', address: '', phone: '' });
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Filial qo‘shilmadi');
        }
        finally {
            setAddingBranch(false);
        }
    }
    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            await api(`/platform/organizations/${org.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    name: form.name,
                    phone: phonePayload(form.phone) || undefined,
                    address: form.address || undefined,
                }),
            });
            if (director && (form.directorLogin || form.directorPassword)) {
                const creds: Record<string, string> = {};
                if (form.directorLogin)
                    creds.login = form.directorLogin;
                if (form.directorPassword)
                    creds.password = form.directorPassword;
                await api(`/platform/users/${director.id}/credentials`, {
                    method: 'PATCH',
                    body: JSON.stringify(creds),
                });
            }
            onDone();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik yuz berdi');
        }
        finally {
            setLoading(false);
        }
    }
    return (<div className="modal-overlay" onClick={onClose}>
      <div className="modal-content org-modal" onClick={(e) => e.stopPropagation()}>
        <div className="org-modal__header">
          <h3>✎ Tahrirlash — {org.name}</h3>
          <button type="button" className="org-modal__close" onClick={onClose} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
        </div>
        <form onSubmit={handleSave}>
          <div className="org-modal__body">
            {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

            <div className="org-modal__form-grid">
              <div style={{ gridColumn: '1 / -1' }}>
                <label className="field-label">Nomi</label>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required/>
              </div>
              <div>
                <label className="field-label">Telefon</label>
                <PhoneInput value={form.phone} onChange={(phone) => setForm({ ...form, phone })}/>
              </div>
              <div>
                <label className="field-label">Manzil</label>
                <input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })}/>
              </div>
            </div>

            {director && (<>
                <h4 style={{ margin: '16px 0 8px', fontSize: 14 }}>Direktor login/parol</h4>
                <div className="org-modal__form-grid">
                  <div>
                    <label className="field-label">Login</label>
                    <input className="input" name="director-login" autoComplete="off" value={form.directorLogin} onChange={(e) => setForm({ ...form, directorLogin: e.target.value })}/>
                  </div>
                  <div>
                    <label className="field-label">Yangi parol</label>
                    <input className="input" type="password" name="director-new-password" autoComplete="new-password" placeholder="Bo'sh = o'zgarmaydi" value={form.directorPassword} onChange={(e) => setForm({ ...form, directorPassword: e.target.value })}/>
                  </div>
                </div>
              </>)}

            <h4 style={{ margin: '16px 0 8px', fontSize: 14 }}>Filiallar</h4>
            {branches.length > 0 ? (
              <ul style={{ margin: '0 0 12px', paddingLeft: 18, fontSize: 13 }}>
                {branches.map((b) => (
                  <li key={b.id}>
                    <strong>{b.name}</strong>
                    {(b.address || b.phone) && (
                      <span style={{ color: 'var(--text-muted)' }}>
                        {' · '}{[b.address, b.phone].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>Filial yo‘q</p>
            )}
            <div className="org-modal__form-grid">
              <div style={{ gridColumn: '1 / -1' }}>
                <label className="field-label">Yangi filial nomi</label>
                <input className="input" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} placeholder="Masalan: Chilonzor filiali"/>
              </div>
              <div>
                <label className="field-label">Manzil</label>
                <input className="input" value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })}/>
              </div>
              <div>
                <label className="field-label">Telefon</label>
                <PhoneInput value={branchForm.phone} onChange={(phone) => setBranchForm({ ...branchForm, phone })}/>
              </div>
            </div>
            <button type="button" className="btn btn-secondary" style={{ marginTop: 10, width: 44, height: 44, padding: 0, borderRadius: 12 }} disabled={addingBranch || !branchForm.name.trim()} title="Filial qo‘shish" aria-label="Filial qo‘shish" onClick={() => void handleAddBranch()}>
              {addingBranch ? '…' : '+'}
            </button>

            <p style={{ margin: '16px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              Slug, Click / Payme / Uzum / CRM:{' '}
              <Link href={`/platform/settings`}>Platform sozlamalari → Tashkilot</Link>
            </p>
          </div>
          <div className="org-modal__footer">
            <button type="button" className="modal-close" onClick={onClose}>Bekor qilish</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </div>
    </div>);
}
function BlockModal({ org, onClose, onDone }: {
    org: OrgRow;
    onClose: () => void;
    onDone: () => void;
}) {
    const director = org.users[0];
    const isLocked = director?.isAccessLocked ?? false;
    const [loading, setLoading] = useState(false);
    async function handleToggle() {
        if (!director)
            return;
        setLoading(true);
        try {
            await api(`/platform/users/${director.id}/access-lock`, {
                method: 'PATCH',
                body: JSON.stringify({ locked: !isLocked }),
            });
            onDone();
        }
        catch {
            setLoading(false);
        }
    }
    return (<div className="modal-overlay" onClick={onClose}>
      <div className="modal-content org-modal org-modal--sm" onClick={(e) => e.stopPropagation()}>
        <div className="org-modal__header">
          <h3>{isLocked ? '🔓 Blokdan ochish' : '🔒 Bloklash'}</h3>
          <button type="button" className="org-modal__close" onClick={onClose} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
        </div>
        <div className="org-modal__body" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 40, margin: '8px 0 16px' }}>{isLocked ? '🔓' : '🔒'}</div>
          <p style={{ fontSize: 15, margin: 0 }}>
            <strong>{org.name}</strong> tashkilotini{' '}
            {isLocked ? 'blokdan ochmoqchimisiz?' : 'bloklashni xohlaysizmi?'}
          </p>
          {director && (<p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '8px 0 0' }}>
              Direktor: {director.firstName} {director.lastName}
              {isLocked && <span className="badge badge-red" style={{ marginLeft: 8 }}>Bloklangan</span>}
            </p>)}
          {!isLocked && (<p style={{ fontSize: 13, color: '#dc2626', margin: '12px 0 0' }}>
              Bloklanganda direktor va barcha xodimlar tizimga kira olmaydi
            </p>)}
        </div>
        <div className="org-modal__footer">
          <button type="button" className="modal-close" onClick={onClose}>Bekor qilish</button>
          <button type="button" className={`btn ${isLocked ? 'btn-primary' : 'btn-danger'}`} onClick={handleToggle} disabled={loading || !director}>
            {loading ? 'Kutilmoqda...' : isLocked ? 'Blokdan ochish' : 'Bloklash'}
          </button>
        </div>
      </div>
    </div>);
}
function DeleteModal({ org, onClose, onDone }: {
    org: OrgRow;
    onClose: () => void;
    onDone: () => void;
}) {
    const [confirm, setConfirm] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const canDelete = confirm === org.slug;
    async function handleDelete() {
        if (!canDelete)
            return;
        setLoading(true);
        setError('');
        try {
            await api(`/platform/organizations/${org.id}`, { method: 'DELETE' });
            onDone();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'O\'chirib bo\'lmadi');
            setLoading(false);
        }
    }
    return (<div className="modal-overlay" onClick={onClose}>
      <div className="modal-content org-modal org-modal--sm" onClick={(e) => e.stopPropagation()}>
        <div className="org-modal__header org-modal__header--danger">
          <h3>O&apos;chirish — {org.name}</h3>
          <button type="button" className="org-modal__close" onClick={onClose} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
        </div>
        <div className="org-modal__body">
          {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
          <div style={{ textAlign: 'center', margin: '8px 0 16px' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>⚠️</div>
            <p style={{ fontSize: 15, margin: 0 }}>
              <strong>{org.name}</strong> tashkilotini o&apos;chirish qaytarib bo&apos;lmaydi!
            </p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '8px 0 0' }}>
              {org._count.students} o&apos;quvchi, {org._count.users} xodim, {(org.branches ?? []).length} filial o&apos;chiriladi
            </p>
          </div>
          <div>
            <label className="field-label">
              Tasdiqlash uchun <code>{org.slug}</code> yozing
            </label>
            <input className="input" placeholder={org.slug} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoFocus/>
          </div>
        </div>
        <div className="org-modal__footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Bekor qilish</button>
          <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={!canDelete || loading}>
            {loading ? 'O\'chirilmoqda...' : 'O\'chirish'}
          </button>
        </div>
      </div>
    </div>);
}
