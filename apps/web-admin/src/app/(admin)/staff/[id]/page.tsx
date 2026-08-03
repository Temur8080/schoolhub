'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { shouldShowBranchColumn, soleBranchId } from '@/lib/branch-ui';
import { PageShell } from '@/components/ui/DataTable';
import { ORG_PERMISSIONS, PERMISSION_LABELS, STAFF_ROLE_OPTIONS, ROLE_LABELS, Permission, } from '@/lib/permissions';
import type { UserRole } from '@avtomaktab/shared';
import { StaffPayrollPanel } from '@/components/StaffPayrollPanel';
interface StaffDetail {
    id: string;
    phone: string;
    login?: string;
    firstName: string;
    lastName: string;
    middleName?: string;
    profilePhotoBase64?: string | null;
    role: string;
    position?: string;
    permissions: Permission[];
    isActive: boolean;
    isAccessLocked: boolean;
    onboardingStatus?: string;
    faceIdEnrolled?: boolean;
    fingerprintEnrolled?: boolean;
    passportSeries?: string;
    passportNumber?: string;
    branchId?: string | null;
    branch?: {
        id: string;
        name: string;
    } | null;
}
const emptyEdit = {
    firstName: '',
    lastName: '',
    middleName: '',
    phone: '',
    role: 'REGISTRAR',
    position: '',
    permissions: [] as Permission[],
    isActive: false,
    isAccessLocked: false,
    newPassword: '',
    branchId: '',
};
const ONBOARDING_LABELS: Record<string, string> = {
    PENDING_APPROVAL: 'Tasdiqlash kutilmoqda',
    INVITED: 'Taklif qilingan',
    APPROVED: 'Tasdiqlangan',
};
function Toggle({ checked, onChange, id, }: {
    checked: boolean;
    onChange: (v: boolean) => void;
    id: string;
}) {
    return (<label className="staff-toggle" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}/>
      <span className="staff-toggle-track"/>
    </label>);
}
function Section({ title, desc, children, }: {
    title: string;
    desc?: string;
    children: React.ReactNode;
}) {
    return (<section className="staff-section">
      <div className="staff-section-head staff-section-head--plain">
        <div>
          <h2 className="staff-section-title">{title}</h2>
          {desc && <p className="staff-section-desc">{desc}</p>}
        </div>
      </div>
      <div className="staff-section-body">{children}</div>
    </section>);
}
function StaffEditSkeleton() {
    return (<PageShell className="page-shell--flow">
      <div className="staff-edit-hero" style={{ minHeight: 120 }}>
        <div className="staff-edit-hero-inner">
          <div className="staff-edit-profile">
            <div className="staff-edit-avatar staff-skeleton" style={{ width: 64, height: 64 }}/>
            <div style={{ flex: 1 }}>
              <div className="staff-skeleton" style={{ height: 24, width: 200, marginBottom: 10 }}/>
              <div className="staff-skeleton" style={{ height: 14, width: 140 }}/>
            </div>
          </div>
        </div>
      </div>
      <div className="staff-edit-layout">
        <div className="staff-edit-main">
          {[1, 2, 3].map((i) => (<div key={i} className="staff-section" style={{ minHeight: 140 }}>
              <div className="staff-section-body">
                <div className="staff-skeleton" style={{ height: 14, width: '40%', marginBottom: 16 }}/>
                <div className="staff-skeleton" style={{ height: 40, width: '100%' }}/>
              </div>
            </div>))}
        </div>
      </div>
    </PageShell>);
}
export default function StaffDetailPage() {
    const params = useParams();
    const router = useRouter();
    const user = getUser();
    const orgId = user?.organizationId;
    const staffId = params.id as string;
    const [staff, setStaff] = useState<StaffDetail | null>(null);
    const [form, setForm] = useState(emptyEdit);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [initialLoading, setInitialLoading] = useState(true);
    const [branches, setBranches] = useState<Array<{
        id: string;
        name: string;
    }>>([]);
    function togglePerm(p: Permission) {
        setForm((f) => ({
            ...f,
            permissions: f.permissions.includes(p)
                ? f.permissions.filter((x) => x !== p)
                : [...f.permissions, p],
        }));
    }
    function applyStaff(s: StaffDetail) {
        setStaff(s);
        setForm({
            firstName: s.firstName ?? '',
            lastName: s.lastName ?? '',
            middleName: s.middleName ?? '',
            phone: s.phone ?? '',
            role: s.role,
            position: s.position ?? '',
            permissions: s.permissions ?? [],
            isActive: s.isActive,
            isAccessLocked: s.isAccessLocked,
            newPassword: '',
            branchId: s.branchId ?? '',
        });
    }
    function load() {
        if (!orgId || !staffId)
            return;
        setInitialLoading(true);
        api<StaffDetail>(`/organizations/${orgId}/staff/${staffId}`)
            .then(applyStaff)
            .catch((e) => setError(e.message))
            .finally(() => setInitialLoading(false));
    }
    useEffect(() => {
        load();
    }, [orgId, staffId]);
    useEffect(() => {
        if (!orgId)
            return;
        api<Array<{
            id: string;
            name: string;
        }>>(`/organizations/${orgId}/branches`)
            .then(setBranches)
            .catch(console.error);
    }, [orgId]);
    useEffect(() => {
        if (branches.length === 1) {
            setForm((f) => ({ ...f, branchId: soleBranchId(branches) }));
        }
    }, [branches]);
    useEffect(() => {
        if (!success)
            return;
        const t = setTimeout(() => setSuccess(''), 4000);
        return () => clearTimeout(t);
    }, [success]);
    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        if (!orgId || !staffId)
            return;
        setLoading(true);
        setError('');
        setSuccess('');
        try {
            const body: Record<string, unknown> = {
                firstName: form.firstName.trim(),
                lastName: form.lastName.trim(),
                middleName: form.middleName.trim(),
                phone: form.phone.trim(),
                role: form.role,
                position: form.position.trim() || form.role,
                permissions: form.permissions,
                isActive: form.isActive,
                isAccessLocked: form.isAccessLocked,
                branchId: form.branchId || soleBranchId(branches) || null,
            };
            if (form.newPassword.trim().length >= 6) {
                body.password = form.newPassword.trim();
            }
            const updated = await api<StaffDetail>(`/organizations/${orgId}/staff/${staffId}`, {
                method: 'PATCH',
                body: JSON.stringify(body),
            });
            applyStaff(updated);
            setForm((f) => ({ ...f, newPassword: '' }));
            setSuccess("O'zgarishlar saqlandi");
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setLoading(false);
        }
    }
    async function approveStaff() {
        if (!orgId || !staffId)
            return;
        setLoading(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/staff/${staffId}/approve`, { method: 'POST' });
            load();
            setSuccess('Hodim faollashtirildi');
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setLoading(false);
        }
    }
    async function deleteStaff() {
        if (!orgId || !staffId)
            return;
        if (!confirm(`${staff?.firstName} ${staff?.lastName} va unga bog'liq barcha ma'lumotlar o'chiriladi. Davom etasizmi?`)) {
            return;
        }
        setLoading(true);
        try {
            await api(`/organizations/${orgId}/staff/${staffId}`, { method: 'DELETE' });
            router.push('/staff');
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
            setLoading(false);
        }
    }
    if (!orgId) {
        return (<PageShell>
        <div className="staff-alert staff-alert--error">
          <span className="staff-alert-icon">!</span>
          <div className="staff-alert-body">Tashkilot topilmadi — direktor hisobi bilan kiring</div>
        </div>
      </PageShell>);
    }
    if (initialLoading || !staff) {
        return (<>
        {error && !staff && (<PageShell>
            <div className="staff-alert staff-alert--error">
              <span className="staff-alert-icon">!</span>
              <div className="staff-alert-body">{error}</div>
            </div>
          </PageShell>)}
        {!error && <StaffEditSkeleton />}
      </>);
    }
    const grantablePerms = ORG_PERMISSIONS.filter((p) => user?.permissions?.includes(Permission.PLATFORM_ALL) || user?.permissions?.includes(p));
    const fullName = `${staff.firstName} ${staff.lastName}`.trim();
    const initials = `${staff.firstName?.charAt(0) ?? ''}${staff.lastName?.charAt(0) ?? ''}`.toUpperCase() || '?';
    const roleLabel = ROLE_LABELS[staff.role as UserRole] ?? staff.role;
    const onboardingLabel = ONBOARDING_LABELS[staff.onboardingStatus ?? ''] ?? staff.onboardingStatus ?? '—';
    const statusBadgeClass = staff.onboardingStatus === 'PENDING_APPROVAL'
        ? 'staff-edit-badge--warn'
        : staff.isAccessLocked
            ? 'staff-edit-badge--muted'
            : staff.isActive
                ? 'staff-edit-badge--ok'
                : 'staff-edit-badge--warn';
    const statusBadgeText = staff.onboardingStatus === 'PENDING_APPROVAL'
        ? 'Kutilmoqda'
        : staff.isAccessLocked
            ? 'Bloklangan'
            : staff.isActive
                ? 'Faol'
                : 'Nofaol';
    const showBranchField = shouldShowBranchColumn(branches);
    return (<PageShell className="page-shell--flow staff-profile-page">
      <div className="staff-edit-hero">
        <div className="staff-edit-hero-inner">
          <div className="staff-edit-profile">
            <div className="staff-edit-avatar">
              {staff.profilePhotoBase64 ? (<img src={`data:image/jpeg;base64,${staff.profilePhotoBase64}`} alt="" className="staff-edit-avatar__img"/>) : (initials)}
            </div>
            <div>
              <h1 className="staff-edit-name">{fullName}</h1>
              <div className="staff-edit-sub">
                <span>{form.position || roleLabel}</span>
                {staff.login && (<span>
                    Login: <code>{staff.login}</code>
                  </span>)}
                <span>{staff.phone}</span>
              </div>
              <div className="staff-edit-badges">
                <span className={`staff-edit-badge ${statusBadgeClass}`}>{statusBadgeText}</span>
                <span className="staff-edit-badge">{roleLabel}</span>
                {showBranchField && staff.branch?.name && (<span className="staff-edit-badge">{staff.branch.name}</span>)}
              </div>
            </div>
          </div>
          <Link href="/staff" className="staff-edit-back">
            ← Ro‘yxat
          </Link>
        </div>
      </div>

      {error && (<div className="staff-alert staff-alert--error" role="alert">
          <span className="staff-alert-icon">!</span>
          <div className="staff-alert-body">{error}</div>
        </div>)}

      {success && (<div className="staff-alert staff-alert--success" role="status">
          <span className="staff-alert-icon">✓</span>
          <div className="staff-alert-body">
            <strong>{success}</strong>
          </div>
        </div>)}

      {staff.onboardingStatus === 'PENDING_APPROVAL' && (<div className="staff-alert staff-alert--pending">
          <span className="staff-alert-icon">⏳</span>
          <div className="staff-alert-body">
            <strong>Tasdiqlash kutilmoqda</strong>
            <p>Hodim profilini to‘ldirdi. Faollashtirgach tizimga kirishi mumkin.</p>
            <button type="button" className="btn btn-primary" onClick={approveStaff} disabled={loading}>
              Faollashtirish
            </button>
          </div>
        </div>)}

      <form onSubmit={handleSave}>
        <div className="staff-edit-layout">
          <div className="staff-edit-main">
            <Section title="Shaxsiy ma'lumotlar" desc="Ism, familiya va telefon">
              <div className="staff-form-grid staff-form-grid--3">
                <div>
                  <label className="field-label" htmlFor="firstName">
                    Ism
                  </label>
                  <input id="firstName" className="input" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} required/>
                </div>
                <div>
                  <label className="field-label" htmlFor="lastName">
                    Familiya
                  </label>
                  <input id="lastName" className="input" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} required/>
                </div>
                <div>
                  <label className="field-label" htmlFor="middleName">
                    Sharif
                  </label>
                  <input id="middleName" className="input" value={form.middleName} onChange={(e) => setForm({ ...form, middleName: e.target.value })} placeholder="Ixtiyoriy"/>
                </div>
                <div>
                  <label className="field-label" htmlFor="phone">
                    Telefon
                  </label>
                  <input id="phone" className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required/>
                </div>
                {(staff.passportSeries || staff.passportNumber) && (<div>
                    <label className="field-label">Passport</label>
                    <input className="input" value={`${staff.passportSeries ?? ''} ${staff.passportNumber ?? ''}`.trim()} readOnly disabled style={{ opacity: 0.75 }}/>
                  </div>)}
              </div>
            </Section>

            <Section title="Lavozim va rol" desc="Tizimdagi rol, lavozim va filial">
              <div className="staff-form-grid">
                <div>
                  <label className="field-label" htmlFor="role">
                    Rol
                  </label>
                  <select id="role" className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                    {STAFF_ROLE_OPTIONS.map((r) => (<option key={r.value} value={r.value}>
                        {r.label}
                      </option>))}
                  </select>
                </div>
                <div>
                  <label className="field-label" htmlFor="position">
                    Lavozim
                  </label>
                  <input id="position" className="input" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} placeholder="Masalan: Bosh instruktor"/>
                </div>
                {showBranchField && (<div>
                    <label className="field-label" htmlFor="branchId">
                      Filial
                    </label>
                    <select id="branchId" className="select" value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
                      <option value="">Tanlanmagan</option>
                      {branches.map((b) => (<option key={b.id} value={b.id}>
                          {b.name}
                        </option>))}
                    </select>
                  </div>)}
              </div>
            </Section>

            {orgId && staffId && <StaffPayrollPanel orgId={orgId} staffId={staffId}/>}

            <Section title="Huquqlar" desc={form.permissions.length
            ? `${form.permissions.length} ta maxsus huquq`
            : 'Bo‘sh — rolning standart huquqlari ishlaydi'}>
              <div className="staff-perm-grid">
                {grantablePerms.map((p) => {
            const on = form.permissions.includes(p);
            return (<button key={p} type="button" className={`staff-perm-item${on ? ' is-on' : ''}`} onClick={() => togglePerm(p)}>
                      <span className="staff-perm-check">{on ? '✓' : ''}</span>
                      {PERMISSION_LABELS[p]}
                    </button>);
        })}
              </div>
              {grantablePerms.length === 0 && (<p className="cell-muted" style={{ margin: 0 }}>
                  Sizda huquq berish imkoni yo‘q
                </p>)}
            </Section>

            <Section title="Kirish" desc="Hisob holati va parol">
              <div className="staff-status-row">
                <div className="staff-status-card">
                  <div>
                    <div className="staff-status-label">Faol hisob</div>
                    <div className="staff-status-hint">O‘chirilsa tizimga kira olmaydi</div>
                  </div>
                  <Toggle id="isActive" checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })}/>
                </div>
                <div className={`staff-status-card${form.isAccessLocked ? ' is-danger' : ''}`}>
                  <div>
                    <div className="staff-status-label">Kirish bloklangan</div>
                    <div className="staff-status-hint">Vaqtincha bloklash</div>
                  </div>
                  <Toggle id="isAccessLocked" checked={form.isAccessLocked} onChange={(v) => setForm({ ...form, isAccessLocked: v })}/>
                </div>
              </div>
              <div className="staff-pass-block">
                <label className="field-label" htmlFor="newPassword">
                  Yangi parol
                </label>
                <div className="staff-pass-wrap">
                  <input id="newPassword" className="input" type={showPassword ? 'text' : 'password'} placeholder="Bo‘sh qoldirilsa o‘zgarmaydi (kamida 6 belgi)" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} autoComplete="new-password"/>
                  <button type="button" className="staff-pass-toggle" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Yashirish' : "Ko'rsatish"}>
                    {showPassword ? 'Yashirish' : "Ko'rsatish"}
                  </button>
                </div>
              </div>
            </Section>

            <div className="staff-form-actions staff-form-actions--sticky">
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? 'Saqlanmoqda...' : "Saqlash"}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => router.push('/staff')}>
                Orqaga
              </button>
              {staff.role !== 'DIRECTOR' && (<button type="button" className="btn btn-danger" onClick={deleteStaff} disabled={loading} style={{ marginLeft: 'auto' }}>
                  O‘chirish
                </button>)}
            </div>
          </div>

          <aside className="staff-sidebar">
            <div className="staff-sidebar-card">
              <h3 className="staff-sidebar-title">Qisqa ma’lumot</h3>
              <div className="staff-meta-list">
                <div className="staff-meta-item">
                  <span>Login</span>
                  <strong>
                    <code>{staff.login ?? '—'}</code>
                  </strong>
                </div>
                <div className="staff-meta-item">
                  <span>Rol</span>
                  <strong>{roleLabel}</strong>
                </div>
                <div className="staff-meta-item">
                  <span>Lavozim</span>
                  <strong>{form.position || '—'}</strong>
                </div>
                <div className="staff-meta-item">
                  <span>Onboarding</span>
                  <strong>{onboardingLabel}</strong>
                </div>
                <div className="staff-meta-item">
                  <span>Huquqlar</span>
                  <strong>{form.permissions.length || 'Standart'}</strong>
                </div>
                {showBranchField && (<div className="staff-meta-item">
                    <span>Filial</span>
                    <strong>
                      {branches.find((b) => b.id === form.branchId)?.name ??
                staff.branch?.name ??
                '—'}
                    </strong>
                  </div>)}
              </div>
            </div>

            {staff.onboardingStatus === 'PENDING_APPROVAL' && (<div className="staff-sidebar-card">
                <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={approveStaff} disabled={loading}>
                  Faollashtirish
                </button>
              </div>)}
          </aside>
        </div>
      </form>
    </PageShell>);
}
