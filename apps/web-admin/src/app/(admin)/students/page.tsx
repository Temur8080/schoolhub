'use client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, apiBlob, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { StatusBadge } from '@/components/ui/PageHeader';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { STUDENT_STATUS_LABELS, TRANSMISSION_LABELS, FUEL_TYPE_LABELS, DRIVER_GENDER_LABELS } from '@/lib/status-labels';
import { LicenseCategorySelect } from '@/components/LicenseCategorySelect';
import {
    StudentDrivingPrefs,
    emptyDrivingPrefs,
    prefsFromStudent,
    prefsPayload,
    type StudentDrivingPrefsValue,
} from '@/components/StudentDrivingPrefs';
import {
    getLicenseCategoriesSnapshot,
    subscribeLicenseCategories,
} from '@/lib/license-categories';
interface Student {
    id: string;
    firstName: string;
    lastName: string;
    middleName?: string | null;
    phone: string;
    birthDate?: string | null;
    address?: string | null;
    category: string;
    preferredTransmission?: string | null;
    preferredFuelType?: string | null;
    preferredDriverGender?: string | null;
    status: string;
    totalFee: string;
    paidAmount: string;
    group?: {
        id: string;
        name: string;
    };
    user?: {
        id: string;
        login?: string | null;
        appPasswordPlain?: string | null;
    } | null;
    referredBy?: {
        id: string;
        firstName: string;
        lastName: string;
        role: string;
    } | null;
    documents: StudentDocument[];
}
interface Group {
    id: string;
    name: string;
}
interface StudentDocument {
    id: string;
    type: 'PASSPORT' | 'MEDICAL_083' | 'MEDICAL_086' | 'PHOTO' | 'EDUCATION' | 'CONTRACT' | 'OTHER';
    fileName: string;
    mimeType?: string | null;
    sizeBytes?: number | null;
    uploadedAt: string;
}
const STATUSES = Object.keys(STUDENT_STATUS_LABELS).filter((s) => s !== 'DROPPED');

type PaymentFilter = '' | 'PAID' | 'PARTIAL' | 'UNPAID';

function CopyIcon() {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="9" y="9" width="13" height="13" rx="2"/>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
      </svg>
    );
}

function CopyButton({ text, title = 'Nusxa olish' }: { text: string; title?: string }) {
    return (
      <button
        type="button"
        className="icon-btn icon-btn-copy"
        title={title}
        aria-label={title}
        onClick={() => void navigator.clipboard?.writeText(text)}
      >
        <CopyIcon />
      </button>
    );
}

function paymentBucket(s: Student): PaymentFilter {
    const total = Number(s.totalFee) || 0;
    const paid = Number(s.paidAmount) || 0;
    if (total <= 0) return paid > 0 ? 'PAID' : 'UNPAID';
    if (paid <= 0) return 'UNPAID';
    if (paid + 0.01 >= total) return 'PAID';
    return 'PARTIAL';
}

