'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { soleBranchId } from '@/lib/branch-ui';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { comparePersonName, formatLabel, normalizePosition } from '@/lib/format-text';
import { RowActions } from '@/components/ui/RowActions';
import StaffScheduleModal from '@/components/StaffScheduleModal';
import { StaffSalaryRatesModal } from '@/components/StaffSalaryRatesModal';
import { StaffFormModal, type StaffFormValues } from '@/components/StaffEditModal';
import { ROLE_LABELS, Permission } from '@/lib/permissions';
import { PageHeader } from '@/components/ui/PageHeader';
import { phonePayload } from '@/components/ui/FormattedInputs';
import { confirmDialog } from '@/components/ui/ConfirmDialog';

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
    permissions: [],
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
    function canAssignPermission(p: Permission) {
        return Boolean(user?.permissions?.includes(Permission.PLATFORM_ALL) || user?.permissions?.includes(p));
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
            permissions: [...(s.permissions ?? [])],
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
                    permissions: createForm.permissions.length ? createForm.permissions : undefined,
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
    const rows = staff.filter((s) => s.role !== 'DIRECTOR').sort(comparePersonName);
    if (!orgId) {
        return <div className="alert-error">Tashkilot topilmadi — direktor hisobi bilan kiring</div>;
    }
    return (<PageShell className="page-shell--flow">
      <PageHeader
        title="Xodimlar"
        description={`${rows.length} ta xodim`}
        actions={(
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowSalaryRates(true)}>
              Lavozim va ish haqqi
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
              Xodim qo‘shish
            </button>
          </>
        )}
      />
      {error && !showAdd && !editing && (<div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>)}

      {pending.length > 0 && (<div className="card card-pad" style={{ marginBottom: 24, borderColor: '#f59e0b' }}>
          <h3 style={{ marginTop: 0 }}>Tasdiqlash kutilmoqda ({pending.length})</h3>
          {[...pending].sort(comparePersonName).map((p) => (<div key={p.id} style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 0',
                    borderBottom: '1px solid var(--border)',
                }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <PersonCell name={`${p.firstName} ${p.lastName}`} photoBase64={p.profilePhotoBase64}/>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button className="btn btn-primary btn-sm" type="button" onClick={() => approveStaff(p.id)}>
                  Faollashtirish
                </button>
              </div>
            </div>))}
        </div>)}

      <PageBody>
        <DataTable footer={`${rows.length} ta xodim`}>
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
            {rows.map((s, i) => (<tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => openEdit(s)}>
                <td className="col-no">{i + 1}</td>
                <td>
                  <PersonCell name={`${s.firstName} ${s.lastName}`} photoBase64={s.profilePhotoBase64}/>
                </td>
                <td><code>{s.login ?? '—'}</code></td>
                <td><code>{s.appPasswordPlain ?? '—'}</code></td>
                <td>{normalizePosition(s.position ?? ROLE_LABELS[s.role as keyof typeof ROLE_LABELS] ?? s.role)}</td>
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
            {!rows.length && <tr><td colSpan={showBranchColumn ? 9 : 8} className="empty empty--state">Xodimlar yo&apos;q</td></tr>}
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
            .map((s) => normalizePosition(s.position ?? ROLE_LABELS[s.role as keyof typeof ROLE_LABELS] ?? s.role))
            .filter(Boolean)}
          canAssignPermission={canAssignPermission}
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
            .map((s) => normalizePosition(s.position ?? ROLE_LABELS[s.role as keyof typeof ROLE_LABELS] ?? s.role))
            .filter(Boolean)}
          canAssignPermission={canAssignPermission}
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
            .map((s) => s.position ?? ROLE_LABELS[s.role as keyof typeof ROLE_LABELS] ?? s.role)
            .filter(Boolean)}
          onClose={() => setShowSalaryRates(false)}
          onSaved={load}
        />
      )}
    </PageShell>);
}
