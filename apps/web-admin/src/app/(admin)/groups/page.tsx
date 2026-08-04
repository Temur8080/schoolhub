'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { LicenseCategorySelect } from '@/components/LicenseCategorySelect';
import { ROLE_LABELS } from '@/lib/permissions';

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
};

function personName(p?: PersonRef | null) {
    if (!p) return '';
    return `${p.firstName} ${p.lastName}`.trim();
}

export default function GroupsPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = ['DIRECTOR', 'MODERATOR', 'SUPER_ADMIN'].includes(user?.role ?? '');
    const { branchQuery, createBranchId } = useBranchContext();
    const [groups, setGroups] = useState<Group[]>([]);
    const [leaders, setLeaders] = useState<StaffCandidate[]>([]);
    const [teachers, setTeachers] = useState<StaffCandidate[]>([]);
    const [creating, setCreating] = useState(false);
    const [editing, setEditing] = useState<Group | null>(null);
    const [createForm, setCreateForm] = useState(emptyCreate);
    const [form, setForm] = useState({
        name: '',
        maxStudents: 24,
        theoryTeacherId: '',
        instructorIds: [] as string[],
        leaderId: '',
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

    function openCreate() {
        setCreating(true);
        setCreateForm(emptyCreate);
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
        });
        setError('');
    }

    function toggleInstructor(list: string[], id: string) {
        return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    }

    async function saveCreate() {
        if (!orgId) return;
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
                {instructors.length > 0 && (
                    <div>
                        <div className="field-label" style={{ marginBottom: 8 }}>Instruktorlar (amaliy)</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 160, overflow: 'auto' }}>
                            {instructors.map((t) => (
                                <label key={t.id} style={{ display: 'flex', gap: 8, fontSize: 14, alignItems: 'center' }}>
                                    <input
                                        type="checkbox"
                                        checked={instructorIds.includes(t.id)}
                                        onChange={() => onInstructorsChange(toggleInstructor(instructorIds, t.id))}
                                    />
                                    {t.firstName} {t.lastName}
                                </label>
                            ))}
                        </div>
                    </div>
                )}
            </>
        );
    }

    return (
        <PageShell className="page-shell--groups">
            <div className="attendance-top attendance-top--compact">
                <div className="attendance-top__head">
                    <h1 className="attendance-top__title">Guruhlar</h1>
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
                                + Guruh qo&apos;shish
                            </button>
                        )}
                    </div>
                </div>
                <p className="page-desc" style={{ margin: '6px 0 0' }}>
                    Jami {groups.length} · Faol {activeCount} · Tugatilgan {completedCount}
                </p>
            </div>
            <PageBody>
                <DataTable footer={`${filtered.length} / ${groups.length} guruh`}>
                    <thead>
                        <tr>
                            <th>Guruh</th>
                            <th>Toifa</th>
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
                                            {g.name}
                                        </Link>
                                    </td>
                                    <td><span className="badge badge-blue">{g.category}</span></td>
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
                                        {canManage ? (
                                            isActive ? (
                                                <RowActions
                                                    onEdit={() => openEdit(g)}
                                                    onDelete={() => completeGroup(g.id)}
                                                    deleteTitle="Tugatish"
                                                    confirmMessage="Guruhni tugatilgan deb belgilaysizmi?"
                                                />
                                            ) : (
                                                <RowActions
                                                    onEdit={() => openEdit(g)}
                                                    onDelete={() => reactivateGroup(g.id)}
                                                    deleteTitle="Qayta faollashtirish"
                                                    confirmMessage="Guruhni qayta faollashtirasizmi?"
                                                />
                                            )
                                        ) : '—'}
                                    </td>
                                </tr>
                            );
                        })}
                        {!filtered.length && (
                            <tr>
                                <td colSpan={7} className="empty">
                                    {groups.length === 0 ? 'Guruhlar yo‘q' : 'Filter bo‘yicha natija topilmadi'}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </DataTable>
            </PageBody>

            {creating && (
                <div className="modal-overlay" onClick={() => setCreating(false)} role="presentation">
                    <div className="modal-panel" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
                        <div className="modal-header">
                            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Yangi guruh</h2>
                            <button type="button" className="btn btn-secondary" onClick={() => setCreating(false)}>✕</button>
                        </div>
                        <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {error && <div className="alert alert-error">{error}</div>}
                            <div>
                                <label className="field-label">Nomi</label>
                                <input className="input" value={createForm.name} onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))} placeholder="Masalan: B-12" />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <div>
                                    <label className="field-label">Toifa</label>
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
                            <TeacherFields
                                theoryTeacherId={createForm.theoryTeacherId}
                                instructorIds={createForm.instructorIds}
                                onTheoryChange={(theoryTeacherId) => setCreateForm((f) => ({ ...f, theoryTeacherId }))}
                                onInstructorsChange={(instructorIds) => setCreateForm((f) => ({ ...f, instructorIds }))}
                            />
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
                            <button type="button" className="btn btn-primary" onClick={saveCreate} disabled={saving || !createForm.name.trim()}>
                                {saving ? 'Saqlanmoqda...' : 'Guruhni yaratish'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {editing && (
                <div className="modal-overlay" onClick={() => setEditing(null)} role="presentation">
                    <div className="modal-panel" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
                        <div className="modal-header">
                            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Guruhni tahrirlash</h2>
                            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>✕</button>
                        </div>
                        <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {error && <div className="alert alert-error">{error}</div>}
                            <div>
                                <label className="field-label">Nomi</label>
                                <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                            </div>
                            <div>
                                <label className="field-label">Maks. o&apos;quvchilar</label>
                                <input className="input" type="number" min={1} max={24} value={form.maxStudents} onChange={(e) => setForm((f) => ({ ...f, maxStudents: Number(e.target.value) }))} />
                            </div>
                            <TeacherFields
                                theoryTeacherId={form.theoryTeacherId}
                                instructorIds={form.instructorIds}
                                onTheoryChange={(theoryTeacherId) => setForm((f) => ({ ...f, theoryTeacherId }))}
                                onInstructorsChange={(instructorIds) => setForm((f) => ({ ...f, instructorIds }))}
                            />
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
                            <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={saving}>
                                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </PageShell>
    );
}
