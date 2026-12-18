'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { PageBody, PageShell } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { formatPersonName } from '@/lib/format-text';
import { downloadCsv, formatMonthUz, localMonthValue, localToday, monthRange } from '@/lib/csv';
import { ToolbarDownloadButton } from '@/components/ui/ToolbarIcons';
import { GuestBadge } from '@/components/MixedClasses';

type Status = 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';
type SlotState = 'upcoming' | 'open' | 'locked';
interface PersonRef { id: string; firstName: string; lastName: string }
interface SubjectRef { id: string; name: string; shortName?: string | null; color?: string | null }
interface Counts { present: number; late: number; absent: number; excused: number }
interface DayItem {
    groupId: string;
    group: { id: string; name: string };
    periodNumber: number;
    startTime: string | null;
    endTime: string | null;
    subject: SubjectRef;
    teacher: PersonRef | null;
    room: { id: string; name: string } | null;
    lessonId: string | null;
    topic: string | null;
    studentCount: number;
    marked: boolean;
    counts: Counts;
    canMark: boolean;
    state: SlotState;
}
interface DayResponse { date: string; today: string; dayName: string; editDays: number; items: DayItem[] }
type GradeKind = 'DAILY' | 'CONTROL';
interface SheetStudent { id: string; firstName: string; lastName: string; guestFrom?: { id: string; name: string } | null; status: Status | null; notes: string | null; grade: number | null; gradeKind: GradeKind | null }
interface SheetResponse {
    date: string;
    dayName: string;
    periodNumber: number;
    startTime: string | null;
    endTime: string | null;
    group: { id: string; name: string };
    subject: SubjectRef;
    teacher: PersonRef | null;
    topic: string | null;
    marked: boolean;
    canMark: boolean;
    state: SlotState;
    editDays: number;
    students: SheetStudent[];
}
interface ReportResponse {
    group: { id: string; name: string };
    from: string;
    to: string;
    lessons: Array<{ id: string; date: string; periodNumber: number; topic: string | null; subject: SubjectRef; group?: { id: string; name: string }; foreign?: boolean }>;
    students: Array<{ id: string; firstName: string; lastName: string; guestFrom?: { id: string; name: string } | null; marks: Record<string, Status>; notes: Record<string, string>; grades: Record<string, { value: number; kind: GradeKind }>; totals: Counts; rate: number | null; gradeAvg: number | null }>;
    totals: Counts & { rate: number | null };
}
interface SchoolClass { id: string; name: string; isActive?: boolean }
interface ClassSubjectOpt extends SubjectRef { canEdit: boolean; teacher?: PersonRef | null }
interface PeriodCell { avg: number | null; count: number; control: number; final: number | null }
interface FinalSheet {
    group: { id: string; name: string };
    subject: SubjectRef;
    year: { id: string; name: string };
    terms: Array<{ number: number; name: string; startDate: string; endDate: string }>;
    canEdit: boolean;
    students: Array<{
        id: string; firstName: string; lastName: string; periods: Record<string, PeriodCell>;
        /** Boshqa sinfdan shu fanga keladigan o‘quvchi */
        guestFrom?: { id: string; name: string } | null;
        /** Shu fanni boshqa sinf bilan o‘qiydi — faqat ko‘rish (bahoni o‘sha sinf o‘qituvchisi qo‘yadi) */
        placedIn?: { id: string; name: string } | null;
    }>;
}

const STATUS: Record<Status, { label: string; short: string; color: string; bg: string }> = {
    PRESENT: { label: 'Keldi', short: '✓', color: '#166534', bg: '#dcfce7' },
    LATE: { label: 'Kechikdi', short: 'K', color: '#b45309', bg: '#fef3c7' },
    ABSENT: { label: 'Kelmadi', short: 'Y', color: '#b91c1c', bg: '#fee2e2' },
    EXCUSED: { label: 'Sababli', short: 'S', color: '#1d4ed8', bg: '#dbeafe' },
};
const STATUS_ORDER: Status[] = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'];
const GRADES = [5, 4, 3, 2];
const GRADE_COLOR: Record<number, string> = { 5: '#166534', 4: '#1d4ed8', 3: '#b45309', 2: '#b91c1c' };

function GradeChip({ value, kind }: { value: number; kind?: GradeKind | null }) {
    return (
        <span title={kind === 'CONTROL' ? 'Nazorat ishi' : 'Kundalik baho'} style={{ display: 'inline-block', minWidth: 22, padding: '1px 6px', borderRadius: 6, fontWeight: 800, color: GRADE_COLOR[value], border: kind === 'CONTROL' ? `1.5px solid ${GRADE_COLOR[value]}` : '1.5px solid transparent', textAlign: 'center' }}>
            {value}
        </span>
    );
}

