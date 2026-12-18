'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

/**
 * Aralash o‘qish (o‘quvchi fanni boshqa sinf bilan o‘qiydi) — o‘quvchi kartasi va sinf sahifasi uchun.
 * API: /organizations/:id/placements. Sozlama: «Sozlamalar → O‘quv jarayoni».
 */

interface Ref { id: string; name: string }
interface SubjectRef { id: string; name: string; shortName?: string | null; color?: string | null }
export interface PlacementConflict {
    dayOfWeek: number;
    dayName: string;
    periodNumber: number;
    placed: { subject: string; group: string };
    other: { subject: string; group: string };
}
export interface Placement {
    id: string;
    note: string | null;
    student: { id: string; firstName: string; lastName: string; middleName?: string | null };
    homeGroup: Ref | null;
    subject: SubjectRef;
    group: Ref;
    /** To‘ldirilgan — faqat o‘z sinfidagi shu fan darsi vaqtida boradi */
    replacesSubject: SubjectRef | null;
    inactive: boolean;
    conflicts: PlacementConflict[];
}
export interface PlacementList { enabled: boolean; academicYearId: string; items: Placement[] }
interface CreateResult { saved: number; conflicts: Array<{ studentId: string; name: string; items: PlacementConflict[] }>; unmatched: string[] }
interface ClassSubjectRow { subject: SubjectRef }
interface ClassOpt { id: string; name: string; isActive?: boolean; academicYearId?: string | null }

export function GuestBadge({ group, title }: { group: Ref; title?: string }) {
    return (
        <span
            className="badge"
            title={title ?? `Boshqa sinf o‘quvchisi — ${group.name}`}
            style={{ marginLeft: 6, background: 'color-mix(in srgb, #ede9fe var(--pastel-k), var(--surface))', color: 'color-mix(in srgb, #6d28d9 var(--ink-k), #fff)', fontWeight: 600, fontSize: 11 }}
        >
            {group.name}
        </span>
    );
}

function conflictText(c: PlacementConflict) {
    return `${c.dayName}, ${c.periodNumber}-dars: ${c.placed.group} da ${c.placed.subject} — shu vaqtda ${c.other.group} da ${c.other.subject}`;
}

function ConflictNote({ items }: { items: PlacementConflict[] }) {
    if (!items.length) return null;
    return (
        <span className="badge badge-amber" title={items.map(conflictText).join('\n')} style={{ marginLeft: 6 }}>
            ⚠ {items.length} ta to‘qnashuv
        </span>
    );
}

/** Qachon boradi: fan butunlay yoki faqat o‘z sinfidagi boshqa fan darsi vaqtida. */
function WhenSelect({ subjects, value, onChange }: { subjects: SubjectRef[]; value: string; onChange: (v: string) => void }) {
    return (
        <select className="select" aria-label="Qachon" value={value} onChange={(e) => onChange(e.target.value)} style={{ minWidth: 220 }}>
            <option value="">Fanning hamma darslari</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>Faqat o‘z sinfida «{s.name}» vaqtida</option>)}
        </select>
    );
}

function WhenNote({ p }: { p: Placement }) {
    if (!p.replacesSubject) return null;
    return <span className="cell-muted" style={{ marginLeft: 6 }}>· {p.replacesSubject.name} o‘rniga</span>;
}

function UnmatchedNote({ groups, subject }: { groups: string[]; subject: string }) {
    if (!groups.length) return null;
    return (
        <div className="alert" style={{ marginBottom: 12, background: 'var(--warning-soft)', color: 'var(--warning-text)' }}>
            Saqlandi, lekin jadvalda vaqt mos kelmaydi: {groups.join(', ')} sinfida «{subject}» darsi bilan bir vaqtda tanlangan
            sinf darsi yo‘q — o‘quvchi hozircha hech qaysi darsga bormaydi.
        </div>
    );
}

function DisabledHint() {
    return (
        <div className="alert" style={{ marginBottom: 12 }}>
            Aralash o‘qish o‘chirilgan — har o‘quvchi faqat o‘z sinfi bilan o‘qiydi.
            Yoqish: <Link href="/settings?tab=oquv">Sozlamalar → O‘quv jarayoni</Link>.
        </div>
    );
}

