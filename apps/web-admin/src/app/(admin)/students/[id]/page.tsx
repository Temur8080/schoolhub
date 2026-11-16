'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api, apiBlob, getUser } from '@/lib/api';
import { hasPermission, Permission } from '@/lib/permissions';
import { formatDate, formatDateTime, formatMoney, formatPhone, formatPlate, formatTime } from '@/lib/format';
import { formatGroupName, formatPersonDisplay } from '@/lib/format-text';
import { STUDENT_STATUS_LABELS } from '@/lib/status-labels';
import { StudentPaymentModal } from '@/components/StudentPaymentModal';
import { StudentAttendanceHistory } from '@/components/StudentAttendanceHistoryModal';
import { Modal } from '@/components/ui/Modal';
import { PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';
import '../student-card.css';

type Person = { id: string; firstName: string; lastName: string; phone?: string | null };
type WeeklyPattern = { days: number[]; startTime: string; endTime: string } | null;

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
        category: string;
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
        category: string;
        kind: string;
        startDate?: string | null;
        endDate?: string | null;
        isActive: boolean;
        theoryTeacher?: Person | null;
        leader?: Person | null;
        instructors: Person[];
    } | null;
    schedule: { theory: WeeklyPattern; practical: WeeklyPattern };
    finance: { totalFee: number; paid: number; debt: number };
    contract: { id: string; number: string; status: string; signedAt?: string | null; createdAt: string } | null;
    documents: Array<{ id: string; type: string; fileName: string; mimeType?: string | null; uploadedAt: string }>;
    exams: Array<{
        id: string;
        examType: string;
        status: string;
        score?: number | null;
        passed: boolean;
        protocolNo?: string | null;
        examinedAt: string;
        notes?: string | null;
    }>;
    stats: {
        theory: { lessonsHeld: number; marked: number; present: number; late: number; absent: number; excused: number; rate: number };
        practical: { total: number; completed: number; upcoming: number; cancelled: number };
    };
    discipline: {
        score: number;
        events: Array<{ id: string; type: string; points: number; reason: string; createdAt: string; revokedAt?: string | null }>;
    };
}

