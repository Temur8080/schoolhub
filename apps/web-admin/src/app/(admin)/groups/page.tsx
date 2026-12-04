'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { ROLE_LABELS } from '@/lib/permissions';
import { formatPersonName } from '@/lib/format-text';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import { CloseIcon } from '@/components/ui/Modal';

function IconContract() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
            <line x1="16" y1="13" x2="8" y2="13"/>
            <line x1="16" y1="17" x2="8" y2="17"/>
        </svg>
    );
}

function IconBook() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
        </svg>
    );
}

interface PersonRef {
    id: string;
    firstName: string;
    lastName: string;
    role?: string;
}

interface SchoolClass {
    id: string;
    name: string;
    gradeLevel?: number | null;
    letter?: string | null;
    maxStudents: number;
    isActive?: boolean;
    leader?: PersonRef | null;
    academicYear?: { id: string; name: string; isCurrent: boolean } | null;
    room?: { id: string; name: string } | null;
    _count: { students: number; subjects?: number };
}

interface AcademicYear { id: string; name: string; isCurrent: boolean }
interface Room { id: string; name: string; isActive: boolean }
interface Subject { id: string; name: string; shortName?: string | null; color?: string | null; isActive: boolean }
interface ClassSubjectRow {
    subjectId: string;
    teacherId: string;
    hoursPerWeek: number;
}

const GRADES = Array.from({ length: 11 }, (_, i) => i + 1);
const EMPTY_FORM = {
    gradeLevel: '' as number | '',
    letter: 'A',
    name: '',
    academicYearId: '',
    roomId: '',
    leaderId: '',
    maxStudents: 30,
};

function personName(p?: PersonRef | null) {
    if (!p) return '';
    return formatPersonName(`${p.firstName} ${p.lastName}`.trim());
}

