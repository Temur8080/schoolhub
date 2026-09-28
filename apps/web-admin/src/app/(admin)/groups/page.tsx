'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { LicenseCategorySelect } from '@/components/LicenseCategorySelect';
import { ROLE_LABELS } from '@/lib/permissions';
import { formatLabel, formatPersonName } from '@/lib/format-text';
import { localToday } from '@/lib/csv';

interface PersonRef {
    id: string;
    firstName: string;
    lastName: string;
}

interface Group {
    id: string;
    name: string;
    category: string;
    maxStudents: number;
    isActive?: boolean;
    _count: { students: number };
    theoryTeacher?: PersonRef | null;
    leader?: PersonRef | null;
    instructors?: Array<{ instructor: PersonRef }>;
    startDate?: string | null;
    endDate?: string | null;
}

interface StaffCandidate {
    id: string;
    firstName: string;
    lastName: string;
    role?: string;
}

const emptyCreate = {
    name: '',
    category: 'B',
    maxStudents: 24,
    theoryTeacherId: '',
    instructorIds: [] as string[],
    leaderId: '',
    startDate: '',
    endDate: '',
};

function toDateInput(value?: string | null) {
    if (!value) return '';
    return value.slice(0, 10);
}

function formatDate(value?: string | null) {
    const raw = toDateInput(value);
    if (!raw) return '—';
    const [y, m, d] = raw.split('-');
    if (!y || !m || !d) return '—';
    return `${d}.${m}.${y}`;
}

