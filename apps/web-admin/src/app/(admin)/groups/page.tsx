'use client';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { FilterSelect, PageHeader, SearchInput, Toolbar } from '@/components/ui/PageHeader';
import './groups2.css';
import { RowActions } from '@/components/ui/RowActions';
import { formatPersonName } from '@/lib/format-text';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { GroupPlacements, type PlacementList } from '@/components/MixedClasses';

function IconContract() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
            <line x1="16" y1="13" x2="8" y2="13"/>
            <line x1="16" y1="17" x2="8" y2="17"/>
        </svg>
    );
}

function IconArchive() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="4" width="18" height="4" rx="1" />
            <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" />
            <path d="M10 12h4" />
        </svg>
    );
}
function IconRestore() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 12a9 9 0 1 0 3-6.7" />
            <polyline points="3 4 3 10 9 10" />
        </svg>
    );
}
function IconMix() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M16 3h5v5" /><path d="M4 20 21 3" /><path d="M21 16v5h-5" /><path d="M15 15l6 6" /><path d="M4 4l5 5" />
        </svg>
    );
}

interface PersonRef {
    id: string;
    firstName: string;
    lastName: string;
    role?: string;
}

interface SchoolClass {
    endDate?: string | null;
    id: string;
    name: string;
    gradeLevel?: number | null;
    letter?: string | null;
    maxStudents: number;
    monthlyFee?: string | number | null;
    isActive?: boolean;
    leader?: PersonRef | null;
    academicYear?: { id: string; name: string; isCurrent: boolean } | null;
    room?: { id: string; name: string } | null;
    _count: { students: number; subjects?: number };
}

interface AcademicYear { id: string; name: string; isCurrent: boolean }
interface Room { id: string; name: string; isActive: boolean }

const GRADES = Array.from({ length: 11 }, (_, i) => i + 1);
const EMPTY_FORM = {
    gradeLevel: '' as number | '',
    letter: 'A',
    name: '',
    academicYearId: '',
    roomId: '',
    leaderId: '',
    maxStudents: 30,
    monthlyFee: '',
};

function personName(p?: PersonRef | null) {
    if (!p) return '';
    return formatPersonName(`${p.firstName} ${p.lastName}`.trim());
}

