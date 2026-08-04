'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { statusLabel } from '@/lib/status-labels';
import { canManageSchedule } from '@/lib/permissions';
const LESSON_TYPE_LABELS: Record<string, string> = {
    THEORY: 'Nazariy',
    PRACTICAL: 'Amaliy',
};
interface Group {
    id: string;
    name: string;
}
interface StaffOption {
    id: string;
    firstName: string;
    lastName: string;
}
interface VehicleOption {
    id: string;
    plateNumber: string;
    brand?: string;
    model?: string;
    studentCapacity?: number;
}
interface RouteOption {
    id: string;
    name: string;
    isActive?: boolean;
}
interface StudentOption {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
}
interface Schedule {
    id: string;
    lessonType: string;
    title: string;
    startAt: string;
    endAt: string;
    location: string;
    instructor?: {
        firstName: string;
        lastName: string;
    };
}
interface PracticalSession {
    id: string;
    startAt: string;
    endAt: string;
    status: string;
    occupancy: number;
    capacity: number;
    instructor: {
        id: string;
        firstName: string;
        lastName: string;
    };
    route?: {
        id: string;
        name: string;
    } | null;
    vehicle?: {
        id: string;
        plateNumber: string;
        brand?: string;
        model?: string;
        studentCapacity: number;
    };
    students: Array<{
        id: string;
        firstName: string;
        lastName: string;
        phone: string;
        group?: {
            id: string;
            name: string;
        };
    }>;
    tracking?: {
        scheduleId: string | null;
        reached: boolean;
        insideNow: boolean;
        enteredAt: string | null;
        exitedAt: string | null;
        dwellSeconds: number;
        dwellMinutes: number;
        totalKm: number;
        inAreaKm: number;
        areaName: string | null;
    };
}
const emptyTheory = {
    title: '',
    startAt: '',
    endAt: '',
    location: '',
    instructorId: '',
};
const emptyPractical = {
    studentIds: [] as string[],
    instructorId: '',
    vehicleId: '',
    routeId: '',
    startAt: '',
};
const emptyMonthly = {
    studentIds: [] as string[],
    instructorId: '',
    vehicleId: '',
    routeIds: [] as string[],
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    days: [] as number[],
    startTime: '09:00',
};
function daysInMonth(year: number, month: number) {
    return new Date(year, month, 0).getDate();
}
function toggleId(list: string[], id: string) {
    return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}
