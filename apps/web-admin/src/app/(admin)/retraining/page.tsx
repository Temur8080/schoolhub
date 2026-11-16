'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { LicenseCategorySelect } from '@/components/LicenseCategorySelect';
import { MoneyInput, PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';
import { RowActions } from '@/components/ui/RowActions';
import { StudentPaymentModal } from '@/components/StudentPaymentModal';
import { StudentAttendanceHistoryModal } from '@/components/StudentAttendanceHistoryModal';
import { formatPersonName } from '@/lib/format-text';
import { formatDate, formatMoney, formatPhone } from '@/lib/format';
import {
    ensureLicenseCategoriesLoaded,
    getLicenseCategoryPrice,
} from '@/lib/license-categories';

interface RetrainingStudent {
    id: string;
    firstName: string;
    lastName: string;
    middleName?: string | null;
    phone?: string | null;
    category: string;
    status: string;
    totalFee: string | number;
    paidAmount: string | number;
    enrolledAt?: string | null;
    createdAt: string;
    branch?: { id: string; name: string } | null;
    _count?: { lessonBookings: number };
}

function emptyStudentForm(category = 'B') {
    const price = getLicenseCategoryPrice(category);
    return {
        firstName: '',
        lastName: '',
        phone: '',
        category,
        totalFee: price != null ? String(price) : '',
        paidAmount: '',
    };
}

function fullName(s: RetrainingStudent) {
    return formatPersonName([s.lastName, s.firstName, s.middleName].filter(Boolean).join(' '));
}

export default function RetrainingPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'SUPER_ADMIN'].includes(user?.role ?? '');
    const { branchQuery, createBranchId, isMultiBranch } = useBranchContext();
    const [students, setStudents] = useState<RetrainingStudent[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [adding, setAdding] = useState(false);
    const [form, setForm] = useState(() => emptyStudentForm());
    const [saving, setSaving] = useState(false);
    /** Tahrirlanayotgan o‘quvchi (null — yangi qo‘shish). */
    const [editing, setEditing] = useState<RetrainingStudent | null>(null);
    const [paymentStudent, setPaymentStudent] = useState<RetrainingStudent | null>(null);
    const [historyStudent, setHistoryStudent] = useState<RetrainingStudent | null>(null);

    function load() {
        if (!orgId) return;
        setLoading(true);
        api<RetrainingStudent[]>(`/organizations/${orgId}/retraining/students${branchQuery}`)
            .then((list) => { setStudents(list); setError(''); })
            .catch((e) => setError(e instanceof Error ? e.message : 'Ro‘yxat yuklanmadi'))
            .finally(() => setLoading(false));
    }

    useEffect(() => { load(); }, [orgId, branchQuery]);

    useEffect(() => {
        if (orgId) void ensureLicenseCategoriesLoaded(orgId);
    }, [orgId]);

    const categoryOptions = useMemo(
        () => [...new Set(students.map((s) => s.category).filter(Boolean))].sort(),
        [students],
    );

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        const qDigits = q.replace(/\D/g, '');
        return students.filter((s) => {
            if (categoryFilter && s.category !== categoryFilter) return false;
            if (!q) return true;
            if (fullName(s).toLowerCase().includes(q)) return true;
            return qDigits.length >= 3 && (s.phone ?? '').replace(/\D/g, '').includes(qDigits);
        });
    }, [students, query, categoryFilter]);

    const hasActiveFilters = Boolean(query.trim() || categoryFilter);

    function openAdd() {
        setEditing(null);
        setForm(emptyStudentForm(categoryFilter || 'B'));
        setError('');
        setAdding(true);
    }

    function openEdit(s: RetrainingStudent) {
        setEditing(s);
        setForm({
            firstName: s.firstName ?? '',
            lastName: s.lastName ?? '',
            phone: s.phone ?? '',
            category: s.category || 'B',
            totalFee: Number(s.totalFee) ? String(Math.round(Number(s.totalFee))) : '',
            paidAmount: '',
        });
        setError('');
        setAdding(true);
    }

    function closeForm() {
        setAdding(false);
        setEditing(null);
    }

    async function saveStudent() {
        if (!orgId) return;
        if (!form.firstName.trim() || !form.lastName.trim()) {
            setError('Familiya va ism majburiy');
            return;
        }
        setSaving(true);
        setError('');
        try {
            if (editing) {
                // To‘langan summa to‘lovlar orqali yuritiladi — bu yerda faqat shaxs va kurs narxi
                await api(`/organizations/${orgId}/students/${editing.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                        firstName: form.firstName.trim(),
                        lastName: form.lastName.trim(),
                        phone: phonePayload(form.phone) || undefined,
                        category: form.category,
                        ...(form.totalFee.trim() !== ''
                            ? { totalFee: Number(form.totalFee.replace(/\s/g, '')) }
                            : {}),
                    }),
                });
                closeForm();
                load();
                return;
            }
            await api(`/organizations/${orgId}/retraining/students`, {
                method: 'POST',
                body: JSON.stringify({
                    firstName: form.firstName.trim(),
                    lastName: form.lastName.trim(),
                    phone: phonePayload(form.phone) || undefined,
                    category: form.category,
                    branchId: createBranchId || undefined,
                    ...(form.totalFee.trim() !== ''
                        ? { totalFee: Number(form.totalFee.replace(/\s/g, '')) }
                        : {}),
                    ...(form.paidAmount.trim() !== ''
                        ? { paidAmount: Number(form.paidAmount.replace(/\s/g, '')) }
                        : {}),
                }),
            });
            closeForm();
            load();
        } catch (e) {
            setError(e instanceof Error ? e.message : (editing ? 'Saqlanmadi' : 'O‘quvchi qo‘shilmadi'));
        } finally {
            setSaving(false);
        }
    }

    async function removeStudent(s: RetrainingStudent) {
        if (!orgId) return;
        try {
            await api(`/organizations/${orgId}/students/${s.id}`, { method: 'DELETE' });
            load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Chiqarib bo‘lmadi');
        }
    }

    return (
        <PageShell className="page-shell--groups">
            <div className="attendance-top attendance-top--compact page-head">
                <div className="attendance-top__head">
                    <div className="page-head__title">
                        <h1 className="attendance-top__title">Qayta tayyorlash</h1>
                        <p className="page-desc">
                            O‘quvchini qo‘shing — guruh shart emas. Amaliy darsga «Dars jadvali» bo‘limida
                            {' '}«Qayta tayyorlash» tanlanadi · {students.length} ta o‘quvchi
                        </p>
                    </div>
                    <div className="attendance-top__filters students-filters">
                        <input
                            className="input students-filter-select"
                            style={{ minWidth: 200 }}
                            placeholder="Ism yoki telefon..."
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
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setQuery(''); setCategoryFilter(''); }}>
                                Tozalash
                            </button>
                        )}
                        <Link href="/schedules" className="btn btn-secondary btn-sm">
                            Amaliy darslar
                        </Link>
                        {canManage && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
                                + O‘quvchi qo‘shish
                            </button>
                        )}
                    </div>
                </div>
            </div>
            <PageBody>
                {error && !adding && (
                    <div className="alert alert-error" style={{ marginBottom: 12 }}>
                        {error}
                    </div>
                )}
                <DataTable footer={`${filtered.length} / ${students.length} o‘quvchi`}>
                    <thead>
                        <tr>
                            <th className="col-no">№</th>
                            <th>F.I.Sh</th>
                            <th>Telefon</th>
                            <th>Toifa</th>
                            <th>To‘lov</th>
                            <th>Amaliy darslar</th>
                            <th>Qo‘shilgan</th>
                            {isMultiBranch && <th>Filial</th>}
                            {canManage && <th className="col-actions">Amallar</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.map((s, i) => {
                            const total = Number(s.totalFee) || 0;
                            const paid = Number(s.paidAmount) || 0;
                            const debt = Math.max(0, total - paid);
                            const lessons = s._count?.lessonBookings ?? 0;
                            return (
                                <tr key={s.id}>
                                    <td className="col-no">{i + 1}</td>
                                    <td>
                                        <Link href={`/students/${s.id}`} className="cell-primary sc-name-link" title="O‘quvchi kartasi">
                                            {fullName(s)}
                                        </Link>
                                    </td>
                                    <td className="cell-muted">{s.phone ? formatPhone(s.phone) : '—'}</td>
                                    <td><span className="badge badge-blue">{s.category}</span></td>
                                    <td>
                                        <div>{formatMoney(paid)} / {formatMoney(total)}</div>
                                        {total > 0 && (
                                            <div className={debt > 0 ? 'cell-muted' : ''} style={{ marginTop: 2, fontSize: 12, color: debt > 0 ? '#b45309' : '#047857' }}>
                                                {debt > 0 ? `Qarz: ${formatMoney(debt)}` : 'To‘langan'}
                                            </div>
                                        )}
                                    </td>
                                    <td>
                                        <span className={`badge ${lessons > 0 ? 'badge-green' : 'badge-gray'}`}>
                                            {lessons} ta
                                        </span>
                                    </td>
                                    <td className="cell-muted">{formatDate(s.enrolledAt ?? s.createdAt)}</td>
                                    {isMultiBranch && <td className="cell-muted">{s.branch?.name ?? '—'}</td>}
                                    {canManage && (
                                        <td className="col-actions">
                                            <RowActions
                                                showPayment
                                                onPayment={() => setPaymentStudent(s)}
                                                showHistory
                                                historyTitle="Dars tarixi"
                                                onHistory={() => setHistoryStudent(s)}
                                                onEdit={() => openEdit(s)}
                                                onDelete={() => removeStudent(s)}
                                                deleteTitle="O‘chirish"
                                                confirmMessage={`${fullName(s)}ni qayta tayyorlashdan chiqarasizmi?\n\nO‘quvchi «chiqarilgan» holatiga o‘tadi.`}
                                            />
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                        {!filtered.length && (
                            <tr>
                                <td colSpan={9} className="empty empty--state">
                                    {loading
                                        ? 'Yuklanmoqda...'
                                        : students.length === 0
                                            ? 'Hozircha o‘quvchi yo‘q. «+ O‘quvchi qo‘shish» bilan boshlang.'
                                            : 'Filter bo‘yicha natija topilmadi'}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </DataTable>
            </PageBody>

            {adding && (
                <Modal
                    title={editing ? 'O‘quvchini tahrirlash' : 'O‘quvchi qo‘shish'}
                    subtitle={editing
                        ? `${fullName(editing)} · qayta tayyorlash`
                        : 'Qayta tayyorlash · guruh kerak emas, amaliy darsga darhol yozish mumkin'}
                    onClose={closeForm}
                    closeDisabled={saving}
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={closeForm} disabled={saving}>
                                Bekor
                            </button>
                            <button
                                type="button"
                                className="btn btn-primary"
                                disabled={saving || !form.firstName.trim() || !form.lastName.trim()}
                                onClick={() => void saveStudent()}
                            >
                                {saving ? 'Saqlanmoqda...' : editing ? 'Saqlash' : 'Qo‘shish'}
                            </button>
                        </>
                    )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    <FormSection title="Shaxs">
                        <FormRow>
                            <div>
                                <label className="field-label">Familiya <span className="req">*</span></label>
                                <input className="input" autoFocus value={form.lastName} onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))} />
                            </div>
                            <div>
                                <label className="field-label">Ism <span className="req">*</span></label>
                                <input className="input" value={form.firstName} onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))} />
                            </div>
                        </FormRow>
                        <div>
                            <label className="field-label">Telefon <span className="cell-muted">(ixtiyoriy)</span></label>
                            <PhoneInput value={form.phone} onChange={(phone) => setForm((f) => ({ ...f, phone }))} />
                        </div>
                    </FormSection>
                    <FormSection title="O‘qish va to‘lov">
                        <div>
                            <label className="field-label">Toifa</label>
                            <LicenseCategorySelect
                                value={form.category}
                                onChange={(category) => {
                                    setForm((f) => {
                                        const next = { ...f, category };
                                        const price = getLicenseCategoryPrice(category);
                                        if (price != null && !editing) next.totalFee = String(price);
                                        return next;
                                    });
                                }}
                            />
                        </div>
                        <FormRow>
                            <div>
                                <label className="field-label">To‘lov summasi (so‘m)</label>
                                <MoneyInput
                                    value={form.totalFee}
                                    onChange={(totalFee) => setForm((f) => ({ ...f, totalFee }))}
                                    placeholder="Masalan: 1 500 000"
                                />
                            </div>
                            {!editing && (
                                <div>
                                    <label className="field-label">To‘langan (so‘m)</label>
                                    <MoneyInput
                                        value={form.paidAmount}
                                        onChange={(paidAmount) => setForm((f) => ({ ...f, paidAmount }))}
                                        placeholder="0"
                                    />
                                </div>
                            )}
                        </FormRow>
                    </FormSection>
                </Modal>
            )}
            {paymentStudent && orgId && (
                <StudentPaymentModal
                    orgId={orgId}
                    studentId={paymentStudent.id}
                    studentName={fullName(paymentStudent)}
                    onClose={() => setPaymentStudent(null)}
                    onChanged={load}
                />
            )}

            {historyStudent && (
                <StudentAttendanceHistoryModal
                    studentId={historyStudent.id}
                    studentName={fullName(historyStudent)}
                    onClose={() => setHistoryStudent(null)}
                />
            )}
        </PageShell>
    );
}
