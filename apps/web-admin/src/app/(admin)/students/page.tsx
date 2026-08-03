'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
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
export default function StudentsPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const { activeBranchId, branchQuery, createBranchId, } = useBranchContext();
    const [students, setStudents] = useState<Student[]>([]);
    const [groups, setGroups] = useState<Group[]>([]);
    const [query, setQuery] = useState('');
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
    const filtered = students.filter((s) => {
        const q = query.toLowerCase();
        return !q || `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) || s.phone.includes(q);
    });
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
        if (student.user?.login && student.user?.appPasswordPlain)
            return;
        setCredBusyId(student.id);
        setError('');
        try {
            await api(`/organizations/${orgId}/students/${student.id}/credentials/regenerate`, {
                method: 'POST',
            });
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Login/parol yaratilmadi');
        }
        finally {
            setCredBusyId(null);
        }
    }
    function copyText(text: string) {
        void navigator.clipboard?.writeText(text);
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
    return (<PageShell>
      <div className="attendance-top">
        <div className="attendance-top__head">
          <h1 className="attendance-top__title">O&apos;quvchilar</h1>
        </div>
        <p className="page-desc" style={{ margin: '4px 0 0' }}>
          Jami {students.length} ta ro&apos;yxatdan o&apos;tgan
        </p>
      </div>
      <PageBody>
        <DataTable toolbar={(<>
              <input className="input toolbar-search" placeholder="Ism yoki telefon bo'yicha qidirish..." value={query} onChange={(e) => setQuery(e.target.value)}/>
              <button type="button" className="btn btn-primary" onClick={() => {
                setError('');
                setCreating(true);
            }}>
                + O&apos;quvchi qo&apos;shish
              </button>
              <span className="cell-muted">{filtered.length} ta ko'rsatilmoqda</span>
            </>)} footer={`${filtered.length} / ${students.length} o'quvchi`}>
          <thead>
            <tr>
              <th>O'quvchi</th>
              <th>Toifa</th>
              <th>Guruh</th>
              <th>Holat</th>
              <th>Kim olib kelgan</th>
              <th>Login</th>
              <th>Parol</th>
              <th>To'lov</th>
              <th>Hujjatlar</th>
              <th className="col-actions">Amallar</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (<tr key={s.id}>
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
                  {s.user?.login ? (<button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '4px 8px', fontFamily: 'ui-monospace, monospace' }} title="Nusxa olish" onClick={() => copyText(s.user!.login!)}>
                      {s.user.login}
                    </button>) : (<button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '4px 8px' }} disabled={credBusyId === s.id || !s.group} onClick={() => ensureCredentials(s)}>
                      {credBusyId === s.id ? '...' : 'Yaratish'}
                    </button>)}
                </td>
                <td>
                  {s.user?.appPasswordPlain ? (<button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '4px 8px', fontFamily: 'ui-monospace, monospace' }} title="Nusxa olish" onClick={() => copyText(s.user!.appPasswordPlain!)}>
                      {s.user.appPasswordPlain}
                    </button>) : s.user?.login ? (<button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '4px 8px' }} disabled={credBusyId === s.id} onClick={() => ensureCredentials(s)}>
                      {credBusyId === s.id ? '...' : 'Ko‘rsatish'}
                    </button>) : (<span className="cell-muted">—</span>)}
                </td>
                <td>
                  <span className="cell-primary">{Number(s.paidAmount).toLocaleString()}</span>
                  <span className="cell-muted"> / {Number(s.totalFee).toLocaleString()} so'm</span>
                </td>
                <td>
                  <button type="button" className="btn btn-secondary" onClick={() => {
                setError('');
                setDocumentStudent(s);
            }} title="Hujjatlarni ko‘rish">
                    {s.documents?.some((d) => d.type === 'PASSPORT') ? '✓' : '○'} Pasport ·{' '}
                    {s.documents?.some((d) => d.type === 'MEDICAL_086') ? '✓' : '○'} 086
                  </button>
                </td>
                <td className="col-actions">
                  <RowActions onEdit={() => openEdit(s)} onDelete={() => deleteStudent(s.id)}/>
                </td>
              </tr>))}
            {!filtered.length && (<tr><td colSpan={9} className="empty">O'quvchilar topilmadi</td></tr>)}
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
                  <button type="button" className="btn btn-secondary" onClick={() => copyText(createdCreds.login)}>Nusxa</button>
                </div>
              </div>
              <div>
                <label className="field-label">Parol</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <code className="input" style={{ flex: 1, display: 'flex', alignItems: 'center' }}>{createdCreds.password}</code>
                  <button type="button" className="btn btn-secondary" onClick={() => copyText(createdCreds.password)}>Nusxa</button>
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
            </div>
            <div className="student-modal__footer">
              <button type="button" className="btn btn-primary" onClick={createStudent} disabled={saving ||
                !createForm.firstName ||
                !createForm.lastName ||
                !createForm.middleName ||
                !createForm.phone ||
                !createForm.groupId}>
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