export default function ClassesPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const role = user?.role ?? '';
    const canManage = ['DIRECTOR', 'MODERATOR', 'HEAD_TEACHER', 'SUPER_ADMIN'].includes(role);
    const canSendContract = ['DIRECTOR', 'MODERATOR', 'CLASS_TEACHER', 'SUPER_ADMIN'].includes(role);
    const { branchQuery } = useBranchContext();

    const [classes, setClasses] = useState<SchoolClass[]>([]);
    const [years, setYears] = useState<AcademicYear[]>([]);
    const [rooms, setRooms] = useState<Room[]>([]);
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [classTeachers, setClassTeachers] = useState<PersonRef[]>([]);
    const [teachingStaff, setTeachingStaff] = useState<PersonRef[]>([]);

    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const [yearFilter, setYearFilter] = useState('');
    const [gradeFilter, setGradeFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState<'active' | 'completed' | ''>('active');
    const [sendingId, setSendingId] = useState<string | null>(null);

    const [editing, setEditing] = useState<SchoolClass | 'new' | null>(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);

    const [subjectsFor, setSubjectsFor] = useState<SchoolClass | null>(null);
    const [subjectRows, setSubjectRows] = useState<ClassSubjectRow[]>([]);
    const [subjectsLoading, setSubjectsLoading] = useState(false);

    function load() {
        if (!orgId) return;
        const params = new URLSearchParams();
        if (branchQuery.startsWith('?')) {
            new URLSearchParams(branchQuery.slice(1)).forEach((v, k) => params.set(k, v));
        }
        params.set('status', 'confirmed');
        params.set('kind', 'STANDARD');
        api<SchoolClass[]>(`/organizations/${orgId}/groups?${params}`)
            .then(setClasses)
            .catch((e) => setError(e instanceof Error ? e.message : 'Sinflar yuklanmadi'));
        api<AcademicYear[]>(`/organizations/${orgId}/academic-years`).then(setYears).catch(() => setYears([]));
        if (canManage) {
            api<Room[]>(`/organizations/${orgId}/rooms`).then(setRooms).catch(() => setRooms([]));
            api<Subject[]>(`/organizations/${orgId}/subjects`).then(setSubjects).catch(() => setSubjects([]));
            api<PersonRef[]>(`/organizations/${orgId}/groups/leader-candidates${branchQuery}`).then(setClassTeachers).catch(() => setClassTeachers([]));
            api<PersonRef[]>(`/organizations/${orgId}/teaching-staff`).then(setTeachingStaff).catch(() => setTeachingStaff([]));
        }
    }

    useEffect(() => { load(); }, [orgId, branchQuery]);

    const currentYearId = useMemo(() => years.find((y) => y.isCurrent)?.id ?? '', [years]);
    useEffect(() => {
        if (!yearFilter && currentYearId) setYearFilter(currentYearId);
    }, [currentYearId]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return classes.filter((c) => {
            const active = c.isActive !== false;
            if (statusFilter === 'active' && !active) return false;
            if (statusFilter === 'completed' && active) return false;
            if (yearFilter && c.academicYear?.id !== yearFilter) return false;
            if (gradeFilter && String(c.gradeLevel ?? '') !== gradeFilter) return false;
            if (!q) return true;
            return [c.name, personName(c.leader), c.room?.name].filter(Boolean).join(' ').toLowerCase().includes(q);
        });
    }, [classes, query, statusFilter, yearFilter, gradeFilter]);

    const studentTotal = useMemo(() => filtered.reduce((s, c) => s + c._count.students, 0), [filtered]);

    function openCreate() {
        setEditing('new');
        setForm({ ...EMPTY_FORM, academicYearId: currentYearId });
        setError('');
    }

    function openEdit(c: SchoolClass) {
        setEditing(c);
        setForm({
            gradeLevel: c.gradeLevel ?? '',
            letter: c.letter ?? '',
            name: c.gradeLevel ? '' : c.name,
            academicYearId: c.academicYear?.id ?? '',
            roomId: c.room?.id ?? '',
            leaderId: c.leader?.id ?? '',
            maxStudents: c.maxStudents,
        });
        setError('');
    }

    const previewName = form.gradeLevel
        ? (form.letter.trim() ? `${form.gradeLevel}-${form.letter.trim().toUpperCase()}` : `${form.gradeLevel}-sinf`)
        : form.name.trim();

    async function saveClass() {
        if (!orgId || !editing) return;
        setSaving(true);
        setError('');
        const body = {
            ...(form.gradeLevel ? { gradeLevel: Number(form.gradeLevel), letter: form.letter.trim() } : { name: form.name.trim() }),
            academicYearId: form.academicYearId,
            roomId: form.roomId,
            leaderId: form.leaderId,
            maxStudents: Number(form.maxStudents) || 30,
        };
        try {
            if (editing === 'new') {
                await api(`/organizations/${orgId}/groups`, { method: 'POST', body: JSON.stringify(body) });
            }
            else {
                await api(`/organizations/${orgId}/groups/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
            }
            setEditing(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlanmadi');
        }
        finally {
            setSaving(false);
        }
    }

    async function completeClass(id: string) {
        if (!orgId) return;
        await api(`/organizations/${orgId}/groups/${id}`, { method: 'DELETE' });
        load();
    }

    async function reactivateClass(id: string) {
        if (!orgId) return;
        await api(`/organizations/${orgId}/groups/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
        load();
    }

    async function sendContract(c: SchoolClass) {
        if (!orgId || !canSendContract || c.isActive === false) return;
        if (!await confirmDialog(`«${c.name}» sinfidagi o‘quvchilarga shartnoma yuborilsinmi? Fayli yuklanmaganlar o‘tkazib yuboriladi.`)) return;
        setSendingId(c.id);
        setError('');
        try {
            const res = await api<{ sent: number; skipped: number }>(
                `/organizations/${orgId}/groups/${c.id}/contracts`,
                { method: 'POST', body: JSON.stringify({}) },
            );
            alert(`Yuborildi: ${res.sent ?? 0} · O‘tkazib yuborildi: ${res.skipped ?? 0}`);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Shartnoma yuborilmadi');
        }
        finally {
            setSendingId(null);
        }
    }

    async function openSubjects(c: SchoolClass) {
        if (!orgId) return;
        setSubjectsFor(c);
        setSubjectsLoading(true);
        setError('');
        try {
            const rows = await api<Array<{ subject: { id: string }; teacher?: { id: string } | null; hoursPerWeek: number }>>(
                `/organizations/${orgId}/groups/${c.id}/subjects`,
            );
            setSubjectRows(rows.map((r) => ({ subjectId: r.subject.id, teacherId: r.teacher?.id ?? '', hoursPerWeek: r.hoursPerWeek })));
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Fanlar yuklanmadi');
            setSubjectRows([]);
        }
        finally {
            setSubjectsLoading(false);
        }
    }

    async function saveSubjects() {
        if (!orgId || !subjectsFor) return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/groups/${subjectsFor.id}/subjects`, {
                method: 'PUT',
                body: JSON.stringify({
                    subjects: subjectRows
                        .filter((r) => r.subjectId)
                        .map((r) => ({ subjectId: r.subjectId, teacherId: r.teacherId || undefined, hoursPerWeek: r.hoursPerWeek })),
                }),
            });
            setSubjectsFor(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlanmadi');
        }
        finally {
            setSaving(false);
        }
    }

    const weeklyHours = subjectRows.reduce((s, r) => s + (r.subjectId ? r.hoursPerWeek : 0), 0);
    const usedSubjectIds = new Set(subjectRows.map((r) => r.subjectId));

    return (
        <PageShell className="page-shell--groups">
            <div className="attendance-top attendance-top--compact page-head">
                <div className="attendance-top__head">
                    <div className="page-head__title">
                        <h1 className="attendance-top__title">Sinflar</h1>
                        <p className="page-desc">{filtered.length} ta sinf · {studentTotal} o‘quvchi</p>
                    </div>
                    <div className="attendance-top__filters students-filters">
                        <input className="input students-filter-select" style={{ minWidth: 160 }} placeholder="Qidirish..." value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Qidirish" />
                        <select className="select students-filter-select" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} aria-label="O‘quv yili">
                            <option value="">Barcha o‘quv yillari</option>
                            {years.map((y) => <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? ' (joriy)' : ''}</option>)}
                        </select>
                        <select className="select students-filter-select" value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)} aria-label="Sinf darajasi">
                            <option value="">Barcha sinflar</option>
                            {GRADES.map((g) => <option key={g} value={String(g)}>{g}-sinflar</option>)}
                        </select>
                        <select className="select students-filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'active' | 'completed' | '')} aria-label="Holat">
                            <option value="">Barcha holat</option>
                            <option value="active">Faol</option>
                            <option value="completed">Tugatilgan</option>
                        </select>
                        {canManage && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>+ Sinf</button>
                        )}
                    </div>
                </div>
            </div>
            <PageBody>
                {error && !editing && !subjectsFor && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
                {canManage && years.length === 0 && (
                    <div className="alert" style={{ marginBottom: 12 }}>
                        Avval <Link href="/academics">O‘quv jarayoni</Link> sahifasida o‘quv yili, fanlar va xonalarni kiriting.
                    </div>
                )}
                <DataTable footer={`${filtered.length} / ${classes.length} sinf`}>
                    <thead>
                        <tr>
                            <th>Sinf</th>
                            <th>O‘quv yili</th>
                            <th>Xona</th>
                            <th>Sinf rahbari</th>
                            <th>O‘quvchilar</th>
                            <th>Fanlar</th>
                            <th>Holat</th>
                            <th className="col-actions">Amallar</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.map((c) => {
                            const active = c.isActive !== false;
                            const pct = c.maxStudents > 0 ? Math.round((c._count.students / c.maxStudents) * 100) : 0;
                            return (
                                <tr key={c.id}>
                                    <td>
                                        <Link href={`/students?groupId=${encodeURIComponent(c.id)}`} className="cell-primary" style={{ textDecoration: 'none' }} title="Sinf o‘quvchilari">
                                            {c.name}
                                        </Link>
                                    </td>
                                    <td className="cell-muted">{c.academicYear?.name ?? '—'}</td>
                                    <td>{c.room?.name ?? <span className="cell-muted">—</span>}</td>
                                    <td>{c.leader ? personName(c.leader) : <span className="cell-muted">Biriktirilmagan</span>}</td>
                                    <td style={{ minWidth: 160 }}>
                                        <div className="progress-bar"><div className="progress-fill" style={{ width: `${Math.min(pct, 100)}%` }} /></div>
                                        <div className="cell-muted" style={{ marginTop: 6 }}>{c._count.students} / {c.maxStudents}</div>
                                    </td>
                                    <td>
                                        {canManage ? (
                                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openSubjects(c)} title="Fanlar va o‘qituvchilar">
                                                <IconBook /> {c._count.subjects ?? 0}
                                            </button>
                                        ) : (c._count.subjects ?? 0)}
                                    </td>
                                    <td><span className={`badge ${active ? 'badge-green' : 'badge-gray'}`}>{active ? 'Faol' : 'Tugatilgan'}</span></td>
                                    <td className="col-actions">
                                        <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                                            {canSendContract && active && (
                                                <button type="button" className="icon-btn icon-btn-schedule" disabled={sendingId === c.id} title="Sinfga shartnoma yuborish" aria-label="Shartnoma yuborish" onClick={() => void sendContract(c)}>
                                                    {sendingId === c.id ? <span className="icon-btn__spin" aria-hidden /> : <IconContract />}
                                                </button>
                                            )}
                                            {canManage && (active ? (
                                                <RowActions onEdit={() => openEdit(c)} onDelete={() => completeClass(c.id)} deleteTitle="Tugatish" confirmMessage="Sinfni tugatilgan deb belgilaysizmi? O‘quvchilar bitiruvchi bo‘ladi." />
                                            ) : (
                                                <RowActions onEdit={() => openEdit(c)} onDelete={() => reactivateClass(c.id)} deleteTitle="Qayta faollashtirish" confirmMessage="Sinfni qayta faollashtirasizmi?" />
                                            ))}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                        {!filtered.length && (
                            <tr><td colSpan={8} className="empty empty--state">{classes.length === 0 ? 'Sinflar yo‘q' : 'Filter bo‘yicha natija topilmadi'}</td></tr>
                        )}
                    </tbody>
                </DataTable>
            </PageBody>

            {editing && (
                <div className="modal-overlay" onClick={() => setEditing(null)} role="presentation">
                    <div className="modal-panel group-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="class-title">
                        <div className="modal-header">
                            <div>
                                <h2 id="class-title" style={{ margin: 0, fontWeight: 700 }}>{editing === 'new' ? 'Yangi sinf' : 'Sinfni tahrirlash'}</h2>
                                <p className="group-modal__sub">{previewName || '—'}</p>
                            </div>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(null)} aria-label="Yopish"><CloseIcon /></button>
                        </div>
                        <div className="group-modal__body">
                            {error && <div className="alert alert-error">{error}</div>}
                            <section className="group-modal__section">
                                <div className="group-modal__row">
                                    <div>
                                        <label className="field-label">Sinf <span className="req">*</span></label>
                                        <select className="select" value={form.gradeLevel === '' ? '' : String(form.gradeLevel)} onChange={(e) => setForm((f) => ({ ...f, gradeLevel: e.target.value ? Number(e.target.value) : '' }))}>
                                            <option value="">Boshqa (nom bilan)</option>
                                            {GRADES.map((g) => <option key={g} value={g}>{g}-sinf</option>)}
                                        </select>
                                    </div>
                                    {form.gradeLevel ? (
                                        <div>
                                            <label className="field-label">Harfi</label>
                                            <input className="input" maxLength={4} value={form.letter} onChange={(e) => setForm((f) => ({ ...f, letter: e.target.value }))} placeholder="A" />
                                        </div>
                                    ) : (
                                        <div>
                                            <label className="field-label">Nomi <span className="req">*</span></label>
                                            <input className="input" maxLength={60} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Masalan: Tayyorlov sinfi" />
                                        </div>
                                    )}
                                </div>
                                <div className="group-modal__row">
                                    <div>
                                        <label className="field-label">O‘quv yili</label>
                                        <select className="select" value={form.academicYearId} onChange={(e) => setForm((f) => ({ ...f, academicYearId: e.target.value }))}>
                                            <option value="">—</option>
                                            {years.map((y) => <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? ' (joriy)' : ''}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="field-label">Xona</label>
                                        <select className="select" value={form.roomId} onChange={(e) => setForm((f) => ({ ...f, roomId: e.target.value }))}>
                                            <option value="">—</option>
                                            {rooms.filter((r) => r.isActive || r.id === form.roomId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                                        </select>
                                    </div>
                                </div>
                                <div className="group-modal__row">
                                    <div>
                                        <label className="field-label">Sinf rahbari</label>
                                        <select className="select" value={form.leaderId} onChange={(e) => setForm((f) => ({ ...f, leaderId: e.target.value }))}>
                                            <option value="">Biriktirilmagan</option>
                                            {classTeachers.map((t) => <option key={t.id} value={t.id}>{personName(t)}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="field-label">Maks. o‘quvchilar</label>
                                        <input className="input" type="number" min={1} max={40} value={form.maxStudents} onChange={(e) => setForm((f) => ({ ...f, maxStudents: Number(e.target.value) }))} />
                                    </div>
                                </div>
                            </section>
                        </div>
                        <div className="group-modal__footer">
                            <button type="button" className="btn btn-primary" onClick={saveClass} disabled={saving || !previewName}>
                                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {subjectsFor && (
                <div className="modal-overlay" onClick={() => setSubjectsFor(null)} role="presentation">
                    <div className="modal-panel group-modal" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="class-subjects-title">
                        <div className="modal-header">
                            <div>
                                <h2 id="class-subjects-title" style={{ margin: 0, fontWeight: 700 }}>{subjectsFor.name} — fanlar</h2>
                                <p className="group-modal__sub">Haftasiga jami {weeklyHours} soat</p>
                            </div>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSubjectsFor(null)} aria-label="Yopish"><CloseIcon /></button>
                        </div>
                        <div className="group-modal__body">
                            {error && <div className="alert alert-error">{error}</div>}
                            {subjects.length === 0 && (
                                <div className="alert">Fanlar yo‘q — avval <Link href="/academics?tab=fanlar">O‘quv jarayoni → Fanlar</Link> bo‘limida qo‘shing.</div>
                            )}
                            {subjectsLoading ? <p className="cell-muted">Yuklanmoqda...</p> : (
                                <table className="table" style={{ width: '100%' }}>
                                    <thead>
                                        <tr><th>Fan</th><th>O‘qituvchi</th><th style={{ width: 110 }}>Soat/hafta</th><th style={{ width: 40 }} /></tr>
                                    </thead>
                                    <tbody>
                                        {subjectRows.map((row, i) => (
                                            <tr key={i}>
                                                <td>
                                                    <select className="select" value={row.subjectId} onChange={(e) => setSubjectRows((rs) => rs.map((r, j) => j === i ? { ...r, subjectId: e.target.value } : r))}>
                                                        <option value="">Fan tanlang</option>
                                                        {subjects.filter((s) => s.id === row.subjectId || (!usedSubjectIds.has(s.id) && s.isActive)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                                    </select>
                                                </td>
                                                <td>
                                                    <select className="select" value={row.teacherId} onChange={(e) => setSubjectRows((rs) => rs.map((r, j) => j === i ? { ...r, teacherId: e.target.value } : r))}>
                                                        <option value="">Biriktirilmagan</option>
                                                        {teachingStaff.map((t) => (
                                                            <option key={t.id} value={t.id}>
                                                                {personName(t)}{t.role && t.role !== 'TEACHER' ? ` · ${ROLE_LABELS[t.role as keyof typeof ROLE_LABELS] ?? t.role}` : ''}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </td>
                                                <td>
                                                    <input className="input" type="number" min={1} max={20} value={row.hoursPerWeek} onChange={(e) => setSubjectRows((rs) => rs.map((r, j) => j === i ? { ...r, hoursPerWeek: Math.max(1, Math.min(20, Number(e.target.value) || 1)) } : r))} />
                                                </td>
                                                <td>
                                                    <button type="button" className="btn btn-secondary btn-sm" aria-label="Olib tashlash" onClick={() => setSubjectRows((rs) => rs.filter((_, j) => j !== i))}>×</button>
                                                </td>
                                            </tr>
                                        ))}
                                        {!subjectRows.length && <tr><td colSpan={4} className="cell-muted">Hali fan biriktirilmagan</td></tr>}
                                    </tbody>
                                </table>
                            )}
                            <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 10 }} disabled={subjectRows.length >= subjects.length} onClick={() => setSubjectRows((rs) => [...rs, { subjectId: '', teacherId: '', hoursPerWeek: 2 }])}>
                                + Fan qo‘shish
                            </button>
                        </div>
                        <div className="group-modal__footer">
                            <button type="button" className="btn btn-primary" onClick={saveSubjects} disabled={saving || subjectRows.some((r) => !r.subjectId)}>
                                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </PageShell>
    );
}
