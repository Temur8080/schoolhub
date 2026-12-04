'use client';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { CloseIcon } from '@/components/ui/Modal';

type Tab = 'yil' | 'fanlar' | 'xonalar';
const TABS: Array<{ id: Tab; label: string }> = [
    { id: 'yil', label: 'O‘quv yili' },
    { id: 'fanlar', label: 'Fanlar' },
    { id: 'xonalar', label: 'Xonalar' },
];

interface Term { id: string; number: number; name: string; startDate: string; endDate: string }
interface AcademicYear {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
    terms: Term[];
    _count?: { classes: number };
}
interface Subject { id: string; name: string; shortName?: string | null; color?: string | null; isActive: boolean; _count?: { classes: number } }
type RoomKind = 'CLASSROOM' | 'LAB' | 'GYM' | 'OTHER';
interface Room { id: string; name: string; capacity?: number | null; kind: RoomKind; isActive: boolean; _count?: { classes: number } }

const ROOM_KIND_LABELS: Record<RoomKind, string> = {
    CLASSROOM: 'Sinf xonasi',
    LAB: 'Laboratoriya',
    GYM: 'Sport zal',
    OTHER: 'Boshqa',
};

function d(value?: string | null) {
    if (!value) return '—';
    const [y, m, day] = value.slice(0, 10).split('-');
    return `${day}.${m}.${y}`;
}

/** Joriy sanaga qarab taklif: sentyabrdan boshlanadigan o‘quv yili. */
function suggestYear() {
    const now = new Date();
    const y = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
    return { name: `${y}–${y + 1}`, startDate: `${y}-09-02`, endDate: `${y + 1}-05-25` };
}

