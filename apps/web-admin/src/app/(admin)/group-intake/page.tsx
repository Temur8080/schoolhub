'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { LicenseCategorySelect } from '@/components/LicenseCategorySelect';
import { ROLE_LABELS } from '@/lib/permissions';
import { formatGroupName, formatLabel, formatPersonName } from '@/lib/format-text';
import { localToday } from '@/lib/csv';
import { confirmDialog } from '@/components/ui/ConfirmDialog';

function IconUsers() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
        </svg>
    );
}
function IconCheck() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <polyline points="20 6 9 17 4 12"/>
        </svg>
    );
}
function IconX() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <line x1="18" y1="6" x2="6" y2="18"/>
            <line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
    );
}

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
    confirmedAt?: string | null;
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

export default function GroupIntakePage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = ['DIRECTOR', 'MODERATOR', 'SUPER_ADMIN'].includes(user?.role ?? '');
    const { branchQuery, createBranchId } = useBranchContext();
    const [groups, setGroups] = useState<Group[]>([]);
    const [leaders, setLeaders] = useState<StaffCandidate[]>([]);
    const [teachers, setTeachers] = useState<StaffCandidate[]>([]);
    const [creating, setCreating] = useState(false);
    const [confirmingGroupId, setConfirmingGroupId] = useState<string | null>(null);
    const [createForm, setCreateForm] = useState(emptyCreate);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');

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
        params.set('status', 'forming');
        params.set('kind', 'STANDARD');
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

    const hasActiveFilters = Boolean(query.trim() || categoryFilter);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return groups.filter((g) => {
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
    }, [groups, query, categoryFilter]);

    function clearFilters() {
        setQuery('');
        setCategoryFilter('');
    }

    function openCreate() {
        setCreating(true);
        setCreateForm({ ...emptyCreate, startDate: localToday(), endDate: localPlusMonths(4) });
        setError('');
    }

    function toggleInstructor(list: string[], id: string) {
        return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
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
                    kind: 'STANDARD',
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

    async function confirmGroup(g: Group) {
        if (!orgId || !canManage) return;
        if (g._count.students < 1) {
            setError('Avval guruhga o‘quvchi qo‘shing');
            return;
        }
        if (!await confirmDialog(
            `«${g.name}» guruhini tasdiqlaysizmi?\n\nGuruh «Guruhlar» bo‘limiga Faol holatda o‘tadi va o‘quvchilarga qabul SMS yuboriladi.`,
        )) {
            return;
        }
        setConfirmingGroupId(g.id);
        setError('');
        try {
            const res = await api<{ smsSent?: number }>(
                `/organizations/${orgId}/groups/${g.id}/confirm`,
                { method: 'POST', body: JSON.stringify({}) },
            );
            alert(`Guruh faollashtirildi. SMS: ${res.smsSent ?? 0} ta`);
            load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Tasdiqlash amalga oshmadi');
        } finally {
            setConfirmingGroupId(null);
        }
    }

    async function discardGroup(id: string) {
        if (!orgId) return;
        if (!await confirmDialog('Yig‘ilayotgan guruhni bekor qilasizmi? O‘quvchilar guruhdan chiqariladi.')) return;
        await api(`/organizations/${orgId}/groups/${id}`, { method: 'DELETE' });
        load();
    }

    return (
        <PageShell className="page-shell--groups">
            <div className="attendance-top attendance-top--compact page-head">
                <div className="attendance-top__head">
                    <div className="page-head__title">
                        <h1 className="attendance-top__title">Guruh yig‘ish</h1>
                        <p className="page-desc">
                            Yangi guruh yarating, o‘quvchilarni to‘ldiring — tasdiqlangach «Guruhlar»ga Faol o‘tadi · {groups.length} ta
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
                        <Link href="/groups" className="btn btn-secondary btn-sm">
                            Guruhlar →
                        </Link>
                        {canManage && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
                                Guruh yaratish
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
                            const full = g._count.students >= g.maxStudents && g.maxStudents > 0;
                            const ready = g._count.students > 0;
                            return (
                                <tr key={g.id}>
                                    <td>
                                        <Link
                                            href={`/students?groupId=${encodeURIComponent(g.id)}`}
                                            className="cell-primary"
                                            style={{ textDecoration: 'none', cursor: 'pointer' }}
                                            title="O‘quvchi qo‘shish / ko‘rish"
                                        >
                                            {formatGroupName(g.name)}
                                        </Link>
                                    </td>
                                    <td><span className="badge badge-blue">{g.category}</span></td>
                                    <td className="cell-muted">{formatDate(g.startDate)} — {formatDate(g.endDate)}</td>
                                    <td>
                                        <span className={`badge ${full ? 'badge-green' : ready ? 'badge-amber' : 'badge-gray'}`}>
                                            {full ? 'To‘ldi' : ready ? 'Yig‘ilmoqda' : 'Bo‘sh'}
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
                                    <td>{g.leader ? personName(g.leader) : 'Biriktirilmagan'}</td>
                                    <td className="col-actions">
                                        <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                                            <Link
                                                href={`/students?groupId=${encodeURIComponent(g.id)}`}
                                                className="icon-btn icon-btn-schedule"
                                                title="O‘quvchilar"
                                                aria-label="O‘quvchilar"
                                            >
                                                <IconUsers />
                                            </Link>
                                            {canManage && ready && (
                                                <button
                                                    type="button"
                                                    className="icon-btn icon-btn-edit"
                                                    disabled={confirmingGroupId === g.id}
                                                    title="Tasdiqlash — Guruhlar bo‘limiga Faol o‘tadi"
                                                    aria-label="Tasdiqlash"
                                                    onClick={() => void confirmGroup(g)}
                                                >
                                                    {confirmingGroupId === g.id
                                                        ? <span className="icon-btn__spin" aria-hidden />
                                                        : <IconCheck />}
                                                </button>
                                            )}
                                            {canManage && (
                                                <button
                                                    type="button"
                                                    className="icon-btn icon-btn-delete"
                                                    title="Bekor qilish"
                                                    aria-label="Bekor qilish"
                                                    onClick={() => void discardGroup(g.id)}
                                                >
                                                    <IconX />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                        {!filtered.length && (
                            <tr>
                                <td colSpan={8} className="empty empty--state">
                                    {groups.length === 0
                                        ? 'Yig‘ilayotgan guruh yo‘q. «Guruh yaratish» bilan boshlang.'
                                        : 'Filter bo‘yicha natija topilmadi'}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </DataTable>
            </PageBody>

            {creating && (
                <Modal
                    title="Yangi guruh"
                    subtitle="Yaratilgach shu bo‘limda qoladi — tasdiqlanguncha «Guruhlar»da chiqmaydi."
                    size="lg"
                    onClose={() => setCreating(false)}
                    closeDisabled={saving}
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={() => setCreating(false)} disabled={saving}>
                                Bekor
                            </button>
                            <button
                                type="button"
                                className="btn btn-primary"
                                onClick={() => void saveCreate()}
                                disabled={saving || !createForm.name.trim() || !createForm.startDate || !createForm.endDate}
                            >
                                {saving ? 'Saqlanmoqda...' : 'Guruhni yaratish'}
                            </button>
                        </>
                    )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    <FormSection title="Asosiy">
                        <div>
                            <label className="field-label">Nomi <span className="req">*</span></label>
                            <input
                                className="input"
                                value={createForm.name}
                                onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                                placeholder="Masalan: B-12"
                            />
                        </div>
                        <FormRow>
                            <div>
                                <label className="field-label">Toifa <span className="req">*</span></label>
                                <LicenseCategorySelect
                                    value={createForm.category}
                                    onChange={(category) => setCreateForm((f) => ({ ...f, category }))}
                                />
                            </div>
                            <div>
                                <label className="field-label">Maks. o&apos;quvchilar</label>
                                <input
                                    className="input"
                                    type="number"
                                    min={1}
                                    max={24}
                                    value={createForm.maxStudents}
                                    onChange={(e) => setCreateForm((f) => ({ ...f, maxStudents: Number(e.target.value) }))}
                                />
                            </div>
                        </FormRow>
                    </FormSection>
                    <FormSection title="O‘qish muddati">
                        <FormRow>
                            <div>
                                <label className="field-label">Boshlanish <span className="req">*</span></label>
                                <input
                                    className="input"
                                    type="date"
                                    required
                                    value={createForm.startDate}
                                    onChange={(e) => setCreateForm((f) => ({ ...f, startDate: e.target.value }))}
                                />
                            </div>
                            <div>
                                <label className="field-label">Tugash <span className="req">*</span></label>
                                <input
                                    className="input"
                                    type="date"
                                    required
                                    value={createForm.endDate}
                                    onChange={(e) => setCreateForm((f) => ({ ...f, endDate: e.target.value }))}
                                />
                            </div>
                        </FormRow>
                    </FormSection>
                    <FormSection title="Xodimlar">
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
                        <div>
                            <label className="field-label">O‘qituvchi (nazariy)</label>
                            <select
                                className="select"
                                value={createForm.theoryTeacherId}
                                onChange={(e) => setCreateForm((f) => ({ ...f, theoryTeacherId: e.target.value }))}
                            >
                                <option value="">Biriktirilmagan</option>
                                {(theoryTeachers.length ? theoryTeachers : teachers).map((t) => (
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
                                <p className="form-modal__hint">Hozircha instruktorlar yo‘q</p>
                            ) : (
                                <div className="form-modal__checks">
                                    {instructors.map((t) => (
                                        <label key={t.id} className="form-modal__check">
                                            <input
                                                type="checkbox"
                                                checked={createForm.instructorIds.includes(t.id)}
                                                onChange={() => setCreateForm((f) => ({
                                                    ...f,
                                                    instructorIds: toggleInstructor(f.instructorIds, t.id),
                                                }))}
                                            />
                                            <span>{t.firstName} {t.lastName}</span>
                                        </label>
                                    ))}
                                </div>
                            )}
                        </div>
                    </FormSection>
                </Modal>
            )}
        </PageShell>
    );
}