async function loadClasses(orgId: string) {
    const list = await api<ClassOpt[]>(`/organizations/${orgId}/groups?status=confirmed`);
    return list.filter((c) => c.isActive !== false).sort((a, b) => a.name.localeCompare(b.name, 'uz', { numeric: true }));
}

/** O‘quvchi kartasi: qaysi fanlarni qaysi sinf bilan o‘qiydi. */
export function StudentPlacements({ orgId, studentId, homeGroup, canEdit }: {
    orgId: string;
    studentId: string;
    homeGroup: Ref | null;
    canEdit: boolean;
}) {
    const [data, setData] = useState<PlacementList | null>(null);
    const [subjects, setSubjects] = useState<SubjectRef[]>([]);
    const [classes, setClasses] = useState<ClassOpt[]>([]);
    const [subjectId, setSubjectId] = useState('');
    const [groupId, setGroupId] = useState('');
    const [replacesId, setReplacesId] = useState('');
    const [unmatched, setUnmatched] = useState<{ groups: string[]; subject: string }>({ groups: [], subject: '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [warn, setWarn] = useState<PlacementConflict[]>([]);

    const load = useCallback(async () => {
        setError('');
        try {
            setData(await api<PlacementList>(`/organizations/${orgId}/placements?studentId=${encodeURIComponent(studentId)}`));
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklanmadi');
        }
    }, [orgId, studentId]);

    useEffect(() => { void load(); }, [load]);

    const homeId = homeGroup?.id ?? null;
    useEffect(() => {
        if (!canEdit || !data?.enabled || !homeId) return;
        api<ClassSubjectRow[]>(`/organizations/${orgId}/groups/${homeId}/subjects`)
            .then((rows) => setSubjects(rows.map((r) => r.subject)))
            .catch(() => setSubjects([]));
        loadClasses(orgId).then((cs) => setClasses(cs.filter((c) => c.id !== homeId))).catch(() => setClasses([]));
    }, [orgId, canEdit, data?.enabled, homeId]);

    async function add() {
        if (!subjectId || !groupId) return;
        setBusy(true);
        setError('');
        setWarn([]);
        try {
            const res = await api<CreateResult>(`/organizations/${orgId}/placements`, {
                method: 'POST',
                body: JSON.stringify({ studentIds: [studentId], subjectId, groupId, replacesSubjectId: replacesId || undefined }),
            });
            setWarn(res.conflicts.flatMap((c) => c.items));
            setUnmatched({ groups: res.unmatched ?? [], subject: subjects.find((x) => x.id === replacesId)?.name ?? '' });
            setSubjectId('');
            setGroupId('');
            setReplacesId('');
            await load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlanmadi');
        }
        finally {
            setBusy(false);
        }
    }

    async function remove(p: Placement) {
        if (!window.confirm(`${p.subject.name} fanini yana o‘z sinfi bilan o‘qiydimi?`)) return;
        setBusy(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/placements/${p.id}`, { method: 'DELETE' });
            await load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'O‘chirilmadi');
        }
        finally {
            setBusy(false);
        }
    }

    // Yuklanmagan yoki ruxsat yo‘q — kartada bo‘sh joy qoldirmaymiz
    if (!data) return null;
    // Sozlama o‘chiq va yozuv yo‘q — bo‘lim kerak emas
    if (!data.enabled && !data.items.length) return null;

    const taken = new Set(data.items.map((p) => p.subject.id));
    return (
        <section className="sc-card">
            <h2 className="sc-card__title">Boshqa sinf bilan o‘qiydigan fanlar</h2>
            {!data.enabled && <DisabledHint />}
            {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
            {warn.length > 0 && (
                <div className="alert" style={{ marginBottom: 12, background: 'var(--warning-soft)', color: 'var(--warning-text)' }}>
                    <strong>Saqlandi, lekin vaqt to‘qnashuvi bor:</strong>
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{warn.map((c, i) => <li key={i}>{conflictText(c)}</li>)}</ul>
                </div>
            )}
            <UnmatchedNote groups={unmatched.groups} subject={unmatched.subject} />
            {data.items.length === 0 ? (
                <p className="cell-muted" style={{ marginTop: 0 }}>Barcha fanlarni o‘z sinfi{homeGroup ? ` (${homeGroup.name})` : ''} bilan o‘qiydi.</p>
            ) : (
                <div className="table-wrap">
                    <table className="table">
                        <tbody>
                            {data.items.map((p) => (
                                <tr key={p.id} style={p.inactive ? { opacity: 0.55 } : undefined}>
                                    <td className="cell-primary">{p.subject.name}</td>
                                    <td>
                                        <span className="cell-muted">bilan o‘qiydi:</span> <strong>{p.group.name}</strong>
                                        <WhenNote p={p} />
                                        <ConflictNote items={p.conflicts} />
                                        {p.inactive && <span className="badge badge-gray" style={{ marginLeft: 6 }} title="O‘quvchi endi shu sinfda — yozuv ta’sirsiz">ta’sirsiz</span>}
                                    </td>
                                    {canEdit && (
                                        <td style={{ textAlign: 'right' }}>
                                            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void remove(p)}>Qaytarish</button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {canEdit && data.enabled && homeGroup && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
                    <select className="select" aria-label="Fan" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} style={{ minWidth: 180 }}>
                        <option value="">Fan tanlang</option>
                        {subjects.filter((s) => !taken.has(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <select className="select" aria-label="Qaysi sinf bilan" value={groupId} onChange={(e) => setGroupId(e.target.value)} style={{ minWidth: 160 }}>
                        <option value="">Qaysi sinf bilan</option>
                        {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <WhenSelect subjects={subjects} value={replacesId} onChange={setReplacesId} />
                    <button type="button" className="btn btn-primary" disabled={busy || !subjectId || !groupId} onClick={() => void add()}>
                        {busy ? 'Saqlanmoqda...' : 'Qo‘shish'}
                    </button>
                </div>
            )}
        </section>
    );
}

interface StudentOpt { id: string; firstName: string; lastName: string }

/** Kamera kuzatuvi: boshqa sinf darsida ko‘ringan, lekin ro‘yxatda yo‘q o‘quvchi. */
interface Suggestion {
    student: { id: string; firstName: string; lastName: string };
    homeGroup: Ref | null;
    group: Ref;
    subject: SubjectRef;
    count: number;
    lastSeenAt: string;
    dates: string[];
    canPlace: boolean;
}

function shortDate(key: string) {
    const [, m, d] = key.split('-');
    return `${d}.${m}`;
}

/** Sinf sahifasi: boshqa sinfga ketadigan va boshqa sinfdan keladigan o‘quvchilar; ommaviy qo‘shish. */
export function GroupPlacements({ orgId, group, canEdit, onChanged }: {
    orgId: string;
    group: Ref;
    canEdit: boolean;
    onChanged?: () => void;
}) {
    const [data, setData] = useState<PlacementList | null>(null);
    const [subjects, setSubjects] = useState<SubjectRef[]>([]);
    const [classes, setClasses] = useState<ClassOpt[]>([]);
    const [students, setStudents] = useState<StudentOpt[]>([]);
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [subjectId, setSubjectId] = useState('');
    const [targetId, setTargetId] = useState('');
    const [replacesId, setReplacesId] = useState('');
    const [unmatched, setUnmatched] = useState<{ groups: string[]; subject: string }>({ groups: [], subject: '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [msg, setMsg] = useState('');
    const [warn, setWarn] = useState<CreateResult['conflicts']>([]);
    const [seen, setSeen] = useState<Suggestion[]>([]);

    const load = useCallback(async () => {
        setError('');
        try {
            const [list, sug] = await Promise.all([
                api<PlacementList>(`/organizations/${orgId}/placements?groupId=${encodeURIComponent(group.id)}`),
                api<{ items: Suggestion[] }>(`/organizations/${orgId}/placements/suggestions?groupId=${encodeURIComponent(group.id)}&days=30`)
                    .catch(() => ({ items: [] as Suggestion[] })),
            ]);
            setData(list);
            setSeen(sug.items);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklanmadi');
        }
    }, [orgId, group.id]);

    useEffect(() => { void load(); }, [load]);

    useEffect(() => {
        if (!canEdit || !data?.enabled) return;
        api<ClassSubjectRow[]>(`/organizations/${orgId}/groups/${group.id}/subjects`).then((r) => setSubjects(r.map((x) => x.subject))).catch(() => setSubjects([]));
        loadClasses(orgId).then((cs) => setClasses(cs.filter((c) => c.id !== group.id))).catch(() => setClasses([]));
        api<{ data: Array<StudentOpt & { status?: string }> }>(`/organizations/${orgId}/students?groupId=${encodeURIComponent(group.id)}&limit=200`)
            .then((r) => setStudents(r.data
                .filter((s) => !s.status || s.status === 'ACTIVE' || s.status === 'ENROLLED')
                .sort((a, b) => a.lastName.localeCompare(b.lastName))))
            .catch(() => setStudents([]));
    }, [orgId, group.id, canEdit, data?.enabled]);

    const outgoing = useMemo(() => data?.items.filter((p) => p.homeGroup?.id === group.id && p.group.id !== group.id) ?? [], [data, group.id]);
    const incoming = useMemo(() => data?.items.filter((p) => p.group.id === group.id && p.homeGroup?.id !== group.id) ?? [], [data, group.id]);

    async function add() {
        if (!picked.size || !subjectId || !targetId) return;
        setBusy(true);
        setError('');
        setMsg('');
        setWarn([]);
        try {
            const res = await api<CreateResult>(`/organizations/${orgId}/placements`, {
                method: 'POST',
                body: JSON.stringify({ studentIds: [...picked], subjectId, groupId: targetId, replacesSubjectId: replacesId || undefined }),
            });
            setMsg(`${res.saved} ta o‘quvchi saqlandi`);
            setWarn(res.conflicts);
            setUnmatched({ groups: res.unmatched ?? [], subject: subjects.find((x) => x.id === replacesId)?.name ?? '' });
            setPicked(new Set());
            await load();
            onChanged?.();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlanmadi');
        }
        finally {
            setBusy(false);
        }
    }

    async function placeSeen(x: Suggestion) {
        setBusy(true);
        setError('');
        setMsg('');
        setWarn([]);
        try {
            const res = await api<CreateResult>(`/organizations/${orgId}/placements`, {
                method: 'POST',
                body: JSON.stringify({ studentIds: [x.student.id], subjectId: x.subject.id, groupId: x.group.id, note: 'Kamera kuzatuvi asosida' }),
            });
            setMsg(`${x.student.lastName} ${x.student.firstName}: ${x.subject.name} — ${x.group.name} bilan`);
            setWarn(res.conflicts);
            await load();
            onChanged?.();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlanmadi');
        }
        finally {
            setBusy(false);
        }
    }

    async function remove(p: Placement) {
        setBusy(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/placements/${p.id}`, { method: 'DELETE' });
            await load();
            onChanged?.();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'O‘chirilmadi');
        }
        finally {
            setBusy(false);
        }
    }

    if (!data) return error ? <div className="alert alert-error">{error}</div> : <p className="cell-muted">Yuklanmoqda...</p>;

    const list = (rows: Placement[], mode: 'out' | 'in') => (
        rows.length === 0 ? <p className="cell-muted" style={{ margin: '4px 0 12px' }}>Yo‘q</p> : (
            <div className="table-wrap" style={{ marginBottom: 12 }}>
                <table className="table">
                    <tbody>
                        {rows.map((p) => (
                            <tr key={p.id} style={p.inactive ? { opacity: 0.55 } : undefined}>
                                <td className="cell-primary">
                                    <Link href={`/students/${p.student.id}`}>{p.student.lastName} {p.student.firstName}</Link>
                                    {mode === 'in' && p.homeGroup && <GuestBadge group={p.homeGroup} />}
                                </td>
                                <td>{p.subject.name}</td>
                                <td>
                                    {mode === 'out' ? <><span className="cell-muted">bilan:</span> <strong>{p.group.name}</strong></> : null}
                                    <WhenNote p={p} />
                                    <ConflictNote items={p.conflicts} />
                                </td>
                                {canEdit && (
                                    <td style={{ textAlign: 'right' }}>
                                        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void remove(p)}>Qaytarish</button>
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        )
    );

    return (
        <div>
            {!data.enabled && <DisabledHint />}
            {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
            {msg && <div className="alert" style={{ marginBottom: 12 }}>{msg}</div>}
            <UnmatchedNote groups={unmatched.groups} subject={unmatched.subject} />
            {warn.length > 0 && (
                <div className="alert" style={{ marginBottom: 12, background: 'var(--warning-soft)', color: 'var(--warning-text)' }}>
                    <strong>Vaqt to‘qnashuvi bor (saqlandi):</strong>
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                        {warn.map((w) => <li key={w.studentId}>{w.name}: {w.items.map(conflictText).join('; ')}</li>)}
                    </ul>
                </div>
            )}

            {seen.length > 0 && (
                <div style={{ border: '1px solid var(--warning-border)', background: 'var(--warning-soft)', borderRadius: 10, padding: 12, marginBottom: 14 }}>
                    <h3 style={{ fontSize: 14, margin: '0 0 4px', color: 'var(--warning-text)' }}>Kamera kuzatuvi: ro‘yxatda yo‘q o‘quvchilar ({seen.length})</h3>
                    <p className="cell-muted" style={{ fontSize: 12, margin: '0 0 8px' }}>
                        So‘nggi 30 kunda yuz orqali tanilgan, jadval bo‘yicha boshqa sinf darsida ko‘ringan, lekin shu darsga biriktirilmagan.
                        {data.enabled ? ' Haqiqatan shu sinf bilan o‘qisa — biriktiring; bo‘lmasa o‘quvchini o‘z darsiga qaytaring.' : ' Aralash o‘qish o‘chiq — bu o‘quvchilar o‘z darsida bo‘lishi kerak.'}
                    </p>
                    <div className="table-wrap">
                        <table className="table">
                            <tbody>
                                {seen.map((x) => (
                                    <tr key={`${x.student.id}-${x.group.id}-${x.subject.id}`}>
                                        <td className="cell-primary">
                                            <Link href={`/students/${x.student.id}`}>{x.student.lastName} {x.student.firstName}</Link>
                                            {x.homeGroup && <GuestBadge group={x.homeGroup} title={`Rasmiy sinfi — ${x.homeGroup.name}`} />}
                                        </td>
                                        <td><strong>{x.group.name}</strong> · {x.subject.name}</td>
                                        <td className="cell-muted" title={x.dates.join(', ')}>
                                            {x.count} marta · oxirgi {shortDate(x.dates[0] ?? '')}
                                        </td>
                                        {canEdit && (
                                            <td style={{ textAlign: 'right' }}>
                                                {x.canPlace && (
                                                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void placeSeen(x)}>Biriktirish</button>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <h3 style={{ fontSize: 14, margin: '0 0 6px' }}>{group.name} o‘quvchilari — boshqa sinf bilan o‘qiydi ({outgoing.length})</h3>
            {list(outgoing, 'out')}
            <h3 style={{ fontSize: 14, margin: '0 0 6px' }}>Boshqa sinflardan {group.name} ga keladi ({incoming.length})</h3>
            {list(incoming, 'in')}

            {canEdit && data.enabled && (
                <div style={{ borderTop: '1px solid var(--border, var(--border))', paddingTop: 12, marginTop: 4 }}>
                    <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Qo‘shish: {group.name} o‘quvchilarini fan bo‘yicha boshqa sinfga</h3>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                        <select className="select" aria-label="Fan" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} style={{ minWidth: 180 }}>
                            <option value="">Fan tanlang</option>
                            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                        <select className="select" aria-label="Qaysi sinf bilan" value={targetId} onChange={(e) => setTargetId(e.target.value)} style={{ minWidth: 160 }}>
                            <option value="">Qaysi sinf bilan</option>
                            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                        <WhenSelect subjects={subjects} value={replacesId} onChange={setReplacesId} />
                    </div>
                    <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--border, var(--border))', borderRadius: 8, padding: 8, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 4 }}>
                        {students.length === 0 && <span className="cell-muted">Sinfda o‘quvchi yo‘q</span>}
                        {students.map((s) => (
                            <label key={s.id} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, cursor: 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={picked.has(s.id)}
                                    onChange={(e) => setPicked((prev) => {
                                        const next = new Set(prev);
                                        if (e.target.checked) next.add(s.id); else next.delete(s.id);
                                        return next;
                                    })}
                                />
                                {s.lastName} {s.firstName}
                            </label>
                        ))}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                        <button type="button" className="btn btn-primary" disabled={busy || !picked.size || !subjectId || !targetId} onClick={() => void add()}>
                            {busy ? 'Saqlanmoqda...' : `Saqlash (${picked.size})`}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