function localPlusMonths(months: number) {
    const d = new Date();
    d.setMonth(d.getMonth() + months);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function personName(p?: PersonRef | null) {
    if (!p) return '';
    return formatPersonName(`${p.firstName} ${p.lastName}`.trim());
}

export default function GroupsPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = ['DIRECTOR', 'MODERATOR', 'SUPER_ADMIN'].includes(user?.role ?? '');
    const canSendContract = ['DIRECTOR', 'MODERATOR', 'GROUP_LEADER', 'SUPER_ADMIN'].includes(user?.role ?? '');
    const { branchQuery, createBranchId } = useBranchContext();
    const [groups, setGroups] = useState<Group[]>([]);
    const [leaders, setLeaders] = useState<StaffCandidate[]>([]);
    const [teachers, setTeachers] = useState<StaffCandidate[]>([]);
    const [creating, setCreating] = useState(false);
    const [sendingGroupId, setSendingGroupId] = useState<string | null>(null);
    const [editing, setEditing] = useState<Group | null>(null);
    const [createForm, setCreateForm] = useState(emptyCreate);
    const [form, setForm] = useState({
        name: '',
        maxStudents: 24,
        theoryTeacherId: '',
        instructorIds: [] as string[],
        leaderId: '',
        startDate: '',
        endDate: '',
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState<'active' | 'completed' | ''>('active');

    const theoryTeachers = useMemo(
        () => teachers.filter((t) => t.role === 'THEORY_TEACHER' || !t.role),
        [teachers],
    );
    const instructors = useMemo(
        () => teachers.filter((t) => t.role === 'INSTRUCTOR'),
        [teachers],
    );

    function load() {
        if (!orgId) return;
        const params = new URLSearchParams();
        if (branchQuery.startsWith('?')) {
            const fromBranch = new URLSearchParams(branchQuery.slice(1));
            fromBranch.forEach((v, k) => params.set(k, v));
        }
        params.set('status', 'all');
        api<Group[]>(`/organizations/${orgId}/groups?${params}`)
            .then(setGroups)
            .catch(console.error);
        if (canManage) {
            api<StaffCandidate[]>(`/organizations/${orgId}/groups/leader-candidates${branchQuery}`)
                .then(setLeaders)
                .catch(console.error);
            api<StaffCandidate[]>(`/organizations/${orgId}/groups/teacher-candidates${branchQuery}`)
                .then(setTeachers)
                .catch(console.error);
        }
    }

    useEffect(() => { load(); }, [orgId, branchQuery]);

    const categoryOptions = useMemo(
        () => [...new Set(groups.map((g) => g.category).filter(Boolean))].sort(),
        [groups],
    );

    const activeCount = useMemo(() => groups.filter((g) => g.isActive !== false).length, [groups]);
    const completedCount = useMemo(() => groups.filter((g) => g.isActive === false).length, [groups]);

    const hasActiveFilters = Boolean(query.trim() || categoryFilter || statusFilter !== 'active');

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return groups.filter((g) => {
            const isActive = g.isActive !== false;
            if (statusFilter === 'active' && !isActive) return false;
            if (statusFilter === 'completed' && isActive) return false;
            if (categoryFilter && g.category !== categoryFilter) return false;
            if (!q) return true;
            const hay = [
                g.name,
                g.category,
                personName(g.theoryTeacher),
                personName(g.leader),
                ...(g.instructors ?? []).map((x) => personName(x.instructor)),
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return hay.includes(q);
        });
    }, [groups, query, categoryFilter, statusFilter]);

    function clearFilters() {
        setQuery('');
        setCategoryFilter('');
        setStatusFilter('active');
    }

    async function sendGroupContract(g: Group) {
        if (!orgId || !canSendContract)
            return;
        if (g.isActive === false) {
            setError('Tugatilgan guruhga shartnoma yuborib bo‘lmaydi');
            return;
        }
        if (!confirm(`«${g.name}» guruhidagi o‘quvchilarga shartnoma yuborilsinmi? Fayli yuklanmaganlar o‘tkazib yuboriladi.`)) {
            return;
        }
        setSendingGroupId(g.id);
        setError('');
        try {
            const res = await api<{ sent: number; skipped: number }>(
                `/organizations/${orgId}/groups/${g.id}/contracts`,
                { method: 'POST', body: JSON.stringify({}) },
            );
            alert(`Yuborildi: ${res.sent ?? 0} · O‘tkazib yuborildi: ${res.skipped ?? 0}`);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Shartnoma yuborilmadi');
        }
        finally {
            setSendingGroupId(null);
        }
    }

    function openCreate() {
        setCreating(true);
        setCreateForm({ ...emptyCreate, startDate: localToday(), endDate: localPlusMonths(4) });
        setError('');
    }

    function openEdit(g: Group) {
        setEditing(g);
        setForm({
            name: g.name,
            maxStudents: g.maxStudents,
            theoryTeacherId: g.theoryTeacher?.id ?? '',
            instructorIds: (g.instructors ?? []).map((x) => x.instructor.id),
            leaderId: g.leader?.id ?? '',
            startDate: toDateInput(g.startDate),
            endDate: toDateInput(g.endDate),
        });
        setError('');
    }

    function toggleInstructor(list: string[], id: string) {
        return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    }

    async function saveCreate() {
        if (!orgId) return;
        if (!createForm.startDate || !createForm.endDate) {
            setError('Boshlanish va tugash sanalari majburiy');
            return;
        }
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/groups`, {
                method: 'POST',
                body: JSON.stringify({
                    name: createForm.name.trim(),
                    category: createForm.category,
                    maxStudents: createForm.maxStudents,
                    theoryTeacherId: createForm.theoryTeacherId || undefined,
                    instructorIds: createForm.instructorIds.length ? createForm.instructorIds : undefined,
                    leaderId: createForm.leaderId || undefined,
                    branchId: createBranchId || undefined,
                    startDate: createForm.startDate,
                    endDate: createForm.endDate,
                }),
            });
            setCreating(false);
            load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        } finally {
            setSaving(false);
        }
    }

    async function saveEdit() {
        if (!orgId || !editing) return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/groups/${editing.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    name: form.name.trim(),
                    maxStudents: form.maxStudents,
                    theoryTeacherId: form.theoryTeacherId || '',
                    instructorIds: form.instructorIds,
                    leaderId: form.leaderId || '',
                    startDate: form.startDate,
                    endDate: form.endDate,
                }),
            });
            setEditing(null);
            load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        } finally {
            setSaving(false);
        }
    }

    async function completeGroup(id: string) {
        if (!orgId) return;
        await api(`/organizations/${orgId}/groups/${id}`, { method: 'DELETE' });
        load();
    }

    async function reactivateGroup(id: string) {
        if (!orgId) return;
        await api(`/organizations/${orgId}/groups/${id}`, {
            method: 'PATCH',
            body: JSON.stringify({ isActive: true }),
        });
        load();
    }

    function teacherColumn(g: Group) {
        const theory = personName(g.theoryTeacher);
        const instr = (g.instructors ?? []).map((x) => personName(x.instructor)).filter(Boolean);
        if (!theory && !instr.length) return '—';
        return (
            <div>
                {theory && <div className="cell-primary">{theory}</div>}
                {instr.length > 0 && (
                    <div className="cell-muted" style={{ marginTop: theory ? 2 : 0 }}>
                        {instr.join(', ')}
                    </div>
                )}
            </div>
        );
    }

    function TeacherFields({
        theoryTeacherId,
        instructorIds,
        onTheoryChange,
        onInstructorsChange,
    }: {
        theoryTeacherId: string;
        instructorIds: string[];
        onTheoryChange: (id: string) => void;
        onInstructorsChange: (ids: string[]) => void;
    }) {
        const theoryOptions = theoryTeachers.length ? theoryTeachers : teachers;
        return (
            <>
                <div>
                    <label className="field-label">O‘qituvchi (nazariy)</label>
                    <select className="select" value={theoryTeacherId} onChange={(e) => onTheoryChange(e.target.value)}>
                        <option value="">Biriktirilmagan</option>
                        {theoryOptions.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.firstName} {t.lastName}
                                {t.role ? ` · ${ROLE_LABELS[t.role as keyof typeof ROLE_LABELS] ?? t.role}` : ''}
                            </option>
                        ))}
                    </select>
                </div>
                <div>
                    <div className="field-label">Instruktorlar (amaliy)</div>
                    {instructors.length === 0 ? (
                        <p className="group-modal__hint">Hozircha instruktorlar yo‘q</p>
                    ) : (
                        <div className="group-modal__checks">
                            {instructors.map((t) => (
                                <label key={t.id} className="group-modal__check">
                                    <input
                                        type="checkbox"
                                        checked={instructorIds.includes(t.id)}
                                        onChange={() => onInstructorsChange(toggleInstructor(instructorIds, t.id))}
                                    />
                                    <span>{t.firstName} {t.lastName}</span>
                                </label>
                            ))}
                        </div>
                    )}
                </div>
            </>
        );
    }

    return (
        <PageShell className="page-shell--groups">
            <div className="attendance-top attendance-top--compact page-head">
                <div className="attendance-top__head">
                    <div className="page-head__title">
                        <h1 className="attendance-top__title">Guruhlar</h1>
                        <p className="page-desc">
                            Jami {groups.length} · Faol {activeCount} · Tugatilgan {completedCount}
                        </p>
                    </div>
                    <div className="attendance-top__filters students-filters">
                        <input
                            className="input students-filter-select"
                            style={{ minWidth: 180 }}
                            placeholder="Qidirish..."
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            aria-label="Qidirish"
                        />
                        <select
                            className="select students-filter-select"
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value as 'active' | 'completed' | '')}
                            aria-label="Holat"
                        >
                            <option value="">Barcha holat</option>
                            <option value="active">Faol</option>
                            <option value="completed">Tugatilgan</option>
                        </select>
                        <select
                            className="select students-filter-select"
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                            aria-label="Toifa"
                        >
                            <option value="">Barcha toifa</option>
                            {categoryOptions.map((c) => (
                                <option key={c} value={c}>{c}</option>
                            ))}
                        </select>
                        {hasActiveFilters && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
                                Tozalash
                            </button>
                        )}
                        {canManage && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
                                Guruh qo‘shish
                            </button>
                        )}
                    </div>
                </div>
            </div>
            <PageBody>
                {error && (
                  <div className="alert alert-error" style={{ marginBottom: 12 }}>
                    {error}
                  </div>
                )}
                <DataTable footer={`${filtered.length} / ${groups.length} guruh`}>
                    <thead>
                        <tr>
                            <th>Guruh</th>
                            <th>Toifa</th>
                            <th>Muddat</th>
                            <th>Holat</th>
                            <th>To&apos;ldirilganlik</th>
                            <th>O&apos;qituvchi</th>
                            <th>Guruh rahbari</th>
                            <th className="col-actions">Amallar</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.map((g) => {
                            const pct = g.maxStudents > 0
                                ? Math.round((g._count.students / g.maxStudents) * 100)
                                : 0;
                            const isActive = g.isActive !== false;
                            return (
                                <tr key={g.id}>
                                    <td>
                                        <Link
                                            href={`/students?groupId=${encodeURIComponent(g.id)}`}
                                            className="cell-primary"
                                            style={{ textDecoration: 'none', cursor: 'pointer' }}
                                            title="Guruh o‘quvchilarini ko‘rish"
                                        >
                                            {formatLabel(g.name)}
                                        </Link>
                                    </td>
                                    <td><span className="badge badge-blue">{g.category}</span></td>
                                    <td className="cell-muted">{formatDate(g.startDate)} — {formatDate(g.endDate)}</td>
                                    <td>
                                        <span className={`badge ${isActive ? 'badge-green' : 'badge-amber'}`}>
                                            {isActive ? 'Faol' : 'Tugatilgan'}
                                        </span>
                                    </td>
                                    <td style={{ minWidth: 200 }}>
                                        <div className="progress-bar">
                                            <div className="progress-fill" style={{ width: `${Math.min(pct, 100)}%` }} />
                                        </div>
                                        <div className="cell-muted" style={{ marginTop: 6 }}>
                                            {g._count.students} / {g.maxStudents} o&apos;quvchi ({pct}%)
                                        </div>
                                    </td>
                                    <td>{teacherColumn(g)}</td>
                                    <td>
                                        {g.leader ? personName(g.leader) : 'Biriktirilmagan'}
                                    </td>
                                    <td className="col-actions">
                                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                                            {canSendContract && g.isActive !== false && (
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary btn-sm"
                                                    disabled={sendingGroupId === g.id}
                                                    title="Guruhga shartnoma yuborish"
                                                    onClick={() => void sendGroupContract(g)}
                                                >
                                                    {sendingGroupId === g.id ? '...' : 'Shartnoma'}
                                                </button>
                                            )}
                                            {canManage ? (
                                                isActive ? (
                                                    <RowActions
                                                        onEdit={() => openEdit(g)}
                                                        onDelete={() => completeGroup(g.id)}
                                                        deleteTitle="Tugatish"
                                                        confirmMessage="Guruhni tugatilgan deb belgilaysizmi? O‘quvchilar profiliga kira olmaydi."
                                                    />
                                                ) : (
                                                    <RowActions
                                                        onEdit={() => openEdit(g)}
                                                        onDelete={() => reactivateGroup(g.id)}
                                                        deleteTitle="Qayta faollashtirish"
                                                        confirmMessage="Guruhni qayta faollashtirasizmi?"
                                                    />
                                                )
                                            ) : null}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                        {!filtered.length && (
                            <tr>
                                <td colSpan={8} className="empty">
                                    {groups.length === 0 ? 'Guruhlar yo‘q' : 'Filter bo‘yicha natija topilmadi'}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </DataTable>
            </PageBody>

            {creating && (
                <div className="modal-overlay" onClick={() => setCreating(false)} role="presentation">
                    <div className="modal-panel group-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="new-group-title">
                        <div className="modal-header">
                            <div>
                                <h2 id="new-group-title" style={{ margin: 0, fontWeight: 700 }}>Yangi guruh</h2>
                                <p className="group-modal__sub">Nom, muddat va xodimlarni kiriting.</p>
                            </div>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCreating(false)}>✕</button>
                        </div>
                        <div className="group-modal__body">
                            {error && <div className="alert alert-error">{error}</div>}
                            <section className="group-modal__section">
                                <h3 className="group-modal__section-title">Asosiy</h3>
                                <div>
                                    <label className="field-label">Nomi *</label>
                                    <input className="input" value={createForm.name} onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))} placeholder="Masalan: B-12" />
                                </div>
                                <div className="group-modal__row">
                                    <div>
                                        <label className="field-label">Toifa *</label>
                                        <LicenseCategorySelect
                                            value={createForm.category}
                                            onChange={(category) => setCreateForm((f) => ({ ...f, category }))}
                                        />
                                    </div>
                                    <div>
                                        <label className="field-label">Maks. o&apos;quvchilar</label>
                                        <input className="input" type="number" min={1} max={24} value={createForm.maxStudents} onChange={(e) => setCreateForm((f) => ({ ...f, maxStudents: Number(e.target.value) }))} />
                                    </div>
                                </div>
                            </section>
                            <section className="group-modal__section">
                                <h3 className="group-modal__section-title">O‘qish muddati</h3>
                                <p className="group-modal__hint">Boshlanish va tugash sanalari majburiy. Muddat tugagach o‘quvchilar profilga kira olmaydi.</p>
                                <div className="group-modal__row">
                                    <div>
                                        <label className="field-label">Boshlanish *</label>
                                        <input className="input" type="date" required value={createForm.startDate} onChange={(e) => setCreateForm((f) => ({ ...f, startDate: e.target.value }))} />
                                    </div>
                                    <div>
                                        <label className="field-label">Tugash *</label>
                                        <input className="input" type="date" required value={createForm.endDate} onChange={(e) => setCreateForm((f) => ({ ...f, endDate: e.target.value }))} />
                                    </div>
                                </div>
                            </section>
                            <section className="group-modal__section">
                                <h3 className="group-modal__section-title">Xodimlar</h3>
                                <div>
                                    <label className="field-label">Guruh rahbari</label>
                                    <select className="select" value={createForm.leaderId} onChange={(e) => setCreateForm((f) => ({ ...f, leaderId: e.target.value }))}>
                                        <option value="">Biriktirilmagan</option>
                                        {leaders.map((leader) => (
                                            <option key={leader.id} value={leader.id}>
                                                {leader.firstName} {leader.lastName}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <TeacherFields
                                    theoryTeacherId={createForm.theoryTeacherId}
                                    instructorIds={createForm.instructorIds}
                                    onTheoryChange={(theoryTeacherId) => setCreateForm((f) => ({ ...f, theoryTeacherId }))}
                                    onInstructorsChange={(instructorIds) => setCreateForm((f) => ({ ...f, instructorIds }))}
                                />
                            </section>
                        </div>
                        <div className="group-modal__footer">
                            <button type="button" className="btn btn-primary" onClick={saveCreate} disabled={saving || !createForm.name.trim() || !createForm.startDate || !createForm.endDate}>
                                {saving ? 'Saqlanmoqda...' : 'Guruhni yaratish'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {editing && (
                <div className="modal-overlay" onClick={() => setEditing(null)} role="presentation">
                    <div className="modal-panel group-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="edit-group-title">
                        <div className="modal-header">
                            <div>
                                <h2 id="edit-group-title" style={{ margin: 0, fontWeight: 700 }}>Guruhni tahrirlash</h2>
                                <p className="group-modal__sub">{editing.name}</p>
                            </div>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(null)}>✕</button>
                        </div>
                        <div className="group-modal__body">
                            {error && <div className="alert alert-error">{error}</div>}
                            <section className="group-modal__section">
                                <h3 className="group-modal__section-title">Asosiy</h3>
                                <div>
                                    <label className="field-label">Nomi *</label>
                                    <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                                </div>
                                <div>
                                    <label className="field-label">Maks. o&apos;quvchilar</label>
                                    <input className="input" type="number" min={1} max={24} value={form.maxStudents} onChange={(e) => setForm((f) => ({ ...f, maxStudents: Number(e.target.value) }))} />
                                </div>
                            </section>
                            <section className="group-modal__section">
                                <h3 className="group-modal__section-title">O‘qish muddati</h3>
                                <div className="group-modal__row">
                                    <div>
                                        <label className="field-label">Boshlanish *</label>
                                        <input className="input" type="date" required value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} />
                                    </div>
                                    <div>
                                        <label className="field-label">Tugash *</label>
                                        <input className="input" type="date" required value={form.endDate} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))} />
                                    </div>
                                </div>
                            </section>
                            <section className="group-modal__section">
                                <h3 className="group-modal__section-title">Xodimlar</h3>
                                <div>
                                    <label className="field-label">Guruh rahbari</label>
                                    <select className="select" value={form.leaderId} onChange={(e) => setForm((f) => ({ ...f, leaderId: e.target.value }))}>
                                        <option value="">Biriktirilmagan</option>
                                        {leaders.map((leader) => (
                                            <option key={leader.id} value={leader.id}>
                                                {leader.firstName} {leader.lastName}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <TeacherFields
                                    theoryTeacherId={form.theoryTeacherId}
                                    instructorIds={form.instructorIds}
                                    onTheoryChange={(theoryTeacherId) => setForm((f) => ({ ...f, theoryTeacherId }))}
                                    onInstructorsChange={(instructorIds) => setForm((f) => ({ ...f, instructorIds }))}
                                />
                            </section>
                        </div>
                        <div className="group-modal__footer">
                            <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={saving || !form.name.trim() || !form.startDate || !form.endDate}>
                                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </PageShell>
    );
}
