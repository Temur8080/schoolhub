'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { soleBranchId } from '@/lib/branch-ui';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { comparePersonName, formatLabel, normalizePosition, formatPersonDisplay } from '@/lib/format-text';
import { RowActions } from '@/components/ui/RowActions';
import StaffScheduleModal from '@/components/StaffScheduleModal';
import { StaffSalaryRatesModal } from '@/components/StaffSalaryRatesModal';
import { StaffFormModal, type StaffFormValues } from '@/components/StaffEditModal';
import { ROLE_LABELS, Permission, DIRECTOR_ONLY_PERMISSIONS, ROLE_DEFAULT_PERMISSIONS } from '@/lib/permissions';
import { FilterSelect, PageHeader, Panel, SearchInput, Toolbar, type HeaderStat } from '@/components/ui/PageHeader';
import { phonePayload } from '@/components/ui/FormattedInputs';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import { localToday } from '@/lib/csv';
import './staff2.css';

interface StaffMember {
    id: string;
    phone: string;
    login?: string;
    appPasswordPlain?: string | null;
    firstName: string;
    lastName: string;
    middleName?: string;
    role: string;
    position?: string;
    permissions: Permission[];
    /** Server hisoblagan amaldagi huquqlar (rol standarti, qo'shimcha va bloklar hisobga olingan) */
    effectivePermissions?: Permission[];
    permissionsExplicit?: boolean;
    isActive: boolean;
    isAccessLocked: boolean;
    authAllowFingerprint?: boolean;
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
const emptyForm = (): StaffFormValues => ({
    firstName: '',
    lastName: '',
    middleName: '',
    phone: '',
    login: '',
    password: '',
    role: 'REGISTRAR',
    position: '',
    permissions: [...(ROLE_DEFAULT_PERMISSIONS.REGISTRAR ?? [])],
    isActive: true,
    isAccessLocked: false,
    authAllowFingerprint: false,
    branchId: '',
});
export default function StaffPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const router = useRouter();
    const searchParams = useSearchParams();
    const [staff, setStaff] = useState<StaffMember[]>([]);
    const [pending, setPending] = useState<PendingStaff[]>([]);
    const [createForm, setCreateForm] = useState<StaffFormValues>(() => emptyForm());
    const [editForm, setEditForm] = useState<StaffFormValues>(() => emptyForm());
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [showAdd, setShowAdd] = useState(false);
    const [editing, setEditing] = useState<StaffMember | null>(null);
    const [scheduleStaff, setScheduleStaff] = useState<StaffMember | null>(null);
    const [showSalaryRates, setShowSalaryRates] = useState(false);
    const [roleTab, setRoleTab] = useState('');
    const [statusFilter, setStatusFilter] = useState<'' | StaffStatusKey>('');
    const [query, setQuery] = useState('');
    const [atWorkToday, setAtWorkToday] = useState<number | null>(null);
    const { branches, activeBranchId, showBranchColumn, createBranchId, } = useBranchContext();
    function load() {
        if (!orgId)
            return;
        const params = activeBranchId ? `?branchId=${activeBranchId}` : '';
        api<StaffMember[]>(`/organizations/${orgId}/staff${params}`).then(setStaff).catch((e) => setError(e.message));
        api<PendingStaff[]>(`/organizations/${orgId}/staff/pending-approval`).then(setPending).catch(console.error);
    }
    useEffect(() => { load(); }, [orgId, activeBranchId]);
    // "Bugun ishda" ko'rsatkichi — mavjud keldi/ketdi dashboard'idan (huquq bo'lmasa ko'rsatilmaydi)
    useEffect(() => {
        if (!orgId)
            return;
        let cancelled = false;
        const p = new URLSearchParams({ date: localToday() });
        if (activeBranchId)
            p.set('branchId', activeBranchId);
        api<{ stats?: { atWork?: number } }>(`/organizations/${orgId}/staff-attendance/dashboard?${p}`)
            .then((r) => { if (!cancelled) setAtWorkToday(typeof r?.stats?.atWork === 'number' ? r.stats.atWork : null); })
            .catch(() => { if (!cancelled) setAtWorkToday(null); });
        return () => { cancelled = true; };
    }, [orgId, activeBranchId]);
    useEffect(() => {
        if (branches.length === 1) {
            setCreateForm((f) => ({ ...f, branchId: soleBranchId(branches) }));
        }
    }, [branches]);
    const isTopEditor = user?.role === 'DIRECTOR' || !!user?.permissions?.includes(Permission.PLATFORM_ALL);
    function canAssignPermission(p: Permission) {
        if (isTopEditor)
            return true;
        // "Xodimlar" huquqini faqat direktor beradi; qolganlarini — o'zida bor bo'lsa
        return !DIRECTOR_ONLY_PERMISSIONS.includes(p) && !!user?.permissions?.includes(p);
    }
    function openCreate() {
        setError('');
        setEditing(null);
        setCreateForm({
            ...emptyForm(),
            branchId: branches.length === 1 ? soleBranchId(branches) : '',
        });
        setShowAdd(true);
    }
    function openEdit(s: StaffMember) {
        setError('');
        setShowAdd(false);
        setEditing(s);
        setEditForm({
            firstName: s.firstName,
            lastName: s.lastName,
            middleName: s.middleName ?? '',
            phone: s.phone,
            login: s.login ?? '',
            password: '',
            role: s.role,
            position: s.position ?? '',
            permissions: [...(s.effectivePermissions ?? s.permissions ?? [])],
            isActive: s.isActive,
            isAccessLocked: s.isAccessLocked,
            authAllowFingerprint: s.authAllowFingerprint === true,
            branchId: s.branchId ?? s.branch?.id ?? (branches.length === 1 ? soleBranchId(branches) : ''),
        });
    }
    useEffect(() => {
        const editId = searchParams.get('edit');
        if (!editId || !staff.length || editing) return;
        const target = staff.find((s) => s.id === editId);
        if (!target) return;
        openEdit(target);
        router.replace('/staff', { scroll: false });
    }, [searchParams, staff, editing, router]);
    // "+ Yangi" menyusidan kelganda yaratish oynasini ochamiz
    useEffect(() => {
        if (searchParams.get('new') !== '1')
            return;
        openCreate();
        router.replace('/staff', { scroll: false });
    }, [searchParams, router]);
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
                    phone: phonePayload(createForm.phone) || undefined,
                    login: createForm.login,
                    password: createForm.password,
                    role: createForm.role,
                    position: createForm.position || undefined,
                    branchId: createForm.branchId || createBranchId || undefined,
                    // Rol standarti o'zgartirilmagan bo'lsa — standart rejim (keyin rol standarti yangilansa, xodimga ham tushadi)
                    permissions: sameSet(createForm.permissions, ROLE_DEFAULT_PERMISSIONS[createForm.role as keyof typeof ROLE_DEFAULT_PERMISSIONS] ?? []) ? undefined : createForm.permissions,
                }),
            });
            setCreateForm(emptyForm());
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
                phone: phonePayload(editForm.phone),
                role: editForm.role,
                position: editForm.position.trim() || editForm.role,
                permissions: editForm.permissions,
                isActive: editForm.isActive,
                isAccessLocked: editForm.isAccessLocked,
                authAllowFingerprint: editForm.authAllowFingerprint,
                branchId: editForm.branchId || soleBranchId(branches) || null,
            };
            if (editForm.password.trim()) {
                if (editForm.password.trim().length < 6) {
                    setError('Yangi parol kamida 6 belgidan iborat bo‘lishi kerak');
                    setLoading(false);
                    return;
                }
                body.password = editForm.password.trim();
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
        if (!await confirmDialog("Xodim va unga bog'liq barcha ma'lumotlar o'chiriladi. Davom etasizmi?"))
            return;
        try {
            await api(`/organizations/${orgId}/staff/${staffId}`, { method: 'DELETE' });
            load();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : "O'chirishda xatolik");
        }
    }
    const rows = useMemo(() => staff.filter((s) => s.role !== 'DIRECTOR').sort(comparePersonName), [staff]);
    const roleTabs = useMemo(() => {
        const counts = new Map<string, number>();
        for (const s of rows)
            counts.set(s.role, (counts.get(s.role) ?? 0) + 1);
        const list = [...counts.entries()]
            .map(([role, count]) => ({ value: role, label: roleLabel(role), count }))
            .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
        return [{ value: '', label: 'Barchasi', count: rows.length }, ...list];
    }, [rows]);
    useEffect(() => {
        if (roleTab && !rows.some((s) => s.role === roleTab))
            setRoleTab('');
    }, [rows, roleTab]);
    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return rows.filter((s) => {
            if (roleTab && s.role !== roleTab)
                return false;
            if (statusFilter && staffStatusKey(s) !== statusFilter)
                return false;
            if (!q)
                return true;
            const hay = [s.firstName, s.lastName, s.middleName, s.login, s.phone, s.position, roleLabel(s.role), s.branch?.name]
                .filter(Boolean).join(' ').toLowerCase();
            return hay.includes(q);
        });
    }, [rows, roleTab, statusFilter, query]);
    const activeCount = rows.filter((s) => staffStatusKey(s) === 'ACTIVE').length;
    const blockedCount = rows.filter((s) => { const k = staffStatusKey(s); return k === 'LOCKED' || k === 'INACTIVE'; }).length;
    const hasFilters = !!(roleTab || statusFilter || query.trim());
    function clearFilters() {
        setRoleTab('');
        setStatusFilter('');
        setQuery('');
    }
    if (!orgId) {
        return <div className="alert-error">Tashkilot topilmadi — direktor hisobi bilan kiring</div>;
    }
    const headerStats: HeaderStat[] = [
        { label: 'Jami xodimlar', value: rows.length, tone: 'primary', active: !statusFilter && !roleTab, onClick: () => { setStatusFilter(''); setRoleTab(''); } },
        { label: 'Faol', value: activeCount, tone: 'success', hint: rows.length ? `${Math.round((activeCount / rows.length) * 100)}%` : undefined, active: statusFilter === 'ACTIVE', onClick: () => setStatusFilter(statusFilter === 'ACTIVE' ? '' : 'ACTIVE') },
    ];
    if (atWorkToday != null)
        headerStats.push({ label: 'Bugun ishda', value: atWorkToday, tone: 'info', hint: 'Keldi / Ketdi bo‘yicha' });
    headerStats.push({ label: 'Nofaol / bloklangan', value: blockedCount, tone: 'neutral' });
    if (pending.length > 0)
        headerStats.push({ label: 'Tasdiq kutmoqda', value: pending.length, tone: 'warning' });
    return (<PageShell className="page-shell--staff">
      <PageHeader
        title="Xodimlar"
        description="Jamoa a’zolari, ularning lavozimi, kirish ma’lumotlari va huquqlari"
        actions={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setShowSalaryRates(true)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M7 12h.01M17 12h.01"/></svg>
              <span>Lavozim va ish haqqi</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14"/></svg>
              <span>Xodim qo‘shish</span>
            </button>
          </>
        )}
        stats={headerStats}
        tabs={roleTabs.length > 2 ? roleTabs : undefined}
        tab={roleTab}
        onTab={setRoleTab}
      />
      {error && !showAdd && !editing && (<div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>)}

      {pending.length > 0 && (<Panel className="staff-pending" title={`Tasdiqlash kutilmoqda (${pending.length})`} sub="Ilova orqali ro‘yxatdan o‘tgan xodimlar — faollashtirilgach tizimga kira oladi">
          <ul className="staff-pending__list">
            {[...pending].sort(comparePersonName).map((p) => (<li key={p.id} className="staff-pending__item">
                <PersonCell name={formatPersonDisplay(p)} photoBase64={p.profilePhotoBase64}/>
                <span className="staff-pending__meta">
                  {normalizePosition(p.position ?? roleLabel(p.role))}
                  {p.faceIdEnrolled ? <span className="chip chip--success">Face ID</span> : null}
                </span>
                <button className="btn btn-primary btn-sm" type="button" onClick={() => approveStaff(p.id)}>
                  Faollashtirish
                </button>
              </li>))}
          </ul>
        </Panel>)}

      <PageBody>
        <DataTable
          toolbar={(<Toolbar end={hasFilters ? <button type="button" className="tb__clear" onClick={clearFilters}>Filtrlarni tozalash</button> : undefined}>
              <SearchInput value={query} onChange={setQuery} placeholder="Ism, login, telefon yoki lavozim…"/>
              <FilterSelect label="Holat" value={statusFilter} onChange={(v) => setStatusFilter(v as '' | StaffStatusKey)}>
                <option value="">Barchasi</option>
                {(Object.keys(STAFF_STATUS) as StaffStatusKey[]).map((k) => (<option key={k} value={k}>{STAFF_STATUS[k].label}</option>))}
              </FilterSelect>
            </Toolbar>)}
          footer={hasFilters ? `${filtered.length} ta ko‘rsatilmoqda · jami ${rows.length} ta xodim` : `${rows.length} ta xodim`}
        >
          <thead>
            <tr>
              <th className="col-no">№</th>
              <th>Xodim</th>
              <th>Login</th>
              <th>Parol</th>
              <th>Lavozim</th>
              {showBranchColumn && <th>Filial</th>}
              <th>Huquqlar</th>
              <th>Holat</th>
              <th className="col-actions">Amallar</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s, i) => {
                const st = STAFF_STATUS[staffStatusKey(s)];
                return (<tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => openEdit(s)}>
                <td className="col-no">{i + 1}</td>
                <td>
                  <PersonCell name={formatPersonDisplay(s)} photoBase64={s.profilePhotoBase64}/>
                </td>
                <td><code>{s.login ?? '—'}</code></td>
                <td><code>{s.appPasswordPlain ?? '—'}</code></td>
                <td>{normalizePosition(s.position ?? roleLabel(s.role))}</td>
                {showBranchColumn && <td>{s.branch?.name ?? '—'}</td>}
                <td className="cell-muted" style={{ fontSize: 13 }}>
                  {`${(s.effectivePermissions ?? s.permissions ?? []).length} ta huquq`}
                  {s.permissionsExplicit ? null : <span className="perm-std-chip" title="Rol standarti bo‘yicha">standart</span>}
                </td>
                <td>
                  <span className={`chip ${st.chip}`}>{st.label}</span>
                </td>
                <td className="col-actions" onClick={(e) => e.stopPropagation()}>
                  <RowActions onEdit={() => openEdit(s)} showSchedule onSchedule={() => setScheduleStaff(s)} onDelete={() => deleteStaff(s.id)}/>
                </td>
              </tr>);
            })}
            {!filtered.length && (<tr><td colSpan={showBranchColumn ? 9 : 8} className="empty empty--state">
                {rows.length ? (<>
                    Filtrga mos xodim topilmadi.{' '}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>Filtrlarni tozalash</button>
                  </>) : (<>
                    Hali xodim qo‘shilmagan.{' '}
                    <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>Birinchi xodimni qo‘shish</button>
                  </>)}
              </td></tr>)}
          </tbody>
        </DataTable>
      </PageBody>

      {showAdd && (
        <StaffFormModal
          mode="create"
          form={createForm}
          onChange={setCreateForm}
          onClose={() => { if (!loading) setShowAdd(false); }}
          onSubmit={handleCreate}
          loading={loading}
          error={error}
          branches={branches}
          showBranch={showBranchColumn}
          positionHints={rows
            .map((s) => normalizePosition(s.position ?? roleLabel(s.role)))
            .filter(Boolean)}
          canAssignPermission={canAssignPermission}
          lockedPermissions={user?.lockedPermissions ?? []}
          isTopEditor={isTopEditor}
        />
      )}

      {editing && (
        <StaffFormModal
          mode="edit"
          form={editForm}
          onChange={setEditForm}
          onClose={() => { if (!loading) setEditing(null); }}
          onSubmit={handleUpdate}
          loading={loading}
          error={error}
          branches={branches}
          showBranch={showBranchColumn}
          positionHints={rows
            .map((s) => normalizePosition(s.position ?? roleLabel(s.role)))
            .filter(Boolean)}
          canAssignPermission={canAssignPermission}
          lockedPermissions={user?.lockedPermissions ?? []}
          isTopEditor={isTopEditor}
          historyUrl={orgId && editing ? `/organizations/${orgId}/staff/${editing.id}/permission-history` : undefined}
          staffMeta={{
            login: editing.login,
            appPasswordPlain: editing.appPasswordPlain,
          }}
        />
      )}

      {scheduleStaff && orgId && (<StaffScheduleModal orgId={orgId} staffId={scheduleStaff.id} staffName={`${scheduleStaff.firstName} ${scheduleStaff.lastName}`} onClose={() => setScheduleStaff(null)}/>)}

      {showSalaryRates && orgId && (
        <StaffSalaryRatesModal
          orgId={orgId}
          branchId={activeBranchId}
          positionHints={rows
            .map((s) => s.position ?? roleLabel(s.role))
            .filter(Boolean)}
          onClose={() => setShowSalaryRates(false)}
          onSaved={load}
        />
      )}
    </PageShell>);
}

