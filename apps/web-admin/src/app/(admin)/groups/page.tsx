'use client';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { ROLE_LABELS } from '@/lib/permissions';
import { formatPersonName } from '@/lib/format-text';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import { CloseIcon, FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { GroupPlacements, type PlacementList } from '@/components/MixedClasses';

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

function IconArchive() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="4" width="18" height="4" rx="1" />
            <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" />
            <path d="M10 12h4" />
        </svg>
    );
}
function IconRestore() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 12a9 9 0 1 0 3-6.7" />
            <polyline points="3 4 3 10 9 10" />
        </svg>
    );
}
function IconMix() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M16 3h5v5" /><path d="M4 20 21 3" /><path d="M21 16v5h-5" /><path d="M15 15l6 6" /><path d="M4 4l5 5" />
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
    endDate?: string | null;
    id: string;
    name: string;
    gradeLevel?: number | null;
    letter?: string | null;
    maxStudents: number;
    monthlyFee?: string | number | null;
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
    monthlyFee: '',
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
    /** Sinfni yopish / qayta ochish oynasi */
    const [statusChange, setStatusChange] = useState<null | { cls: SchoolClass; action: 'close' | 'reopen' }>(null);
    const [statusAck, setStatusAck] = useState(false);

    const [editing, setEditing] = useState<SchoolClass | 'new' | null>(null);
    /** Aralash o‘qish: sozlama holati va sinf bo‘yicha (ketadigan + keladigan) soni */
    const [mixed, setMixed] = useState<{ enabled: boolean; counts: Record<string, number> } | null>(null);
    const [mixedFor, setMixedFor] = useState<SchoolClass | null>(null);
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
        api<SchoolClass[]>(`/organizations/${orgId}/groups?${params}`)
            .then(setClasses)
            .catch((e) => setError(e instanceof Error ? e.message : 'Sinflar yuklanmadi'));
        api<AcademicYear[]>(`/organizations/${orgId}/academic-years`).then(setYears).catch(() => setYears([]));
        if (canManage) {
            api<Room[]>(`/organizations/${orgId}/rooms`).then(setRooms).catch(() => setRooms([]));
            api<Subject[]>(`/organizations/${orgId}/subjects`).then(setSubjects).catch(() => setSubjects([]));
            api<PersonRef[]>(`/organizations/${orgId}/groups/leader-candidates${branchQuery}`).then(setClassTeachers).catch(() => setClassTeachers([]));
            api<PersonRef[]>(`/organizations/${orgId}/teaching-staff`).then(setTeachingStaff).catch(() => setTeachingStaff([]));
            loadMixed();
        }
    }

    function loadMixed() {
        if (!orgId) return;
        api<PlacementList>(`/organizations/${orgId}/placements`)
            .then((res) => {
                const counts: Record<string, number> = {};
                for (const p of res.items) {
                    counts[p.group.id] = (counts[p.group.id] ?? 0) + 1;
                    if (p.homeGroup) counts[p.homeGroup.id] = (counts[p.homeGroup.id] ?? 0) + 1;
                }
                setMixed({ enabled: res.enabled, counts });
            })
            .catch(() => setMixed(null));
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
            monthlyFee: c.monthlyFee != null ? String(Math.round(Number(c.monthlyFee))) : '',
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
            monthlyFee: form.monthlyFee.trim() ? Number(form.monthlyFee) : null,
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

    function askStatusChange(cls: SchoolClass, action: 'close' | 'reopen') {
        setError('');
        setStatusAck(false);
        setStatusChange({ cls, action });
    }

    async function applyStatusChange() {
        if (!orgId || !statusChange) return;
        const { cls, action } = statusChange;
        setSaving(true);
        setError('');
        try {
            if (action === 'close') await api(`/organizations/${orgId}/groups/${cls.id}`, { method: 'DELETE' });
            else await api(`/organizations/${orgId}/groups/${cls.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
            setStatusChange(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Holat o‘zgarmadi');
        }
        finally {
            setSaving(false);
        }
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
            // Fanlar sahifa ochilgandan keyin qo‘shilgan bo‘lishi mumkin — ro‘yxatni har safar yangilaymiz.
            const [fresh, rows] = await Promise.all([
                api<Subject[]>(`/organizations/${orgId}/subjects`).catch(() => null),
                api<Array<{ subject: { id: string }; teacher?: { id: string } | null; hoursPerWeek: number }>>(
                    `/organizations/${orgId}/groups/${c.id}/subjects`,
                ),
            ]);
            if (fresh) setSubjects(fresh);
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
                            <option value="completed">Yopilgan</option>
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
                                    <td className="cell-muted">
                                        {c.academicYear?.name ?? '—'}
                                        {c.monthlyFee != null ? <div>{Math.round(Number(c.monthlyFee)).toLocaleString('ru-RU')} so‘m/oy</div> : null}
                                    </td>
                                    <td>{c.room?.name ?? <span className="cell-muted">—</span>}</td>
                                    <td>{c.leader ? personName(c.leader) : <span className="cell-muted">Biriktirilmagan</span>}</td>
                                    <td style={{ minWidth: 160 }}>
                                        <div className="progress-bar"><div className="progress-fill" style={{ width: `${Math.min(pct, 100)}%` }} /></div>
                                        <div className="cell-muted" style={{ marginTop: 6 }}>{c._count.students} / {c.maxStudents}</div>
                                    </td>
                                    <td>
                                        {(() => {
                                            const n = c._count.subjects ?? 0;
                                            const inner = (
                                                <>
                                                    <span className="subj-chip__icon" aria-hidden><IconBook /></span>
                                                    {n > 0 ? (
                                                        <span className="subj-chip__text"><b>{n}</b></span>
                                                    ) : (
                                                        <span className="subj-chip__text">{canManage ? 'Biriktirish' : 'Fan yo‘q'}</span>
                                                    )}
                                                </>
                                            );
                                            const cls = `subj-chip${n === 0 ? ' subj-chip--empty' : ''}`;
                                            return canManage ? (
                                                <button type="button" className={cls} onClick={() => void openSubjects(c)} title="Fanlar va o‘qituvchilar">{inner}</button>
                                            ) : (
                                                <span className={cls}>{inner}</span>
                                            );
                                        })()}
                                    </td>
                                    <td>
                                        <span className={`badge ${active ? 'badge-green' : 'badge-gray'}`} title={active ? 'Sinf joriy o‘quv jarayonida' : `Yopilgan${c.endDate ? ` · ${String(c.endDate).slice(0, 10).split('-').reverse().join('.')}` : ''}`}>
                                            {active ? 'Faol' : 'Yopilgan'}
                                        </span>
                                    </td>
                                    <td className="col-actions">
                                        <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                                            {canSendContract && active && (
                                                <button type="button" className="icon-btn icon-btn-schedule" disabled={sendingId === c.id} title="Sinfga shartnoma yuborish" aria-label="Shartnoma yuborish" onClick={() => void sendContract(c)}>
                                                    {sendingId === c.id ? <span className="icon-btn__spin" aria-hidden /> : <IconContract />}
                                                </button>
                                            )}
                                            {canManage && mixed && (mixed.enabled || mixed.counts[c.id]) ? (
                                                <button
                                                    type="button"
                                                    className="icon-btn icon-btn-schedule"
                                                    title={`Aralash o‘qish${mixed.counts[c.id] ? ` · ${mixed.counts[c.id]} ta o‘quvchi` : ''}`}
                                                    aria-label={`${c.name} — aralash o‘qish`}
                                                    onClick={() => setMixedFor(c)}
                                                    style={{ position: 'relative' }}
                                                >
                                                    <IconMix />
                                                    {mixed.counts[c.id] ? (
                                                        <span style={{ position: 'absolute', top: -4, right: -4, background: '#6d28d9', color: '#fff', borderRadius: 999, fontSize: 10, minWidth: 16, height: 16, lineHeight: '16px', textAlign: 'center', padding: '0 4px' }}>
                                                            {mixed.counts[c.id]}
                                                        </span>
                                                    ) : null}
                                                </button>
                                            ) : null}
                                            {canManage && (
                                                <>
                                                    <RowActions onEdit={() => openEdit(c)} showDelete={false} />
                                                    {active ? (
                                                        <button type="button" className="icon-btn icon-btn-archive" title="Sinfni yopish" aria-label={`${c.name} sinfini yopish`} onClick={() => askStatusChange(c, 'close')}>
                                                            <IconArchive />
                                                        </button>
                                                    ) : (
                                                        <button type="button" className="icon-btn icon-btn-restore" title="Sinfni qayta ochish" aria-label={`${c.name} sinfini qayta ochish`} onClick={() => askStatusChange(c, 'reopen')}>
                                                            <IconRestore />
                                                        </button>
                                                    )}
                                                </>
                                            )}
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
                <Modal
                    title={editing === 'new' ? 'Yangi sinf' : 'Sinfni tahrirlash'}
                    subtitle={previewName || 'Sinf darajasi va harfini tanlang'}
                    onClose={() => setEditing(null)}
                    closeDisabled={saving}
                    size="md"
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={saving}>Bekor</button>
                            <button type="button" className="btn btn-primary" onClick={saveClass} disabled={saving || !previewName}>
                                {saving ? 'Saqlanmoqda...' : editing === 'new' ? 'Sinf yaratish' : 'Saqlash'}
                            </button>
                        </>
                    )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    <FormSection title="Sinf">
                        <FormRow>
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
                        </FormRow>
                        <FormRow>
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
                        </FormRow>
                    </FormSection>
                    <FormSection title="Boshqaruv va to‘lov">
                        <div>
                            <label className="field-label">Sinf rahbari</label>
                            <select className="select" value={form.leaderId} onChange={(e) => setForm((f) => ({ ...f, leaderId: e.target.value }))}>
                                <option value="">Biriktirilmagan</option>
                                {classTeachers.map((t) => <option key={t.id} value={t.id}>{personName(t)}</option>)}
                            </select>
                        </div>
                        <FormRow>
                            <div>
                                <label className="field-label">Maks. o‘quvchilar</label>
                                <input className="input" type="number" min={1} max={40} value={form.maxStudents} onChange={(e) => setForm((f) => ({ ...f, maxStudents: Number(e.target.value) }))} />
                            </div>
                            <div>
                                <label className="field-label">Oylik to‘lov (so‘m)</label>
                                <MoneyInput className="input" placeholder="Belgilanmagan" value={form.monthlyFee} onChange={(monthlyFee) => setForm((f) => ({ ...f, monthlyFee }))} />
                            </div>
                        </FormRow>
                    </FormSection>
                </Modal>
            )}

            {statusChange && (() => {
                const { cls, action } = statusChange;
                const n = cls._count.students;
                const closing = action === 'close';
                const needsAck = closing && n > 0;
                return (
                    <Modal
                        title={closing ? `${cls.name} sinfini yopish` : `${cls.name} sinfini qayta ochish`}
                        subtitle={cls.academicYear?.name ? `${cls.academicYear.name} o‘quv yili` : undefined}
                        onClose={() => setStatusChange(null)}
                        closeDisabled={saving}
                        size="sm"
                        tone={closing ? 'danger' : undefined}
                        autoFocus={false}
                        footer={(
                            <>
                                <button type="button" className="btn btn-secondary" onClick={() => setStatusChange(null)} disabled={saving}>Bekor qilish</button>
                                <button type="button" className={`btn ${closing ? 'btn-danger' : 'btn-primary'}`} onClick={() => void applyStatusChange()} disabled={saving || (needsAck && !statusAck)}>
                                    {saving ? 'Bajarilmoqda...' : closing ? 'Sinfni yopish' : 'Qayta ochish'}
                                </button>
                            </>
                        )}
                    >
                        {error && <div className="alert alert-error">{error}</div>}
                        <ul className="status-change__list">
                            {closing ? (
                                <>
                                    <li><b>Holat:</b> «Faol» → «Yopilgan». Sinf faol sinflar ro‘yxatidan chiqadi, «Yopilgan» filtrida qoladi.</li>
                                    <li>{n > 0 ? <><b>{n} ta o‘quvchi</b> «Bitiruvchi» holatiga o‘tadi.</> : 'Sinfda o‘quvchi yo‘q.'}</li>
                                    <li><b>Tugash sanasi</b> bugungi kun qilib yoziladi.</li>
                                    <li>Sinf o‘chirilmaydi — tarix, baholar va to‘lovlar saqlanadi.</li>
                                </>
                            ) : (
                                <>
                                    <li><b>Holat:</b> «Yopilgan» → «Faol».</li>
                                    <li>Yopishda «Bitiruvchi» bo‘lgan o‘quvchilar <b>avtomatik qaytmaydi</b> — ularni O‘quvchilar bo‘limida alohida o‘zgartiring.</li>
                                </>
                            )}
                        </ul>
                        {needsAck && (
                            <label className="form-modal__check">
                                <input type="checkbox" checked={statusAck} onChange={(e) => setStatusAck(e.target.checked)} />
                                <span>Tushundim: {n} ta o‘quvchi bitiruvchi bo‘ladi</span>
                            </label>
                        )}
                    </Modal>
                );
            })()}

            {mixedFor && orgId && (
                <Modal
                    title={`${mixedFor.name} — aralash o‘qish`}
                    subtitle="O‘quvchi ayrim fanlarni boshqa sinf bilan o‘qiydi; rasmiy sinfi o‘zgarmaydi"
                    onClose={() => setMixedFor(null)}
                    size="lg"
                    autoFocus={false}
                >
                    <GroupPlacements orgId={orgId} group={{ id: mixedFor.id, name: mixedFor.name }} canEdit={canManage} onChanged={loadMixed} />
                </Modal>
            )}

            {subjectsFor && (
                <Modal
                    title={`${subjectsFor.name} — fanlar`}
                    subtitle={`Haftasiga jami ${weeklyHours} soat · ${subjectRows.length} ta fan`}
                    onClose={() => setSubjectsFor(null)}
                    closeDisabled={saving}
                    size="lg"
                    autoFocus={false}
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={() => setSubjectsFor(null)} disabled={saving}>Bekor</button>
                            <button type="button" className="btn btn-primary" onClick={saveSubjects} disabled={saving || subjectRows.some((r) => !r.subjectId)}>
                                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                            </button>
                        </>
                    )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    {subjects.length === 0 && (
                        <div className="alert">Fanlar yo‘q — avval <Link href="/academics?tab=fanlar">O‘quv jarayoni → Fanlar</Link> bo‘limida qo‘shing.</div>
                    )}
                    {subjectsLoading ? <p className="cell-muted">Yuklanmoqda...</p> : (
                        <div className="assign-list">
                            <div className="assign-list__head" aria-hidden>
                                <span>Fan</span><span>O‘qituvchi</span><span>Soat/hafta</span><span />
                            </div>
                            {subjectRows.map((row, i) => (
                                <div key={i} className="assign-list__row">
                                    <select className="select" aria-label="Fan" value={row.subjectId} onChange={(e) => setSubjectRows((rs) => rs.map((r, j) => j === i ? { ...r, subjectId: e.target.value } : r))}>
                                        <option value="">Fan tanlang</option>
                                        {subjects.filter((s) => s.id === row.subjectId || (!usedSubjectIds.has(s.id) && s.isActive)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    </select>
                                    <select className="select" aria-label="O‘qituvchi" value={row.teacherId} onChange={(e) => setSubjectRows((rs) => rs.map((r, j) => j === i ? { ...r, teacherId: e.target.value } : r))}>
                                        <option value="">Biriktirilmagan</option>
                                        {teachingStaff.map((t) => (
                                            <option key={t.id} value={t.id}>
                                                {personName(t)}{t.role && t.role !== 'TEACHER' ? ` · ${ROLE_LABELS[t.role as keyof typeof ROLE_LABELS] ?? t.role}` : ''}
                                            </option>
                                        ))}
                                    </select>
                                    <input className="input" type="number" aria-label="Soat/hafta" min={1} max={20} value={row.hoursPerWeek} onChange={(e) => setSubjectRows((rs) => rs.map((r, j) => j === i ? { ...r, hoursPerWeek: Math.max(1, Math.min(20, Number(e.target.value) || 1)) } : r))} />
                                    <button type="button" className="icon-btn icon-btn-delete" aria-label="Olib tashlash" title="Olib tashlash" onClick={() => setSubjectRows((rs) => rs.filter((_, j) => j !== i))}>
                                        <CloseIcon />
                                    </button>
                                </div>
                            ))}
                            {!subjectRows.length && <p className="assign-list__empty">Hali fan biriktirilmagan</p>}
                            <button type="button" className="assign-list__add" disabled={subjectRows.length >= subjects.length} onClick={() => setSubjectRows((rs) => [...rs, { subjectId: '', teacherId: '', hoursPerWeek: 2 }])}>
                                + Fan qo‘shish
                            </button>
                        </div>
                    )}
                </Modal>
            )}
        </PageShell>
    );
}