function toggleDay(list: number[], day: number) {
    return list.includes(day) ? list.filter((item) => item !== day) : [...list, day].sort((a, b) => a - b);
}
function formatDateShort(iso: string) {
    return new Date(iso).toLocaleDateString('uz-UZ', { day: '2-digit', month: 'short' });
}
function formatTimeShort(iso: string) {
    return new Date(iso).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
}
export default function SchedulesPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = canManageSchedule(user?.permissions);
    const { activeBranchId, branchQuery, createBranchId, } = useBranchContext();
    const [groups, setGroups] = useState<Group[]>([]);
    const [schedules, setSchedules] = useState<Schedule[]>([]);
    const [practical, setPractical] = useState<PracticalSession[]>([]);
    const [instructors, setInstructors] = useState<StaffOption[]>([]);
    const [teachers, setTeachers] = useState<StaffOption[]>([]);
    const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
    const [routes, setRoutes] = useState<RouteOption[]>([]);
    const [students, setStudents] = useState<StudentOption[]>([]);
    const [tab, setTab] = useState<'theory' | 'practical'>('practical');
    const [selectedGroup, setSelectedGroup] = useState('');
    const [creatingTheory, setCreatingTheory] = useState(false);
    const [creatingPractical, setCreatingPractical] = useState(false);
    const [creatingMonthly, setCreatingMonthly] = useState(false);
    const [theoryForm, setTheoryForm] = useState(emptyTheory);
    const [practicalForm, setPracticalForm] = useState(emptyPractical);
    const [monthlyForm, setMonthlyForm] = useState(emptyMonthly);
    const [editing, setEditing] = useState<Schedule | null>(null);
    const [form, setForm] = useState({ title: '', startAt: '', endAt: '', location: '' });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [planResult, setPlanResult] = useState('');
    const monthDayCount = useMemo(() => daysInMonth(monthlyForm.year, monthlyForm.month), [monthlyForm.year, monthlyForm.month]);
    function loadSchedules(groupId: string) {
        const q = activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : '';
        api<Schedule[]>(`/schedules/group/${groupId}${q}`).then(setSchedules).catch(console.error);
    }
    function loadPractical(groupId: string) {
        if (!orgId)
            return;
        const params = new URLSearchParams();
        if (groupId)
            params.set('groupId', groupId);
        if (activeBranchId)
            params.set('branchId', activeBranchId);
        api<PracticalSession[]>(`/organizations/${orgId}/bookings/practical?${params.toString()}`).then(setPractical).catch((e) => setError(e.message));
    }
    function loadOptions() {
        if (!orgId)
            return;
        api<StaffOption[]>('/app/instructors').then(setInstructors).catch(console.error);
        api<StaffOption[]>('/app/teachers').then(setTeachers).catch(() => setTeachers([]));
        api<VehicleOption[]>('/app/vehicles').then(setVehicles).catch(console.error);
        const routeQ = activeBranchId
            ? `?branchId=${encodeURIComponent(activeBranchId)}`
            : '';
        api<RouteOption[]>(`/organizations/${orgId}/telematics/routes${routeQ}`)
            .then((items) => setRoutes(items.filter((route) => route.isActive !== false)))
            .catch(() => setRoutes([]));
    }
    function loadStudents(groupId: string) {
        if (!orgId || !groupId) {
            setStudents([]);
            return;
        }
        const params = new URLSearchParams({ groupId, limit: '100' });
        if (activeBranchId)
            params.set('branchId', activeBranchId);
        api<{
            data: StudentOption[];
        }>(`/organizations/${orgId}/students?${params}`)
            .then((res) => setStudents(res.data ?? []))
            .catch(console.error);
    }
    useEffect(() => {
        if (!orgId)
            return;
        loadOptions();
        api<Group[]>(`/organizations/${orgId}/groups${branchQuery}`).then((g) => {
            setGroups(g);
            setSelectedGroup((prev) => {
                if (prev && g.some((item) => item.id === prev))
                    return prev;
                return g.length ? g[0].id : '';
            });
        }).catch(console.error);
    }, [orgId, branchQuery, activeBranchId]);
    useEffect(() => {
        if (!selectedGroup) {
            setSchedules([]);
            setPractical([]);
            setStudents([]);
            return;
        }
        loadSchedules(selectedGroup);
        loadPractical(selectedGroup);
        loadStudents(selectedGroup);
    }, [selectedGroup, orgId, activeBranchId]);
    const groupName = groups.find((g) => g.id === selectedGroup)?.name ?? '';
    const theoryStaff = [...teachers, ...instructors.filter((i) => !teachers.some((t) => t.id === i.id))];
    const selectedVehicle = vehicles.find((v) => v.id === practicalForm.vehicleId || v.id === monthlyForm.vehicleId);
    function openCreateTheory() {
        setCreatingTheory(true);
        setTheoryForm(emptyTheory);
        setError('');
    }
    function openCreatePractical() {
        setCreatingPractical(true);
        setPracticalForm(emptyPractical);
        setError('');
    }
    function openCreateMonthly() {
        const now = new Date();
        setCreatingMonthly(true);
        setMonthlyForm({
            ...emptyMonthly,
            year: now.getFullYear(),
            month: now.getMonth() + 1,
        });
        setPlanResult('');
        setError('');
    }
    function openEdit(s: Schedule) {
        setEditing(s);
        setForm({
            title: s.title || '',
            startAt: s.startAt.slice(0, 16),
            endAt: s.endAt?.slice(0, 16) ?? s.startAt.slice(0, 16),
            location: s.location || '',
        });
        setError('');
    }
    async function saveTheory() {
        if (!selectedGroup)
            return;
        setSaving(true);
        setError('');
        try {
            await api('/schedules', {
                method: 'POST',
                body: JSON.stringify({
                    groupId: selectedGroup,
                    lessonType: 'THEORY',
                    title: theoryForm.title.trim() || 'Nazariy dars',
                    startAt: new Date(theoryForm.startAt).toISOString(),
                    endAt: new Date(theoryForm.endAt).toISOString(),
                    location: theoryForm.location.trim() || undefined,
                    instructorId: theoryForm.instructorId || undefined,
                    branchId: createBranchId || undefined,
                }),
            });
            setCreatingTheory(false);
            loadSchedules(selectedGroup);
            setTab('theory');
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function savePractical() {
        if (!orgId)
            return;
        setSaving(true);
        setError('');
        try {
            const startAt = new Date(practicalForm.startAt);
            const endAt = new Date(startAt.getTime() + 60 * 60 * 1000);
            await api(`/organizations/${orgId}/bookings/session`, {
                method: 'POST',
                body: JSON.stringify({
                    studentIds: practicalForm.studentIds,
                    instructorId: practicalForm.instructorId,
                    vehicleId: practicalForm.vehicleId,
                    routeId: practicalForm.routeId || undefined,
                    startAt: startAt.toISOString(),
                    endAt: endAt.toISOString(),
                }),
            });
            setCreatingPractical(false);
            loadPractical(selectedGroup);
            setTab('practical');
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function saveMonthly() {
        if (!orgId)
            return;
        setSaving(true);
        setError('');
        setPlanResult('');
        try {
            const result = await api<{
                createdDays: number;
                createdBookings: number;
                skipped: Array<{
                    day: number;
                    reason: string;
                }>;
            }>(`/organizations/${orgId}/bookings/monthly-plan`, {
                method: 'POST',
                body: JSON.stringify({
                    studentIds: monthlyForm.studentIds,
                    instructorId: monthlyForm.instructorId,
                    vehicleId: monthlyForm.vehicleId,
                    routeIds: monthlyForm.routeIds.length ? monthlyForm.routeIds : undefined,
                    year: monthlyForm.year,
                    month: monthlyForm.month,
                    days: monthlyForm.days,
                    startTime: monthlyForm.startTime,
                }),
            });
            setPlanResult(`${result.createdDays} kun · ${result.createdBookings} bandlov yaratildi`
                + (result.skipped.length
                    ? `. O‘tkazib yuborildi: ${result.skipped.map((s) => `${s.day} (${s.reason})`).join(', ')}`
                    : ''));
            loadPractical(selectedGroup);
            setTab('practical');
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function saveEdit() {
        if (!editing)
            return;
        setSaving(true);
        setError('');
        try {
            await api(`/schedules/${editing.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    startAt: new Date(form.startAt).toISOString(),
                    endAt: new Date(form.endAt).toISOString(),
                    location: form.location || undefined,
                }),
            });
            setEditing(null);
            if (selectedGroup)
                loadSchedules(selectedGroup);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function deleteSchedule(id: string) {
        await api(`/schedules/${id}`, { method: 'DELETE' });
        if (selectedGroup)
            loadSchedules(selectedGroup);
    }
    function StudentMultiSelect({ value, onChange, capacity, }: {
        value: string[];
        onChange: (next: string[]) => void;
        capacity?: number;
    }) {
        return (<div>
        <label className="field-label">
          O&apos;quvchilar {capacity ? `(maks ${capacity})` : ''} · {value.length} tanlandi
        </label>
        <div className="sch-checklist">
          {students.map((student) => {
                const checked = value.includes(student.id);
                const disabled = !checked && !!capacity && value.length >= capacity;
                return (<label key={student.id} className={`sch-checklist__item${disabled ? ' is-disabled' : ''}${checked ? ' is-checked' : ''}`}>
                <input type="checkbox" checked={checked} disabled={disabled} onChange={() => onChange(toggleId(value, student.id))}/>
                <span>{student.firstName} {student.lastName}</span>
              </label>);
            })}
          {!students.length && <div className="cell-muted">Guruhda o&apos;quvchi yo&apos;q</div>}
        </div>
      </div>);
    }
    return (<PageShell className="page-shell--schedules">
      <div className="attendance-top attendance-top--compact">
        <div className="attendance-top__head">
          <h1 className="attendance-top__title">Dars jadvali</h1>
          <div className="attendance-top__filters students-filters">
            <select
              className="select students-filter-select"
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              aria-label="Guruh"
            >
              {!groups.length && <option value="">Guruh yo‘q</option>}
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <a href="/jadval" target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
              Monitor
            </a>
            {canManage && (<>
                <button type="button" className="btn btn-secondary btn-sm" onClick={openCreateMonthly} disabled={!selectedGroup}>
                  + Oylik
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={openCreatePractical} disabled={!selectedGroup}>
                  + Amaliy
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={openCreateTheory} disabled={!selectedGroup}>
                  + Nazariy
                </button>
              </>)}
          </div>
        </div>
        <div className="sch-toolbar">
          <div className="sch-tabs" role="tablist" aria-label="Jadval turi">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'practical'}
              className={`sch-tab${tab === 'practical' ? ' is-active' : ''}`}
              onClick={() => setTab('practical')}
            >
              Amaliy
              <span className="sch-tab__count">{practical.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'theory'}
              className={`sch-tab${tab === 'theory' ? ' is-active' : ''}`}
              onClick={() => setTab('theory')}
            >
              Nazariy
              <span className="sch-tab__count">{schedules.length}</span>
            </button>
          </div>
          <p className="page-desc sch-meta">
            {groupName || 'Guruh tanlanmagan'}
            {!canManage ? ' · Faqat ko‘rish' : ''}
          </p>
        </div>
      </div>
      <PageBody>
        {error && !creatingTheory && !creatingPractical && !creatingMonthly && !editing && (
          <div className="alert alert-error">{error}</div>
        )}

        {tab === 'practical' ? (<DataTable footer={`${practical.length} ta mashg‘ulot`}>
            <thead>
              <tr>
                <th>Vaqt</th>
                <th>Instruktor</th>
                <th>Avtomobil</th>
                <th>Marshrut</th>
                <th>Poligon</th>
                <th>Bandlik</th>
                <th>O&apos;quvchilar</th>
                <th>Holat</th>
              </tr>
            </thead>
            <tbody>
              {practical.map((session) => (
                <tr key={session.id}>
                  <td>
                    <div className="sch-time">
                      <span className="cell-primary">{formatDateShort(session.startAt)}</span>
                      <span className="cell-muted">
                        {formatTimeShort(session.startAt)}–{formatTimeShort(session.endAt)}
                      </span>
                    </div>
                  </td>
                  <td>
                    <span className="cell-primary">
                      {session.instructor.firstName} {session.instructor.lastName}
                    </span>
                  </td>
                  <td>
                    {session.vehicle ? (
                      <div className="sch-stack">
                        <span className="cell-primary">{session.vehicle.plateNumber}</span>
                        <span className="cell-muted">
                          {[session.vehicle.brand, session.vehicle.model].filter(Boolean).join(' ') || '—'}
                        </span>
                      </div>
                    ) : <span className="cell-muted">—</span>}
                  </td>
                  <td>{session.route?.name ?? <span className="cell-muted">—</span>}</td>
                  <td>
                    {session.tracking?.reached ? (
                      <div className="sch-stack">
                        <span className={`badge ${session.tracking.insideNow ? 'badge-green' : 'badge-blue'}`}>
                          {session.tracking.insideNow ? 'Poligonda' : 'Yetdi'}
                        </span>
                        <span className="cell-muted">
                          {session.tracking.dwellMinutes} daq
                          {session.tracking.totalKm ? ` · ${session.tracking.totalKm} km` : ''}
                        </span>
                      </div>
                    ) : (
                      <span className="cell-muted">
                        {session.tracking?.totalKm ? `${session.tracking.totalKm} km` : '—'}
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${session.occupancy >= session.capacity ? 'badge-red' : 'badge-green'}`}>
                      {session.occupancy}/{session.capacity}
                    </span>
                  </td>
                  <td>
                    <div className="sch-chips">
                      {session.students.map((student) => (
                        <span key={student.id} className="sch-chip" title={student.phone}>
                          {student.firstName} {student.lastName.charAt(0)}.
                        </span>
                      ))}
                      {!session.students.length && <span className="cell-muted">—</span>}
                    </div>
                  </td>
                  <td><span className="badge badge-blue">{statusLabel(session.status)}</span></td>
                </tr>
              ))}
              {!practical.length && (
                <tr><td colSpan={8} className="empty">Amaliy mashg‘ulotlar yo‘q</td></tr>
              )}
            </tbody>
          </DataTable>) : (<DataTable footer={`${schedules.length} ta dars`}>
            <thead>
              <tr>
                <th>Dars</th>
                <th>Turi</th>
                <th>Vaqt</th>
                <th>Joy</th>
                <th>O&apos;qituvchi</th>
                {canManage && <th className="col-actions">Amallar</th>}
              </tr>
            </thead>
            <tbody>
              {schedules.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className="cell-primary">
                      {s.title || LESSON_TYPE_LABELS[s.lessonType] || s.lessonType}
                    </span>
                  </td>
                  <td>
                    <span className={`badge ${s.lessonType === 'THEORY' ? 'badge-blue' : 'badge-green'}`}>
                      {LESSON_TYPE_LABELS[s.lessonType] ?? s.lessonType}
                    </span>
                  </td>
                  <td>
                    <div className="sch-time">
                      <span className="cell-primary">{formatDateShort(s.startAt)}</span>
                      <span className="cell-muted">
                        {formatTimeShort(s.startAt)}–{formatTimeShort(s.endAt)}
                      </span>
                    </div>
                  </td>
                  <td className="cell-muted">{s.location || '—'}</td>
                  <td>
                    {s.instructor
                      ? <span className="cell-primary">{s.instructor.firstName} {s.instructor.lastName}</span>
                      : <span className="cell-muted">—</span>}
                  </td>
                  {canManage && (
                    <td className="col-actions">
                      <RowActions onEdit={() => openEdit(s)} onDelete={() => deleteSchedule(s.id)}/>
                    </td>
                  )}
                </tr>
              ))}
              {!schedules.length && (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="empty">Jadval bo‘sh</td>
                </tr>
              )}
            </tbody>
          </DataTable>)}
      </PageBody>

      {canManage && creatingTheory && (<div className="modal-overlay" onClick={() => setCreatingTheory(false)} role="presentation">
          <div className="modal-panel sch-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 className="sch-modal__title">Nazariy dars</h2>
                <div className="cell-muted">{groupName}</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCreatingTheory(false)}>✕</button>
            </div>
            <div className="sch-modal__body">
              {error && <div className="alert alert-error">{error}</div>}
              <div>
                <label className="field-label">Mavzu</label>
                <input className="input" value={theoryForm.title} onChange={(e) => setTheoryForm((f) => ({ ...f, title: e.target.value }))}/>
              </div>
              <div>
                <label className="field-label">O&apos;qituvchi</label>
                <select className="select" value={theoryForm.instructorId} onChange={(e) => setTheoryForm((f) => ({ ...f, instructorId: e.target.value }))}>
                  <option value="">Tanlanmagan</option>
                  {theoryStaff.map((person) => (<option key={person.id} value={person.id}>{person.firstName} {person.lastName}</option>))}
                </select>
              </div>
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Boshlanish</label>
                  <input className="input" type="datetime-local" value={theoryForm.startAt} onChange={(e) => setTheoryForm((f) => ({ ...f, startAt: e.target.value }))}/>
                </div>
                <div>
                  <label className="field-label">Tugash</label>
                  <input className="input" type="datetime-local" value={theoryForm.endAt} onChange={(e) => setTheoryForm((f) => ({ ...f, endAt: e.target.value }))}/>
                </div>
              </div>
              <div>
                <label className="field-label">Joy</label>
                <input className="input" value={theoryForm.location} onChange={(e) => setTheoryForm((f) => ({ ...f, location: e.target.value }))}/>
              </div>
              <button type="button" className="btn btn-primary" onClick={saveTheory} disabled={saving || !theoryForm.startAt || !theoryForm.endAt}>
                {saving ? 'Saqlanmoqda...' : 'Yaratish'}
              </button>
            </div>
          </div>
        </div>)}

      {canManage && creatingPractical && (<div className="modal-overlay" onClick={() => setCreatingPractical(false)} role="presentation">
          <div className="modal-panel sch-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 className="sch-modal__title">Amaliy dars</h2>
                <div className="cell-muted">{groupName} · 60 daqiqa</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCreatingPractical(false)}>✕</button>
            </div>
            <div className="sch-modal__body">
              {error && <div className="alert alert-error">{error}</div>}
              <StudentMultiSelect value={practicalForm.studentIds} capacity={vehicles.find((v) => v.id === practicalForm.vehicleId)?.studentCapacity} onChange={(studentIds) => setPracticalForm((f) => ({ ...f, studentIds }))}/>
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Instruktor</label>
                  <select className="select" value={practicalForm.instructorId} onChange={(e) => setPracticalForm((f) => ({ ...f, instructorId: e.target.value }))}>
                    <option value="">Tanlang</option>
                    {instructors.map((person) => (<option key={person.id} value={person.id}>{person.firstName} {person.lastName}</option>))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Avtomobil</label>
                  <select className="select" value={practicalForm.vehicleId} onChange={(e) => setPracticalForm((f) => ({ ...f, vehicleId: e.target.value }))}>
                    <option value="">Tanlang</option>
                    {vehicles.map((vehicle) => (<option key={vehicle.id} value={vehicle.id}>
                        {vehicle.plateNumber}{vehicle.studentCapacity ? ` (${vehicle.studentCapacity})` : ''}
                      </option>))}
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">Marshrut</label>
                <select className="select" value={practicalForm.routeId} onChange={(e) => setPracticalForm((f) => ({ ...f, routeId: e.target.value }))}>
                  <option value="">Tanlanmagan</option>
                  {routes.map((route) => (<option key={route.id} value={route.id}>{route.name}</option>))}
                </select>
              </div>
              <div>
                <label className="field-label">Boshlanish</label>
                <input className="input" type="datetime-local" value={practicalForm.startAt} onChange={(e) => setPracticalForm((f) => ({ ...f, startAt: e.target.value }))}/>
              </div>
              <button type="button" className="btn btn-primary" onClick={savePractical} disabled={saving
                || !practicalForm.studentIds.length
                || !practicalForm.instructorId
                || !practicalForm.vehicleId
                || !practicalForm.startAt}>
                {saving ? 'Saqlanmoqda...' : 'Yaratish'}
              </button>
            </div>
          </div>
        </div>)}

      {canManage && creatingMonthly && (<div className="modal-overlay" onClick={() => setCreatingMonthly(false)} role="presentation">
          <div className="modal-panel sch-modal sch-modal--wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 className="sch-modal__title">Oylik amaliy grafik</h2>
                <div className="cell-muted">{groupName}</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCreatingMonthly(false)}>✕</button>
            </div>
            <div className="sch-modal__body sch-modal__body--scroll">
              {error && <div className="alert alert-error">{error}</div>}
              {planResult && <div className="alert alert-success">{planResult}</div>}
              <StudentMultiSelect value={monthlyForm.studentIds} capacity={vehicles.find((v) => v.id === monthlyForm.vehicleId)?.studentCapacity} onChange={(studentIds) => setMonthlyForm((f) => ({ ...f, studentIds }))}/>
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Instruktor</label>
                  <select className="select" value={monthlyForm.instructorId} onChange={(e) => setMonthlyForm((f) => ({ ...f, instructorId: e.target.value }))}>
                    <option value="">Tanlang</option>
                    {instructors.map((person) => (<option key={person.id} value={person.id}>{person.firstName} {person.lastName}</option>))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Avtomobil</label>
                  <select className="select" value={monthlyForm.vehicleId} onChange={(e) => setMonthlyForm((f) => ({ ...f, vehicleId: e.target.value }))}>
                    <option value="">Tanlang</option>
                    {vehicles.map((vehicle) => (<option key={vehicle.id} value={vehicle.id}>{vehicle.plateNumber}</option>))}
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">Marshrutlar (A/B navbat)</label>
                <div className="sch-route-picks">
                  {routes.map((route) => {
                const checked = monthlyForm.routeIds.includes(route.id);
                return (<label key={route.id} className={`sch-route-pick${checked ? ' is-on' : ''}`}>
                        <input type="checkbox" checked={checked} onChange={() => setMonthlyForm((f) => ({ ...f, routeIds: toggleId(f.routeIds, route.id) }))}/>
                        {route.name}
                      </label>);
            })}
                  {!routes.length && <span className="cell-muted">Avval Avtopark → Marshrutlarda A/B yarating</span>}
                </div>
              </div>
              <div className="sch-modal__row sch-modal__row--3">
                <div>
                  <label className="field-label">Yil</label>
                  <input className="input" type="number" value={monthlyForm.year} onChange={(e) => setMonthlyForm((f) => ({ ...f, year: Number(e.target.value), days: [] }))}/>
                </div>
                <div>
                  <label className="field-label">Oy</label>
                  <select className="select" value={monthlyForm.month} onChange={(e) => setMonthlyForm((f) => ({ ...f, month: Number(e.target.value), days: [] }))}>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (<option key={month} value={month}>{month}</option>))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Vaqt</label>
                  <input className="input" type="time" value={monthlyForm.startTime} onChange={(e) => setMonthlyForm((f) => ({ ...f, startTime: e.target.value }))}/>
                </div>
              </div>
              <div>
                <label className="field-label">Kunlar · {monthlyForm.days.length} tanlandi</label>
                <div className="sch-days">
                  {Array.from({ length: monthDayCount }, (_, i) => i + 1).map((day) => {
                const active = monthlyForm.days.includes(day);
                return (<button key={day} type="button" className={`sch-day${active ? ' is-on' : ''}`} onClick={() => setMonthlyForm((f) => ({ ...f, days: toggleDay(f.days, day) }))}>
                        {String(day).padStart(2, '0')}
                      </button>);
            })}
                </div>
              </div>
              {selectedVehicle && (
                <div className="cell-muted">
                  Joy: {monthlyForm.studentIds.length} / {selectedVehicle.studentCapacity ?? '—'}
                </div>
              )}
            </div>
            <div className="sch-modal__footer">
              <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={saveMonthly} disabled={saving
                || !monthlyForm.studentIds.length
                || !monthlyForm.instructorId
                || !monthlyForm.vehicleId
                || !monthlyForm.days.length}>
                {saving ? 'Yaratilmoqda...' : 'Oylik grafikni yaratish'}
              </button>
            </div>
          </div>
        </div>)}

      {canManage && editing && (<div className="modal-overlay" onClick={() => setEditing(null)} role="presentation">
          <div className="modal-panel sch-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="sch-modal__title">Darsni tahrirlash</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(null)}>✕</button>
            </div>
            <div className="sch-modal__body">
              {error && <div className="alert alert-error">{error}</div>}
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Boshlanish</label>
                  <input className="input" type="datetime-local" value={form.startAt} onChange={(e) => setForm((f) => ({ ...f, startAt: e.target.value }))}/>
                </div>
                <div>
                  <label className="field-label">Tugash</label>
                  <input className="input" type="datetime-local" value={form.endAt} onChange={(e) => setForm((f) => ({ ...f, endAt: e.target.value }))}/>
                </div>
              </div>
              <div>
                <label className="field-label">Joy</label>
                <input className="input" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}/>
              </div>
              <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={saving}>
                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </div>
          </div>
        </div>)}
    </PageShell>);
}
