'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { PageBody, PageShell } from '@/components/ui/DataTable';
import { CloseIcon } from '@/components/ui/Modal';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import { formatPersonName } from '@/lib/format-text';

interface Period { number: number; startTime: string; endTime: string }
interface PersonRef { id: string; firstName: string; lastName: string; role?: string }
interface Entry {
    id: string;
    dayOfWeek: number;
    periodNumber: number;
    subject: { id: string; name: string; shortName?: string | null; color?: string | null };
    teacher?: PersonRef | null;
    room?: { id: string; name: string } | null;
    group: { id: string; name: string };
}
interface TimetableResponse { academicYearId: string | null; periods: Period[]; entries: Entry[] }
interface SchoolClass { id: string; name: string; room?: { id: string; name: string } | null; isActive?: boolean }
interface Room { id: string; name: string; isActive: boolean }
interface ClassSubject {
    subject: { id: string; name: string; color?: string | null };
    teacher?: PersonRef | null;
    hoursPerWeek: number;
}

type ViewMode = 'class' | 'teacher' | 'room';
const DAYS = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

function personName(p?: PersonRef | null) {
    return p ? formatPersonName(`${p.firstName} ${p.lastName}`.trim()) : '';
}

export default function TimetablePage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const role = user?.role ?? '';
    const canManage = ['DIRECTOR', 'MODERATOR', 'HEAD_TEACHER', 'SUPER_ADMIN'].includes(role);

    const [mode, setMode] = useState<ViewMode>(role === 'TEACHER' ? 'teacher' : 'class');
    const [selected, setSelected] = useState(role === 'TEACHER' ? user?.id ?? '' : '');
    const [classes, setClasses] = useState<SchoolClass[]>([]);
    const [teachers, setTeachers] = useState<PersonRef[]>([]);
    const [rooms, setRooms] = useState<Room[]>([]);
    const [data, setData] = useState<TimetableResponse | null>(null);
    const [classSubjects, setClassSubjects] = useState<ClassSubject[]>([]);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const [cell, setCell] = useState<null | { day: number; period: number; entry?: Entry; subjectId: string; teacherId: string; roomId: string }>(null);
    const [bells, setBells] = useState<Period[] | null>(null);

    useEffect(() => {
        if (!orgId) return;
        api<SchoolClass[]>(`/organizations/${orgId}/groups?status=confirmed`)
            .then((list) => {
                const active = list.filter((c) => c.isActive !== false);
                setClasses(active);
                setSelected((cur) => cur || (role === 'TEACHER' ? cur : active[0]?.id ?? ''));
            })
            .catch(() => setClasses([]));
        api<Room[]>(`/organizations/${orgId}/rooms`).then(setRooms).catch(() => setRooms([]));
        if (canManage)
            api<PersonRef[]>(`/organizations/${orgId}/teaching-staff`).then(setTeachers).catch(() => setTeachers([]));
    }, [orgId]);

    function load() {
        if (!orgId || !selected) {
            setData(null);
            return;
        }
        const key = mode === 'class' ? 'groupId' : mode === 'teacher' ? 'teacherId' : 'roomId';
        api<TimetableResponse>(`/organizations/${orgId}/timetable?${key}=${encodeURIComponent(selected)}`)
            .then(setData)
            .catch((e) => setError(e instanceof Error ? e.message : 'Jadval yuklanmadi'));
        if (mode === 'class' && canManage) {
            api<ClassSubject[]>(`/organizations/${orgId}/groups/${selected}/subjects`).then(setClassSubjects).catch(() => setClassSubjects([]));
        }
        else {
            setClassSubjects([]);
        }
    }
    useEffect(() => { load(); }, [orgId, mode, selected]);

    const grid = useMemo(() => {
        const m = new Map<string, Entry>();
        for (const e of data?.entries ?? []) m.set(`${e.dayOfWeek}:${e.periodNumber}`, e);
        return m;
    }, [data]);

    /** Fan bo‘yicha jadvaldagi soatlar (rejadagi soat bilan solishtirish uchun). */
    const scheduledBySubject = useMemo(() => {
        const m = new Map<string, number>();
        for (const e of data?.entries ?? []) m.set(e.subject.id, (m.get(e.subject.id) ?? 0) + 1);
        return m;
    }, [data]);

    const editable = canManage && mode === 'class' && !!selected;
    const selectedClass = classes.find((c) => c.id === selected);
    const usedDays = useMemo(() => {
        const hasSaturday = (data?.entries ?? []).some((e) => e.dayOfWeek === 6);
        return hasSaturday || editable ? 6 : 5;
    }, [data, editable]);

    function changeMode(next: ViewMode) {
        setMode(next);
        setError('');
        if (next === 'class') setSelected(classes[0]?.id ?? '');
        else if (next === 'teacher') setSelected(role === 'TEACHER' ? user?.id ?? '' : teachers[0]?.id ?? '');
        else setSelected(rooms[0]?.id ?? '');
    }

    function openCell(day: number, period: number) {
        if (!editable) return;
        const entry = grid.get(`${day}:${period}`);
        setError('');
        if (entry) {
            setCell({ day, period, entry, subjectId: entry.subject.id, teacherId: entry.teacher?.id ?? '', roomId: entry.room?.id ?? '' });
        }
        else {
            const first = classSubjects[0];
            setCell({ day, period, subjectId: first?.subject.id ?? '', teacherId: first?.teacher?.id ?? '', roomId: selectedClass?.room?.id ?? '' });
        }
    }

    function pickSubject(subjectId: string) {
        const cs = classSubjects.find((x) => x.subject.id === subjectId);
        setCell((c) => c && ({ ...c, subjectId, teacherId: cs?.teacher?.id ?? '' }));
    }

    async function saveCell() {
        if (!orgId || !cell) return;
        setSaving(true);
        setError('');
        try {
            if (cell.entry) {
                await api(`/organizations/${orgId}/timetable/${cell.entry.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ subjectId: cell.subjectId, teacherId: cell.teacherId, roomId: cell.roomId }),
                });
            }
            else {
                await api(`/organizations/${orgId}/timetable`, {
                    method: 'POST',
                    body: JSON.stringify({
                        groupId: selected,
                        dayOfWeek: cell.day,
                        periodNumber: cell.period,
                        subjectId: cell.subjectId,
                        teacherId: cell.teacherId,
                        roomId: cell.roomId,
                    }),
                });
            }
            setCell(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlanmadi');
        }
        finally {
            setSaving(false);
        }
    }

    async function deleteCell() {
        if (!orgId || !cell?.entry) return;
        if (!await confirmDialog('Bu darsni jadvaldan olib tashlaysizmi?')) return;
        setSaving(true);
        try {
            await api(`/organizations/${orgId}/timetable/${cell.entry.id}`, { method: 'DELETE' });
            setCell(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'O‘chirilmadi');
        }
        finally {
            setSaving(false);
        }
    }

    function openBells() {
        setError('');
        setBells(data?.periods?.length ? data.periods.map((p) => ({ ...p })) : [
            { number: 1, startTime: '08:30', endTime: '09:15' },
            { number: 2, startTime: '09:25', endTime: '10:10' },
            { number: 3, startTime: '10:20', endTime: '11:05' },
            { number: 4, startTime: '11:20', endTime: '12:05' },
            { number: 5, startTime: '12:15', endTime: '13:00' },
            { number: 6, startTime: '13:10', endTime: '13:55' },
        ]);
    }

    async function saveBells() {
        if (!orgId || !bells) return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/lesson-periods`, {
                method: 'PUT',
                body: JSON.stringify({ periods: bells.map((b) => ({ startTime: b.startTime, endTime: b.endTime })) }),
            });
            setBells(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlanmadi');
        }
        finally {
            setSaving(false);
        }
    }

    const periods = data?.periods ?? [];
    const options = mode === 'class'
        ? classes.map((c) => ({ id: c.id, label: c.name }))
        : mode === 'teacher'
            ? (role === 'TEACHER' ? [{ id: user?.id ?? '', label: 'Mening darslarim' }] : teachers.map((t) => ({ id: t.id, label: personName(t) })))
            : rooms.map((r) => ({ id: r.id, label: r.name }));

    return (
        <PageShell>
            <div className="attendance-top attendance-top--compact page-head">
                <div className="attendance-top__head">
                    <div className="page-head__title">
                        <h1 className="attendance-top__title">Dars jadvali</h1>
                        <p className="page-desc">
                            Haftalik jadval · {data?.entries.length ?? 0} ta dars
                            {editable ? ' · katakni bosib dars qo‘ying' : ''}
                        </p>
                    </div>
                    <div className="attendance-top__filters students-filters">
                        <div className="sch-tabs" role="tablist" aria-label="Ko‘rinish">
                            {(['class', 'teacher', 'room'] as ViewMode[])
                                .filter((m) => role !== 'TEACHER' || m !== 'room')
                                .map((m) => (
                                    <button key={m} type="button" role="tab" aria-selected={mode === m} className={`sch-tab${mode === m ? ' is-active' : ''}`} onClick={() => changeMode(m)}>
                                        {m === 'class' ? 'Sinf' : m === 'teacher' ? 'O‘qituvchi' : 'Xona'}
                                    </button>
                                ))}
                        </div>
                        <select className="select students-filter-select" value={selected} onChange={(e) => setSelected(e.target.value)} aria-label="Tanlash">
                            {!options.length && <option value="">—</option>}
                            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                        </select>
                        {canManage && <button type="button" className="btn btn-secondary btn-sm" onClick={openBells}>Qo‘ng‘iroqlar</button>}
                    </div>
                </div>
            </div>
            <PageBody>
                {error && !cell && !bells && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
                {data && !data.academicYearId && (
                    <div className="alert" style={{ marginBottom: 12 }}>Joriy o‘quv yili yo‘q — <Link href="/academics">O‘quv jarayoni</Link> sahifasida kiriting.</div>
                )}
                {data && data.academicYearId && periods.length === 0 && (
                    <div className="alert" style={{ marginBottom: 12 }}>Qo‘ng‘iroq vaqtlari kiritilmagan — «Qo‘ng‘iroqlar» tugmasini bosing.</div>
                )}

                {periods.length > 0 && (
                    <div style={{ overflowX: 'auto' }}>
                        <table className="table timetable-grid" style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 4 }}>
                            <thead>
                                <tr>
                                    <th style={{ width: 92 }}>Dars</th>
                                    {DAYS.slice(0, usedDays).map((d) => <th key={d}>{d}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {periods.map((p) => (
                                    <tr key={p.number}>
                                        <td style={{ verticalAlign: 'top' }}>
                                            <strong>{p.number}-dars</strong>
                                            <div className="cell-muted" style={{ fontSize: 12 }}>{p.startTime}–{p.endTime}</div>
                                        </td>
                                        {DAYS.slice(0, usedDays).map((_, i) => {
                                            const day = i + 1;
                                            const e = grid.get(`${day}:${p.number}`);
                                            return (
                                                <td key={day} style={{ padding: 0, verticalAlign: 'top' }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => openCell(day, p.number)}
                                                        disabled={!editable}
                                                        aria-label={`${DAYS[i]}, ${p.number}-dars${e ? `: ${e.subject.name}` : ''}`}
                                                        style={{
                                                            width: '100%',
                                                            minHeight: 64,
                                                            textAlign: 'left',
                                                            padding: '8px 10px',
                                                            borderRadius: 10,
                                                            border: e ? '1px solid transparent' : '1px dashed var(--border, #e2e8f0)',
                                                            background: e ? `${e.subject.color || '#64748b'}1f` : 'transparent',
                                                            borderLeft: e ? `4px solid ${e.subject.color || '#64748b'}` : undefined,
                                                            cursor: editable ? 'pointer' : 'default',
                                                            color: 'inherit',
                                                            font: 'inherit',
                                                        }}
                                                    >
                                                        {e ? (
                                                            <>
                                                                <div style={{ fontWeight: 700 }}>{e.subject.name}</div>
                                                                <div className="cell-muted" style={{ fontSize: 12 }}>
                                                                    {mode === 'class' ? (personName(e.teacher) || 'O‘qituvchisiz') : e.group.name}
                                                                    {e.room && mode !== 'room' ? ` · ${e.room.name}` : ''}
                                                                    {mode === 'room' && e.teacher ? ` · ${personName(e.teacher)}` : ''}
                                                                </div>
                                                            </>
                                                        ) : editable ? <span className="cell-muted" style={{ fontSize: 12 }}>+</span> : null}
                                                    </button>
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {editable && classSubjects.length > 0 && (
                    <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {classSubjects.map((cs) => {
                            const used = scheduledBySubject.get(cs.subject.id) ?? 0;
                            const ok = used === cs.hoursPerWeek;
                            return (
                                <span key={cs.subject.id} className={`badge ${ok ? 'badge-green' : used > cs.hoursPerWeek ? 'badge-expired' : 'badge-gray'}`} title="Jadvalda / rejada (haftasiga)">
                                    {cs.subject.name}: {used}/{cs.hoursPerWeek}
                                </span>
                            );
                        })}
                    </div>
                )}
                {editable && classSubjects.length === 0 && (
                    <div className="alert" style={{ marginTop: 12 }}>Bu sinfga fan biriktirilmagan — <Link href="/groups">Sinflar</Link> sahifasida «Fanlar» tugmasini bosing.</div>
                )}
            </PageBody>

            {cell && (
                <div className="modal-overlay" onClick={() => setCell(null)} role="presentation">
                    <div className="modal-panel group-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="cell-title">
                        <div className="modal-header">
                            <div>
                                <h2 id="cell-title" style={{ margin: 0, fontWeight: 700 }}>{selectedClass?.name} · {DAYS[cell.day - 1]}, {cell.period}-dars</h2>
                                <p className="group-modal__sub">{cell.entry ? 'Darsni o‘zgartirish' : 'Yangi dars'}</p>
                            </div>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCell(null)} aria-label="Yopish"><CloseIcon /></button>
                        </div>
                        <div className="group-modal__body">
                            {error && <div className="alert alert-error">{error}</div>}
                            <section className="group-modal__section">
                                <div>
                                    <label className="field-label">Fan <span className="req">*</span></label>
                                    <select className="select" value={cell.subjectId} onChange={(e) => pickSubject(e.target.value)}>
                                        {classSubjects.map((cs) => (
                                            <option key={cs.subject.id} value={cs.subject.id}>
                                                {cs.subject.name} ({scheduledBySubject.get(cs.subject.id) ?? 0}/{cs.hoursPerWeek})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="group-modal__row">
                                    <div>
                                        <label className="field-label">O‘qituvchi</label>
                                        <select className="select" value={cell.teacherId} onChange={(e) => setCell((c) => c && ({ ...c, teacherId: e.target.value }))}>
                                            <option value="">O‘qituvchisiz</option>
                                            {teachers.map((t) => <option key={t.id} value={t.id}>{personName(t)}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="field-label">Xona</label>
                                        <select className="select" value={cell.roomId} onChange={(e) => setCell((c) => c && ({ ...c, roomId: e.target.value }))}>
                                            <option value="">Xonasiz</option>
                                            {rooms.filter((r) => r.isActive || r.id === cell.roomId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                                        </select>
                                    </div>
                                </div>
                            </section>
                        </div>
                        <div className="group-modal__footer" style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
                            {cell.entry ? <button type="button" className="btn btn-secondary" onClick={deleteCell} disabled={saving}>Olib tashlash</button> : <span />}
                            <button type="button" className="btn btn-primary" onClick={saveCell} disabled={saving || !cell.subjectId}>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</button>
                        </div>
                    </div>
                </div>
            )}

            {bells && (
                <div className="modal-overlay" onClick={() => setBells(null)} role="presentation">
                    <div className="modal-panel group-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="bells-title">
                        <div className="modal-header">
                            <h2 id="bells-title" style={{ margin: 0, fontWeight: 700 }}>Qo‘ng‘iroq jadvali</h2>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBells(null)} aria-label="Yopish"><CloseIcon /></button>
                        </div>
                        <div className="group-modal__body">
                            {error && <div className="alert alert-error">{error}</div>}
                            {bells.map((b, i) => (
                                <div key={i} className="group-modal__row" style={{ alignItems: 'end' }}>
                                    <div>
                                        <label className="field-label">{i + 1}-dars boshlanishi</label>
                                        <input className="input" type="time" value={b.startTime} onChange={(e) => setBells((bs) => bs && bs.map((x, j) => j === i ? { ...x, startTime: e.target.value } : x))} />
                                    </div>
                                    <div>
                                        <label className="field-label">tugashi</label>
                                        <input className="input" type="time" value={b.endTime} onChange={(e) => setBells((bs) => bs && bs.map((x, j) => j === i ? { ...x, endTime: e.target.value } : x))} />
                                    </div>
                                </div>
                            ))}
                            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                                <button type="button" className="btn btn-secondary btn-sm" disabled={bells.length >= 12} onClick={() => setBells((bs) => bs && [...bs, { number: bs.length + 1, startTime: bs[bs.length - 1]?.endTime ?? '08:30', endTime: bs[bs.length - 1]?.endTime ?? '09:15' }])}>+ Dars</button>
                                <button type="button" className="btn btn-secondary btn-sm" disabled={bells.length <= 1} onClick={() => setBells((bs) => bs && bs.slice(0, -1))}>− Oxirgisi</button>
                            </div>
                        </div>
                        <div className="group-modal__footer">
                            <button type="button" className="btn btn-primary" onClick={saveBells} disabled={saving || bells.some((b) => !b.startTime || !b.endTime)}>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</button>
                        </div>
                    </div>
                </div>
            )}
        </PageShell>
    );
}
