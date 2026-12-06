'use client';
import React, { useEffect, useState } from 'react';
import './academics.css';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';

type Tab = 'yil' | 'fanlar';
const TABS: Array<{ id: Tab; label: string }> = [
    { id: 'yil', label: 'O‘quv yili' },
    { id: 'fanlar', label: 'Fanlar' },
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
function d(value?: string | null) {
    if (!value) return '—';
    const [y, m, day] = value.slice(0, 10).split('-');
    return `${day}.${m}.${y}`;
}

/** Bugungi kun muddatning necha foizida (0 dan kichik — boshlanmagan, 100 dan katta — tugagan). */
function progressOf(start?: string | null, end?: string | null): number | null {
    if (!start || !end) return null;
    const a = Date.parse(start.slice(0, 10));
    const b = Date.parse(end.slice(0, 10)) + 86_400_000;
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
    return ((Date.now() - a) / (b - a)) * 100;
}
function weeksBetween(start: string, end: string) {
    return Math.max(0, Math.round((Date.parse(end.slice(0, 10)) - Date.parse(start.slice(0, 10))) / (7 * 86_400_000)));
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
    const router = useRouter();
    const initial = searchParams.get('tab');
    const [tab, setTab] = useState<Tab>(initial === 'fanlar' ? initial : 'yil');
    // Xonalar alohida sahifaga ko‘chdi — eski havolalar o‘sha yerga olib borsin.
    useEffect(() => {
        if (initial === 'xonalar') router.replace('/rooms');
    }, [initial, router]);
    const [error, setError] = useState('');

    const [years, setYears] = useState<AcademicYear[]>([]);
    const [subjects, setSubjects] = useState<Subject[]>([]);

    // O‘quv yili formasi
    const [yearForm, setYearForm] = useState<null | { id?: string; name: string; startDate: string; endDate: string; isCurrent: boolean; terms: Array<{ name: string; startDate: string; endDate: string }> }>(null);
    // Fan formasi
    const [subjectForm, setSubjectForm] = useState<null | { id?: string; name: string; shortName: string; color: string }>(null);
    const [saving, setSaving] = useState(false);
    const [subjectQuery, setSubjectQuery] = useState('');
    const [subjectFilter, setSubjectFilter] = useState<'all' | 'active' | 'inactive'>('all');

    function load() {
        if (!orgId) return;
        api<AcademicYear[]>(`/organizations/${orgId}/academic-years`).then(setYears).catch((e) => setError(e.message));
        api<Subject[]>(`/organizations/${orgId}/subjects?all=1`).then(setSubjects).catch((e) => setError(e.message));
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

    const anyModal = !!(yearForm || subjectForm);
    const sortedYears = [...years].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || b.startDate.localeCompare(a.startDate));
    const q = subjectQuery.trim().toLowerCase();
    const visibleSubjects = subjects
        .filter((x) => subjectFilter === 'all' || (subjectFilter === 'active' ? x.isActive : !x.isActive))
        .filter((x) => !q || x.name.toLowerCase().includes(q) || (x.shortName ?? '').toLowerCase().includes(q))
        .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name));

    return (
        <PageShell>
            <div className="attendance-top attendance-top--compact page-head">
                <div className="attendance-top__head">
                    <div className="page-head__title">
                        <h1 className="attendance-top__title">O‘quv jarayoni</h1>
                        <p className="page-desc">{tab === 'yil' ? `${years.length} ta o‘quv yili${years.find((y) => y.isCurrent) ? ` · joriy: ${years.find((y) => y.isCurrent)!.name}` : ''}` : `${subjects.length} ta fan · ${subjects.filter((x) => x.isActive).length} faol`}</p>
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
                    </div>
                </div>
            </div>
            <PageBody>
                {error && !anyModal && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

                {tab === 'yil' && (
                    <div className="acad-years">
                        {sortedYears.map((y) => {
                            const prog = progressOf(y.startDate, y.endDate);
                            const state = prog === null ? 'unknown' : prog <= 0 ? 'upcoming' : prog >= 100 ? 'finished' : 'running';
                            const currentTerm = y.terms.find((t) => { const p = progressOf(t.startDate, t.endDate); return p !== null && p > 0 && p < 100; });
                            return (
                                <article key={y.id} className={`acad-year${y.isCurrent ? ' is-current' : ''}`}>
                                    <header className="acad-year__head">
                                        <div>
                                            <div className="acad-year__title">
                                                <h3>{y.name}</h3>
                                                {y.isCurrent && <span className="acad-chip acad-chip--primary">Joriy</span>}
                                                {state === 'upcoming' && <span className="acad-chip">Boshlanmagan</span>}
                                                {state === 'finished' && <span className="acad-chip">Yakunlangan</span>}
                                            </div>
                                            <p className="acad-year__dates">{d(y.startDate)} — {d(y.endDate)}</p>
                                        </div>
                                        <div className="acad-year__actions">
                                            {!y.isCurrent && canManage && (
                                                <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => void run(() => api(`/organizations/${orgId}/academic-years/${y.id}`, { method: 'PATCH', body: JSON.stringify({ isCurrent: true }) }))}>
                                                    Joriy qilish
                                                </button>
                                            )}
                                            {canManage && (
                                                <RowActions onEdit={() => editYear(y)} onDelete={() => run(() => api(`/organizations/${orgId}/academic-years/${y.id}`, { method: 'DELETE' }))} confirmMessage={`«${y.name}» o‘quv yilini o‘chirasizmi?`} />
                                            )}
                                        </div>
                                    </header>

                                    <div className="acad-year__stats">
                                        <div><span>Sinflar</span><strong>{y._count?.classes ?? 0}</strong></div>
                                        <div><span>Choraklar</span><strong>{y.terms.length}</strong></div>
                                        <div><span>Davomiyligi</span><strong>{weeksBetween(y.startDate, y.endDate)} hafta</strong></div>
                                        <div><span>{state === 'running' ? 'Joriy chorak' : 'Holat'}</span><strong>{state === 'running' ? (currentTerm?.name ?? 'Ta’til') : state === 'upcoming' ? 'Kutilmoqda' : state === 'finished' ? 'Tugagan' : '—'}</strong></div>
                                    </div>

                                    {y.terms.length > 0 && (
                                        <div className="acad-terms">
                                            {y.terms.map((t) => {
                                                const p = progressOf(t.startDate, t.endDate) ?? 0;
                                                const tState = p >= 100 ? 'is-done' : p > 0 ? 'is-now' : '';
                                                return (
                                                    <div key={t.id} className={`acad-term ${tState}`}>
                                                        <div className="acad-term__bar"><span style={{ width: `${Math.max(0, Math.min(100, p))}%` }} /></div>
                                                        <div className="acad-term__name">{t.name}</div>
                                                        <div className="acad-term__dates">{d(t.startDate)} — {d(t.endDate)}</div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                    {state === 'running' && prog !== null && (
                                        <p className="acad-year__progress">O‘quv yilining <strong>{Math.round(prog)}%</strong> o‘tdi</p>
                                    )}
                                </article>
                            );
                        })}
                        {!years.length && (
                            <div className="acad-empty">
                                <strong>O‘quv yili kiritilmagan</strong>
                                <p>Sinflar, jadval va jurnal o‘quv yiliga bog‘lanadi — avval o‘quv yilini qo‘shing.</p>
                                {canManage && <button type="button" className="btn btn-primary btn-sm" onClick={newYear}>+ O‘quv yili</button>}
                            </div>
                        )}
                    </div>
                )}

                {tab === 'fanlar' && (
                    <>
                        <div className="acad-toolbar">
                            <input className="input acad-search" type="search" placeholder="Fan qidirish..." value={subjectQuery} onChange={(e) => setSubjectQuery(e.target.value)} aria-label="Fan qidirish" />
                            <div className="sch-tabs" role="tablist" aria-label="Holat">
                                {([['all', `Barchasi ${subjects.length}`], ['active', `Faol ${subjects.filter((x) => x.isActive).length}`], ['inactive', `Nofaol ${subjects.filter((x) => !x.isActive).length}`]] as const).map(([key, label]) => (
                                    <button key={key} type="button" role="tab" aria-selected={subjectFilter === key} className={`sch-tab${subjectFilter === key ? ' is-active' : ''}`} onClick={() => setSubjectFilter(key)}>{label}</button>
                                ))}
                            </div>
                        </div>
                        <div className="acad-subjects">
                            {visibleSubjects.map((s) => {
                                const color = s.color || '#94a3b8';
                                return (
                                    <article key={s.id} className={`acad-subject${s.isActive ? '' : ' is-inactive'}`} style={{ '--subject': color } as React.CSSProperties}>
                                        <span className="acad-subject__avatar" aria-hidden>{(s.shortName || s.name).slice(0, 3)}</span>
                                        <div className="acad-subject__body">
                                            <div className="acad-subject__name">{s.name}</div>
                                            <div className="acad-subject__meta">
                                                {(s._count?.classes ?? 0) > 0 ? `${s._count?.classes} ta sinfda` : 'Sinfga biriktirilmagan'}
                                                {s.shortName ? ` · ${s.shortName}` : ''}
                                            </div>
                                        </div>
                                        <div className="acad-subject__side">
                                            {canManage ? (
                                                <button
                                                    type="button"
                                                    role="switch"
                                                    aria-checked={s.isActive}
                                                    className={`acad-switch${s.isActive ? ' is-on' : ''}`}
                                                    disabled={saving}
                                                    title={s.isActive ? 'Faol — o‘chirish uchun bosing' : 'Nofaol — yoqish uchun bosing'}
                                                    aria-label={`${s.name}: ${s.isActive ? 'faol' : 'nofaol'}`}
                                                    onClick={() => void run(() => api(`/organizations/${orgId}/subjects/${s.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !s.isActive }) }))}
                                                >
                                                    <span />
                                                </button>
                                            ) : <span className={`badge ${s.isActive ? 'badge-green' : 'badge-gray'}`}>{s.isActive ? 'Faol' : 'Nofaol'}</span>}
                                            {canManage && (
                                                <RowActions onEdit={() => { setSubjectForm({ id: s.id, name: s.name, shortName: s.shortName ?? '', color: s.color ?? '' }); setError(''); }} onDelete={() => run(() => api(`/organizations/${orgId}/subjects/${s.id}`, { method: 'DELETE' }))} confirmMessage={`«${s.name}» fanini o‘chirasizmi?`} />
                                            )}
                                        </div>
                                    </article>
                                );
                            })}
                            {canManage && subjectFilter !== 'inactive' && !subjectQuery && (
                                <button type="button" className="acad-subject acad-subject--add" onClick={() => { setSubjectForm({ name: '', shortName: '', color: '' }); setError(''); }}>
                                    + Fan qo‘shish
                                </button>
                            )}
                        </div>
                        {!visibleSubjects.length && (
                            <div className="acad-empty">
                                <strong>{subjects.length ? 'Hech narsa topilmadi' : 'Fanlar kiritilmagan'}</strong>
                                <p>{subjects.length ? 'Qidiruv yoki filterni o‘zgartiring.' : 'Jadval tuzish uchun avval maktabda o‘qitiladigan fanlarni qo‘shing.'}</p>
                            </div>
                        )}
                    </>
                )}

            </PageBody>

            {yearForm && (
                <Modal
                    title={yearForm.id ? 'O‘quv yilini tahrirlash' : 'Yangi o‘quv yili'}
                    subtitle="Nomi, muddati va choraklar"
                    onClose={() => setYearForm(null)}
                    closeDisabled={saving}
                    size="md"
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={() => setYearForm(null)} disabled={saving}>Bekor</button>
                            <button type="button" className="btn btn-primary" onClick={saveYear} disabled={saving || !yearForm.name.trim() || !yearForm.startDate || !yearForm.endDate || yearForm.terms.some((t) => !t.startDate || !t.endDate)}>
                                {saving ? 'Saqlanmoqda...' : yearForm.id ? 'Saqlash' : 'Yaratish'}
                            </button>
                        </>
                    )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    <FormSection title="Asosiy">
                        <div>
                            <label className="field-label">Nomi <span className="req">*</span></label>
                            <input className="input" value={yearForm.name} onChange={(e) => setYearForm((f) => f && ({ ...f, name: e.target.value }))} placeholder="2026–2027" />
                        </div>
                        <FormRow>
                            <div>
                                <label className="field-label">Boshlanishi <span className="req">*</span></label>
                                <input className="input" type="date" value={yearForm.startDate} onChange={(e) => setYearForm((f) => f && ({ ...f, startDate: e.target.value }))} />
                            </div>
                            <div>
                                <label className="field-label">Tugashi <span className="req">*</span></label>
                                <input className="input" type="date" value={yearForm.endDate} onChange={(e) => setYearForm((f) => f && ({ ...f, endDate: e.target.value }))} />
                            </div>
                        </FormRow>
                        <label className="form-modal__check">
                            <input type="checkbox" checked={yearForm.isCurrent} onChange={(e) => setYearForm((f) => f && ({ ...f, isCurrent: e.target.checked }))} />
                            <span>Joriy o‘quv yili</span>
                        </label>
                    </FormSection>
                    <FormSection
                        title="Choraklar"
                        hint={yearForm.terms.length === 0 ? (yearForm.id ? 'Choraklar o‘zgarmaydi.' : 'Yil avtomatik 4 ta teng chorakka bo‘linadi.') : undefined}
                    >
                        {yearForm.terms.length === 0 ? (
                            <div>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setYearForm((f) => f && ({ ...f, terms: [1, 2, 3, 4].map((n) => ({ name: `${n}-chorak`, startDate: '', endDate: '' })) }))}>
                                    Sanalarni qo‘lda kiritish
                                </button>
                            </div>
                        ) : yearForm.terms.map((t, i) => (
                            <FormRow key={i}>
                                <div>
                                    <label className="field-label">{t.name} boshlanishi</label>
                                    <input className="input" type="date" value={t.startDate} onChange={(e) => setYearForm((f) => f && ({ ...f, terms: f.terms.map((x, j) => j === i ? { ...x, startDate: e.target.value } : x) }))} />
                                </div>
                                <div>
                                    <label className="field-label">{t.name} tugashi</label>
                                    <input className="input" type="date" value={t.endDate} onChange={(e) => setYearForm((f) => f && ({ ...f, terms: f.terms.map((x, j) => j === i ? { ...x, endDate: e.target.value } : x) }))} />
                                </div>
                            </FormRow>
                        ))}
                    </FormSection>
                </Modal>
            )}

            {subjectForm && (
                <Modal
                    title={subjectForm.id ? 'Fanni tahrirlash' : 'Yangi fan'}
                    subtitle="Jadval va jurnalda ko‘rinadigan nom va rang"
                    onClose={() => setSubjectForm(null)}
                    closeDisabled={saving}
                    size="sm"
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={() => setSubjectForm(null)} disabled={saving}>Bekor</button>
                            <button type="button" className="btn btn-primary" onClick={saveSubject} disabled={saving || !subjectForm.name.trim()}>
                                {saving ? 'Saqlanmoqda...' : subjectForm.id ? 'Saqlash' : 'Qo‘shish'}
                            </button>
                        </>
                    )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    <FormSection>
                        <div>
                            <label className="field-label">Nomi <span className="req">*</span></label>
                            <input className="input" maxLength={80} value={subjectForm.name} onChange={(e) => setSubjectForm((f) => f && ({ ...f, name: e.target.value }))} placeholder="Matematika" />
                        </div>
                        <FormRow>
                            <div>
                                <label className="field-label">Qisqa nomi</label>
                                <input className="input" maxLength={12} value={subjectForm.shortName} onChange={(e) => setSubjectForm((f) => f && ({ ...f, shortName: e.target.value }))} placeholder="Mat" />
                            </div>
                            <div>
                                <label className="field-label">Rangi (jadvalda)</label>
                                <input className="input input-color" type="color" value={subjectForm.color || '#2563eb'} onChange={(e) => setSubjectForm((f) => f && ({ ...f, color: e.target.value }))} />
                            </div>
                        </FormRow>
                    </FormSection>
                </Modal>
            )}

        </PageShell>
    );
}