export default function StudentsPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const router = useRouter();
    const searchParams = useSearchParams();
    const { activeBranchId, branchQuery, createBranchId, } = useBranchContext();
    const licenseCategories = useSyncExternalStore(
        subscribeLicenseCategories,
        getLicenseCategoriesSnapshot,
        getLicenseCategoriesSnapshot,
    );
    const [students, setStudents] = useState<Student[]>([]);
    const [groups, setGroups] = useState<Group[]>([]);
    const [query, setQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [groupFilter, setGroupFilter] = useState(() => searchParams.get('groupId') ?? '');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('');
    const [editing, setEditing] = useState<Student | null>(null);
    const [creating, setCreating] = useState(false);
    const [documentStudent, setDocumentStudent] = useState<Student | null>(null);
    const [openingDocument, setOpeningDocument] = useState<string | null>(null);
    const [form, setForm] = useState({
        firstName: '',
        lastName: '',
        middleName: '',
        phone: '',
        birthDate: '',
        address: '',
        category: 'B',
        status: 'ACTIVE',
        totalFee: '',
        paidAmount: '',
        prefs: emptyDrivingPrefs(),
    });
    const [createForm, setCreateForm] = useState({
        firstName: '',
        lastName: '',
        middleName: '',
        phone: '',
        birthDate: '',
        address: '',
        category: 'B',
        groupId: '',
        totalFee: '',
        paidAmount: '',
        prefs: emptyDrivingPrefs(),
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [createdCreds, setCreatedCreds] = useState<{
        name: string;
        login: string;
        password: string;
    } | null>(null);
    const [credBusyId, setCredBusyId] = useState<string | null>(null);
    function load() {
        if (!orgId)
            return;
        const studentParams = new URLSearchParams({ limit: '100' });
        if (activeBranchId)
            studentParams.set('branchId', activeBranchId);
        api<{
            data: Student[];
        }>(`/organizations/${orgId}/students?${studentParams}`)
            .then((res) => setStudents(res.data.filter((s) => s.status !== 'DROPPED')))
            .catch(console.error);
        api<Group[]>(`/organizations/${orgId}/groups${branchQuery}`).then(setGroups).catch(console.error);
    }
    useEffect(() => { load(); }, [orgId, activeBranchId, branchQuery]);

    useEffect(() => {
        const groupId = searchParams.get('groupId');
        if (groupId) setGroupFilter(groupId);
    }, [searchParams]);

    const categoryOptions = useMemo(() => {
        const fromStudents = students.map((s) => s.category).filter(Boolean);
        return [...new Set([...licenseCategories, ...fromStudents])].sort();
    }, [students, licenseCategories]);

    const hasActiveFilters = Boolean(
        query.trim() || statusFilter || groupFilter || categoryFilter || paymentFilter,
    );

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return students.filter((s) => {
            if (statusFilter && s.status !== statusFilter) return false;
            if (groupFilter === '__none__' && s.group?.id) return false;
            if (groupFilter && groupFilter !== '__none__' && s.group?.id !== groupFilter) return false;
            if (categoryFilter && s.category !== categoryFilter) return false;
            if (paymentFilter && paymentBucket(s) !== paymentFilter) return false;
            if (!q) return true;
            const hay = [
                s.firstName,
                s.lastName,
                s.middleName,
                s.phone,
                s.user?.login,
                s.group?.name,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return hay.includes(q) || s.phone.includes(query.trim());
        });
    }, [students, query, statusFilter, groupFilter, categoryFilter, paymentFilter]);

    function clearFilters() {
        setQuery('');
        setStatusFilter('');
        setGroupFilter('');
        setCategoryFilter('');
        setPaymentFilter('');
        if (searchParams.get('groupId')) router.replace('/students');
    }

    function openEdit(s: Student) {
        setEditing(s);
        setForm({
            firstName: s.firstName,
            lastName: s.lastName,
            middleName: s.middleName ?? '',
            phone: s.phone,
            birthDate: s.birthDate ? s.birthDate.slice(0, 10) : '',
            address: s.address ?? '',
            category: s.category,
            status: s.status,
            totalFee: String(Number(s.totalFee) || 0),
            paidAmount: String(Number(s.paidAmount) || 0),
            prefs: prefsFromStudent(s),
        });
        setError('');
    }
    async function saveEdit() {
        if (!orgId || !editing)
            return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/students/${editing.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    firstName: form.firstName,
                    lastName: form.lastName,
                    middleName: form.middleName.trim() || null,
                    phone: form.phone,
                    category: form.category,
                    status: form.status,
                    ...(form.birthDate ? { birthDate: form.birthDate } : { birthDate: null }),
                    address: form.address.trim() || null,
                    totalFee: Number(form.totalFee) || 0,
                    paidAmount: Number(form.paidAmount) || 0,
                    ...prefsPayload(form.prefs, 'update'),
                }),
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
    async function deleteStudent(id: string) {
        if (!orgId)
            return;
        await api(`/organizations/${orgId}/students/${id}`, { method: 'DELETE' });
        load();
    }
    async function createStudent() {
        if (!orgId)
            return;
        setSaving(true);
        setError('');
        try {
            const created = await api<{
                firstName: string;
                lastName: string;
                credentials?: {
                    login: string;
                    password: string;
                };
                user?: {
                    login?: string | null;
                    appPasswordPlain?: string | null;
                };
            }>(`/organizations/${orgId}/students`, {
                method: 'POST',
                body: JSON.stringify({
                    firstName: createForm.firstName,
                    lastName: createForm.lastName,
                    middleName: createForm.middleName,
                    phone: createForm.phone,
                    category: createForm.category,
                    groupId: createForm.groupId,
                    ...(createForm.birthDate ? { birthDate: createForm.birthDate } : {}),
                    ...(createForm.address.trim() ? { address: createForm.address.trim() } : {}),
                    ...(createForm.totalFee.trim() !== ''
                        ? { totalFee: Number(createForm.totalFee.replace(/\s/g, '')) }
                        : {}),
                    ...(createForm.paidAmount.trim() !== ''
                        ? { paidAmount: Number(createForm.paidAmount.replace(/\s/g, '')) }
                        : {}),
                    ...prefsPayload(createForm.prefs, 'create'),
                    branchId: createBranchId || undefined,
                }),
            });
            const login = created.credentials?.login ?? created.user?.login ?? '';
            const password = created.credentials?.password ?? created.user?.appPasswordPlain ?? '';
            setCreating(false);
            setCreateForm({
                firstName: '',
                lastName: '',
                middleName: '',
                phone: '',
                birthDate: '',
                address: '',
                category: 'B',
                groupId: '',
                totalFee: '',
                paidAmount: '',
                prefs: emptyDrivingPrefs(),
            });
            if (login && password) {
                setCreatedCreds({
                    name: `${created.firstName} ${created.lastName}`,
                    login,
                    password,
                });
            }
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function ensureCredentials(student: Student) {
        if (!orgId)
            return;
        if (student.user?.login && student.user?.appPasswordPlain) {
            if (editing?.id === student.id)
                setEditing({ ...student });
            return;
        }
        setCredBusyId(student.id);
        setError('');
        try {
            const res = await api<{
                studentId: string;
                login: string;
                password: string;
            }>(`/organizations/${orgId}/students/${student.id}/credentials/regenerate`, {
                method: 'POST',
            });
            const nextUser = {
                id: student.user?.id ?? '',
                login: res.login,
                appPasswordPlain: res.password,
            };
            setStudents((list) => list.map((s) => (s.id === student.id ? { ...s, user: nextUser } : s)));
            if (editing?.id === student.id) {
                setEditing((prev) => (prev ? { ...prev, user: nextUser } : prev));
            }
            else {
                load();
            }
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Login/parol yaratilmadi');
        }
        finally {
            setCredBusyId(null);
        }
    }
    async function uploadDocument(student: Student, type: string, file?: File) {
        if (!orgId || !file)
            return;
        setOpeningDocument(type);
        setError('');
        try {
            const body = new FormData();
            body.append('type', type);
            body.append('file', file);
            await api(`/organizations/${orgId}/students/${student.id}/documents`, {
                method: 'POST',
                body,
            });
            setDocumentStudent(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Hujjatni yuklab bo‘lmadi');
        }
        finally {
            setOpeningDocument(null);
        }
    }
    async function openDocument(student: Student, document: StudentDocument, download = false) {
        if (!orgId)
            return;
        const previewWindow = download ? null : window.open('', '_blank');
        if (previewWindow)
            previewWindow.opener = null;
        setOpeningDocument(document.id);
        setError('');
        try {
            const blob = await apiBlob(`/organizations/${orgId}/students/${student.id}/documents/${document.id}/content`);
            const url = URL.createObjectURL(blob);
            if (download) {
                const anchor = window.document.createElement('a');
                anchor.href = url;
                anchor.download = document.fileName;
                anchor.click();
            }
            else {
                if (previewWindow) {
                    previewWindow.location.href = url;
                }
                else {
                    const anchor = window.document.createElement('a');
                    anchor.href = url;
                    anchor.target = '_blank';
                    anchor.rel = 'noopener noreferrer';
                    anchor.click();
                }
            }
            window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
        catch (e) {
            previewWindow?.close();
            setError(e instanceof Error ? e.message : 'Hujjatni ochib bo‘lmadi');
        }
        finally {
            setOpeningDocument(null);
        }
    }
    return (<PageShell className="page-shell--students">
      <div className="attendance-top attendance-top--compact">
        <div className="attendance-top__head">
          <h1 className="attendance-top__title">O&apos;quvchilar</h1>
          <div className="attendance-top__filters students-filters">
            <select className="select students-filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Holat">
              <option value="">Barcha holat</option>
              {STATUSES.map((s) => (<option key={s} value={s}>{STUDENT_STATUS_LABELS[s] ?? s}</option>))}
            </select>
            <select className="select students-filter-select" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} aria-label="Guruh">
              <option value="">Barcha guruh</option>
              <option value="__none__">Guruhsiz</option>
              {groups.map((g) => (<option key={g.id} value={g.id}>{g.name}</option>))}
            </select>
            <select className="select students-filter-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Toifa">
              <option value="">Barcha toifa</option>
              {categoryOptions.map((c) => (<option key={c} value={c}>{c}</option>))}
            </select>
            <select className="select students-filter-select" value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value as PaymentFilter)} aria-label="To‘lov">
              <option value="">Barcha to‘lov</option>
              <option value="PAID">To‘liq to‘langan</option>
              <option value="PARTIAL">Qisman</option>
              <option value="UNPAID">To‘lanmagan</option>
            </select>
            {hasActiveFilters && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
                Tozalash
              </button>
            )}
          </div>
        </div>
        <p className="page-desc" style={{ margin: '2px 0 0' }}>
          Jami {students.length} ta · ko‘rsatilmoqda {filtered.length} ta
        </p>
      </div>
      <PageBody>
        <DataTable compact toolbar={(<>
              <input className="input toolbar-search" placeholder="Ism, telefon, login yoki guruh..." value={query} onChange={(e) => setQuery(e.target.value)}/>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => {
                setError('');
                setCreating(true);
            }}>
                + O&apos;quvchi qo&apos;shish
              </button>
            </>)} footer={`${filtered.length} / ${students.length} o'quvchi`}>
          <thead>
            <tr>
              <th>O'quvchi</th>
              <th>Toifa</th>
              <th>Guruh</th>
              <th>Holat</th>
              <th>Kim olib kelgan</th>
              <th>To'lov</th>
              <th>Hujjatlar</th>
              <th className="col-actions">Amallar</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="empty">
                  {students.length === 0
                    ? 'O‘quvchilar yo‘q'
                    : 'Filter bo‘yicha natija topilmadi'}
                </td>
              </tr>
            ) : filtered.map((s) => (<tr key={s.id}>
                <td>
                  <PersonCell name={`${s.firstName} ${s.lastName}`} sub={s.phone}/>
                </td>
                <td>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="badge badge-blue">{s.category}</span>
                    {(s.preferredTransmission || s.preferredFuelType || s.preferredDriverGender) && (
                      <span className="cell-muted" style={{ fontSize: 11, lineHeight: 1.35 }}>
                        {[
                          s.preferredTransmission && TRANSMISSION_LABELS[s.preferredTransmission],
                          s.preferredFuelType && FUEL_TYPE_LABELS[s.preferredFuelType],
                          s.preferredDriverGender && DRIVER_GENDER_LABELS[s.preferredDriverGender],
                        ].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </div>
                </td>
                <td>{s.group?.name || '—'}</td>
                <td><StatusBadge status={s.status}/></td>
                <td>
                  {s.referredBy ? (<span title={s.referredBy.role}>
                      {s.referredBy.firstName} {s.referredBy.lastName}
                    </span>) : (<span className="cell-muted">—</span>)}
                </td>
                <td>
                  <span className="cell-primary">{Number(s.paidAmount).toLocaleString()}</span>
                  <span className="cell-muted"> / {Number(s.totalFee).toLocaleString()} so'm</span>
                </td>
                <td>
                  <button
                    type="button"
                    className="btn btn-secondary student-docs-chip"
                    onClick={() => {
                      setError('');
                      setDocumentStudent(s);
                    }}
                    title="Hujjatlarni ko‘rish"
                  >
                    <span className={s.documents?.some((d) => d.type === 'PASSPORT') ? 'is-ok' : 'is-miss'}>P</span>
                    <span className={s.documents?.some((d) => d.type === 'MEDICAL_086') ? 'is-ok' : 'is-miss'}>086</span>
                  </button>
                </td>
                <td className="col-actions">
                  <RowActions onEdit={() => openEdit(s)} onDelete={() => deleteStudent(s.id)}/>
                </td>
              </tr>))}
          </tbody>
        </DataTable>
      </PageBody>

      {documentStudent && (<div className="modal-overlay" onClick={() => setDocumentStudent(null)} role="presentation">
          <div className="modal-panel" style={{ maxWidth: 620 }} onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="O‘quvchi hujjatlari">
            <div className="modal-header">
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                  {documentStudent.firstName} {documentStudent.lastName}
                </h2>
                <div className="cell-muted" style={{ marginTop: 4 }}>
                  Pasport va tibbiy ma&apos;lumotnoma
                </div>
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => setDocumentStudent(null)}>✕</button>
            </div>
            <div style={{ padding: '20px 24px', display: 'grid', gap: 12 }}>
              {error && <div className="alert alert-error">{error}</div>}
              {[
                { type: 'PASSPORT', label: 'Pasport' },
                { type: 'MEDICAL_086', label: '086-shakl tibbiy ma’lumotnoma' },
                { type: 'MEDICAL_083', label: '083-shakl (eski tur)' },
            ].map((slot) => {
                const document = documentStudent.documents
                    ?.filter((item) => item.type === slot.type)
                    .sort((a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt))[0];
                return (<div key={slot.type} style={{
                        border: '1px solid var(--border)',
                        borderRadius: 14,
                        padding: 16,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                    }}>
                    <div style={{ fontSize: 28 }}>{document ? '✅' : '📄'}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="cell-primary">{slot.label}</div>
                      <div className="cell-muted" style={{ marginTop: 4 }}>
                        {document
                        ? `${document.fileName} · ${new Date(document.uploadedAt).toLocaleDateString('uz-UZ')}`
                        : 'Hali yuklanmagan'}
                      </div>
                    </div>
                    {document && (<div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="btn btn-secondary" disabled={openingDocument === document.id} onClick={() => openDocument(documentStudent, document)}>
                          Ko&apos;rish
                        </button>
                        <button type="button" className="btn btn-secondary" disabled={openingDocument === document.id} onClick={() => openDocument(documentStudent, document, true)}>
                          Yuklab olish
                        </button>
                      </div>)}
                    <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                      {document ? 'Yangilash' : 'Yuklash'}
                      <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={openingDocument === slot.type} onChange={(event) => uploadDocument(documentStudent, slot.type, event.target.files?.[0])}/>
                    </label>
                  </div>);
            })}
            </div>
          </div>
        </div>)}

      {createdCreds && (<div className="modal-overlay" onClick={() => setCreatedCreds(null)} role="presentation">
          <div className="modal-panel" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Login va parol</h2>
              <button type="button" className="btn btn-secondary" onClick={() => setCreatedCreds(null)}>✕</button>
            </div>
            <div style={{ padding: '20px 24px', display: 'grid', gap: 12 }}>
              <p style={{ margin: 0, color: '#64748b', fontSize: 14 }}>
                {createdCreds.name} uchun mobil ilova kirish ma’lumotlari. Keyin ham o‘quvchilar ro‘yxatida ko‘rinadi.
              </p>
              <div>
                <label className="field-label">Login</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <code className="input" style={{ flex: 1, display: 'flex', alignItems: 'center' }}>{createdCreds.login}</code>
                  <CopyButton text={createdCreds.login} />
                </div>
              </div>
              <div>
                <label className="field-label">Parol</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <code className="input" style={{ flex: 1, display: 'flex', alignItems: 'center' }}>{createdCreds.password}</code>
                  <CopyButton text={createdCreds.password} />
                </div>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => setCreatedCreds(null)}>Tushunarli</button>
            </div>
          </div>
        </div>)}

      {creating && (<div className="modal-overlay" onClick={() => setCreating(false)} role="presentation">
          <div className="modal-panel student-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 style={{ margin: 0, fontWeight: 700 }}>Yangi o&apos;quvchi</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCreating(false)}>✕</button>
            </div>
            <div className="student-modal__body">
              {error && <div className="alert alert-error">{error}</div>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Ism</label>
                  <input className="input" value={createForm.firstName} onChange={(e) => setCreateForm((f) => ({ ...f, firstName: e.target.value }))}/>
                </div>
                <div>
                  <label className="field-label">Familiya</label>
                  <input className="input" value={createForm.lastName} onChange={(e) => setCreateForm((f) => ({ ...f, lastName: e.target.value }))}/>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Sharif</label>
                  <input className="input" value={createForm.middleName} onChange={(e) => setCreateForm((f) => ({ ...f, middleName: e.target.value }))}/>
                </div>
                <div>
                  <label className="field-label">Telefon</label>
                  <input className="input" placeholder="+998901234567" value={createForm.phone} onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}/>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Tug‘ilgan kun</label>
                  <input className="input" type="date" value={createForm.birthDate} onChange={(e) => setCreateForm((f) => ({ ...f, birthDate: e.target.value }))}/>
                </div>
                <div>
                  <label className="field-label">Toifa</label>
                  <LicenseCategorySelect
                    value={createForm.category}
                    onChange={(category) => setCreateForm((f) => ({ ...f, category }))}
                  />
                </div>
              </div>
              <StudentDrivingPrefs
                value={createForm.prefs}
                onChange={(prefs: StudentDrivingPrefsValue) => setCreateForm((f) => ({ ...f, prefs }))}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Manzil</label>
                  <input className="input" value={createForm.address} onChange={(e) => setCreateForm((f) => ({ ...f, address: e.target.value }))}/>
                </div>
                <div>
                  <label className="field-label">Guruh</label>
                  <select className="select" value={createForm.groupId} onChange={(e) => setCreateForm((f) => ({ ...f, groupId: e.target.value }))} disabled={groups.length === 0}>
                    <option value="">{groups.length ? 'Guruhni tanlang' : 'Avval guruh yarating'}</option>
                    {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
                  </select>
                  {groups.length === 0 && (<p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--text-muted)' }}>
                      Guruh yo&apos;q.{' '}
                      <Link href="/groups" className="camera-link-btn" onClick={() => setCreating(false)}>
                        Guruhlar →
                      </Link>
                    </p>)}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">To‘lov summasi (so‘m)</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step={1000}
                    placeholder="Masalan: 3500000"
                    value={createForm.totalFee}
                    onChange={(e) => setCreateForm((f) => ({ ...f, totalFee: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="field-label">To‘langan (so‘m)</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step={1000}
                    placeholder="0"
                    value={createForm.paidAmount}
                    onChange={(e) => setCreateForm((f) => ({ ...f, paidAmount: e.target.value }))}
                  />
                </div>
              </div>
            </div>
            <div className="student-modal__footer">
              <button type="button" className="btn btn-primary" onClick={createStudent} disabled={saving ||
                !createForm.firstName ||
                !createForm.lastName ||
                !createForm.middleName ||
                !createForm.phone ||
                !createForm.groupId ||
                createForm.totalFee.trim() === '' ||
                Number(createForm.totalFee) < 0 ||
                (createForm.paidAmount.trim() !== '' && Number(createForm.paidAmount) < 0)}>
                {saving ? 'Saqlanmoqda...' : 'O‘quvchini yaratish'}
              </button>
            </div>
          </div>
        </div>)}

      {editing && (<div className="modal-overlay" onClick={() => setEditing(null)} role="presentation">
          <div className="modal-panel student-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 style={{ margin: 0, fontWeight: 700 }}>O&apos;quvchini tahrirlash</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(null)}>✕</button>
            </div>
            <div className="student-modal__body">
              {error && <div className="alert alert-error">{error}</div>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Ism</label>
                  <input className="input" value={form.firstName} onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}/>
                </div>
                <div>
                  <label className="field-label">Familiya</label>
                  <input className="input" value={form.lastName} onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}/>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Sharif</label>
                  <input className="input" value={form.middleName} onChange={(e) => setForm((f) => ({ ...f, middleName: e.target.value }))}/>
                </div>
                <div>
                  <label className="field-label">Telefon</label>
                  <input className="input" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}/>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Tug‘ilgan kun</label>
                  <input className="input" type="date" value={form.birthDate} onChange={(e) => setForm((f) => ({ ...f, birthDate: e.target.value }))}/>
                </div>
                <div>
                  <label className="field-label">Toifa</label>
                  <LicenseCategorySelect
                    value={form.category}
                    onChange={(category) => setForm((f) => ({ ...f, category }))}
                  />
                </div>
              </div>
              <StudentDrivingPrefs
                value={form.prefs}
                onChange={(prefs: StudentDrivingPrefsValue) => setForm((f) => ({ ...f, prefs }))}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Manzil</label>
                  <input className="input" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}/>
                </div>
                <div>
                  <label className="field-label">Holat</label>
                  <select className="select" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                    {STATUSES.map((st) => (<option key={st} value={st}>{STUDENT_STATUS_LABELS[st] ?? st}</option>))}
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">To‘lov summasi (so‘m)</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step={1000}
                    value={form.totalFee}
                    onChange={(e) => setForm((f) => ({ ...f, totalFee: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="field-label">To‘langan (so‘m)</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step={1000}
                    value={form.paidAmount}
                    onChange={(e) => setForm((f) => ({ ...f, paidAmount: e.target.value }))}
                  />
                </div>
              </div>
              <div className="student-creds-box">
                <div className="student-creds-box__title">Mobil login / parol</div>
                {editing.user?.login ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label className="field-label">Login</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <code className="input student-creds-box__value">{editing.user.login}</code>
                        <CopyButton text={editing.user.login} />
                      </div>
                    </div>
                    <div>
                      <label className="field-label">Parol</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {editing.user.appPasswordPlain ? (
                          <>
                            <code className="input student-creds-box__value">{editing.user.appPasswordPlain}</code>
                            <CopyButton text={editing.user.appPasswordPlain} />
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ width: '100%' }}
                            disabled={credBusyId === editing.id}
                            onClick={() => ensureCredentials(editing)}
                          >
                            {credBusyId === editing.id ? '...' : 'Parolni ko‘rsatish'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={credBusyId === editing.id || !editing.group}
                    onClick={() => ensureCredentials(editing)}
                  >
                    {credBusyId === editing.id ? '...' : editing.group ? 'Login va parol yaratish' : 'Avval guruhga biriktirilsin'}
                  </button>
                )}
              </div>
            </div>
            <div className="student-modal__footer">
              <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={saving || !form.firstName || !form.lastName || !form.phone}>
                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </div>
          </div>
        </div>)}
    </PageShell>);
}
