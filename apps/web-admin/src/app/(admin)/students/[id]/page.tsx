'use client';
import { StudentInvoicesTable, type InvoiceRow } from '@/components/BillingPanel';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api, apiBlob, getUser } from '@/lib/api';
import { hasPermission, Permission } from '@/lib/permissions';
import { formatDate, formatDateTime, formatMoney, formatPhone } from '@/lib/format';
import { formatGroupName, formatPersonDisplay } from '@/lib/format-text';
import { STUDENT_STATUS_LABELS } from '@/lib/status-labels';
import { StudentPaymentModal } from '@/components/StudentPaymentModal';
import { StudentAttendanceHistory } from '@/components/StudentAttendanceHistoryModal';
import { StudentGrades } from '@/components/StudentGrades';
import { StudentPlacements } from '@/components/MixedClasses';
import { StudentGuardians } from '@/components/StudentGuardians';
import { Modal } from '@/components/ui/Modal';
import { PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';
import { PageBody, PageShell } from '@/components/ui/DataTable';
import { PageHeader, Panel, Tabs, type HeaderStat } from '@/components/ui/PageHeader';
import '../student-card.css';
import './profile2.css';

type Person = { id: string; firstName: string; lastName: string; phone?: string | null };

interface StudentProfile {
    student: {
        id: string;
        firstName: string;
        lastName: string;
        middleName?: string | null;
        phone?: string | null;
        pinfl?: string | null;
        birthDate?: string | null;
        address?: string | null;
        status: string;
        enrolledAt?: string | null;
        graduatedAt?: string | null;
        createdAt: string;
        disciplineScore: number;
        notes?: string | null;
        branch?: { id: string; name: string } | null;
        login?: string | null;
    };
    group: {
        id: string;
        name: string;
        gradeLevel?: number | null;
        letter?: string | null;
        startDate?: string | null;
        endDate?: string | null;
        isActive: boolean;
        leader?: Person | null;
        room?: { id: string; name: string } | null;
    } | null;
    finance: { totalFee: number; paid: number; debt: number };
    contract: { id: string; number: string; status: string; signedAt?: string | null; createdAt: string } | null;
    documents: Array<{ id: string; type: string; fileName: string; mimeType?: string | null; uploadedAt: string }>;
    stats: {
        attendance: { marked: number; present: number; late: number; absent: number; excused: number; rate: number | null };
    };
    discipline: {
        score: number;
        events: Array<{ id: string; type: string; points: number; reason: string; createdAt: string; revokedAt?: string | null }>;
    };
}

interface PaymentRow {
    id: string;
    amount: number;
    provider: string;
    status: string;
    description?: string | null;
    paidAt?: string | null;
    createdAt: string;
}

type Tab = 'attendance' | 'grades' | 'payments' | 'documents' | 'discipline';

const PAYMENT_PROVIDERS: Record<string, string> = {
    CASH: 'Naqd', CARD: 'Karta', PAYME: 'Payme', CLICK: 'Click', UZUM: 'Uzum',
    UZUM_NASIYA: 'Uzum Nasiya', APELSIN: 'Apelsin', PAYNET: 'Paynet',
};
const PAYMENT_STATUS: Record<string, { label: string; tone: string }> = {
    COMPLETED: { label: 'To‘langan', tone: 'badge-green' },
    PENDING: { label: 'Kutilmoqda', tone: 'badge-amber' },
    FAILED: { label: 'Muvaffaqiyatsiz', tone: 'badge-red' },
    CANCELLED: { label: 'Bekor', tone: 'badge-gray' },
    REFUNDED: { label: 'Qaytarilgan', tone: 'badge-gray' },
};
const DOC_SLOTS: Array<{ type: string; label: string; accept: string }> = [
    { type: 'PHOTO', label: 'Rasm (3×4)', accept: 'image/jpeg,image/png,image/webp' },
    { type: 'BIRTH_CERTIFICATE', label: 'Tug‘ilganlik guvohnomasi (metrika)', accept: 'application/pdf,.pdf,image/jpeg,image/png,image/webp' },
    { type: 'MEDICAL_086', label: '086-shakl tibbiy ma’lumotnoma', accept: 'image/jpeg,image/png,image/webp' },
    { type: 'PREV_SCHOOL_REPORT', label: 'Oldingi maktab tabeli', accept: 'application/pdf,.pdf,image/jpeg,image/png,image/webp' },
    { type: 'CONTRACT', label: 'O‘qish shartnomasi (fayl)', accept: 'application/pdf,.pdf,.doc,.docx,image/jpeg,image/png,image/webp' },
];
const DISCIPLINE_LABELS: Record<string, string> = {
    ABSENCE: 'Darsga kelmadi',
    LATE_BATCH: 'Kechikishlar',
    LATE_PAYMENT_WARNING: 'To‘lov kechikishi (ogohlantirish)',
    LATE_PAYMENT: 'To‘lov kechikdi',
    MANUAL_WARNING: 'Ogohlantirish',
    MANUAL_PENALTY: 'Jarima bali',
    EXPULSION: 'Chetlatish',
};
const CONTRACT_STATUS: Record<string, { label: string; tone: string }> = {
    SENT: { label: 'Shartnoma yuborilgan', tone: 'badge-amber' },
    ACCEPTED: { label: 'Shartnoma imzolangan', tone: 'badge-green' },
    REJECTED: { label: 'Shartnoma rad etilgan', tone: 'badge-red' },
};

function maskPinfl(v?: string | null) {
    if (!v) return '—';
    return v.length > 4 ? `${v.slice(0, 1)}${'•'.repeat(Math.max(0, v.length - 2))}${v.slice(-1)}` : v;
}

function initials(first?: string, last?: string) {
    return `${(last ?? '').charAt(0)}${(first ?? '').charAt(0)}`.toUpperCase() || '?';
}

function personName(p?: { firstName?: string | null; lastName?: string | null } | null) {
    return p ? formatPersonDisplay(p as never) || '—' : '—';
}

export default function StudentCardPage() {
    const params = useParams<{ id: string }>();
    const id = params?.id ?? '';
    const router = useRouter();
    const user = getUser();
    const orgId = user?.organizationId;
    const role = user?.role ?? '';
    const perms = (user?.permissions as Permission[] | undefined) ?? [];
    const canMutate = hasPermission(perms, Permission.STUDENTS_MANAGE);
    const canPay = ['DIRECTOR', 'ACCOUNTANT', 'REGISTRAR', 'MODERATOR', 'SUPER_ADMIN'].includes(role)
        || hasPermission(perms, Permission.PAYMENTS_MANAGE);

    const [profile, setProfile] = useState<StudentProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [tab, setTab] = useState<Tab>('attendance');
    const [photoUrl, setPhotoUrl] = useState<string | null>(null);
    const [showPinfl, setShowPinfl] = useState(false);
    const [paymentOpen, setPaymentOpen] = useState(false);
    const [editField, setEditField] = useState<'phone' | 'address' | null>(null);
    const [editValue, setEditValue] = useState('');
    const [savingField, setSavingField] = useState(false);
    const [creds, setCreds] = useState<{ login: string; password: string } | null>(null);
    const [credsBusy, setCredsBusy] = useState(false);

    const load = useCallback(async () => {
        if (!orgId || !id) return;
        setError('');
        try {
            const data = await api<StudentProfile>(`/organizations/${orgId}/students/${id}/profile`);
            setProfile(data);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'O‘quvchi ma’lumotlari yuklanmadi');
        } finally {
            setLoading(false);
        }
    }, [orgId, id]);

    useEffect(() => { void load(); }, [load]);

    // Rasm — «PHOTO» turidagi eng so‘nggi hujjat
    const photoDoc = useMemo(
        () => profile?.documents.find((d) => d.type === 'PHOTO' && (d.mimeType ?? '').startsWith('image/')),
        [profile],
    );
    useEffect(() => {
        if (!orgId || !photoDoc) {
            setPhotoUrl(null);
            return;
        }
        let url: string | null = null;
        let cancelled = false;
        apiBlob(`/organizations/${orgId}/students/${id}/documents/${photoDoc.id}/content`)
            .then((blob) => {
                if (cancelled) return;
                url = URL.createObjectURL(blob);
                setPhotoUrl(url);
            })
            .catch(() => setPhotoUrl(null));
        return () => {
            cancelled = true;
            if (url) URL.revokeObjectURL(url);
        };
    }, [orgId, id, photoDoc]);

    async function saveField() {
        if (!orgId || !editField) return;
        setSavingField(true);
        setError('');
        try {
            const body = editField === 'phone'
                ? { phone: phonePayload(editValue) || null }
                : { address: editValue.trim() || null };
            await api(`/organizations/${orgId}/students/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
            setEditField(null);
            await load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlanmadi');
        } finally {
            setSavingField(false);
        }
    }

    async function showCredentials() {
        if (!orgId) return;
        setCredsBusy(true);
        setError('');
        try {
            const res = await api<{ login: string; password: string }>(
                `/organizations/${orgId}/students/${id}/credentials/regenerate`,
                { method: 'POST' },
            );
            setCreds({ login: res.login, password: res.password });
            await load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Login/parol olinmadi');
        } finally {
            setCredsBusy(false);
        }
    }

    if (loading) {
        return (
            <PageShell className="page-shell--flow page-shell--student-profile">
                <PageHeader eyebrow={<Link href="/students">O‘quvchilar</Link>} title="O‘quvchi kartasi" description="Yuklanmoqda…" />
            </PageShell>
        );
    }
    if (!profile) {
        return (
            <PageShell className="page-shell--flow page-shell--student-profile">
                <PageHeader
                    eyebrow={<Link href="/students">O‘quvchilar</Link>}
                    title="O‘quvchi kartasi"
                    actions={<button type="button" className="btn btn-secondary" onClick={() => router.back()}><span>← Orqaga</span></button>}
                />
                <div className="alert alert-error">{error || 'O‘quvchi topilmadi'}</div>
            </PageShell>
        );
    }

    const { student: s, group, finance, stats } = profile;
    const fullName = [s.lastName, s.firstName, s.middleName].filter(Boolean).join(' ');
    const medical = profile.documents.find((d) => d.type === 'MEDICAL_086');
    const contract = profile.contract ? CONTRACT_STATUS[profile.contract.status] : null;
    const statusChip = s.status === 'ACTIVE' || s.status === 'ENROLLED' ? 'chip--success'
        : s.status === 'DROPPED' || s.status === 'SUSPENDED' ? 'chip--danger'
            : s.status === 'GRADUATED' ? 'chip--primary' : '';
    const contractChip = contract
        ? (contract.tone === 'badge-green' ? 'chip--success' : contract.tone === 'badge-red' ? 'chip--danger' : 'chip--warning')
        : '';
    const teachers: Array<{ person: Person; role: string }> = [
        ...(group?.leader ? [{ person: group.leader, role: 'Sinf rahbari' }] : []),
    ];
    const att = stats.attendance;
    const activeDiscipline = profile.discipline.events.filter((e) => !e.revokedAt).length;
    const headerStats: HeaderStat[] = [
        {
            label: 'Davomat',
            value: att.rate == null ? '—' : `${att.rate}%`,
            tone: att.rate == null ? 'neutral' : att.rate >= 90 ? 'success' : att.rate >= 75 ? 'warning' : 'danger',
            hint: `${att.present + att.late} / ${att.marked} dars`,
            active: tab === 'attendance',
            onClick: () => setTab('attendance'),
        },
        {
            label: 'Kelmagan',
            value: att.absent,
            tone: att.absent > 0 ? 'danger' : 'neutral',
            hint: `${att.excused} sababli · ${att.late} kechikkan`,
        },
        {
            label: finance.debt > 0 ? 'Qarzdorlik' : 'To‘lov',
            value: finance.debt > 0 ? `−${formatMoney(finance.debt)}` : 'To‘langan',
            tone: finance.debt > 0 ? 'danger' : 'success',
            hint: `${formatMoney(finance.paid, { currency: false })} / ${formatMoney(finance.totalFee)}`,
            active: tab === 'payments',
            onClick: () => setTab('payments'),
        },
        {
            label: 'Intizom bali',
            value: profile.discipline.score,
            tone: profile.discipline.score > 0 ? 'warning' : 'success',
            hint: activeDiscipline ? `${activeDiscipline} ta amaldagi hodisa` : 'Muammo yo‘q',
            active: tab === 'discipline',
            onClick: () => setTab('discipline'),
        },
    ];
    const tabs: Array<{ value: Tab; label: string; count?: number | null }> = [
        { value: 'attendance', label: 'Davomat' },
        { value: 'grades', label: 'Baholar' },
        { value: 'payments', label: 'To‘lovlar' },
        { value: 'documents', label: 'Hujjatlar', count: profile.documents.length },
        { value: 'discipline', label: 'Intizom', count: activeDiscipline || null },
    ];
    const descParts = [
        group ? formatGroupName(group.name) : 'Sinfga biriktirilmagan',
        s.branch?.name,
        `Qabul: ${formatDate(s.enrolledAt ?? s.createdAt)}`,
    ].filter(Boolean);

    return (
        <PageShell className="page-shell--flow page-shell--student-profile">
            <PageHeader
                eyebrow={<Link href="/students">O‘quvchilar</Link>}
                title={fullName}
                description={descParts.join(' · ')}
                actions={(
                    <>
                        <button type="button" className="btn btn-ghost" onClick={() => router.back()}>
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M19 12H5m6-6-6 6 6 6"/></svg>
                            <span>Orqaga</span>
                        </button>
                        {canPay && (
                            <button type="button" className="btn btn-primary" onClick={() => setPaymentOpen(true)}>
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14"/></svg>
                                <span>To‘lov qabul qilish</span>
                            </button>
                        )}
                    </>
                )}
                stats={headerStats}
            />

            {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

            <PageBody>
            <div className="sp-layout">
                {/* ── Chap ustun: profil kartasi ── */}
                <aside className="sp-side">
                    <section className="panel sp-profile">
                        <div className="sp-profile__cover" aria-hidden />
                        <div className="sp-profile__head">
                            <div className="sp-avatar">
                                {photoUrl
                                    ? <img src={photoUrl} alt={fullName} />
                                    : <span>{initials(s.firstName, s.lastName)}</span>}
                            </div>
                            <h2 className="sp-profile__name">{fullName}</h2>
                            <div className="sp-profile__sub">
                                {group
                                    ? <Link href={`/students?groupId=${encodeURIComponent(group.id)}`}>{formatGroupName(group.name)}</Link>
                                    : <span>Sinfsiz</span>}
                                {s.branch && <><span aria-hidden>·</span><span>{s.branch.name}</span></>}
                            </div>
                            <div className="sp-profile__chips">
                                <span className={`chip ${statusChip}`}>{STUDENT_STATUS_LABELS[s.status] ?? s.status}</span>
                                {contract
                                    ? <span className={`chip ${contractChip}`}>{contract.label}</span>
                                    : <span className="chip">Shartnoma yo‘q</span>}
                            </div>
                        </div>

                        <div className="sp-quick">
                            {s.phone ? (
                                <a className="sp-quick__btn" href={`tel:${s.phone}`}>
                                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z"/></svg>
                                    <span>Qo‘ng‘iroq</span>
                                </a>
                            ) : null}
                            {canPay && (
                                <button type="button" className="sp-quick__btn" onClick={() => setPaymentOpen(true)}>
                                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>
                                    <span>To‘lov</span>
                                </button>
                            )}
                            {canMutate && (
                                <button type="button" className="sp-quick__btn" disabled={credsBusy} onClick={() => void showCredentials()}>
                                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 9.2-9.2M17 6l3 3"/></svg>
                                    <span>{credsBusy ? '…' : 'Kirish'}</span>
                                </button>
                            )}
                            <button type="button" className="sp-quick__btn" onClick={() => setTab('documents')}>
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>
                                <span>Hujjatlar</span>
                            </button>
                        </div>

                        <dl className="sc-fields sp-profile__fields">
                            <div className="sc-field sc-field--editable">
                                <dt>Telefon</dt>
                                <dd>
                                    {editField === 'phone' ? (
                                        <span className="sc-inline-edit">
                                            <PhoneInput value={editValue} onChange={setEditValue} />
                                            <button type="button" className="btn btn-primary btn-sm" disabled={savingField} onClick={() => void saveField()}>Saqlash</button>
                                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditField(null)}>✕</button>
                                        </span>
                                    ) : (
                                        <>
                                            {s.phone ? <a href={`tel:${s.phone}`}>{formatPhone(s.phone)}</a> : <span className="chip chip--danger">Kiritilmagan</span>}
                                            {canMutate && (
                                                <button type="button" className="sc-edit" title="Tahrirlash" onClick={() => { setEditField('phone'); setEditValue(s.phone ?? ''); }}>✎</button>
                                            )}
                                        </>
                                    )}
                                </dd>
                            </div>
                            <div className="sc-field sc-field--editable">
                                <dt>Manzil</dt>
                                <dd>
                                    {editField === 'address' ? (
                                        <span className="sc-inline-edit">
                                            <input className="input" autoFocus value={editValue} onChange={(e) => setEditValue(e.target.value)} />
                                            <button type="button" className="btn btn-primary btn-sm" disabled={savingField} onClick={() => void saveField()}>Saqlash</button>
                                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditField(null)}>✕</button>
                                        </span>
                                    ) : (
                                        <>
                                            {s.address || <span className="chip chip--danger">Kiritilmagan</span>}
                                            {canMutate && (
                                                <button type="button" className="sc-edit" title="Tahrirlash" onClick={() => { setEditField('address'); setEditValue(s.address ?? ''); }}>✎</button>
                                            )}
                                        </>
                                    )}
                                </dd>
                            </div>
                            <div className="sc-field">
                                <dt>Tibbiy ma’lumotnoma</dt>
                                <dd>
                                    {medical
                                        ? <span className="chip chip--success">Yuklangan · {formatDate(medical.uploadedAt)}</span>
                                        : <span className="chip chip--danger">Yuklanmagan</span>}
                                </dd>
                            </div>
                            <div className="sc-field">
                                <dt>Ilova login</dt>
                                <dd>
                                    {s.login ? <code>{s.login}</code> : <span className="cell-muted">Yaratilmagan</span>}
                                </dd>
                            </div>
                        </dl>
                    </section>

                    <Panel title="Shaxsiy ma’lumotlar">
                        <dl className="sc-fields sc-fields--grid">
                            <div className="sc-field">
                                <dt>JShShIR</dt>
                                <dd>
                                    {showPinfl ? (s.pinfl || '—') : maskPinfl(s.pinfl)}
                                    {s.pinfl && (
                                        <button type="button" className="sc-edit" title={showPinfl ? 'Yashirish' : 'Ko‘rsatish'} onClick={() => setShowPinfl((v) => !v)}>
                                            {showPinfl ? 'Yashirish' : 'Ko‘rsatish'}
                                        </button>
                                    )}
                                </dd>
                            </div>
                            <div className="sc-field"><dt>Tug‘ilgan sana</dt><dd>{formatDate(s.birthDate)}</dd></div>
                            <div className="sc-field"><dt>Qabul qilingan</dt><dd>{formatDate(s.enrolledAt ?? s.createdAt)}</dd></div>
                        </dl>
                    </Panel>

                    <Panel title="Sinf ma’lumotlari">
                        {group ? (
                            <>
                                <dl className="sc-fields sc-fields--grid">
                                    <div className="sc-field">
                                        <dt>Sinf</dt>
                                        <dd><Link href={`/students?groupId=${encodeURIComponent(group.id)}`}>{formatGroupName(group.name)}</Link></dd>
                                    </div>
                                    <div className="sc-field"><dt>Xona</dt><dd>{group.room?.name ?? '—'}</dd></div>
                                    <div className="sc-field sc-field--wide">
                                        <dt>O‘quv yili</dt>
                                        <dd>{group.startDate ? `${formatDate(group.startDate)} — ${formatDate(group.endDate)}` : '—'}</dd>
                                    </div>
                                    <div className="sc-field sc-field--wide">
                                        <dt>Sinf rahbari</dt>
                                        <dd>{group.leader ? personName(group.leader) : <span className="cell-muted">Biriktirilmagan</span>}</dd>
                                    </div>
                                </dl>
                                {teachers.length > 0 && (
                                    <div className="sc-people">
                                        <div className="sc-people__head">O‘qituvchilar · {teachers.length}</div>
                                        {teachers.map((t) => (
                                            <div key={`${t.role}-${t.person.id}`} className="sc-person">
                                                <span className="sc-person__avatar">{initials(t.person.firstName, t.person.lastName)}</span>
                                                <div>
                                                    <div className="cell-primary">{personName(t.person)}</div>
                                                    <div className="cell-muted">{t.role}{t.person.phone ? ` · ${formatPhone(t.person.phone)}` : ''}</div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </>
                        ) : (
                            <p className="sc-empty">Sinfga biriktirilmagan</p>
                        )}
                    </Panel>

                    {orgId && ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'CLASS_TEACHER', 'SUPER_ADMIN'].includes(role) && (
                        <StudentGuardians orgId={orgId} studentId={s.id} canMutate={canMutate} />
                    )}

                    {orgId && ['DIRECTOR', 'HEAD_TEACHER', 'MODERATOR', 'REGISTRAR', 'CLASS_TEACHER', 'SUPER_ADMIN'].includes(role) && (
                        <StudentPlacements
                            orgId={orgId}
                            studentId={s.id}
                            homeGroup={group ? { id: group.id, name: group.name } : null}
                            canEdit={['DIRECTOR', 'HEAD_TEACHER', 'MODERATOR'].includes(role)}
                        />
                    )}
                </aside>

                {/* ── O‘ng ustun: tablar ── */}
                <main className="sp-main">
                    <section className="panel panel--flush sp-tabs-panel">
                        <div className="sp-tabs-panel__head">
                            <Tabs tabs={tabs} value={tab} onChange={setTab} />
                        </div>
                        <div className="sc-tab-body sp-tab-body">
                            {tab === 'attendance' && <StudentAttendanceHistory studentId={s.id} />}
                            {tab === 'grades' && <StudentGrades studentId={s.id} />}
                            {tab === 'payments' && orgId && (
                                <PaymentsTab orgId={orgId} studentId={s.id} canPay={canPay} onAdd={() => setPaymentOpen(true)} />
                            )}
                            {tab === 'documents' && orgId && (
                                <DocumentsTab orgId={orgId} studentId={s.id} documents={profile.documents} canMutate={canMutate} onChanged={load} />
                            )}
                            {tab === 'discipline' && <DisciplineTab discipline={profile.discipline} />}
                        </div>
                    </section>
                </main>
            </div>
            </PageBody>

            {paymentOpen && orgId && (
                <StudentPaymentModal
                    orgId={orgId}
                    studentId={s.id}
                    studentName={fullName}
                    onClose={() => setPaymentOpen(false)}
                    onChanged={() => void load()}
                />
            )}

            {creds && (
                <Modal
                    title="Ilova kirish ma’lumotlari"
                    subtitle={`${fullName} · yangi parol yaratildi`}
                    onClose={() => setCreds(null)}
                    footer={<button type="button" className="btn btn-primary" onClick={() => setCreds(null)}>Tushunarli</button>}
                >
                    <div className="sc-creds">
                        <label className="field-label">Login</label>
                        <code className="input">{creds.login}</code>
                        <label className="field-label">Parol</label>
                        <code className="input">{creds.password}</code>
                        <p className="cell-muted">Eski parol endi ishlamaydi. Ma’lumotni o‘quvchiga yetkazing.</p>
                    </div>
                </Modal>
            )}
        </PageShell>
    );
}

interface StudentBilling {
    monthlyFee: number | null;
    ownMonthlyFee: number | null;
    debt: number;
    credit: number;
    overdueCount: number;
    invoices: InvoiceRow[];
}

function PaymentsTab({ orgId, studentId, canPay, onAdd }: { orgId: string; studentId: string; canPay: boolean; onAdd: () => void }) {
    const [rows, setRows] = useState<PaymentRow[] | null>(null);
    const [billing, setBilling] = useState<StudentBilling | null>(null);
    const [error, setError] = useState('');
    useEffect(() => {
        api<{ payments: PaymentRow[] }>(`/organizations/${orgId}/payments/student/${studentId}`)
            .then((res) => setRows(res.payments ?? []))
            .catch((e) => setError(e instanceof Error ? e.message : 'Yuklanmadi'));
        api<StudentBilling>(`/organizations/${orgId}/billing/students/${studentId}`)
            .then(setBilling)
            .catch(() => undefined);
    }, [orgId, studentId]);
    return (
        <>
            {canPay && (
                <div className="sc-tab-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={onAdd}>
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14"/></svg>
                        <span>To‘lov / QR</span>
                    </button>
                </div>
            )}
            {billing && (
                <div style={{ marginBottom: 16 }}>
                    <StudentInvoicesTable invoices={billing.invoices} />
                </div>
            )}
            <h4 className="sp-section-title">To‘lovlar tarixi</h4>
            {error && <div className="alert alert-error">{error}</div>}
            {!rows && !error && <p className="cell-muted">Yuklanmoqda…</p>}
            {rows && !rows.length && <p className="sc-empty">To‘lovlar yo‘q</p>}
            {rows && rows.length > 0 && (
                <div className="table-wrap">
                    <table className="table table--premium">
                        <thead>
                            <tr><th className="col-no">№</th><th>Sana</th><th>Summa</th><th>Usul</th><th>Holat</th><th>Izoh</th></tr>
                        </thead>
                        <tbody>
                            {rows.map((p, i) => {
                                const st = PAYMENT_STATUS[p.status] ?? { label: p.status, tone: 'badge-gray' };
                                return (
                                    <tr key={p.id}>
                                        <td className="col-no">{i + 1}</td>
                                        <td>{formatDateTime(p.paidAt ?? p.createdAt)}</td>
                                        <td className="cell-primary">{formatMoney(p.amount)}</td>
                                        <td>{PAYMENT_PROVIDERS[p.provider] ?? p.provider}</td>
                                        <td><span className={`badge ${st.tone}`}>{st.label}</span></td>
                                        <td className="cell-muted">{p.description || '—'}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </>
    );
}

function DocumentsTab({ orgId, studentId, documents, canMutate, onChanged }: {
    orgId: string;
    studentId: string;
    documents: StudentProfile['documents'];
    canMutate: boolean;
    onChanged: () => Promise<void> | void;
}) {
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState('');

    async function open(docId: string) {
        const win = window.open('', '_blank');
        if (win) win.opener = null;
        setBusy(docId);
        setError('');
        try {
            const blob = await apiBlob(`/organizations/${orgId}/students/${studentId}/documents/${docId}/content`);
            const url = URL.createObjectURL(blob);
            if (win) win.location.href = url;
            window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (e) {
            win?.close();
            setError(e instanceof Error ? e.message : 'Hujjat ochilmadi');
        } finally {
            setBusy(null);
        }
    }

    async function upload(type: string, file?: File) {
        if (!file) return;
        setBusy(type);
        setError('');
        try {
            const body = new FormData();
            body.append('type', type);
            body.append('file', file);
            await api(`/organizations/${orgId}/students/${studentId}/documents`, { method: 'POST', body });
            await onChanged();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklab bo‘lmadi');
        } finally {
            setBusy(null);
        }
    }

    return (
        <>
            {error && <div className="alert alert-error">{error}</div>}
            <div className="sc-docs">
                {DOC_SLOTS.map((slot) => {
                    const doc = documents.find((d) => d.type === slot.type);
                    return (
                        <div key={slot.type} className={`sc-doc${doc ? ' is-done' : ''}`}>
                            <div>
                                <div className="cell-primary">{slot.label}</div>
                                <div className="cell-muted">{doc ? `${doc.fileName} · ${formatDate(doc.uploadedAt)}` : 'Yuklanmagan'}</div>
                            </div>
                            <div className="sc-doc__actions">
                                {doc && (
                                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy === doc.id} onClick={() => void open(doc.id)}>
                                        Ochish
                                    </button>
                                )}
                                {canMutate && (
                                    <label className={`btn btn-sm ${doc ? 'btn-secondary' : 'btn-primary'}`}>
                                        {busy === slot.type ? 'Yuklanmoqda…' : doc ? 'Almashtirish' : 'Yuklash'}
                                        <input
                                            type="file"
                                            accept={slot.accept}
                                            hidden
                                            disabled={busy === slot.type}
                                            onChange={(e) => { void upload(slot.type, e.target.files?.[0]); e.target.value = ''; }}
                                        />
                                    </label>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </>
    );
}

function DisciplineTab({ discipline }: { discipline: StudentProfile['discipline'] }) {
    return (
        <>
            <div className="sc-discipline-score">
                <span>Intizom bali</span>
                <strong className={discipline.score > 0 ? 'is-bad' : 'is-good'}>{discipline.score}</strong>
                <small className="cell-muted">0 — muammo yo‘q. Ball ortgani sari ogohlantirish va chetlatish xavfi oshadi.</small>
            </div>
            {!discipline.events.length ? (
                <p className="sc-empty">Intizomiy hodisalar yo‘q</p>
            ) : (
                <div className="table-wrap">
                    <table className="table table--premium">
                        <thead>
                            <tr><th className="col-no">№</th><th>Sana</th><th>Turi</th><th>Ball</th><th>Sabab</th><th>Holat</th></tr>
                        </thead>
                        <tbody>
                            {discipline.events.map((e, i) => (
                                <tr key={e.id} className={e.revokedAt ? 'is-muted' : ''}>
                                    <td className="col-no">{i + 1}</td>
                                    <td>{formatDate(e.createdAt)}</td>
                                    <td>{DISCIPLINE_LABELS[e.type] ?? e.type}</td>
                                    <td>{e.points > 0 ? `+${e.points}` : e.points}</td>
                                    <td className="cell-muted">{e.reason}</td>
                                    <td>{e.revokedAt ? <span className="badge badge-gray">Bekor qilingan</span> : <span className="badge badge-amber">Amalda</span>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </>
    );
}