function personName(p?: PersonRef | null) {
    return p ? formatPersonName(`${p.firstName} ${p.lastName}`.trim()) : '';
}

function shortDate(key: string) {
    const [, m, d] = key.split('-');
    return `${d}.${m}`;
}

function shiftDay(key: string, days: number) {
    const d = new Date(`${key}T00:00:00`);
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function StatusPill({ status }: { status: Status }) {
    const s = STATUS[status];
    return <span className="badge" style={{ background: s.bg, color: s.color }}>{s.label}</span>;
}

export default function AttendancePage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const role = user?.role ?? '';
    const isTeacher = role === 'TEACHER';

    const [view, setView] = useState<'day' | 'journal' | 'finals'>('day');
    const [classes, setClasses] = useState<SchoolClass[]>([]);
    const [error, setError] = useState('');

    // Kun
    const [date, setDate] = useState(localToday);
    const [groupId, setGroupId] = useState('');
    const [day, setDay] = useState<DayResponse | null>(null);
    const [loading, setLoading] = useState(false);

    // Varaq
    const [sheet, setSheet] = useState<SheetResponse | null>(null);
    const [draft, setDraft] = useState<Record<string, { status: Status; notes: string; grade: number | null }>>({});
    const [controlWork, setControlWork] = useState(false);
    const [topic, setTopic] = useState('');
    const [saving, setSaving] = useState(false);
    const [sheetError, setSheetError] = useState('');

    // Jurnal
    const [month, setMonth] = useState(localMonthValue);
    const [journalGroup, setJournalGroup] = useState('');
    const [report, setReport] = useState<ReportResponse | null>(null);
    const [subjects, setSubjects] = useState<ClassSubjectOpt[]>([]);
    const [journalSubject, setJournalSubject] = useState('');

    // Choraklar
    const [finalSubject, setFinalSubject] = useState('');
    const [finals, setFinals] = useState<FinalSheet | null>(null);
    const [finalDraft, setFinalDraft] = useState<Record<string, Record<string, number | null>>>({});
    const [finalSaving, setFinalSaving] = useState(false);
    const [finalMsg, setFinalMsg] = useState('');

    useEffect(() => {
        if (!orgId) return;
        api<SchoolClass[]>(`/organizations/${orgId}/groups?status=confirmed`)
            .then((list) => {
                const active = list.filter((c) => c.isActive !== false);
                setClasses(active);
                setJournalGroup((cur) => cur || active[0]?.id || '');
            })
            .catch(() => setClasses([]));
    }, [orgId]);

    function loadDay() {
        if (!orgId) return;
        setLoading(true);
        setError('');
        const qs = new URLSearchParams({ date });
        if (groupId) qs.set('groupId', groupId);
        api<DayResponse>(`/organizations/${orgId}/attendance/day?${qs}`)
            .then(setDay)
            .catch((e) => setError(e instanceof Error ? e.message : 'Yuklanmadi'))
            .finally(() => setLoading(false));
    }
    useEffect(() => { if (view === 'day') loadDay(); }, [orgId, date, groupId, view]);

    useEffect(() => {
        if (view !== 'journal' || !orgId || !journalGroup) return;
        setError('');
        const r = monthRange(month);
        const subj = journalSubject ? `&subjectId=${encodeURIComponent(journalSubject)}` : '';
        api<ReportResponse>(`/organizations/${orgId}/attendance/report?groupId=${encodeURIComponent(journalGroup)}&from=${r.from}&to=${r.to}${subj}`)
            .then(setReport)
            .catch((e) => { setReport(null); setError(e instanceof Error ? e.message : 'Yuklanmadi'); });
    }, [orgId, view, journalGroup, month, journalSubject]);

    // Sinf fanlari (jurnal filtri va choraklar uchun)
    useEffect(() => {
        if (view === 'day' || !orgId || !journalGroup) return;
        api<ClassSubjectOpt[]>(`/organizations/${orgId}/grades/subjects?groupId=${encodeURIComponent(journalGroup)}`)
            .then((list) => {
                setSubjects(list);
                setJournalSubject((cur) => (cur && list.some((x) => x.id === cur) ? cur : ''));
                setFinalSubject((cur) => (cur && list.some((x) => x.id === cur) ? cur : list.find((x) => x.canEdit)?.id ?? list[0]?.id ?? ''));
            })
            .catch(() => setSubjects([]));
    }, [orgId, view, journalGroup]);

    function loadFinals() {
        if (!orgId || !journalGroup || !finalSubject) { setFinals(null); return; }
        setError('');
        setFinalMsg('');
        api<FinalSheet>(`/organizations/${orgId}/grades/final?groupId=${encodeURIComponent(journalGroup)}&subjectId=${encodeURIComponent(finalSubject)}`)
            .then((res) => {
                setFinals(res);
                setFinalDraft(Object.fromEntries(res.students.map((st) => [st.id, Object.fromEntries(Object.entries(st.periods).map(([k, v]) => [k, v.final]))])));
            })
            .catch((e) => { setFinals(null); setError(e instanceof Error ? e.message : 'Yuklanmadi'); });
    }
    useEffect(() => { if (view === 'finals') loadFinals(); }, [orgId, view, journalGroup, finalSubject]);

    async function saveFinals() {
        if (!orgId || !finals) return;
        setFinalSaving(true);
        setError('');
        setFinalMsg('');
        try {
            const periods = [...finals.terms.map((t) => t.number), 0];
            let changed = 0;
            for (const period of periods) {
                const records = finals.students
                    .filter((st) => !st.placedIn)
                    .filter((st) => (finalDraft[st.id]?.[period] ?? null) !== (st.periods[period]?.final ?? null))
                    .map((st) => ({ studentId: st.id, value: finalDraft[st.id]?.[period] ?? null }));
                if (!records.length) continue;
                changed += records.length;
                await api(`/organizations/${orgId}/grades/final`, {
                    method: 'PUT',
                    body: JSON.stringify({ groupId: finals.group.id, subjectId: finals.subject.id, period, records }),
                });
            }
            setFinalMsg(changed ? `${changed} ta baho saqlandi` : 'O‘zgarish yo‘q');
            loadFinals();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlanmadi');
        }
        finally {
            setFinalSaving(false);
        }
    }

    async function openSheet(item: { groupId: string; periodNumber: number }, onDate = date) {
        if (!orgId) return;
        setSheetError('');
        try {
            const res = await api<SheetResponse>(`/organizations/${orgId}/attendance/sheet?groupId=${encodeURIComponent(item.groupId)}&date=${onDate}&periodNumber=${item.periodNumber}`);
            setSheet(res);
            setTopic(res.topic ?? '');
            setDraft(Object.fromEntries(res.students.map((s) => [s.id, { status: s.status ?? 'PRESENT', notes: s.notes ?? '', grade: s.grade }])));
            setControlWork(res.students.some((s) => s.gradeKind === 'CONTROL'));
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklanmadi');
        }
    }

    const editable = !!sheet && sheet.canMark && sheet.state === 'open';

    function setAll(status: Status) {
        setDraft((d) => Object.fromEntries(Object.entries(d).map(([id, v]) => [id, { ...v, status }])));
    }

    async function saveSheet() {
        if (!orgId || !sheet) return;
        setSaving(true);
        setSheetError('');
        try {
            await api(`/organizations/${orgId}/attendance/sheet`, {
                method: 'PUT',
                body: JSON.stringify({
                    groupId: sheet.group.id,
                    date: sheet.date,
                    periodNumber: sheet.periodNumber,
                    topic,
                    records: sheet.students.map((s) => {
                        const d = draft[s.id];
                        const status = d?.status ?? 'PRESENT';
                        const canGrade = status === 'PRESENT' || status === 'LATE';
                        return {
                            studentId: s.id,
                            status,
                            notes: d?.notes?.trim() || undefined,
                            grade: canGrade ? d?.grade ?? null : null,
                            ...(canGrade && d?.grade ? { gradeKind: controlWork ? 'CONTROL' : 'DAILY' } : {}),
                        };
                    }),
                }),
            });
            setSheet(null);
            loadDay();
        }
        catch (e) {
            setSheetError(e instanceof Error ? e.message : 'Saqlanmadi');
        }
        finally {
            setSaving(false);
        }
    }

    const draftCounts = useMemo(() => {
        const c: Record<Status, number> = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 };
        for (const v of Object.values(draft)) c[v.status] += 1;
        return { ...c, graded: Object.values(draft).filter((v) => v.grade && (v.status === 'PRESENT' || v.status === 'LATE')).length };
    }, [draft]);

    const dayStats = useMemo(() => {
        const items = day?.items ?? [];
        const marked = items.filter((i) => i.marked).length;
        const absent = items.reduce((n, i) => n + i.counts.absent, 0);
        return { total: items.length, marked, absent };
    }, [day]);

    const months = useMemo(() => {
        const out: string[] = [];
        const d = new Date();
        for (let i = 0; i < 12; i += 1) {
            out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
            d.setMonth(d.getMonth() - 1);
        }
        return out;
    }, []);

    function exportJournal() {
        if (!report) return;
        const headers = ['№', 'O‘quvchi', ...report.lessons.map((l) => `${shortDate(l.date)} ${l.periodNumber}-dars ${l.subject.shortName || l.subject.name}${l.foreign && l.group ? ` (${l.group.name})` : ''}`), 'O‘rtacha baho', 'Kelmadi', 'Kechikdi', 'Sababli', 'Qatnashish %'];
        const rows = report.students.map((s, i) => [
            i + 1,
            `${s.lastName} ${s.firstName}${s.guestFrom ? ` (${s.guestFrom.name})` : ''}`,
            ...report.lessons.map((l) => (s.grades[l.id] ? String(s.grades[l.id].value) : s.marks[l.id] ? STATUS[s.marks[l.id]].short : '')),
            s.gradeAvg ?? '',
            s.totals.absent,
            s.totals.late,
            s.totals.excused,
            s.rate ?? '',
        ]);
        downloadCsv(`davomat-${report.group.name}-${month}.csv`, headers, rows);
    }

    return (
        <PageShell>
            <div className="attendance-top attendance-top--compact page-head">
                <div className="attendance-top__head">
                    <div className="page-head__title">
                        <h1 className="attendance-top__title">Elektron jurnal</h1>
                        <p className="page-desc">
                            {view === 'day'
                                ? `${day?.dayName ?? ''} · ${dayStats.total} ta dars · ${dayStats.marked} tasi belgilangan${dayStats.absent ? ` · ${dayStats.absent} ta kelmagan` : ''}`
                                : view === 'journal'
                                    ? ''
                                    : finals?.year.name ?? ''}
                        </p>
                    </div>
                    <div className="attendance-top__filters students-filters">
                        <div className="sch-tabs" role="tablist" aria-label="Ko‘rinish">
                            <button type="button" role="tab" aria-selected={view === 'day'} className={`sch-tab${view === 'day' ? ' is-active' : ''}`} onClick={() => setView('day')}>Kun</button>
                            <button type="button" role="tab" aria-selected={view === 'journal'} className={`sch-tab${view === 'journal' ? ' is-active' : ''}`} onClick={() => setView('journal')}>Jurnal</button>
                            <button type="button" role="tab" aria-selected={view === 'finals'} className={`sch-tab${view === 'finals' ? ' is-active' : ''}`} onClick={() => setView('finals')}>Choraklar</button>
                        </div>
                        {view === 'day' ? (
                            <>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDate((d) => shiftDay(d, -1))} aria-label="Oldingi kun">‹</button>
                                <input className="input" type="date" value={date} max={day?.today} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Sana" style={{ width: 150 }} />
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDate((d) => shiftDay(d, 1))} aria-label="Keyingi kun">›</button>
                                {!isTeacher && (
                                    <select className="select students-filter-select" value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="Sinf">
                                        <option value="">{role === 'CLASS_TEACHER' ? 'Sinfim va darslarim' : 'Barcha sinflar'}</option>
                                        {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </select>
                                )}
                            </>
                        ) : (
                            <>
                                <select className="select students-filter-select" value={journalGroup} onChange={(e) => setJournalGroup(e.target.value)} aria-label="Sinf">
                                    {!classes.length && <option value="">—</option>}
                                    {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                                {view === 'journal' ? (
                                    <>
                                        <select className="select students-filter-select" value={journalSubject} onChange={(e) => setJournalSubject(e.target.value)} aria-label="Fan">
                                            <option value="">Barcha fanlar</option>
                                            {subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                                        </select>
                                        <select className="select students-filter-select" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Oy">
                                            {months.map((m) => <option key={m} value={m}>{formatMonthUz(m)}</option>)}
                                        </select>
                                        <ToolbarDownloadButton label="CSV yuklab olish" onClick={exportJournal} disabled={!report?.lessons.length} />
                                    </>
                                ) : (
                                    <>
                                        <select className="select students-filter-select" value={finalSubject} onChange={(e) => setFinalSubject(e.target.value)} aria-label="Fan">
                                            {!subjects.length && <option value="">—</option>}
                                            {subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                                        </select>
                                        {finals?.canEdit && (
                                            <button type="button" className="btn btn-primary btn-sm" onClick={saveFinals} disabled={finalSaving}>{finalSaving ? 'Saqlanmoqda...' : 'Saqlash'}</button>
                                        )}
                                    </>
                                )}
                            </>
                        )}
                    </div>
                </div>
            </div>

            <PageBody>
                {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

                {view === 'day' && (
                    <>
                        {loading && !day && <p className="cell-muted">Yuklanmoqda…</p>}
                        {day && day.items.length === 0 && (
                            <div className="alert">
                                Bu kunda dars yo‘q. Darslar <Link href="/timetable">Dars jadvali</Link> asosida chiqadi.
                            </div>
                        )}
                        {day && day.items.length > 0 && (
                            <div className="table-wrap">
                                <table className="table table--premium">
                                    <thead>
                                        <tr>
                                            <th style={{ width: 110 }}>Dars</th>
                                            <th>Sinf</th>
                                            <th>Fan</th>
                                            <th>O‘qituvchi</th>
                                            <th>Davomat</th>
                                            <th style={{ width: 140 }} />
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {day.items.map((it) => {
                                            const action = it.canMark && it.state === 'open' ? (it.marked ? 'Tahrirlash' : 'Belgilash') : 'Ko‘rish';
                                            return (
                                                <tr key={`${it.groupId}:${it.periodNumber}`}>
                                                    <td>
                                                        <strong>{it.periodNumber}-dars</strong>
                                                        {it.startTime && <div className="cell-muted" style={{ fontSize: 12 }}>{it.startTime}–{it.endTime}</div>}
                                                    </td>
                                                    <td className="cell-primary">{it.group.name}</td>
                                                    <td>
                                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                                            <span style={{ flex: 'none', width: 8, height: 8, borderRadius: 4, background: it.subject.color || '#64748b' }} />
                                                            {it.subject.name}
                                                        </span>
                                                        {it.topic && <div className="cell-muted" style={{ fontSize: 12 }}>{it.topic}</div>}
                                                    </td>
                                                    <td className="cell-muted">{personName(it.teacher) || '—'}</td>
                                                    <td>
                                                        {it.marked ? (
                                                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                                <span className="badge badge-green">{it.counts.present + it.counts.late}/{it.studentCount || it.counts.present + it.counts.late + it.counts.absent + it.counts.excused} keldi</span>
                                                                {it.counts.absent > 0 && <span className="badge badge-red">{it.counts.absent} kelmadi</span>}
                                                                {it.counts.late > 0 && <span className="badge badge-amber">{it.counts.late} kechikdi</span>}
                                                                {it.counts.excused > 0 && <span className="badge badge-blue">{it.counts.excused} sababli</span>}
                                                            </div>
                                                        ) : it.state === 'upcoming' ? (
                                                            <span className="badge badge-gray">Hali boshlanmagan</span>
                                                        ) : (
                                                            <span className="badge badge-amber">Belgilanmagan</span>
                                                        )}
                                                    </td>
                                                    <td style={{ textAlign: 'right' }}>
                                                        {(it.state !== 'upcoming' || it.marked) && (
                                                            <button type="button" className={`btn btn-sm ${action === 'Belgilash' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => openSheet(it)}>
                                                                {action}
                                                            </button>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </>
                )}

                {view === 'journal' && report && (
                    <>
                        <div className="page-head__stats" style={{ marginBottom: 12 }}>
                            <div className="page-head__stat"><strong>{report.lessons.length}</strong><span>Dars</span></div>
                            <div className="page-head__stat"><strong>{report.totals.rate ?? '—'}{report.totals.rate != null ? '%' : ''}</strong><span>Qatnashish</span></div>
                            <div className="page-head__stat"><strong>{report.totals.absent}</strong><span>Kelmagan</span></div>
                            <div className="page-head__stat"><strong>{report.totals.late}</strong><span>Kechikkan</span></div>
                        </div>
                        {report.lessons.length === 0 ? (
                            <div className="alert">{formatMonthUz(month)} oyida bu sinfda davomat belgilangan dars yo‘q.</div>
                        ) : (
                            <div style={{ overflowX: 'auto' }}>
                                <table className="table" style={{ borderCollapse: 'collapse', fontSize: 13 }}>
                                    <thead>
                                        <tr>
                                            <th style={{ position: 'sticky', left: 0, background: 'var(--surface, #fff)', minWidth: 200, zIndex: 1 }}>O‘quvchi</th>
                                            {report.lessons.map((l) => (
                                                <th key={l.id} title={`${l.date}, ${l.periodNumber}-dars · ${l.subject.name}${l.foreign && l.group ? ` · ${l.group.name} sinfi bilan (shu sinf o‘quvchilari uchun)` : ''}${l.topic ? ` · ${l.topic}` : ''}`} style={{ textAlign: 'center', padding: '6px 4px', minWidth: 34, borderBottom: `3px ${l.foreign ? 'dashed' : 'solid'} ${l.subject.color || '#cbd5e1'}`, background: l.foreign ? '#f5f3ff' : undefined }}>
                                                    <div style={{ fontWeight: 600 }}>{shortDate(l.date)}</div>
                                                    <div className="cell-muted" style={{ fontSize: 11 }}>{(l.subject.shortName || l.subject.name).slice(0, 4)}</div>
                                                    {l.foreign && l.group && <div style={{ fontSize: 10, color: '#6d28d9', fontWeight: 600 }}>{l.group.name}</div>}
                                                </th>
                                            ))}
                                            <th style={{ textAlign: 'center' }} title="O‘rtacha baho">O‘rt.</th>
                                            <th style={{ textAlign: 'center' }} title="Kelmadi">Y</th>
                                            <th style={{ textAlign: 'center' }} title="Kechikdi">K</th>
                                            <th style={{ textAlign: 'center' }} title="Sababli">S</th>
                                            <th style={{ textAlign: 'center' }}>%</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {report.students.map((s) => (
                                            <tr key={s.id}>
                                                <td style={{ position: 'sticky', left: 0, background: 'var(--surface, #fff)', zIndex: 1 }}>
                                                    <Link href={`/students/${s.id}`} className="cell-primary">{s.lastName} {s.firstName}</Link>
                                                    {s.guestFrom && <GuestBadge group={s.guestFrom} />}
                                                </td>
                                                {report.lessons.map((l) => {
                                                    const st = s.marks[l.id];
                                                    const meta = st ? STATUS[st] : null;
                                                    const g = s.grades[l.id];
                                                    return (
                                                        <td key={l.id} title={`${meta ? meta.label : 'Belgilanmagan'}${g ? ` · baho ${g.value}${g.kind === 'CONTROL' ? ' (nazorat ishi)' : ''}` : ''}${s.notes[l.id] ? ` — ${s.notes[l.id]}` : ''}`} style={{ textAlign: 'center', padding: '6px 4px', color: meta?.color, background: st && st !== 'PRESENT' ? meta?.bg : undefined, fontWeight: st && st !== 'PRESENT' ? 700 : 400 }}>
                                                            {g ? <GradeChip value={g.value} kind={g.kind} /> : meta ? (st === 'PRESENT' ? '·' : meta.short) : ''}
                                                        </td>
                                                    );
                                                })}
                                                <td style={{ textAlign: 'center', fontWeight: 700 }}>{s.gradeAvg ?? ''}</td>
                                                <td style={{ textAlign: 'center', color: s.totals.absent ? STATUS.ABSENT.color : undefined }}>{s.totals.absent || ''}</td>
                                                <td style={{ textAlign: 'center' }}>{s.totals.late || ''}</td>
                                                <td style={{ textAlign: 'center' }}>{s.totals.excused || ''}</td>
                                                <td style={{ textAlign: 'center', fontWeight: 600 }}>{s.rate ?? '—'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                <p className="cell-muted" style={{ fontSize: 12, marginTop: 8 }}>· keldi · K — kechikdi · Y — kelmadi · S — sababli · raqam — baho (ramkada — nazorat ishi). Qatnashish foizida sababli darslar hisobga olinmaydi.</p>
                            </div>
                        )}
                    </>
                )}
                {view === 'finals' && (
                    <>
                        {finalMsg && <div className="alert" style={{ marginBottom: 12 }}>{finalMsg}</div>}
                        {!subjects.length && <div className="alert">Bu sinfda sizga tegishli fan yo‘q.</div>}
                        {finals && (
                            <div style={{ overflowX: 'auto' }}>
                                <table className="table" style={{ fontSize: 13 }}>
                                    <thead>
                                        <tr>
                                            <th style={{ minWidth: 200 }}>O‘quvchi</th>
                                            {finals.terms.map((t) => <th key={t.number} style={{ textAlign: 'center' }} title={`${t.startDate} — ${t.endDate}`}>{t.name}</th>)}
                                            <th style={{ textAlign: 'center' }}>Yillik</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {finals.students.map((st) => (
                                            <tr key={st.id}>
                                                <td>
                                                    <Link href={`/students/${st.id}`} className="cell-primary">{st.lastName} {st.firstName}</Link>
                                                    {st.guestFrom && <GuestBadge group={st.guestFrom} />}
                                                    {st.placedIn && <GuestBadge group={st.placedIn} title={`Bu fanni ${st.placedIn.name} bilan o‘qiydi — bahoni o‘sha sinf o‘qituvchisi qo‘yadi`} />}
                                                </td>
                                                {[...finals.terms.map((t) => t.number), 0].map((period) => {
                                                    const cell = st.periods[period];
                                                    const value = finalDraft[st.id]?.[period] ?? null;
                                                    return (
                                                        <td key={period} style={{ textAlign: 'center' }}>
                                                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
                                                                <span className="cell-muted" title={period === 0 ? 'Chorak baholari o‘rtachasi' : `${cell?.count ?? 0} ta baho${cell?.control ? `, ${cell.control} ta nazorat ishi` : ''}`} style={{ fontSize: 12, minWidth: 30 }}>
                                                                    {cell?.avg ?? '—'}
                                                                </span>
                                                                {finals.canEdit && !st.placedIn ? (
                                                                    <select
                                                                        className="select"
                                                                        value={value ?? ''}
                                                                        aria-label={`${st.lastName} — ${period === 0 ? 'yillik' : `${period}-chorak`}`}
                                                                        onChange={(e) => setFinalDraft((d) => ({ ...d, [st.id]: { ...d[st.id], [period]: e.target.value ? Number(e.target.value) : null } }))}
                                                                        style={{ width: 64, height: 32, padding: '0 6px', fontWeight: 700, color: value ? GRADE_COLOR[value] : undefined }}
                                                                    >
                                                                        <option value="">—</option>
                                                                        {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                                                                    </select>
                                                                ) : value ? <GradeChip value={value} /> : <span className="cell-muted">—</span>}
                                                            </div>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                <p className="cell-muted" style={{ fontSize: 12, marginTop: 8 }}>
                                    Kulrang raqam — dars baholarining o‘rtachasi (yillik ustunda — chorak baholarining o‘rtachasi). Bahoni fan o‘qituvchisi yoki rahbariyat qo‘yadi.
                                </p>
                            </div>
                        )}
                    </>
                )}
            </PageBody>

            {sheet && (
                <Modal
                    title={`${sheet.group.name} · ${sheet.periodNumber}-dars · ${sheet.subject.name}`}
                    subtitle={`${sheet.dayName}, ${sheet.date.split('-').reverse().join('.')}${sheet.startTime ? ` · ${sheet.startTime}–${sheet.endTime}` : ''}${sheet.teacher ? ` · ${personName(sheet.teacher)}` : ''}`}
                    onClose={() => setSheet(null)}
                    closeDisabled={saving}
                    size="lg"
                    footer={editable ? (
                        <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                            <span className="cell-muted" style={{ fontSize: 13 }}>
                                {draftCounts.PRESENT + draftCounts.LATE} keldi · {draftCounts.ABSENT} kelmadi · {draftCounts.LATE} kechikdi · {draftCounts.EXCUSED} sababli · {draftCounts.graded} ta baho
                            </span>
                            <div style={{ display: 'flex', gap: 10 }}>
                                <button type="button" className="btn btn-secondary" onClick={() => setSheet(null)} disabled={saving}>Bekor</button>
                                <button type="button" className="btn btn-primary" onClick={saveSheet} disabled={saving || !sheet.students.length}>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</button>
                            </div>
                        </div>
                    ) : undefined}
                >
                    {sheetError && <div className="alert alert-error" style={{ marginBottom: 12 }}>{sheetError}</div>}
                    {!editable && (
                        <div className="alert" style={{ marginBottom: 12 }}>
                            {sheet.state === 'upcoming'
                                ? 'Dars hali boshlanmagan.'
                                : sheet.state === 'locked'
                                    ? `${sheet.editDays} kundan eski darsni faqat rahbariyat o‘zgartira oladi.`
                                    : 'Bu darsni faqat dars o‘qituvchisi, sinf rahbari yoki rahbariyat belgilaydi.'}
                        </div>
                    )}
                    {editable && (
                        <div style={{ display: 'flex', gap: 8, alignItems: 'end', marginBottom: 12, flexWrap: 'wrap' }}>
                            <div style={{ flex: 1, minWidth: 220 }}>
                                <label className="field-label">Dars mavzusi</label>
                                <input className="input" value={topic} maxLength={300} onChange={(e) => setTopic(e.target.value)} placeholder="Ixtiyoriy" />
                            </div>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                                <input type="checkbox" checked={controlWork} onChange={(e) => setControlWork(e.target.checked)} />
                                Nazorat ishi
                            </label>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAll('PRESENT')}>Hammasi keldi</button>
                        </div>
                    )}
                    {!editable && sheet.topic && <p style={{ marginTop: 0 }}><strong>Mavzu:</strong> {sheet.topic}</p>}
                    {sheet.students.length === 0 ? (
                        <div className="alert">Sinfda o‘quvchi yo‘q.</div>
                    ) : (
                        <div className="table-wrap">
                            <table className="table">
                                <tbody>
                                    {sheet.students.map((s, i) => {
                                        const cur = draft[s.id];
                                        return (
                                            <tr key={s.id}>
                                                <td className="col-no" style={{ width: 36 }}>{i + 1}</td>
                                                <td className="cell-primary">{s.lastName} {s.firstName}{s.guestFrom && <GuestBadge group={s.guestFrom} />}</td>
                                                <td style={{ textAlign: 'right' }}>
                                                    {editable ? (
                                                        <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                                                            {STATUS_ORDER.map((st) => {
                                                                const on = cur?.status === st;
                                                                return (
                                                                    <button
                                                                        key={st}
                                                                        type="button"
                                                                        aria-pressed={on}
                                                                        onClick={() => setDraft((d) => ({ ...d, [s.id]: { notes: d[s.id]?.notes ?? '', grade: d[s.id]?.grade ?? null, status: st } }))}
                                                                        style={{
                                                                            padding: '4px 10px',
                                                                            borderRadius: 8,
                                                                            border: `1px solid ${on ? STATUS[st].color : 'var(--border, #e2e8f0)'}`,
                                                                            background: on ? STATUS[st].bg : 'transparent',
                                                                            color: on ? STATUS[st].color : 'inherit',
                                                                            fontWeight: on ? 700 : 400,
                                                                            cursor: 'pointer',
                                                                            fontFamily: 'inherit',
                                                                            fontSize: 13,
                                                                        }}
                                                                    >
                                                                        {STATUS[st].label}
                                                                    </button>
                                                                );
                                                            })}
                                                            {(cur?.status === 'EXCUSED' || cur?.status === 'LATE') && (
                                                                <input
                                                                    className="input"
                                                                    style={{ width: '100%', marginTop: 4, height: 32 }}
                                                                    placeholder={cur.status === 'EXCUSED' ? 'Sababi (ixtiyoriy)' : 'Izoh (ixtiyoriy)'}
                                                                    value={cur.notes}
                                                                    maxLength={300}
                                                                    onChange={(e) => setDraft((d) => ({ ...d, [s.id]: { ...d[s.id], notes: e.target.value } }))}
                                                                />
                                                            )}
                                                        </div>
                                                    ) : s.status ? (
                                                        <>
                                                            <StatusPill status={s.status} />
                                                            {s.notes && <div className="cell-muted" style={{ fontSize: 12 }}>{s.notes}</div>}
                                                        </>
                                                    ) : <span className="cell-muted">—</span>}
                                                </td>
                                                <td style={{ width: 150, textAlign: 'right' }}>
                                                    {editable ? (
                                                        <div style={{ display: 'flex', gap: 3, justifyContent: 'flex-end' }} aria-label="Baho">
                                                            {GRADES.map((g) => {
                                                                const disabled = cur?.status === 'ABSENT' || cur?.status === 'EXCUSED';
                                                                const on = !disabled && cur?.grade === g;
                                                                return (
                                                                    <button
                                                                        key={g}
                                                                        type="button"
                                                                        disabled={disabled}
                                                                        aria-pressed={on}
                                                                        title={disabled ? 'Darsda yo‘q — baho qo‘yilmaydi' : `Baho ${g}`}
                                                                        onClick={() => setDraft((d) => ({ ...d, [s.id]: { ...d[s.id], grade: d[s.id]?.grade === g ? null : g } }))}
                                                                        style={{
                                                                            width: 30,
                                                                            height: 30,
                                                                            borderRadius: 8,
                                                                            border: `1px solid ${on ? GRADE_COLOR[g] : 'var(--border, #e2e8f0)'}`,
                                                                            background: on ? GRADE_COLOR[g] : 'transparent',
                                                                            color: on ? '#fff' : disabled ? '#cbd5e1' : GRADE_COLOR[g],
                                                                            fontWeight: 800,
                                                                            cursor: disabled ? 'not-allowed' : 'pointer',
                                                                            fontFamily: 'inherit',
                                                                        }}
                                                                    >
                                                                        {g}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    ) : s.grade ? <GradeChip value={s.grade} kind={s.gradeKind} /> : null}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                    {editable && !sheet.marked && (
                        <p className="cell-muted" style={{ fontSize: 12, marginTop: 10 }}>
                            Saqlanganda kelmagan o‘quvchilarga ilovada xabar ketadi (sozlamada yoqilgan bo‘lsa — SMS ham).
                        </p>
                    )}
                </Modal>
            )}
        </PageShell>
    );
}