export default function AcademicsPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = ['DIRECTOR', 'MODERATOR', 'HEAD_TEACHER', 'SUPER_ADMIN'].includes(user?.role ?? '');
    const searchParams = useSearchParams();
    const initial = searchParams.get('tab');
    const [tab, setTab] = useState<Tab>(initial === 'fanlar' || initial === 'xonalar' ? initial : 'yil');
    const [error, setError] = useState('');

    const [years, setYears] = useState<AcademicYear[]>([]);
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [rooms, setRooms] = useState<Room[]>([]);

    // O‘quv yili formasi
    const [yearForm, setYearForm] = useState<null | { id?: string; name: string; startDate: string; endDate: string; isCurrent: boolean; terms: Array<{ name: string; startDate: string; endDate: string }> }>(null);
    // Fan / xona formasi
    const [subjectForm, setSubjectForm] = useState<null | { id?: string; name: string; shortName: string; color: string }>(null);
    const [roomForm, setRoomForm] = useState<null | { id?: string; name: string; capacity: string; kind: RoomKind }>(null);
    const [saving, setSaving] = useState(false);

    function load() {
        if (!orgId) return;
        api<AcademicYear[]>(`/organizations/${orgId}/academic-years`).then(setYears).catch((e) => setError(e.message));
        api<Subject[]>(`/organizations/${orgId}/subjects?all=1`).then(setSubjects).catch((e) => setError(e.message));
        api<Room[]>(`/organizations/${orgId}/rooms`).then(setRooms).catch((e) => setError(e.message));
    }
    useEffect(() => { load(); }, [orgId]);

    function goTab(next: Tab) {
        setTab(next);
        const params = new URLSearchParams(window.location.search);
        params.set('tab', next);
        window.history.replaceState(null, '', `${window.location.pathname}?${params}`);
    }

    async function run(fn: () => Promise<unknown>, after?: () => void) {
        setSaving(true);
        setError('');
        try {
            await fn();
            after?.();
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }

    // ── O‘quv yili ──
    function newYear() {
        setYearForm({ ...suggestYear(), isCurrent: years.length === 0, terms: [] });
        setError('');
    }
    function editYear(y: AcademicYear) {
        setYearForm({
            id: y.id,
            name: y.name,
            startDate: y.startDate.slice(0, 10),
            endDate: y.endDate.slice(0, 10),
            isCurrent: y.isCurrent,
            terms: y.terms.map((t) => ({ name: t.name, startDate: t.startDate.slice(0, 10), endDate: t.endDate.slice(0, 10) })),
        });
        setError('');
    }
    function saveYear() {
        if (!orgId || !yearForm) return;
        const body = {
            name: yearForm.name.trim(),
            startDate: yearForm.startDate,
            endDate: yearForm.endDate,
            isCurrent: yearForm.isCurrent,
            ...(yearForm.terms.length ? { terms: yearForm.terms } : {}),
        };
        void run(
            () => yearForm.id
                ? api(`/organizations/${orgId}/academic-years/${yearForm.id}`, { method: 'PATCH', body: JSON.stringify(body) })
                : api(`/organizations/${orgId}/academic-years`, { method: 'POST', body: JSON.stringify(body) }),
            () => setYearForm(null),
        );
    }

    // ── Fan ──
    function saveSubject() {
        if (!orgId || !subjectForm) return;
        const body = {
            name: subjectForm.name.trim(),
            shortName: subjectForm.shortName.trim(),
            ...(subjectForm.color ? { color: subjectForm.color } : {}),
        };
        void run(
            () => subjectForm.id
                ? api(`/organizations/${orgId}/subjects/${subjectForm.id}`, { method: 'PATCH', body: JSON.stringify(body) })
                : api(`/organizations/${orgId}/subjects`, { method: 'POST', body: JSON.stringify(body) }),
            () => setSubjectForm(null),
        );
    }

    // ── Xona ──
    function saveRoom() {
        if (!orgId || !roomForm) return;
        const body = {
            name: roomForm.name.trim(),
            kind: roomForm.kind,
            ...(roomForm.capacity ? { capacity: Number(roomForm.capacity) } : {}),
        };
        void run(
            () => roomForm.id
                ? api(`/organizations/${orgId}/rooms/${roomForm.id}`, { method: 'PATCH', body: JSON.stringify(body) })
                : api(`/organizations/${orgId}/rooms`, { method: 'POST', body: JSON.stringify(body) }),
            () => setRoomForm(null),
        );
    }

    const anyModal = !!(yearForm || subjectForm || roomForm);

    return (
        <PageShell>
            <div className="attendance-top attendance-top--compact page-head">
                <div className="attendance-top__head">
                    <div className="page-head__title">
                        <h1 className="attendance-top__title">O‘quv jarayoni</h1>
                        <p className="page-desc">O‘quv yili va choraklar, fanlar, xonalar</p>
                    </div>
                    <div className="attendance-top__filters">
                        <div className="sch-tabs" role="tablist">
                            {TABS.map((t) => (
                                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`sch-tab${tab === t.id ? ' is-active' : ''}`} onClick={() => goTab(t.id)}>
                                    {t.label}
                                </button>
                            ))}
                        </div>
                        {canManage && tab === 'yil' && <button type="button" className="btn btn-primary btn-sm" onClick={newYear}>+ O‘quv yili</button>}
                        {canManage && tab === 'fanlar' && <button type="button" className="btn btn-primary btn-sm" onClick={() => { setSubjectForm({ name: '', shortName: '', color: '' }); setError(''); }}>+ Fan</button>}
                        {canManage && tab === 'xonalar' && <button type="button" className="btn btn-primary btn-sm" onClick={() => { setRoomForm({ name: '', capacity: '', kind: 'CLASSROOM' }); setError(''); }}>+ Xona</button>}
                    </div>
                </div>
            </div>
            <PageBody>
                {error && !anyModal && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

                {tab === 'yil' && (
                    <DataTable footer={`${years.length} ta o‘quv yili`}>
                        <thead><tr><th>O‘quv yili</th><th>Muddat</th><th>Choraklar</th><th>Sinflar</th><th>Holat</th>{canManage && <th className="col-actions">Amallar</th>}</tr></thead>
                        <tbody>
                            {years.map((y) => (
                                <tr key={y.id}>
                                    <td className="cell-primary">{y.name}</td>
                                    <td className="cell-muted cell-date">{d(y.startDate)} — {d(y.endDate)}</td>
                                    <td>
                                        {y.terms.map((t) => (
                                            <div key={t.id} className="cell-muted" style={{ fontSize: 13 }}>{t.name}: {d(t.startDate)} — {d(t.endDate)}</div>
                                        ))}
                                    </td>
                                    <td>{y._count?.classes ?? 0}</td>
                                    <td>
                                        {y.isCurrent ? <span className="badge badge-green">Joriy</span> : canManage ? (
                                            <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => void run(() => api(`/organizations/${orgId}/academic-years/${y.id}`, { method: 'PATCH', body: JSON.stringify({ isCurrent: true }) }))}>
                                                Joriy qilish
                                            </button>
                                        ) : <span className="badge badge-gray">—</span>}
                                    </td>
                                    {canManage && (
                                        <td className="col-actions">
                                            <RowActions onEdit={() => editYear(y)} onDelete={() => run(() => api(`/organizations/${orgId}/academic-years/${y.id}`, { method: 'DELETE' }))} confirmMessage={`«${y.name}» o‘quv yilini o‘chirasizmi?`} />
                                        </td>
                                    )}
                                </tr>
                            ))}
                            {!years.length && <tr><td colSpan={6} className="empty empty--state">O‘quv yili kiritilmagan</td></tr>}
                        </tbody>
                    </DataTable>
                )}

                {tab === 'fanlar' && (
                    <DataTable footer={`${subjects.length} ta fan`}>
                        <thead><tr><th>Fan</th><th>Qisqa nomi</th><th>Sinflar</th><th>Holat</th>{canManage && <th className="col-actions">Amallar</th>}</tr></thead>
                        <tbody>
                            {subjects.map((s) => (
                                <tr key={s.id}>
                                    <td className="cell-primary">
                                        <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, marginRight: 8, background: s.color || '#94a3b8' }} aria-hidden />
                                        {s.name}
                                    </td>
                                    <td className="cell-muted">{s.shortName || '—'}</td>
                                    <td>{s._count?.classes ?? 0}</td>
                                    <td>
                                        {canManage ? (
                                            <button type="button" className={`badge ${s.isActive ? 'badge-green' : 'badge-gray'}`} style={{ border: 0, cursor: 'pointer' }} disabled={saving} title="Holatni almashtirish" onClick={() => void run(() => api(`/organizations/${orgId}/subjects/${s.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !s.isActive }) }))}>
                                                {s.isActive ? 'Faol' : 'Nofaol'}
                                            </button>
                                        ) : <span className={`badge ${s.isActive ? 'badge-green' : 'badge-gray'}`}>{s.isActive ? 'Faol' : 'Nofaol'}</span>}
                                    </td>
                                    {canManage && (
                                        <td className="col-actions">
                                            <RowActions onEdit={() => { setSubjectForm({ id: s.id, name: s.name, shortName: s.shortName ?? '', color: s.color ?? '' }); setError(''); }} onDelete={() => run(() => api(`/organizations/${orgId}/subjects/${s.id}`, { method: 'DELETE' }))} confirmMessage={`«${s.name}» fanini o‘chirasizmi?`} />
                                        </td>
                                    )}
                                </tr>
                            ))}
                            {!subjects.length && <tr><td colSpan={5} className="empty empty--state">Fanlar kiritilmagan</td></tr>}
                        </tbody>
                    </DataTable>
                )}

                {tab === 'xonalar' && (
                    <DataTable footer={`${rooms.length} ta xona`}>
                        <thead><tr><th>Xona</th><th>Turi</th><th>Sig‘imi</th><th>Sinflar</th>{canManage && <th className="col-actions">Amallar</th>}</tr></thead>
                        <tbody>
                            {rooms.map((r) => (
                                <tr key={r.id}>
                                    <td className="cell-primary">{r.name}</td>
                                    <td>{ROOM_KIND_LABELS[r.kind]}</td>
                                    <td>{r.capacity ?? '—'}</td>
                                    <td>{r._count?.classes ?? 0}</td>
                                    {canManage && (
                                        <td className="col-actions">
                                            <RowActions onEdit={() => { setRoomForm({ id: r.id, name: r.name, capacity: r.capacity ? String(r.capacity) : '', kind: r.kind }); setError(''); }} onDelete={() => run(() => api(`/organizations/${orgId}/rooms/${r.id}`, { method: 'DELETE' }))} confirmMessage={`«${r.name}» xonasini o‘chirasizmi? Unga bog‘langan sinflar xonasiz qoladi.`} />
                                        </td>
                                    )}
                                </tr>
                            ))}
                            {!rooms.length && <tr><td colSpan={5} className="empty empty--state">Xonalar kiritilmagan</td></tr>}
                        </tbody>
                    </DataTable>
                )}
            </PageBody>

            {yearForm && (
                <div className="modal-overlay" onClick={() => setYearForm(null)} role="presentation">
                    <div className="modal-panel group-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="year-title">
                        <div className="modal-header">
                            <h2 id="year-title" style={{ margin: 0, fontWeight: 700 }}>{yearForm.id ? 'O‘quv yilini tahrirlash' : 'Yangi o‘quv yili'}</h2>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setYearForm(null)} aria-label="Yopish"><CloseIcon /></button>
                        </div>
                        <div className="group-modal__body">
                            {error && <div className="alert alert-error">{error}</div>}
                            <section className="group-modal__section">
                                <div>
                                    <label className="field-label">Nomi <span className="req">*</span></label>
                                    <input className="input" value={yearForm.name} onChange={(e) => setYearForm((f) => f && ({ ...f, name: e.target.value }))} />
                                </div>
                                <div className="group-modal__row">
                                    <div>
                                        <label className="field-label">Boshlanishi</label>
                                        <input className="input" type="date" value={yearForm.startDate} onChange={(e) => setYearForm((f) => f && ({ ...f, startDate: e.target.value }))} />
                                    </div>
                                    <div>
                                        <label className="field-label">Tugashi</label>
                                        <input className="input" type="date" value={yearForm.endDate} onChange={(e) => setYearForm((f) => f && ({ ...f, endDate: e.target.value }))} />
                                    </div>
                                </div>
                                <label className="group-modal__check">
                                    <input type="checkbox" checked={yearForm.isCurrent} onChange={(e) => setYearForm((f) => f && ({ ...f, isCurrent: e.target.checked }))} />
                                    <span>Joriy o‘quv yili</span>
                                </label>
                            </section>
                            <section className="group-modal__section">
                                <h3 className="group-modal__section-title">Choraklar</h3>
                                {yearForm.terms.length === 0 ? (
                                    <p className="group-modal__hint">
                                        {yearForm.id ? 'Choraklar o‘zgarmaydi.' : 'Yil avtomatik 4 ta teng chorakka bo‘linadi.'}{' '}
                                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setYearForm((f) => f && ({ ...f, terms: [1, 2, 3, 4].map((n) => ({ name: `${n}-chorak`, startDate: '', endDate: '' })) }))}>
                                            Sanalarni qo‘lda kiritish
                                        </button>
                                    </p>
                                ) : yearForm.terms.map((t, i) => (
                                    <div key={i} className="group-modal__row">
                                        <div>
                                            <label className="field-label">{t.name} boshlanishi</label>
                                            <input className="input" type="date" value={t.startDate} onChange={(e) => setYearForm((f) => f && ({ ...f, terms: f.terms.map((x, j) => j === i ? { ...x, startDate: e.target.value } : x) }))} />
                                        </div>
                                        <div>
                                            <label className="field-label">{t.name} tugashi</label>
                                            <input className="input" type="date" value={t.endDate} onChange={(e) => setYearForm((f) => f && ({ ...f, terms: f.terms.map((x, j) => j === i ? { ...x, endDate: e.target.value } : x) }))} />
                                        </div>
                                    </div>
                                ))}
                            </section>
                        </div>
                        <div className="group-modal__footer">
                            <button type="button" className="btn btn-primary" onClick={saveYear} disabled={saving || !yearForm.name.trim() || !yearForm.startDate || !yearForm.endDate || yearForm.terms.some((t) => !t.startDate || !t.endDate)}>
                                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {subjectForm && (
                <div className="modal-overlay" onClick={() => setSubjectForm(null)} role="presentation">
                    <div className="modal-panel group-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="subject-title">
                        <div className="modal-header">
                            <h2 id="subject-title" style={{ margin: 0, fontWeight: 700 }}>{subjectForm.id ? 'Fanni tahrirlash' : 'Yangi fan'}</h2>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSubjectForm(null)} aria-label="Yopish"><CloseIcon /></button>
                        </div>
                        <div className="group-modal__body">
                            {error && <div className="alert alert-error">{error}</div>}
                            <section className="group-modal__section">
                                <div>
                                    <label className="field-label">Nomi <span className="req">*</span></label>
                                    <input className="input" maxLength={80} value={subjectForm.name} onChange={(e) => setSubjectForm((f) => f && ({ ...f, name: e.target.value }))} placeholder="Matematika" />
                                </div>
                                <div className="group-modal__row">
                                    <div>
                                        <label className="field-label">Qisqa nomi</label>
                                        <input className="input" maxLength={12} value={subjectForm.shortName} onChange={(e) => setSubjectForm((f) => f && ({ ...f, shortName: e.target.value }))} placeholder="Mat" />
                                    </div>
                                    <div>
                                        <label className="field-label">Rangi (jadvalda)</label>
                                        <input className="input" type="color" value={subjectForm.color || '#2563eb'} onChange={(e) => setSubjectForm((f) => f && ({ ...f, color: e.target.value }))} />
                                    </div>
                                </div>
                            </section>
                        </div>
                        <div className="group-modal__footer">
                            <button type="button" className="btn btn-primary" onClick={saveSubject} disabled={saving || !subjectForm.name.trim()}>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</button>
                        </div>
                    </div>
                </div>
            )}

            {roomForm && (
                <div className="modal-overlay" onClick={() => setRoomForm(null)} role="presentation">
                    <div className="modal-panel group-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="room-title">
                        <div className="modal-header">
                            <h2 id="room-title" style={{ margin: 0, fontWeight: 700 }}>{roomForm.id ? 'Xonani tahrirlash' : 'Yangi xona'}</h2>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRoomForm(null)} aria-label="Yopish"><CloseIcon /></button>
                        </div>
                        <div className="group-modal__body">
                            {error && <div className="alert alert-error">{error}</div>}
                            <section className="group-modal__section">
                                <div>
                                    <label className="field-label">Nomi <span className="req">*</span></label>
                                    <input className="input" maxLength={60} value={roomForm.name} onChange={(e) => setRoomForm((f) => f && ({ ...f, name: e.target.value }))} placeholder="204-xona" />
                                </div>
                                <div className="group-modal__row">
                                    <div>
                                        <label className="field-label">Turi</label>
                                        <select className="select" value={roomForm.kind} onChange={(e) => setRoomForm((f) => f && ({ ...f, kind: e.target.value as RoomKind }))}>
                                            {(Object.keys(ROOM_KIND_LABELS) as RoomKind[]).map((k) => <option key={k} value={k}>{ROOM_KIND_LABELS[k]}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="field-label">Sig‘imi</label>
                                        <input className="input" type="number" min={1} max={500} value={roomForm.capacity} onChange={(e) => setRoomForm((f) => f && ({ ...f, capacity: e.target.value }))} />
                                    </div>
                                </div>
                            </section>
                        </div>
                        <div className="group-modal__footer">
                            <button type="button" className="btn btn-primary" onClick={saveRoom} disabled={saving || !roomForm.name.trim()}>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</button>
                        </div>
                    </div>
                </div>
            )}
        </PageShell>
    );
}
