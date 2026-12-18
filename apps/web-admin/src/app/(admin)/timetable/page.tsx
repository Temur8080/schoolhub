'use client';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { PageBody, PageShell } from '@/components/ui/DataTable';
import { FilterSelect, PageHeader, Tabs, Toolbar, type HeaderStat } from '@/components/ui/PageHeader';
import { FormSection, Modal } from '@/components/ui/Modal';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import { formatPersonName } from '@/lib/format-text';
import './timetable.css';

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
interface Subject { id: string; name: string; isActive: boolean }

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
    const [subjects, setSubjects] = useState<Subject[]>([]);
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
        if (canManage) {
            api<PersonRef[]>(`/organizations/${orgId}/teaching-staff`).then(setTeachers).catch(() => setTeachers([]));
            api<Subject[]>(`/organizations/${orgId}/subjects`).then(setSubjects).catch(() => setSubjects([]));
        }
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
    }
    useEffect(() => { load(); }, [orgId, mode, selected]);

    const grid = useMemo(() => {
        const m = new Map<string, Entry>();
        for (const e of data?.entries ?? []) m.set(`${e.dayOfWeek}:${e.periodNumber}`, e);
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
            setCell({ day, period, subjectId: subjects.find((x) => x.isActive)?.id ?? '', teacherId: '', roomId: selectedClass?.room?.id ?? '' });
        }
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
    const today = ((new Date().getDay() + 6) % 7) + 1; // Dushanba = 1
    const options = mode === 'class'
        ? classes.map((c) => ({ id: c.id, label: c.name }))
        : mode === 'teacher'
            ? (role === 'TEACHER' ? [{ id: user?.id ?? '', label: 'Mening darslarim' }] : teachers.map((t) => ({ id: t.id, label: personName(t) })))
            : rooms.map((r) => ({ id: r.id, label: r.name }));
    const selectedLabel = options.find((o) => o.id === selected)?.label ?? '';
    const selectedIdx = options.findIndex((o) => o.id === selected);
    const modeLabel = mode === 'class' ? 'Sinf' : mode === 'teacher' ? 'O‘qituvchi' : 'Xona';

    const entries = data?.entries ?? [];
    const lessonCount = entries.length;
    const freeSlots = Math.max(0, periods.length * usedDays - lessonCount);
    const todayCount = entries.filter((e) => e.dayOfWeek === today).length;
    const subjectCount = new Set(entries.map((e) => e.subject.id)).size;

    /** Hozir ketayotgan dars (bugungi ustunda ajratib ko‘rsatish uchun) */
    const nowMin = (() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })();
    const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return (h || 0) * 60 + (m || 0); };
    const currentPeriod = periods.find((p) => nowMin >= toMin(p.startTime) && nowMin < toMin(p.endTime))?.number ?? null;

    const [agendaDay, setAgendaDay] = useState(String(today <= 6 ? today : 1));

    const stats: HeaderStat[] = [
        { label: 'Haftalik darslar', value: lessonCount, hint: periods.length ? `${periods.length} ta dars kuniga` : 'qo‘ng‘iroqlar kiritilmagan', tone: 'primary' },
        { label: 'Bugun', value: todayCount, hint: today <= usedDays ? DAYS[today - 1] : 'dam olish kuni', tone: 'info' },
        { label: 'Bo‘sh soatlar', value: freeSlots, hint: `${usedDays} kunlik hafta`, tone: freeSlots > 0 ? 'warning' : 'success' },
        { label: 'Fanlar', value: subjectCount, hint: 'jadvaldagi fanlar', tone: 'violet' },
    ];

    function cellMeta(e: Entry) {
        return (
            <>
                {mode === 'class' ? (personName(e.teacher) || 'O‘qituvchisiz') : e.group.name}
                {e.room && mode !== 'room' ? ` · ${e.room.name}` : ''}
                {mode === 'room' && e.teacher ? ` · ${personName(e.teacher)}` : ''}
            </>
        );
    }

    return (
        <PageShell className="page-shell--timetable">
            <PageHeader
                title="Dars jadvali"
                description={selectedLabel ? `${modeLabel}: ${selectedLabel} · haftalik jadval` : 'Sinf, o‘qituvchi yoki xona bo‘yicha haftalik jadval'}
                actions={canManage ? (
                    <>
                    <a href="/jadval" target="_blank" rel="noopener" className="btn tt-monitor-btn" title="Kiosk ekranini yangi oynada ochish">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8" /><path d="M12 17v4" /></svg>
                        <span>Monitor</span>
                    </a>
                    <button type="button" className="btn btn-primary" onClick={openBells}>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 5v14" /><path d="M5 12h14" /></svg>
                        <span>Dars qo‘shish</span>
                    </button>
                    </>
                ) : undefined}
                stats={selected ? stats : undefined}
                tabs={(['class', 'teacher', 'room'] as ViewMode[])
                    .filter((m) => role !== 'TEACHER' || m !== 'room')
                    .map((m) => ({ value: m, label: m === 'class' ? 'Sinf bo‘yicha' : m === 'teacher' ? 'O‘qituvchi bo‘yicha' : 'Xona bo‘yicha' }))}
                tab={mode}
                onTab={(m) => changeMode(m as ViewMode)}
            />
            <PageBody>
                {error && !cell && !bells && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
                {data && !data.academicYearId && (
                    <div className="alert" style={{ marginBottom: 12 }}>Joriy o‘quv yili yo‘q — <Link href="/academics">O‘quv jarayoni</Link> sahifasida kiriting.</div>
                )}

                <section className="panel panel--flush tt-panel">
                    <Toolbar
                        end={(
                            <div className="tt-legend">
                                <span className="tt-legend__item"><span className="tt-legend__sw is-today" />Bugun</span>
                                {currentPeriod != null && today <= usedDays && <span className="tt-legend__item"><span className="tt-legend__sw is-now" />Hozirgi dars</span>}
                            </div>
                        )}
                    >
                        <div className="tt-picker">
                            <button type="button" className="tt-picker__nav" aria-label="Oldingisi" title="Oldingisi" disabled={selectedIdx <= 0} onClick={() => setSelected(options[selectedIdx - 1].id)}>
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
                            </button>
                            <FilterSelect label={modeLabel} value={selected} onChange={setSelected}>
                                {!options.length && <option value="">—</option>}
                                {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                            </FilterSelect>
                            <button type="button" className="tt-picker__nav" aria-label="Keyingisi" title="Keyingisi" disabled={selectedIdx < 0 || selectedIdx >= options.length - 1} onClick={() => setSelected(options[selectedIdx + 1].id)}>
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
                            </button>
                        </div>
                        {periods.length > 0 && (
                            <span className="tt-span">
                                {periods[0].startTime}–{periods[periods.length - 1].endTime}
                                {editable ? ' · katakni bosib darsni qo‘shing yoki o‘zgartiring' : ''}
                            </span>
                        )}
                    </Toolbar>

                    {!selected ? (
                        <div className="tt-empty">
                            <p>{mode === 'class' ? 'Faol sinflar yo‘q.' : mode === 'teacher' ? 'O‘qituvchilar topilmadi.' : 'Xonalar yo‘q.'}</p>
                            {canManage && mode === 'class' && <Link href="/groups" className="btn btn-primary btn-sm"><span>Sinf qo‘shish</span></Link>}
                            {canManage && mode === 'room' && <Link href="/rooms" className="btn btn-primary btn-sm"><span>Xona qo‘shish</span></Link>}
                        </div>
                    ) : periods.length === 0 ? (
                        <div className="tt-empty">
                            <p>{data && data.academicYearId ? 'Qo‘ng‘iroq vaqtlari kiritilmagan.' : 'Jadval yuklanmoqda…'}</p>
                            {canManage && data && data.academicYearId && (
                                <button type="button" className="btn btn-primary btn-sm" onClick={openBells}><span>Qo‘ng‘iroqlarni kiritish</span></button>
                            )}
                        </div>
                    ) : (
                        <>
                            <div className="tt-scroll">
                                <table className="tt-grid">
                                    <thead>
                                        <tr>
                                            <th className="tt-grid__corner">Dars</th>
                                            {DAYS.slice(0, usedDays).map((d, i) => (
                                                <th key={d} className={i + 1 === today ? 'is-today' : undefined}>
                                                    <span className="tt-day">{d}</span>
                                                    {i + 1 === today && <span className="tt-today-dot">Bugun</span>}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {periods.map((p) => (
                                            <tr key={p.number} className={p.number === currentPeriod ? 'is-now' : undefined}>
                                                <td className="tt-period">
                                                    <span className="tt-period__num">{p.number}</span>
                                                    <span className="tt-period__time"><b>{p.startTime}</b><span>{p.endTime}</span></span>
                                                </td>
                                                {DAYS.slice(0, usedDays).map((_, i) => {
                                                    const day = i + 1;
                                                    const e = grid.get(`${day}:${p.number}`);
                                                    const noTeacher = mode === 'class' && e && !e.teacher;
                                                    const isNow = day === today && p.number === currentPeriod;
                                                    return (
                                                        <td key={day} className={`${day === today ? 'is-today' : ''}${isNow ? ' is-now' : ''}`}>
                                                            <button
                                                                type="button"
                                                                onClick={() => openCell(day, p.number)}
                                                                disabled={!editable}
                                                                aria-label={`${DAYS[i]}, ${p.number}-dars${e ? `: ${e.subject.name}` : ''}`}
                                                                className={`tt-cell ${e ? 'is-filled' : 'is-empty'}`}
                                                                style={e ? ({ '--subject': e.subject.color || 'var(--text-muted)' } as React.CSSProperties) : undefined}
                                                            >
                                                                {e ? (
                                                                    <>
                                                                        <div className="tt-cell__subject">{e.subject.name}</div>
                                                                        <div className={`tt-cell__meta${noTeacher ? ' is-warn' : ''}`}>{cellMeta(e)}</div>
                                                                    </>
                                                                ) : editable ? '+' : null}
                                                            </button>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {/* Telefon: kun bo‘yicha ro‘yxat */}
                            <div className="tt-agenda">
                                <Tabs
                                    size="sm"
                                    tabs={DAYS.slice(0, usedDays).map((d, i) => ({ value: String(i + 1), label: i + 1 === today ? `${d.slice(0, 3)} •` : d.slice(0, 3), count: entries.filter((x) => x.dayOfWeek === i + 1).length }))}
                                    value={agendaDay}
                                    onChange={setAgendaDay}
                                />
                                <div className="tt-agenda__list">
                                    {periods.map((p) => {
                                        const day = Number(agendaDay);
                                        const e = grid.get(`${day}:${p.number}`);
                                        return (
                                            <button
                                                key={p.number}
                                                type="button"
                                                disabled={!editable}
                                                onClick={() => openCell(day, p.number)}
                                                className={`tt-agenda__row${e ? ' is-filled' : ''}${day === today && p.number === currentPeriod ? ' is-now' : ''}`}
                                                style={e ? ({ '--subject': e.subject.color || 'var(--text-muted)' } as React.CSSProperties) : undefined}
                                            >
                                                <span className="tt-agenda__time"><b>{p.number}</b>{p.startTime}</span>
                                                {e ? (
                                                    <span className="tt-agenda__body">
                                                        <span className="tt-cell__subject">{e.subject.name}</span>
                                                        <span className="tt-cell__meta">{cellMeta(e)}</span>
                                                    </span>
                                                ) : (
                                                    <span className="tt-agenda__body is-empty">{editable ? '+ Dars qo‘shish' : 'Bo‘sh'}</span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </>
                    )}

                </section>

            </PageBody>

            {cell && (
                <Modal
                    title={`${DAYS[cell.day - 1]}, ${cell.period}-dars`}
                    subtitle={`${selectedClass?.name ?? ''} · ${cell.entry ? 'darsni o‘zgartirish' : 'yangi dars'}${periods.find((p) => p.number === cell.period) ? ` · ${periods.find((p) => p.number === cell.period)!.startTime}–${periods.find((p) => p.number === cell.period)!.endTime}` : ''}`}
                    onClose={() => setCell(null)}
                    closeDisabled={saving}
                    size="sm"
                    footer={(
                        <>
                            {cell.entry && <button type="button" className="btn btn-danger" onClick={deleteCell} disabled={saving}>Olib tashlash</button>}
                            <button type="button" className="btn btn-secondary" onClick={() => setCell(null)} disabled={saving}>Bekor</button>
                            <button type="button" className="btn btn-primary" onClick={saveCell} disabled={saving || !cell.subjectId}>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</button>
                        </>
                    )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    <FormSection>
                        <div>
                            <label className="field-label">Fan <span className="req">*</span></label>
                            {subjects.length === 0 ? (
                                <div className="alert" style={{ marginTop: 6 }}>
                                    Fanlar yo‘q — avval <Link href="/academics?tab=fanlar">O‘quv jarayoni → Fanlar</Link> bo‘limida qo‘shing.
                                </div>
                            ) : (
                                <select className="select" value={cell.subjectId} onChange={(e) => setCell((c) => c && ({ ...c, subjectId: e.target.value }))}>
                                    {subjects.filter((x) => x.isActive || x.id === cell.subjectId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                                </select>
                            )}
                        </div>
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
                    </FormSection>
                </Modal>
            )}

            {bells && (
                <Modal
                    title="Qo‘ng‘iroq jadvali"
                    subtitle={`${bells.length} ta dars · barcha sinflar uchun umumiy`}
                    onClose={() => setBells(null)}
                    closeDisabled={saving}
                    size="sm"
                    autoFocus={false}
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={() => setBells(null)} disabled={saving}>Bekor</button>
                            <button type="button" className="btn btn-primary" onClick={saveBells} disabled={saving || bells.some((b) => !b.startTime || !b.endTime)}>{saving ? 'Saqlanmoqda...' : 'Saqlash'}</button>
                        </>
                    )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    <div className="bell-list">
                        <div className="bell-list__head" aria-hidden><span>Dars</span><span>Boshlanishi</span><span>Tugashi</span></div>
                        {bells.map((b, i) => (
                            <div key={i} className="bell-list__row">
                                <span className="bell-list__num">{i + 1}</span>
                                <input className="input" type="time" aria-label={`${i + 1}-dars boshlanishi`} value={b.startTime} onChange={(e) => setBells((bs) => bs && bs.map((x, j) => j === i ? { ...x, startTime: e.target.value } : x))} />
                                <input className="input" type="time" aria-label={`${i + 1}-dars tugashi`} value={b.endTime} onChange={(e) => setBells((bs) => bs && bs.map((x, j) => j === i ? { ...x, endTime: e.target.value } : x))} />
                            </div>
                        ))}
                        <div className="bell-list__actions">
                            <button type="button" className="assign-list__add" disabled={bells.length >= 12} onClick={() => setBells((bs) => bs && [...bs, { number: bs.length + 1, startTime: bs[bs.length - 1]?.endTime ?? '08:30', endTime: bs[bs.length - 1]?.endTime ?? '09:15' }])}>+ Dars qo‘shish</button>
                            <button type="button" className="btn btn-secondary btn-sm" disabled={bells.length <= 1} onClick={() => setBells((bs) => bs && bs.slice(0, -1))}>Oxirgisini olib tashlash</button>
                        </div>
                    </div>
                </Modal>
            )}
        </PageShell>
    );
}