interface Booking {
    id: string;
    startAt: string;
    endAt: string;
    status: string;
    instructor?: { firstName: string; lastName: string } | null;
    vehicle?: { plateNumber?: string | null } | null;
    trainingRoute?: { name?: string | null } | null;
    review?: { rating?: number | null; comment?: string | null } | null;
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

type Tab = 'attendance' | 'practical' | 'exams' | 'payments' | 'documents' | 'discipline';

const WEEKDAYS = ['', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
const EXAM_TYPE_LABELS: Record<string, string> = { THEORY: 'Nazariy', AREA: 'Avtodrom', ROAD: 'Shahar yo‘li' };
const EXAM_STATUS: Record<string, { label: string; tone: string }> = {
    PLANNED: { label: 'Rejalashtirilgan', tone: 'badge-blue' },
    ATTENDED: { label: 'Qatnashdi', tone: 'badge-amber' },
    PASSED: { label: 'O‘tdi', tone: 'badge-green' },
    FAILED: { label: 'Yiqildi', tone: 'badge-red' },
    NO_SHOW: { label: 'Kelmadi', tone: 'badge-gray' },
};
const BOOKING_STATUS: Record<string, { label: string; tone: string }> = {
    PENDING: { label: 'Kutilmoqda', tone: 'badge-amber' },
    CONFIRMED: { label: 'Tasdiqlangan', tone: 'badge-blue' },
    COMPLETED: { label: 'O‘tkazildi', tone: 'badge-green' },
    CANCELLED: { label: 'Bekor', tone: 'badge-gray' },
};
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
    { type: 'PASSPORT', label: 'Pasport', accept: 'image/jpeg,image/png,image/webp' },
    { type: 'MEDICAL_086', label: '086-shakl tibbiy ma’lumotnoma', accept: 'image/jpeg,image/png,image/webp' },
    { type: 'MEDICAL_083', label: '083-shakl (eski tur)', accept: 'image/jpeg,image/png,image/webp' },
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

function patternText(p: WeeklyPattern) {
    if (!p) return null;
    return { days: p.days.map((d) => WEEKDAYS[d]).join(' · '), time: `${p.startTime} – ${p.endTime}` };
}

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
        return <div className="sc-page"><p className="cell-muted">Yuklanmoqda…</p></div>;
    }
    if (!profile) {
        return (
            <div className="sc-page">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => router.back()}>← Orqaga</button>
                <div className="alert alert-error" style={{ marginTop: 12 }}>{error || 'O‘quvchi topilmadi'}</div>
            </div>
        );
    }

    const { student: s, group, finance, stats } = profile;
    const fullName = [s.lastName, s.firstName, s.middleName].filter(Boolean).join(' ');
    const theory = patternText(profile.schedule.theory);
    const practical = patternText(profile.schedule.practical);
    const medical = profile.documents.find((d) => d.type === 'MEDICAL_086' || d.type === 'MEDICAL_083');
    const contract = profile.contract ? CONTRACT_STATUS[profile.contract.status] : null;
    const statusTone = s.status === 'ACTIVE' || s.status === 'ENROLLED' ? 'badge-green'
        : s.status === 'DROPPED' || s.status === 'SUSPENDED' ? 'badge-red'
            : s.status === 'GRADUATED' ? 'badge-blue' : 'badge-gray';
    const teachers: Array<{ person: Person; role: string }> = [
        ...(group?.theoryTeacher ? [{ person: group.theoryTeacher, role: 'Nazariy o‘qituvchi' }] : []),
        ...(group?.instructors ?? []).map((p) => ({ person: p, role: 'Instruktor' })),
    ];

    return (
        <div className="sc-page">
            <div className="sc-topbar">
                <button type="button" className="sc-back" onClick={() => router.back()} aria-label="Orqaga">←</button>
                <nav className="sc-crumbs">
                    <Link href="/students">O‘quvchilar</Link>
                    <span>/</span>
                    <span>O‘quvchi kartasi</span>
                </nav>
            </div>

            {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

            <div className="sc-grid">
                {/* ── Chap ustun ── */}
                <aside className="sc-side">
                    <section className="sc-card sc-identity">
                        <div className="sc-photo">
                            {photoUrl
                                ? <img src={photoUrl} alt={fullName} />
                                : <span>{initials(s.firstName, s.lastName)}</span>}
                        </div>
                        <div className="sc-identity__body">
                            <h1 className="sc-name">{fullName}</h1>
                            <div className="sc-badges">
                                <span className={`badge ${statusTone}`}>{STUDENT_STATUS_LABELS[s.status] ?? s.status}</span>
                                {contract
                                    ? <span className={`badge ${contract.tone}`}>{contract.label}</span>
                                    : <span className="badge badge-gray">Shartnoma yo‘q</span>}
                                {group?.kind === 'RETRAINING' && <span className="badge badge-purple">Qayta tayyorlash</span>}
                            </div>
                            {s.branch && <div className="sc-meta">{s.branch.name}</div>}
                        </div>
                    </section>

                    <section className="sc-card">
                        <dl className="sc-fields">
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
                                            {s.phone ? <a href={`tel:${s.phone}`}>{formatPhone(s.phone)}</a> : <span className="badge badge-red">Kiritilmagan</span>}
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
                                            {s.address || <span className="badge badge-red">Kiritilmagan</span>}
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
                                        ? <span className="badge badge-green">Yuklangan · {formatDate(medical.uploadedAt)}</span>
                                        : <span className="badge badge-red">Yuklanmagan</span>}
                                </dd>
                            </div>
                            <div className="sc-field">
                                <dt>Ilova login</dt>
                                <dd>
                                    {s.login ? <code>{s.login}</code> : <span className="cell-muted">Yaratilmagan</span>}
                                    {canMutate && (
                                        <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: 8 }} disabled={credsBusy} onClick={() => void showCredentials()}>
                                            {credsBusy ? '…' : 'Kirish hisoblari'}
                                        </button>
                                    )}
                                </dd>
                            </div>
                        </dl>
                    </section>

                    <section className="sc-card">
                        <h2 className="sc-card__title">Shaxsiy ma’lumotlar</h2>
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
                            <div className="sc-field"><dt>Toifa</dt><dd>{s.category}</dd></div>
                            <div className="sc-field"><dt>Qabul qilingan</dt><dd>{formatDate(s.enrolledAt ?? s.createdAt)}</dd></div>
                        </dl>
                    </section>

                    <section className="sc-card">
                        <h2 className="sc-card__title">Guruh ma’lumotlari</h2>
                        {group ? (
                            <>
                                <dl className="sc-fields sc-fields--grid">
                                    <div className="sc-field">
                                        <dt>Guruh</dt>
                                        <dd><Link href={`/students?groupId=${encodeURIComponent(group.id)}`}>{formatGroupName(group.name)}</Link></dd>
                                    </div>
                                    <div className="sc-field"><dt>Ta’lim toifasi</dt><dd>{group.category}</dd></div>
                                    <div className="sc-field sc-field--wide">
                                        <dt>O‘qish muddati</dt>
                                        <dd>{group.startDate ? `${formatDate(group.startDate)} — ${formatDate(group.endDate)}` : '—'}</dd>
                                    </div>
                                    <div className="sc-field">
                                        <dt>Nazariy darslar</dt>
                                        <dd>{theory ? <><b>{theory.days}</b><div className="cell-muted">{theory.time}</div></> : '—'}</dd>
                                    </div>
                                    <div className="sc-field">
                                        <dt>Amaliy darslar</dt>
                                        <dd>{practical ? <><b>{practical.days}</b><div className="cell-muted">{practical.time}</div></> : '—'}</dd>
                                    </div>
                                    <div className="sc-field sc-field--wide">
                                        <dt>Guruh rahbari</dt>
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
                            <p className="cell-muted">Guruhga biriktirilmagan</p>
                        )}
                    </section>
                </aside>

                {/* ── O‘ng ustun ── */}
                <main className="sc-main">
                    <div className="sc-stats">
                        <div className="sc-stat">
                            <span>Nazariy davomat</span>
                            <strong className={stats.theory.rate >= 80 ? 'is-good' : stats.theory.rate >= 50 ? 'is-warn' : 'is-bad'}>{stats.theory.rate}%</strong>
                            <div className="sc-bar"><i style={{ width: `${Math.min(100, stats.theory.rate)}%` }} /></div>
                            <small>{stats.theory.present + stats.theory.late} / {stats.theory.lessonsHeld} dars</small>
                        </div>
                        <div className="sc-stat">
                            <span>Qatnashmagan</span>
                            <strong className={stats.theory.absent > 0 ? 'is-bad' : ''}>{stats.theory.absent}</strong>
                            <small>{stats.theory.excused} ta sababli · {stats.theory.late} kechikkan</small>
                        </div>
                        <div className="sc-stat">
                            <span>Amaliy darslar</span>
                            <strong>{stats.practical.completed}<em> / {stats.practical.total}</em></strong>
                            <small>{stats.practical.upcoming} ta rejalashtirilgan</small>
                        </div>
                        <div className="sc-stat">
                            <span>To‘lov</span>
                            <strong className={finance.debt > 0 ? 'is-bad' : 'is-good'}>
                                {finance.debt > 0 ? `−${formatMoney(finance.debt)}` : 'To‘langan'}
                            </strong>
                            <small>{formatMoney(finance.paid)} / {formatMoney(finance.totalFee)} so‘m</small>
                        </div>
                    </div>

                    <section className="sc-card sc-tabs-card">
                        <div className="sc-tabs" role="tablist">
                            {([
                                ['attendance', 'Davomat'],
                                ['practical', `Amaliy darslar · ${stats.practical.total}`],
                                ['exams', `Imtihonlar · ${profile.exams.length}`],
                                ['payments', 'To‘lovlar'],
                                ['documents', `Hujjatlar · ${profile.documents.length}`],
                                ['discipline', 'Intizom'],
                            ] as Array<[Tab, string]>).map(([key, label]) => (
                                <button
                                    key={key}
                                    type="button"
                                    role="tab"
                                    aria-selected={tab === key}
                                    className={`sc-tab${tab === key ? ' is-active' : ''}`}
                                    onClick={() => setTab(key)}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <div className="sc-tab-body">
                            {tab === 'attendance' && <StudentAttendanceHistory studentId={s.id} />}
                            {tab === 'practical' && <PracticalTab studentId={s.id} />}
                            {tab === 'exams' && <ExamsTab exams={profile.exams} />}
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
        </div>
    );
}

function PracticalTab({ studentId }: { studentId: string }) {
    const [rows, setRows] = useState<Booking[] | null>(null);
    const [error, setError] = useState('');
    useEffect(() => {
        api<Booking[]>(`/students/${studentId}/bookings`)
            .then((list) => setRows(Array.isArray(list) ? list : []))
            .catch((e) => setError(e instanceof Error ? e.message : 'Yuklanmadi'));
    }, [studentId]);
    if (error) return <div className="alert alert-error">{error}</div>;
    if (!rows) return <p className="cell-muted">Yuklanmoqda…</p>;
    if (!rows.length) return <p className="sc-empty">Amaliy darslar yo‘q</p>;
    return (
        <div className="table-wrap">
            <table className="table table--premium">
                <thead>
                    <tr><th className="col-no">№</th><th>Sana</th><th>Vaqt</th><th>Instruktor</th><th>Mashina</th><th>Holat</th><th>Baho</th></tr>
                </thead>
                <tbody>
                    {rows.map((b, i) => {
                        const st = BOOKING_STATUS[b.status] ?? { label: b.status, tone: 'badge-gray' };
                        return (
                            <tr key={b.id}>
                                <td className="col-no">{i + 1}</td>
                                <td>{formatDate(b.startAt)}</td>
                                <td style={{ whiteSpace: 'nowrap' }}>{formatTime(b.startAt)}–{formatTime(b.endAt)}</td>
                                <td>{personName(b.instructor)}</td>
                                <td style={{ whiteSpace: 'nowrap' }}>{b.vehicle?.plateNumber ? formatPlate(b.vehicle.plateNumber) : '—'}</td>
                                <td><span className={`badge ${st.tone}`}>{st.label}</span></td>
                                <td>{b.review?.rating ? '★'.repeat(b.review.rating) : <span className="cell-muted">—</span>}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

function ExamsTab({ exams }: { exams: StudentProfile['exams'] }) {
    if (!exams.length) return <p className="sc-empty">Imtihon yozuvlari yo‘q</p>;
    return (
        <div className="table-wrap">
            <table className="table table--premium">
                <thead>
                    <tr><th className="col-no">№</th><th>Sana</th><th>Turi</th><th>Natija</th><th>Ball</th><th>Bayonnoma</th><th>Izoh</th></tr>
                </thead>
                <tbody>
                    {exams.map((e, i) => {
                        const st = EXAM_STATUS[e.status] ?? { label: e.status, tone: 'badge-gray' };
                        return (
                            <tr key={e.id}>
                                <td className="col-no">{i + 1}</td>
                                <td>{formatDate(e.examinedAt)}</td>
                                <td>{EXAM_TYPE_LABELS[e.examType] ?? e.examType}</td>
                                <td><span className={`badge ${st.tone}`}>{st.label}</span></td>
                                <td>{e.score ?? '—'}</td>
                                <td>{e.protocolNo || '—'}</td>
                                <td className="cell-muted">{e.notes || '—'}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

function PaymentsTab({ orgId, studentId, canPay, onAdd }: { orgId: string; studentId: string; canPay: boolean; onAdd: () => void }) {
    const [rows, setRows] = useState<PaymentRow[] | null>(null);
    const [error, setError] = useState('');
    useEffect(() => {
        api<{ payments: PaymentRow[] }>(`/organizations/${orgId}/payments/student/${studentId}`)
            .then((res) => setRows(res.payments ?? []))
            .catch((e) => setError(e instanceof Error ? e.message : 'Yuklanmadi'));
    }, [orgId, studentId]);
    return (
        <>
            {canPay && (
                <div className="sc-tab-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={onAdd}>+ To‘lov / QR</button>
                </div>
            )}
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
                                        <td className="cell-primary">{formatMoney(p.amount)} so‘m</td>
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
