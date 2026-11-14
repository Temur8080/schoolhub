'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { LicenseCategorySelect } from '@/components/LicenseCategorySelect';
import { MoneyInput, PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';
import { ROLE_LABELS } from '@/lib/permissions';
import { formatGroupName, formatLabel, formatPersonName } from '@/lib/format-text';
import { localToday } from '@/lib/csv';
import {
    ensureLicenseCategoriesLoaded,
    getLicenseCategoryPrice,
} from '@/lib/license-categories';
import { confirmDialog } from '@/components/ui/ConfirmDialog';

function IconUserPlus() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
            <circle cx="8.5" cy="7" r="4"/>
            <line x1="20" y1="8" x2="20" y2="14"/>
            <line x1="23" y1="11" x2="17" y2="11"/>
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
    kind?: string;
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

export default function RetrainingIntakePage() {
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
    const [addStudentGroup, setAddStudentGroup] = useState<Group | null>(null);
    const [studentForm, setStudentForm] = useState({
        firstName: '',
        lastName: '',
        phone: '',
        category: 'B',
        totalFee: '',
        paidAmount: '',
    });
    const [studentSaving, setStudentSaving] = useState(false);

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
        // Faol qayta tayyorlash: yig‘ilayotgan + tasdiqlangan
        params.set('status', 'open');
        params.set('kind', 'RETRAINING');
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

    useEffect(() => {
        if (orgId) void ensureLicenseCategoriesLoaded(orgId);
    }, [orgId]);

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
        setCreateForm({ ...emptyCreate, startDate: localToday(), endDate: localPlusMonths(2) });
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
                    kind: 'RETRAINING',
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
            `«${g.name}» qayta tayyorlash guruhini tasdiqlaysizmi?\n\nGuruh faollashtiriladi va o‘quvchilarga qabul SMS yuboriladi.`,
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
        if (!await confirmDialog('Qayta tayyorlash guruhini bekor qilasizmi? O‘quvchilar guruhdan chiqariladi.')) return;
        await api(`/organizations/${orgId}/groups/${id}`, { method: 'DELETE' });
        load();
    }

    function openAddStudent(g: Group) {
        const price = getLicenseCategoryPrice(g.category ?? 'B');
        setAddStudentGroup(g);
        setStudentForm({
            firstName: '',
            lastName: '',
            phone: '',
            category: g.category || 'B',
            totalFee: price != null ? String(price) : '',
            paidAmount: '',
        });
        setError('');
    }

    async function saveStudent() {
        if (!orgId || !addStudentGroup) return;
        if (!studentForm.firstName.trim() || !studentForm.lastName.trim()) {
            setError('Ism va familiya majburiy');
            return;
        }
        setStudentSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/students`, {
                method: 'POST',
                body: JSON.stringify({
                    firstName: studentForm.firstName.trim(),
                    lastName: studentForm.lastName.trim(),
                    phone: phonePayload(studentForm.phone) || undefined,
                    category: studentForm.category,
                    groupId: addStudentGroup.id,
                    ...(studentForm.totalFee.trim() !== ''
                        ? { totalFee: Number(studentForm.totalFee.replace(/\s/g, '')) }
                        : {}),
                    ...(studentForm.paidAmount.trim() !== ''
                        ? { paidAmount: Number(studentForm.paidAmount.replace(/\s/g, '')) }
                        : {}),
                }),
            });
            setAddStudentGroup(null);
            load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'O‘quvchi qo‘shilmadi');
        } finally {
            setStudentSaving(false);
        }
    }

    return (
        <PageShell className="page-shell--groups">
            <div className="attendance-top attendance-top--compact page-head">
                <div className="attendance-top__head">
                    <div className="page-head__title">
                        <h1 className="attendance-top__title">Qayta tayyorlash</h1>
                        <p className="page-desc">
                            Alohida guruhlar: yaratish, o‘quvchi qo‘shish va narx · oddiy «Guruhlar»ga aralashmaydi · {groups.length} ta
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
                        {canManage && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
                                Guruh yaratish
                            </button>
                        )}
                    </div>
                </div>
            </div>
            <PageBody>
                {error && !addStudentGroup && !creating && (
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
                            const forming = !g.confirmedAt;
                            return (
                                <tr key={g.id}>
                                    <td>
                                        <Link
                                            href={`/students?groupId=${encodeURIComponent(g.id)}`}
                                            className="cell-primary"
                                            style={{ textDecoration: 'none', cursor: 'pointer' }}
                                            title="O‘quvchilarni ko‘rish"
                                        >
                                            {formatGroupName(g.name)}
                                        </Link>
                                    </td>
                                    <td><span className="badge badge-blue">{g.category}</span></td>
                                    <td className="cell-muted">{formatDate(g.startDate)} — {formatDate(g.endDate)}</td>
                                    <td>
                                        {forming ? (
                                            <span className={`badge ${full ? 'badge-green' : ready ? 'badge-amber' : 'badge-gray'}`}>
                                                {full ? 'To‘ldi' : ready ? 'Yig‘ilmoqda' : 'Bo‘sh'}
                                            </span>
                                        ) : (
                                            <span className="badge badge-green">Faol</span>
                                        )}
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
                                            {canManage && (
                                                <button
                                                    type="button"
                                                    className="icon-btn icon-btn-schedule"
                                                    title="O‘quvchi qo‘shish"
                                                    aria-label="O‘quvchi qo‘shish"
                                                    onClick={() => openAddStudent(g)}
                                                >
                                                    <IconUserPlus />
                                                </button>
                                            )}
                                            {canManage && forming && ready && (
                                                <button
                                                    type="button"
                                                    className="icon-btn icon-btn-edit"
                                                    disabled={confirmingGroupId === g.id}
                                                    title="Tasdiqlash — guruh faollashtiriladi"
                                                    aria-label="Tasdiqlash"
                                                    onClick={() => void confirmGroup(g)}
                                                >
                                                    {confirmingGroupId === g.id
                                                        ? <span className="icon-btn__spin" aria-hidden />
                                                        : <IconCheck />}
                                                </button>
                                            )}
                                            {canManage && forming && (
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
                                        ? 'Qayta tayyorlash guruhi yo‘q. «Guruh yaratish» bilan boshlang.'
                                        : 'Filter bo‘yicha natija topilmadi'}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </DataTable>
            </PageBody>

            {addStudentGroup && (
                <Modal
                    title="O‘quvchi qo‘shish"
                    subtitle={`${addStudentGroup.name} · qayta tayyorlash`}
                    onClose={() => setAddStudentGroup(null)}
                    closeDisabled={studentSaving}
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={() => setAddStudentGroup(null)} disabled={studentSaving}>
                                Bekor
                            </button>
                            <button
                                type="button"
                                className="btn btn-primary"
                                disabled={studentSaving || !studentForm.firstName.trim() || !studentForm.lastName.trim()}
                                onClick={() => void saveStudent()}
                            >
                                {studentSaving ? 'Saqlanmoqda...' : 'Qo‘shish'}
                            </button>
                        </>
                    )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    <FormSection title="Shaxs">
                        <FormRow>
                            <div>
                                <label className="field-label">Ism <span className="req">*</span></label>
                                <input className="input" value={studentForm.firstName} onChange={(e) => setStudentForm((f) => ({ ...f, firstName: e.target.value }))} />
                            </div>
                            <div>
                                <label className="field-label">Familiya <span className="req">*</span></label>
                                <input className="input" value={studentForm.lastName} onChange={(e) => setStudentForm((f) => ({ ...f, lastName: e.target.value }))} />
                            </div>
                        </FormRow>
                        <div>
                            <label className="field-label">Telefon <span className="cell-muted">(ixtiyoriy)</span></label>
                            <PhoneInput value={studentForm.phone} onChange={(phone) => setStudentForm((f) => ({ ...f, phone }))} />
                        </div>
                    </FormSection>
                    <FormSection title="O‘qish va to‘lov">
                        <div>
                            <label className="field-label">Toifa</label>
                            <LicenseCategorySelect
                                value={studentForm.category}
                                onChange={(category) => {
                                    setStudentForm((f) => {
                                        const next = { ...f, category };
                                        const price = getLicenseCategoryPrice(category);
                                        if (price != null) next.totalFee = String(price);
                                        return next;
                                    });
                                }}
                            />
                        </div>
                        <FormRow>
                            <div>
                                <label className="field-label">To‘lov summasi (so‘m)</label>
                                <MoneyInput
                                    value={studentForm.totalFee}
                                    onChange={(totalFee) => setStudentForm((f) => ({ ...f, totalFee }))}
                                    placeholder="Masalan: 1 500 000"
                                />
                            </div>
                            <div>
                                <label className="field-label">To‘langan (so‘m)</label>
                                <MoneyInput
                                    value={studentForm.paidAmount}
                                    onChange={(paidAmount) => setStudentForm((f) => ({ ...f, paidAmount }))}
                                    placeholder="0"
                                />
                            </div>
                        </FormRow>
                    </FormSection>
                </Modal>
            )}

            {creating && (
                <Modal
                    title="Qayta tayyorlash guruhi"
                    subtitle="Bitirgan yoki imtihondan o‘tmagan o‘quvchilar uchun. Tasdiqlanguncha shu bo‘limda qoladi."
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
                                placeholder="Masalan: QT-B-01"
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