export default function ClassesPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const role = user?.role ?? '';
    const canManage = ['DIRECTOR', 'MODERATOR', 'HEAD_TEACHER', 'SUPER_ADMIN'].includes(role);
    const canSendContract = ['DIRECTOR', 'MODERATOR', 'CLASS_TEACHER', 'SUPER_ADMIN'].includes(role);
    const { branchQuery } = useBranchContext();

    const [classes, setClasses] = useState<SchoolClass[]>([]);
    const [years, setYears] = useState<AcademicYear[]>([]);
    const [rooms, setRooms] = useState<Room[]>([]);
    const [classTeachers, setClassTeachers] = useState<PersonRef[]>([]);

    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const [yearFilter, setYearFilter] = useState('');
    const [gradeFilter, setGradeFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState<'active' | 'completed' | ''>('active');
    const [sendingId, setSendingId] = useState<string | null>(null);
    /** Sinfni yopish / qayta ochish oynasi */
    const [statusChange, setStatusChange] = useState<null | { cls: SchoolClass; action: 'close' | 'reopen' }>(null);
    const [statusAck, setStatusAck] = useState(false);

    const [editing, setEditing] = useState<SchoolClass | 'new' | null>(null);
    /** Aralash o‘qish: sozlama holati va sinf bo‘yicha (ketadigan + keladigan) soni */
    const [mixed, setMixed] = useState<{ enabled: boolean; counts: Record<string, number> } | null>(null);
    const [mixedFor, setMixedFor] = useState<SchoolClass | null>(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);

    /** Ko‘rinish: kartalar yoki jadval (brauzerda eslab qolinadi) */
    const [view, setView] = useState<'cards' | 'table'>('cards');
    useEffect(() => {
        try {
            const saved = window.localStorage.getItem('groups:view');
            if (saved === 'table' || saved === 'cards') setView(saved);
        }
        catch { /* localStorage yo‘q */ }
    }, []);
    function changeView(v: 'cards' | 'table') {
        setView(v);
        try { window.localStorage.setItem('groups:view', v); }
        catch { /* localStorage yo‘q */ }
    }

    function load() {
        if (!orgId) return;
        const params = new URLSearchParams();
        if (branchQuery.startsWith('?')) {
            new URLSearchParams(branchQuery.slice(1)).forEach((v, k) => params.set(k, v));
        }
        params.set('status', 'confirmed');
        api<SchoolClass[]>(`/organizations/${orgId}/groups?${params}`)
            .then(setClasses)
            .catch((e) => setError(e instanceof Error ? e.message : 'Sinflar yuklanmadi'));
        api<AcademicYear[]>(`/organizations/${orgId}/academic-years`).then(setYears).catch(() => setYears([]));
        if (canManage) {
            api<Room[]>(`/organizations/${orgId}/rooms`).then(setRooms).catch(() => setRooms([]));
            api<PersonRef[]>(`/organizations/${orgId}/groups/leader-candidates${branchQuery}`).then(setClassTeachers).catch(() => setClassTeachers([]));
            loadMixed();
        }
    }

    function loadMixed() {
        if (!orgId) return;
        api<PlacementList>(`/organizations/${orgId}/placements`)
            .then((res) => {
                const counts: Record<string, number> = {};
                for (const p of res.items) {
                    counts[p.group.id] = (counts[p.group.id] ?? 0) + 1;
                    if (p.homeGroup) counts[p.homeGroup.id] = (counts[p.homeGroup.id] ?? 0) + 1;
                }
                setMixed({ enabled: res.enabled, counts });
            })
            .catch(() => setMixed(null));
    }

    useEffect(() => { load(); }, [orgId, branchQuery]);

    const currentYearId = useMemo(() => years.find((y) => y.isCurrent)?.id ?? '', [years]);
    useEffect(() => {
        if (!yearFilter && currentYearId) setYearFilter(currentYearId);
    }, [currentYearId]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return classes.filter((c) => {
            const active = c.isActive !== false;
            if (statusFilter === 'active' && !active) return false;
            if (statusFilter === 'completed' && active) return false;
            if (yearFilter && c.academicYear?.id !== yearFilter) return false;
            if (gradeFilter && String(c.gradeLevel ?? '') !== gradeFilter) return false;
            if (!q) return true;
            return [c.name, personName(c.leader), c.room?.name].filter(Boolean).join(' ').toLowerCase().includes(q);
        });
    }, [classes, query, statusFilter, yearFilter, gradeFilter]);

    const studentTotal = useMemo(() => filtered.reduce((s, c) => s + c._count.students, 0), [filtered]);

    function openCreate() {
        setEditing('new');
        setForm({ ...EMPTY_FORM, academicYearId: currentYearId });
        setError('');
    }

    function openEdit(c: SchoolClass) {
        setEditing(c);
        setForm({
            gradeLevel: c.gradeLevel ?? '',
            letter: c.letter ?? '',
            name: c.gradeLevel ? '' : c.name,
            academicYearId: c.academicYear?.id ?? '',
            roomId: c.room?.id ?? '',
            leaderId: c.leader?.id ?? '',
            maxStudents: c.maxStudents,
            monthlyFee: c.monthlyFee != null ? String(Math.round(Number(c.monthlyFee))) : '',
        });
        setError('');
    }

    const previewName = form.gradeLevel
        ? (form.letter.trim() ? `${form.gradeLevel}-${form.letter.trim().toUpperCase()}` : `${form.gradeLevel}-sinf`)
        : form.name.trim();

    async function saveClass() {
        if (!orgId || !editing) return;
        setSaving(true);
        setError('');
        const body = {
            ...(form.gradeLevel ? { gradeLevel: Number(form.gradeLevel), letter: form.letter.trim() } : { name: form.name.trim() }),
            academicYearId: form.academicYearId,
            roomId: form.roomId,
            leaderId: form.leaderId,
            maxStudents: Number(form.maxStudents) || 30,
            monthlyFee: form.monthlyFee.trim() ? Number(form.monthlyFee) : null,
        };
        try {
            if (editing === 'new') {
                await api(`/organizations/${orgId}/groups`, { method: 'POST', body: JSON.stringify(body) });
            }
            else {
                await api(`/organizations/${orgId}/groups/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
            }
            setEditing(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlanmadi');
        }
        finally {
            setSaving(false);
        }
    }

    function askStatusChange(cls: SchoolClass, action: 'close' | 'reopen') {
        setError('');
        setStatusAck(false);
        setStatusChange({ cls, action });
    }

    async function applyStatusChange() {
        if (!orgId || !statusChange) return;
        const { cls, action } = statusChange;
        setSaving(true);
        setError('');
        try {
            if (action === 'close') await api(`/organizations/${orgId}/groups/${cls.id}`, { method: 'DELETE' });
            else await api(`/organizations/${orgId}/groups/${cls.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
            setStatusChange(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Holat o‘zgarmadi');
        }
        finally {
            setSaving(false);
        }
    }

    async function sendContract(c: SchoolClass) {
        if (!orgId || !canSendContract || c.isActive === false) return;
        if (!await confirmDialog(`«${c.name}» sinfidagi o‘quvchilarga shartnoma yuborilsinmi? Fayli yuklanmaganlar o‘tkazib yuboriladi.`)) return;
        setSendingId(c.id);
        setError('');
        try {
            const res = await api<{ sent: number; skipped: number }>(
                `/organizations/${orgId}/groups/${c.id}/contracts`,
                { method: 'POST', body: JSON.stringify({}) },
            );
            alert(`Yuborildi: ${res.sent ?? 0} · O‘tkazib yuborildi: ${res.skipped ?? 0}`);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Shartnoma yuborilmadi');
        }
        finally {
            setSendingId(null);
        }
    }

    const statusCounts = useMemo(() => {
        let active = 0;
        let completed = 0;
        for (const c of classes) {
            if (yearFilter && c.academicYear?.id !== yearFilter) continue;
            if (c.isActive !== false) active += 1; else completed += 1;
        }
        return { active, completed, all: active + completed };
    }, [classes, yearFilter]);
    const capacityTotal = useMemo(() => filtered.reduce((s, c) => s + (c.maxStudents || 0), 0), [filtered]);
    const avgFill = capacityTotal > 0 ? Math.round((studentTotal / capacityTotal) * 100) : 0;
    const noLeader = useMemo(() => filtered.filter((c) => !c.leader).length, [filtered]);
    const hasFilters = !!query || !!gradeFilter || (!!yearFilter && yearFilter !== currentYearId);
    function clearFilters() {
        setQuery('');
        setGradeFilter('');
        setYearFilter(currentYearId);
    }

    function renderActions(c: SchoolClass) {
        const active = c.isActive !== false;
        return (
            <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                {canSendContract && active && (
                    <button type="button" className="icon-btn icon-btn-schedule" disabled={sendingId === c.id} title="Sinfga shartnoma yuborish" aria-label="Shartnoma yuborish" onClick={() => void sendContract(c)}>
                        {sendingId === c.id ? <span className="icon-btn__spin" aria-hidden /> : <IconContract />}
                    </button>
                )}
                {canManage && mixed && (mixed.enabled || mixed.counts[c.id]) ? (
                    <button
                        type="button"
                        className="icon-btn icon-btn-schedule grp-mix-btn"
                        title={`Aralash o‘qish${mixed.counts[c.id] ? ` · ${mixed.counts[c.id]} ta o‘quvchi` : ''}`}
                        aria-label={`${c.name} — aralash o‘qish`}
                        onClick={() => setMixedFor(c)}
                    >
                        <IconMix />
                        {mixed.counts[c.id] ? <span className="grp-mix-btn__count">{mixed.counts[c.id]}</span> : null}
                    </button>
                ) : null}
                {canManage && (
                    <>
                        <RowActions onEdit={() => openEdit(c)} showDelete={false} />
                        {active ? (
                            <button type="button" className="icon-btn icon-btn-archive" title="Sinfni yopish" aria-label={`${c.name} sinfini yopish`} onClick={() => askStatusChange(c, 'close')}>
                                <IconArchive />
                            </button>
                        ) : (
                            <button type="button" className="icon-btn icon-btn-restore" title="Sinfni qayta ochish" aria-label={`${c.name} sinfini qayta ochish`} onClick={() => askStatusChange(c, 'reopen')}>
                                <IconRestore />
                            </button>
                        )}
                    </>
                )}
            </div>
        );
    }

    function fillTone(pct: number) {
        if (pct > 100) return 'danger';
        if (pct >= 90) return 'warning';
        return 'ok';
    }

    const toolbar = (
        <Toolbar
            end={(
                <>
                    {hasFilters && <button type="button" className="tb__clear" onClick={clearFilters}>Filtrlarni tozalash</button>}
                    <div className="grp-view" role="group" aria-label="Ko‘rinish">
                        <button type="button" className={`grp-view__btn${view === 'cards' ? ' is-active' : ''}`} aria-pressed={view === 'cards'} title="Kartalar" onClick={() => changeView('cards')}>
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
                        </button>
                        <button type="button" className={`grp-view__btn${view === 'table' ? ' is-active' : ''}`} aria-pressed={view === 'table'} title="Jadval" onClick={() => changeView('table')}>
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" /></svg>
                        </button>
                    </div>
                </>
            )}
        >
            <SearchInput value={query} onChange={setQuery} placeholder="Sinf, rahbar yoki xona…" />
            <FilterSelect label="O‘quv yili" value={yearFilter} onChange={setYearFilter}>
                <option value="">Barchasi</option>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? ' (joriy)' : ''}</option>)}
            </FilterSelect>
            <FilterSelect label="Daraja" value={gradeFilter} onChange={setGradeFilter}>
                <option value="">Barchasi</option>
                {GRADES.map((g) => <option key={g} value={String(g)}>{g}-sinflar</option>)}
            </FilterSelect>
        </Toolbar>
    );

    const emptyText = classes.length === 0 ? 'Hali sinflar yo‘q' : 'Filtr bo‘yicha sinf topilmadi';

    return (
        <PageShell className="page-shell--groups">
            <PageHeader
                title="Sinflar"
                description={`${filtered.length} ta sinf · ${studentTotal} o‘quvchi`}
                actions={canManage ? (
                    <button type="button" className="btn btn-primary" onClick={openCreate}>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
                        <span>Sinf qo‘shish</span>
                    </button>
                ) : undefined}
                stats={[
                    { label: 'Sinflar', value: filtered.length, hint: statusFilter === 'active' ? 'faol sinflar' : statusFilter === 'completed' ? 'yopilgan sinflar' : 'barcha sinflar', tone: 'primary' },
                    { label: 'O‘quvchilar', value: studentTotal, hint: `${capacityTotal} o‘rin`, tone: 'info' },
                    { label: 'O‘rtacha to‘lganlik', value: <>{avgFill}<small>%</small></>, hint: `${Math.max(capacityTotal - studentTotal, 0)} ta bo‘sh o‘rin`, tone: avgFill > 100 ? 'danger' : avgFill >= 90 ? 'warning' : 'success' },
                    { label: 'Rahbarsiz', value: noLeader, hint: noLeader ? 'sinf rahbari biriktirilmagan' : 'hammasiga biriktirilgan', tone: noLeader ? 'warning' : 'neutral' },
                ]}
                tabs={[
                    { value: 'active', label: 'Faol', count: statusCounts.active },
                    { value: 'completed', label: 'Yopilgan', count: statusCounts.completed },
                    { value: '', label: 'Barchasi', count: statusCounts.all },
                ]}
                tab={statusFilter}
                onTab={(t) => setStatusFilter(t as 'active' | 'completed' | '')}
            />
            <PageBody>
                {error && !editing && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
                {canManage && years.length === 0 && (
                    <div className="alert" style={{ marginBottom: 12 }}>
                        Avval <Link href="/academics">O‘quv jarayoni</Link> sahifasida o‘quv yili, fanlar va xonalarni kiriting.
                    </div>
                )}
                {view === 'table' ? (
                    <DataTable toolbar={toolbar} footer={`${filtered.length} / ${classes.length} sinf`}>
                        <thead>
                            <tr>
                                <th>Sinf</th>
                                <th>O‘quv yili</th>
                                <th>Xona</th>
                                <th>Sinf rahbari</th>
                                <th>O‘quvchilar</th>
                                <th>Holat</th>
                                <th className="col-actions">Amallar</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map((c) => {
                                const active = c.isActive !== false;
                                const pct = c.maxStudents > 0 ? Math.round((c._count.students / c.maxStudents) * 100) : 0;
                                return (
                                    <tr key={c.id}>
                                        <td>
                                            <Link href={`/students?groupId=${encodeURIComponent(c.id)}`} className="cell-primary" style={{ textDecoration: 'none' }} title="Sinf o‘quvchilari">
                                                {c.name}
                                            </Link>
                                        </td>
                                        <td className="cell-muted">
                                            {c.academicYear?.name ?? '—'}
                                            {c.monthlyFee != null ? <div>{Math.round(Number(c.monthlyFee)).toLocaleString('ru-RU')} so‘m/oy</div> : null}
                                        </td>
                                        <td>{c.room?.name ?? <span className="cell-muted">—</span>}</td>
                                        <td>{c.leader ? personName(c.leader) : <span className="cell-muted">Biriktirilmagan</span>}</td>
                                        <td style={{ minWidth: 160 }}>
                                            <div className={`grp-bar grp-bar--${fillTone(pct)}`}><span style={{ width: `${Math.min(pct, 100)}%` }} /></div>
                                            <div className="cell-muted" style={{ marginTop: 6 }}>{c._count.students} / {c.maxStudents}</div>
                                        </td>
                                        <td>
                                            <span className={`badge ${active ? 'badge-green' : 'badge-gray'}`} title={active ? 'Sinf joriy o‘quv jarayonida' : `Yopilgan${c.endDate ? ` · ${String(c.endDate).slice(0, 10).split('-').reverse().join('.')}` : ''}`}>
                                                {active ? 'Faol' : 'Yopilgan'}
                                            </span>
                                        </td>
                                        <td className="col-actions">{renderActions(c)}</td>
                                    </tr>
                                );
                            })}
                            {!filtered.length && (
                                <tr><td colSpan={7} className="empty empty--state">{emptyText}</td></tr>
                            )}
                        </tbody>
                    </DataTable>
                ) : (
                    <section className="panel panel--flush grp-panel">
                        {toolbar}
                        {filtered.length === 0 ? (
                            <div className="grp-empty">
                                <p>{emptyText}</p>
                                {canManage && classes.length === 0 && (
                                    <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><span>Birinchi sinfni qo‘shish</span></button>
                                )}
                                {classes.length > 0 && hasFilters && (
                                    <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}><span>Filtrlarni tozalash</span></button>
                                )}
                            </div>
                        ) : (
                            <div className="grp-grid">
                                {filtered.map((c) => {
                                    const active = c.isActive !== false;
                                    const pct = c.maxStudents > 0 ? Math.round((c._count.students / c.maxStudents) * 100) : 0;
                                    const free = c.maxStudents - c._count.students;
                                    return (
                                        <article key={c.id} className={`grp-card${active ? '' : ' is-closed'}`}>
                                            <header className="grp-card__head">
                                                <Link href={`/students?groupId=${encodeURIComponent(c.id)}`} className="grp-card__badge" title="Sinf o‘quvchilari">
                                                    {c.gradeLevel ? <>{c.gradeLevel}<small>{(c.letter ?? '').toUpperCase()}</small></> : c.name.slice(0, 2).toUpperCase()}
                                                </Link>
                                                <div className="grp-card__titles">
                                                    <Link href={`/students?groupId=${encodeURIComponent(c.id)}`} className="grp-card__name">{c.name}</Link>
                                                    <span className="grp-card__year">{c.academicYear?.name ?? 'O‘quv yili yo‘q'}</span>
                                                </div>
                                                <span className={`chip ${active ? 'chip--success' : ''}`} title={active ? 'Sinf joriy o‘quv jarayonida' : `Yopilgan${c.endDate ? ` · ${String(c.endDate).slice(0, 10).split('-').reverse().join('.')}` : ''}`}>
                                                    {active ? 'Faol' : 'Yopilgan'}
                                                </span>
                                            </header>

                                            <div className="grp-card__leader">
                                                <span className="grp-card__avatar" aria-hidden>
                                                    {c.leader ? `${c.leader.firstName?.[0] ?? ''}${c.leader.lastName?.[0] ?? ''}`.toUpperCase() : '?'}
                                                </span>
                                                <div>
                                                    <span className="grp-card__label">Sinf rahbari</span>
                                                    <span className={c.leader ? 'grp-card__value' : 'grp-card__value is-muted'}>{c.leader ? personName(c.leader) : 'Biriktirilmagan'}</span>
                                                </div>
                                            </div>

                                            <div className="grp-card__fill">
                                                <div className="grp-card__fill-row">
                                                    <span><b>{c._count.students}</b> / {c.maxStudents} o‘quvchi</span>
                                                    <span className={`grp-card__pct grp-card__pct--${fillTone(pct)}`}>{pct}%</span>
                                                </div>
                                                <div className={`grp-bar grp-bar--${fillTone(pct)}`}><span style={{ width: `${Math.min(pct, 100)}%` }} /></div>
                                                <span className="grp-card__free">{free >= 0 ? `${free} ta bo‘sh o‘rin` : `${-free} ta ortiqcha`}</span>
                                            </div>

                                            <div className="grp-card__meta">
                                                <span className="grp-card__meta-item" title="Xona">
                                                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" /><path d="M14 12h.01" /></svg>
                                                    {c.room?.name ?? 'Xona yo‘q'}
                                                </span>
                                                {c.monthlyFee != null && (
                                                    <span className="grp-card__meta-item" title="Oylik to‘lov">
                                                        {Math.round(Number(c.monthlyFee)).toLocaleString('ru-RU')} so‘m/oy
                                                    </span>
                                                )}
                                            </div>

                                            <footer className="grp-card__foot">
                                                <Link href={`/students?groupId=${encodeURIComponent(c.id)}`} className="btn btn-ghost btn-sm"><span>O‘quvchilar</span></Link>
                                                {renderActions(c)}
                                            </footer>
                                        </article>
                                    );
                                })}
                            </div>
                        )}
                        <div className="grp-foot">{filtered.length} / {classes.length} sinf</div>
                    </section>
                )}
            </PageBody>

            {editing && (
                <Modal
                    title={editing === 'new' ? 'Yangi sinf' : 'Sinfni tahrirlash'}
                    subtitle={previewName || 'Sinf darajasi va harfini tanlang'}
                    onClose={() => setEditing(null)}
                    closeDisabled={saving}
                    size="md"
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={saving}>Bekor</button>
                            <button type="button" className="btn btn-primary" onClick={saveClass} disabled={saving || !previewName}>
                                {saving ? 'Saqlanmoqda...' : editing === 'new' ? 'Sinf yaratish' : 'Saqlash'}
                            </button>
                        </>
                    )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    <FormSection title="Sinf">
                        <FormRow>
                            <div>
                                <label className="field-label">Sinf <span className="req">*</span></label>
                                <select className="select" value={form.gradeLevel === '' ? '' : String(form.gradeLevel)} onChange={(e) => setForm((f) => ({ ...f, gradeLevel: e.target.value ? Number(e.target.value) : '' }))}>
                                    <option value="">Boshqa (nom bilan)</option>
                                    {GRADES.map((g) => <option key={g} value={g}>{g}-sinf</option>)}
                                </select>
                            </div>
                            {form.gradeLevel ? (
                                <div>
                                    <label className="field-label">Harfi</label>
                                    <input className="input" maxLength={4} value={form.letter} onChange={(e) => setForm((f) => ({ ...f, letter: e.target.value }))} placeholder="A" />
                                </div>
                            ) : (
                                <div>
                                    <label className="field-label">Nomi <span className="req">*</span></label>
                                    <input className="input" maxLength={60} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Masalan: Tayyorlov sinfi" />
                                </div>
                            )}
                        </FormRow>
                        <FormRow>
                            <div>
                                <label className="field-label">O‘quv yili</label>
                                <select className="select" value={form.academicYearId} onChange={(e) => setForm((f) => ({ ...f, academicYearId: e.target.value }))}>
                                    <option value="">—</option>
                                    {years.map((y) => <option key={y.id} value={y.id}>{y.name}{y.isCurrent ? ' (joriy)' : ''}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="field-label">Xona</label>
                                <select className="select" value={form.roomId} onChange={(e) => setForm((f) => ({ ...f, roomId: e.target.value }))}>
                                    <option value="">—</option>
                                    {rooms.filter((r) => r.isActive || r.id === form.roomId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                                </select>
                            </div>
                        </FormRow>
                    </FormSection>
                    <FormSection title="Boshqaruv va to‘lov">
                        <div>
                            <label className="field-label">Sinf rahbari</label>
                            <select className="select" value={form.leaderId} onChange={(e) => setForm((f) => ({ ...f, leaderId: e.target.value }))}>
                                <option value="">Biriktirilmagan</option>
                                {classTeachers.map((t) => <option key={t.id} value={t.id}>{personName(t)}</option>)}
                            </select>
                        </div>
                        <FormRow>
                            <div>
                                <label className="field-label">Maks. o‘quvchilar</label>
                                <input className="input" type="number" min={1} max={40} value={form.maxStudents} onChange={(e) => setForm((f) => ({ ...f, maxStudents: Number(e.target.value) }))} />
                            </div>
                            <div>
                                <label className="field-label">Oylik to‘lov (so‘m)</label>
                                <MoneyInput className="input" placeholder="Belgilanmagan" value={form.monthlyFee} onChange={(monthlyFee) => setForm((f) => ({ ...f, monthlyFee }))} />
                            </div>
                        </FormRow>
                    </FormSection>
                </Modal>
            )}

            {statusChange && (() => {
                const { cls, action } = statusChange;
                const n = cls._count.students;
                const closing = action === 'close';
                const needsAck = closing && n > 0;
                return (
                    <Modal
                        title={closing ? `${cls.name} sinfini yopish` : `${cls.name} sinfini qayta ochish`}
                        subtitle={cls.academicYear?.name ? `${cls.academicYear.name} o‘quv yili` : undefined}
                        onClose={() => setStatusChange(null)}
                        closeDisabled={saving}
                        size="sm"
                        tone={closing ? 'danger' : undefined}
                        autoFocus={false}
                        footer={(
                            <>
                                <button type="button" className="btn btn-secondary" onClick={() => setStatusChange(null)} disabled={saving}>Bekor qilish</button>
                                <button type="button" className={`btn ${closing ? 'btn-danger' : 'btn-primary'}`} onClick={() => void applyStatusChange()} disabled={saving || (needsAck && !statusAck)}>
                                    {saving ? 'Bajarilmoqda...' : closing ? 'Sinfni yopish' : 'Qayta ochish'}
                                </button>
                            </>
                        )}
                    >
                        {error && <div className="alert alert-error">{error}</div>}
                        <ul className="status-change__list">
                            {closing ? (
                                <>
                                    <li><b>Holat:</b> «Faol» → «Yopilgan». Sinf faol sinflar ro‘yxatidan chiqadi, «Yopilgan» filtrida qoladi.</li>
                                    <li>{n > 0 ? <><b>{n} ta o‘quvchi</b> «Bitiruvchi» holatiga o‘tadi.</> : 'Sinfda o‘quvchi yo‘q.'}</li>
                                    <li><b>Tugash sanasi</b> bugungi kun qilib yoziladi.</li>
                                    <li>Sinf o‘chirilmaydi — tarix, baholar va to‘lovlar saqlanadi.</li>
                                </>
                            ) : (
                                <>
                                    <li><b>Holat:</b> «Yopilgan» → «Faol».</li>
                                    <li>Yopishda «Bitiruvchi» bo‘lgan o‘quvchilar <b>avtomatik qaytmaydi</b> — ularni O‘quvchilar bo‘limida alohida o‘zgartiring.</li>
                                </>
                            )}
                        </ul>
                        {needsAck && (
                            <label className="form-modal__check">
                                <input type="checkbox" checked={statusAck} onChange={(e) => setStatusAck(e.target.checked)} />
                                <span>Tushundim: {n} ta o‘quvchi bitiruvchi bo‘ladi</span>
                            </label>
                        )}
                    </Modal>
                );
            })()}

            {mixedFor && orgId && (
                <Modal
                    title={`${mixedFor.name} — aralash o‘qish`}
                    subtitle="O‘quvchi ayrim fanlarni boshqa sinf bilan o‘qiydi; rasmiy sinfi o‘zgarmaydi"
                    onClose={() => setMixedFor(null)}
                    size="lg"
                    autoFocus={false}
                >
                    <GroupPlacements orgId={orgId} group={{ id: mixedFor.id, name: mixedFor.name }} canEdit={canManage} onChanged={loadMixed} />
                </Modal>
            )}
        </PageShell>
    );
}