function sameSet(a: readonly string[], b: readonly string[]) {
    if (a.length !== b.length)
        return false;
    const set = new Set(a);
    return b.every((x) => set.has(x));
}

function roleLabel(role: string) {
    return ROLE_LABELS[role as keyof typeof ROLE_LABELS] ?? formatLabel(role);
}
type StaffStatusKey = 'ACTIVE' | 'PENDING' | 'INVITED' | 'LOCKED' | 'INACTIVE';
const STAFF_STATUS: Record<StaffStatusKey, { label: string; chip: string }> = {
    ACTIVE: { label: 'Faol', chip: 'chip--success' },
    PENDING: { label: 'Kutilmoqda', chip: 'chip--warning' },
    INVITED: { label: "Ro'yxatdan o'tmagan", chip: 'chip--primary' },
    LOCKED: { label: 'Bloklangan', chip: 'chip--danger' },
    INACTIVE: { label: 'Nofaol', chip: 'chip--warning' },
};
function staffStatusKey(s: { onboardingStatus?: string; isAccessLocked: boolean; isActive: boolean }): StaffStatusKey {
    if (s.onboardingStatus === 'PENDING_APPROVAL')
        return 'PENDING';
    if (s.onboardingStatus === 'INVITED')
        return 'INVITED';
    if (s.isAccessLocked)
        return 'LOCKED';
    return s.isActive ? 'ACTIVE' : 'INACTIVE';
}
