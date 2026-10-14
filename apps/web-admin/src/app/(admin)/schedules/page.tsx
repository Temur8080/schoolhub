'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { statusLabel } from '@/lib/status-labels';
import { canManageSchedule, canOrganizePracticalSchedule } from '@/lib/permissions';
import { formatPersonDisplay } from '@/lib/format-text';
const LESSON_TYPE_LABELS: Record<string, string> = {
    THEORY: 'Nazariy',
    PRACTICAL: 'Amaliy',
};
const MONTH_LABELS = [
    'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
    'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr',
];
function monthRange(year: number, month: number) {
    const from = new Date(year, month - 1, 1, 0, 0, 0, 0);
    const to = new Date(year, month, 0, 23, 59, 59, 999);
    return { from: from.toISOString(), to: to.toISOString() };
}
function dayRange(year: number, month: number, day: number) {
    const from = new Date(year, month - 1, day, 0, 0, 0, 0);
    const to = new Date(year, month - 1, day, 23, 59, 59, 999);
    return { from: from.toISOString(), to: to.toISOString() };
}
function filterRange(year: number, month: number, day: number | '') {
    if (day === '' || day < 1) return monthRange(year, month);
    return dayRange(year, month, day);
}
interface Group {
    id: string;
    name: string;
    kind?: string;
}

function groupScheduleLabel(g: Group) {
    return g.kind === 'RETRAINING' ? `${g.name} · Qayta tayyorlash` : g.name;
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
    assignedInstructorId?: string | null;
    assignedInstructor?: {
        id: string;
        firstName: string;
        lastName: string;
    } | null;
}
interface PracticeAreaOption {
    id: string;
    name: string;
    isActive?: boolean;
}
interface ApproachOption {
    key: string;
    routeId?: string;
    label: string;
    distanceM: number | null;
    durationSec: number | null;
    waypoints: Array<{ lat: number; lng: number }>;
    source: 'existing' | 'osrm' | 'via';
}
interface StudentOption {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
}
interface SwapCandidate extends StudentOption {
    group?: {
        id: string;
        name: string;
    };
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
    group?: {
        id: string;
        name: string;
    } | null;
}
interface PracticalSession {
    id: string;
    scheduleId?: string | null;
    bookingIds?: string[];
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
    practiceArea?: {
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
        bookingId?: string;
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
    practiceAreaId: '',
    startAt: '',
    endAt: '',
};
const emptyMonthly = {
    studentIds: [] as string[],
    instructorId: '',
    vehicleId: '',
    practiceAreaId: '',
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
function instructorAssignedVehicleId(vehicles: VehicleOption[], instructorId: string) {
    if (!instructorId)
        return '';
    const assigned = vehicles.filter((v) => (v.assignedInstructorId ?? v.assignedInstructor?.id) === instructorId);
    return assigned[0]?.id ?? '';
}
function solePracticeAreaId(areas: PracticeAreaOption[]) {
    return areas.length === 1 ? areas[0].id : '';
}
function formatDateShort(iso: string) {
    return new Date(iso).toLocaleDateString('uz-UZ', { day: '2-digit', month: 'short' });
}
function formatTimeShort(iso: string) {
    return new Date(iso).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
}
function toLocalInput(iso: string) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime()))
        return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export default function SchedulesPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = canOrganizePracticalSchedule(user?.role, user?.permissions) || canManageSchedule(user?.permissions);
    const { activeBranchId, branchQuery, createBranchId, } = useBranchContext();
    const [groups, setGroups] = useState<Group[]>([]);
    const [schedules, setSchedules] = useState<Schedule[]>([]);
    const [practical, setPractical] = useState<PracticalSession[]>([]);
    const [instructors, setInstructors] = useState<StaffOption[]>([]);
    const [teachers, setTeachers] = useState<StaffOption[]>([]);
    const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
    const [practiceAreas, setPracticeAreas] = useState<PracticeAreaOption[]>([]);
    const [approaches, setApproaches] = useState<ApproachOption[]>([]);
    const [approachesLoading, setApproachesLoading] = useState(false);
    const [students, setStudents] = useState<StudentOption[]>([]);
    const [tab, setTab] = useState<'theory' | 'practical'>('practical');
    const [selectedGroup, setSelectedGroup] = useState('');
    const [filterYear, setFilterYear] = useState(() => new Date().getFullYear());
    const [filterMonth, setFilterMonth] = useState(() => new Date().getMonth() + 1);
    const [filterDay, setFilterDay] = useState<number | ''>(() => new Date().getDate());
    const [createGroupId, setCreateGroupId] = useState('');
    const [createGroupIds, setCreateGroupIds] = useState<string[]>([]);
    const [creatingTheory, setCreatingTheory] = useState(false);
    const [creatingPractical, setCreatingPractical] = useState(false);
    const [creatingMonthly, setCreatingMonthly] = useState(false);
    const [editingPractical, setEditingPractical] = useState<PracticalSession | null>(null);
    const [swapTarget, setSwapTarget] = useState<{
        session: PracticalSession;
        student: PracticalSession['students'][number];
    } | null>(null);
    const [swapCandidates, setSwapCandidates] = useState<SwapCandidate[]>([]);
    const [swapFilterGroupId, setSwapFilterGroupId] = useState('');
    const [swapNewStudentId, setSwapNewStudentId] = useState('');
    const [swapLoading, setSwapLoading] = useState(false);
    const [theoryForm, setTheoryForm] = useState(emptyTheory);
    const [practicalForm, setPracticalForm] = useState(emptyPractical);
    const [monthlyForm, setMonthlyForm] = useState(emptyMonthly);
    const [editing, setEditing] = useState<Schedule | null>(null);
    const [form, setForm] = useState({ title: '', startAt: '', endAt: '', location: '' });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [planResult, setPlanResult] = useState('');
    const monthDayCount = useMemo(() => daysInMonth(monthlyForm.year, monthlyForm.month), [monthlyForm.year, monthlyForm.month]);
    const filterDayCount = useMemo(() => daysInMonth(filterYear, filterMonth), [filterYear, filterMonth]);
    const filterYearOptions = useMemo(() => {
        const y = new Date().getFullYear();
        return [y - 1, y, y + 1];
    }, []);
    useEffect(() => {
        if (filterDay === '') return;
        if (filterDay > filterDayCount) setFilterDay(filterDayCount);
    }, [filterDay, filterDayCount]);
    function loadSchedules(groupId?: string) {
        const { from, to } = filterRange(filterYear, filterMonth, filterDay);
        const params = new URLSearchParams({ from, to, lessonType: 'THEORY' });
        if (groupId)
            params.set('groupId', groupId);
        if (activeBranchId)
            params.set('branchId', activeBranchId);
        api<Schedule[]>(`/schedules?${params.toString()}`).then(setSchedules).catch(console.error);
    }
    function loadPractical(groupId?: string) {
        if (!orgId)
            return;
        const { from, to } = filterRange(filterYear, filterMonth, filterDay);
        const params = new URLSearchParams({ from, to });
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
        api<PracticeAreaOption[]>(`/organizations/${orgId}/telematics/practice-areas${routeQ}`)
            .then((items) => setPracticeAreas(items.filter((a) => a.isActive !== false)))
            .catch(() => setPracticeAreas([]));
    }
    async function loadApproaches(practiceAreaId: string, vehicleId?: string): Promise<ApproachOption[]> {
        if (!orgId || !practiceAreaId) {
            setApproaches([]);
            return [];
        }
        setApproachesLoading(true);
        try {
            const params = new URLSearchParams();
            if (vehicleId)
                params.set('vehicleId', vehicleId);
            const q = params.toString() ? `?${params}` : '';
            const res = await api<{ approaches: ApproachOption[] }>(
                `/organizations/${orgId}/telematics/practice-areas/${practiceAreaId}/approaches${q}`,
            );
            const list = res.approaches ?? [];
            setApproaches(list);
            return list;
        }
        catch (e) {
            setApproaches([]);
            setError(e instanceof Error ? e.message : 'Yo‘nalishlar yuklanmadi');
            return [] as ApproachOption[];
        }
        finally {
            setApproachesLoading(false);
        }
    }
    async function resolveRouteId(
        practiceAreaId: string,
        approachKey: string,
        existingRouteId?: string,
        approachOverride?: ApproachOption,
    ) {
        if (!orgId)
            throw new Error('Tashkilot topilmadi');
        if (existingRouteId)
            return existingRouteId;
        const approach = approachOverride ?? approaches.find((a) => a.key === approachKey);
        if (approach?.routeId)
            return approach.routeId;
        if (!approach)
            throw new Error('Yo‘nalish tanlang');
        const created = await api<{ id: string }>(`/organizations/${orgId}/telematics/practice-areas/approaches`, {
            method: 'POST',
            body: JSON.stringify({
                practiceAreaId,
                label: approach.label,
                waypoints: approach.waypoints,
            }),
        });
        return created.id;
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
    function loadStudentsForGroups(groupIds: string[], keepStudentIds?: string[]) {
        if (!orgId || !groupIds.length) {
            setStudents([]);
            if (keepStudentIds)
                setPracticalForm((f) => ({ ...f, studentIds: [] }));
            return;
        }
        Promise.all(groupIds.map((groupId) => {
            const params = new URLSearchParams({ groupId, limit: '100' });
            if (activeBranchId)
                params.set('branchId', activeBranchId);
            return api<{ data: StudentOption[] }>(`/organizations/${orgId}/students?${params}`)
                .then((res) => res.data ?? [])
                .catch(() => [] as StudentOption[]);
        })).then((lists) => {
            const seen = new Set<string>();
            const merged: StudentOption[] = [];
            for (const list of lists) {
                for (const student of list) {
                    if (seen.has(student.id))
                        continue;
                    seen.add(student.id);
                    merged.push(student);
                }
            }
            setStudents(merged);
            if (keepStudentIds) {
                const allowed = new Set(merged.map((s) => s.id));
                setPracticalForm((f) => ({
                    ...f,
                    studentIds: f.studentIds.filter((id) => allowed.has(id)),
                }));
            }
        });
    }
    useEffect(() => {
        if (!orgId)
            return;
        loadOptions();
        {
            const gParams = new URLSearchParams();
            if (branchQuery.startsWith('?')) {
                new URLSearchParams(branchQuery.slice(1)).forEach((v, k) => gParams.set(k, v));
            }
            // Oddiy + qayta tayyorlash (faol) — nazariy/amaliy mashg‘ulotlarga
            gParams.set('status', 'active');
            void api<Group[]>(`/organizations/${orgId}/groups?${gParams}`).then((g) => {
                setGroups(g);
                setSelectedGroup((prev) => {
                    if (!prev) return '';
                    if (g.some((item) => item.id === prev)) return prev;
                    return '';
                });
            }).catch(console.error);
        }
    }, [orgId, branchQuery, activeBranchId]);
    useEffect(() => {
        if (!orgId) {
            setSchedules([]);
            setPractical([]);
            setStudents([]);
            return;
        }
        loadSchedules(selectedGroup || undefined);
        loadPractical(selectedGroup || undefined);
        if (selectedGroup)
            loadStudents(selectedGroup);
        else
            setStudents([]);
    }, [selectedGroup, orgId, activeBranchId, filterYear, filterMonth, filterDay]);
    const groupName = selectedGroup
        ? (() => {
            const g = groups.find((x) => x.id === selectedGroup);
            return g ? groupScheduleLabel(g) : '';
        })()
        : 'Barcha guruhlar';
    const createGroupName = (() => {
        const g = groups.find((x) => x.id === createGroupId);
        return g ? groupScheduleLabel(g) : '';
    })();
    const createGroupNames = groups
        .filter((g) => createGroupIds.includes(g.id))
        .map((g) => groupScheduleLabel(g))
        .join(', ');
    const showGroupCol = !selectedGroup;
    const theoryStaff = [...teachers, ...instructors.filter((i) => !teachers.some((t) => t.id === i.id))];
    const selectedVehicle = vehicles.find((v) => v.id === practicalForm.vehicleId || v.id === monthlyForm.vehicleId);
    function applyInstructorChoice<T extends {
        instructorId: string;
        vehicleId: string;
        practiceAreaId: string;
        studentIds: string[];
    }>(form: T, instructorId: string): T {
        const vehicleId = instructorAssignedVehicleId(vehicles, instructorId);
        const cap = vehicles.find((v) => v.id === vehicleId)?.studentCapacity;
        const studentIds = cap && form.studentIds.length > cap
            ? form.studentIds.slice(0, cap)
            : form.studentIds;
        return {
            ...form,
            instructorId,
            vehicleId,
            practiceAreaId: form.practiceAreaId || solePracticeAreaId(practiceAreas),
            studentIds,
        };
    }

    function pickCreateGroupId() {
        if (selectedGroup)
            return selectedGroup;
        return groups[0]?.id ?? '';
    }
    function applyCreateGroup(groupId: string) {
        setCreateGroupId(groupId);
        setCreateGroupIds(groupId ? [groupId] : []);
        if (groupId)
            loadStudents(groupId);
        else
            setStudents([]);
    }
    function applyPracticalGroups(groupIds: string[]) {
        const unique = [...new Set(groupIds)];
        setCreateGroupIds(unique);
        setCreateGroupId(unique[0] ?? '');
        loadStudentsForGroups(unique, unique);
    }
    function openCreateTheory() {
        setCreatingTheory(true);
        setTheoryForm(emptyTheory);
        applyCreateGroup(pickCreateGroupId());
        setError('');
    }
    function openCreatePractical() {
        setEditingPractical(null);
        setCreatingPractical(true);
        setPracticalForm({
            ...emptyPractical,
            practiceAreaId: solePracticeAreaId(practiceAreas),
        });
        setApproaches([]);
        applyPracticalGroups(selectedGroup ? [selectedGroup] : (groups[0] ? [groups[0].id] : []));
        setError('');
    }
    function openCreateMonthly() {
        const now = new Date();
        setCreatingMonthly(true);
        setMonthlyForm({
            ...emptyMonthly,
            year: now.getFullYear(),
            month: now.getMonth() + 1,
            practiceAreaId: solePracticeAreaId(practiceAreas),
        });
        setApproaches([]);
        setPlanResult('');
        applyCreateGroup(pickCreateGroupId());
        setError('');
    }
    function openEdit(s: Schedule) {
        setEditing(s);
        setForm({
            title: s.title || '',
            startAt: toLocalInput(s.startAt),
            endAt: toLocalInput(s.endAt || s.startAt),
            location: s.location || '',
        });
        setError('');
    }
    function sessionBookingIds(session: PracticalSession) {
        if (session.bookingIds?.length)
            return session.bookingIds;
        return session.students
            .map((s) => s.bookingId)
            .filter((id): id is string => !!id);
    }
    function openEditPractical(session: PracticalSession) {
        setEditingPractical(session);
        setCreatingPractical(false);
        setError('');
        const groupIds = [...new Set(session.students
            .map((s) => s.group?.id)
            .filter((id): id is string => !!id))];
        applyPracticalGroups(groupIds.length ? groupIds : (selectedGroup ? [selectedGroup] : []));
        setPracticalForm({
            studentIds: session.students.map((s) => s.id),
            instructorId: session.instructor.id,
            vehicleId: session.vehicle?.id ?? '',
            practiceAreaId: session.practiceArea?.id ?? '',
            startAt: toLocalInput(session.startAt),
            endAt: toLocalInput(session.endAt || session.startAt),
        });
    }
    async function saveTheory() {
        if (!createGroupId) {
            setError('Guruh tanlang');
            return;
        }
        setSaving(true);
        setError('');
        try {
            if (!theoryForm.startAt || !theoryForm.endAt)
                throw new Error('Boshlanish va tugash vaqtini kiriting');
            const startAt = new Date(theoryForm.startAt);
            const endAt = new Date(theoryForm.endAt);
            if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()))
                throw new Error('Vaqt formati noto‘g‘ri');
            if (endAt <= startAt)
                throw new Error('Tugash boshlanishdan keyin bo‘lishi kerak');
            await api('/schedules', {
                method: 'POST',
                body: JSON.stringify({
                    groupId: createGroupId,
                    lessonType: 'THEORY',
                    title: theoryForm.title.trim() || 'Nazariy dars',
                    startAt: startAt.toISOString(),
                    endAt: endAt.toISOString(),
                    location: theoryForm.location.trim() || undefined,
                    instructorId: theoryForm.instructorId || undefined,
                    branchId: createBranchId || undefined,
                }),
            });
            setCreatingTheory(false);
            loadSchedules(selectedGroup || undefined);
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
            if (!practicalForm.practiceAreaId)
                throw new Error('Poligon tanlang');
            if (!practicalForm.startAt || !practicalForm.endAt)
                throw new Error('Boshlanish va tugash vaqtini kiriting');
            const startAt = new Date(practicalForm.startAt);
            const endAt = new Date(practicalForm.endAt);
            if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()))
                throw new Error('Vaqt formati noto‘g‘ri');
            if (endAt <= startAt)
                throw new Error('Tugash boshlanishdan keyin bo‘lishi kerak');
            const payload = {
                studentIds: practicalForm.studentIds,
                instructorId: practicalForm.instructorId,
                vehicleId: practicalForm.vehicleId,
                practiceAreaId: practicalForm.practiceAreaId,
                startAt: startAt.toISOString(),
                endAt: endAt.toISOString(),
            };
            if (editingPractical) {
                const bookingIds = sessionBookingIds(editingPractical);
                if (!bookingIds.length)
                    throw new Error('Bandlovlar topilmadi');
                await api(`/organizations/${orgId}/bookings/session`, {
                    method: 'PATCH',
                    body: JSON.stringify({ bookingIds, ...payload }),
                });
                setEditingPractical(null);
            }
            else {
                await api(`/organizations/${orgId}/bookings/session`, {
                    method: 'POST',
                    body: JSON.stringify(payload),
                });
                setCreatingPractical(false);
            }
            loadPractical(selectedGroup || undefined);
            loadOptions();
            setTab('practical');
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function deletePractical(session: PracticalSession) {
        if (!orgId)
            return;
        const bookingIds = sessionBookingIds(session);
        if (!bookingIds.length) {
            setError('Bandlovlar topilmadi');
            return;
        }
        try {
            await api(`/organizations/${orgId}/bookings/session`, {
                method: 'DELETE',
                body: JSON.stringify({ bookingIds }),
            });
            loadPractical(selectedGroup || undefined);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'O‘chirish xatosi');
        }
    }
    function canSwapSession(session: PracticalSession) {
        if (!canManage)
            return false;
        return new Date(session.startAt).getTime() > Date.now();
    }
    const swapCandidateGroups = useMemo(() => {
        const byId = new Map<string, string>();
        for (const c of swapCandidates) {
            if (c.group?.id)
                byId.set(c.group.id, c.group.name || groups.find((g) => g.id === c.group!.id)?.name || c.group.id);
        }
        return [...byId.entries()]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'uz'));
    }, [swapCandidates, groups]);
    const filteredSwapCandidates = useMemo(() => {
        if (!swapFilterGroupId)
            return swapCandidates;
        return swapCandidates.filter((c) => c.group?.id === swapFilterGroupId);
    }, [swapCandidates, swapFilterGroupId]);
    async function openSwapStudent(session: PracticalSession, student: PracticalSession['students'][number]) {
        if (!orgId || !canSwapSession(session))
            return;
        setError('');
        setSwapLoading(true);
        setSwapTarget({ session, student });
        setSwapNewStudentId('');
        setSwapFilterGroupId(student.group?.id || selectedGroup || '');
        try {
            const day = session.startAt.slice(0, 10);
            const params = new URLSearchParams({ date: day });
            if (activeBranchId)
                params.set('branchId', activeBranchId);
            const data = await api<{
                swapCandidates?: SwapCandidate[];
            }>(`/organizations/${orgId}/bookings/group-leader/swaps?${params.toString()}`);
            const taken = new Set(session.students.map((s) => s.id));
            const list = (data.swapCandidates ?? []).filter((c) => !taken.has(c.id));
            setSwapCandidates(list);
            const preferredGroup = student.group?.id || selectedGroup || '';
            const groupHasCandidates = preferredGroup
                ? list.some((c) => c.group?.id === preferredGroup)
                : false;
            const initialGroup = groupHasCandidates
                ? preferredGroup
                : (list.find((c) => c.group?.id)?.group?.id || '');
            setSwapFilterGroupId(initialGroup);
            const inGroup = initialGroup
                ? list.filter((c) => c.group?.id === initialGroup)
                : list;
            if (inGroup[0])
                setSwapNewStudentId(inGroup[0].id);
        }
        catch (e) {
            setSwapTarget(null);
            setError(e instanceof Error ? e.message : 'Kandidatlar yuklanmadi');
        }
        finally {
            setSwapLoading(false);
        }
    }
    async function confirmSwapStudent() {
        if (!orgId || !swapTarget || !swapNewStudentId)
            return;
        const bookingId = swapTarget.student.bookingId;
        if (!bookingId) {
            setError('Bandlov topilmadi');
            return;
        }
        setSwapLoading(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/bookings/group-leader/swap-student`, {
                method: 'POST',
                body: JSON.stringify({
                    bookingId,
                    newStudentId: swapNewStudentId,
                }),
            });
            setSwapTarget(null);
            loadPractical(selectedGroup || undefined);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Almashtirish xatosi');
        }
        finally {
            setSwapLoading(false);
        }
    }
    async function saveMonthly() {
        if (!orgId)
            return;
        if (!createGroupId) {
            setError('Guruh tanlang');
            return;
        }
        setSaving(true);
        setError('');
        setPlanResult('');
        try {
            if (!monthlyForm.practiceAreaId)
                throw new Error('Poligon tanlang');
            let routeIds = monthlyForm.routeIds.filter(Boolean);
            if (!routeIds.length) {
                if (!monthlyForm.practiceAreaId)
                    throw new Error('Poligon tanlang');
                const list = approaches.length
                    ? approaches
                    : await loadApproaches(monthlyForm.practiceAreaId, monthlyForm.vehicleId);
                const first = list[0];
                if (!first)
                    throw new Error('Yo‘nalish topilmadi');
                const routeId = await resolveRouteId(
                    monthlyForm.practiceAreaId,
                    first.key,
                    first.routeId,
                    first,
                );
                routeIds = [routeId];
            }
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
                    practiceAreaId: monthlyForm.practiceAreaId,
                    routeIds,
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
            loadPractical(selectedGroup || undefined);
            loadOptions();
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
                loadSchedules(selectedGroup || undefined);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function deleteSchedule(id: string) {
        try {
            await api(`/schedules/${id}`, { method: 'DELETE' });
            if (selectedGroup)
                loadSchedules(selectedGroup || undefined);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'O‘chirish xatosi');
        }
    }
    function bookedStudentIdsForSlot(startAt: string, endAt: string, excludeSessionId?: string | null) {
        const start = startAt ? new Date(startAt) : null;
        const end = endAt ? new Date(endAt) : null;
        const hasWindow = !!(start && end && Number.isFinite(start.getTime()) && Number.isFinite(end.getTime()) && start < end);
        const dayFilter = typeof filterDay === 'number' ? filterDay : null;
        const ids = new Set<string>();
        for (const session of practical) {
            if (excludeSessionId && session.id === excludeSessionId)
                continue;
            if (session.status === 'CANCELLED')
                continue;
            const sStart = new Date(session.startAt);
            const sEnd = new Date(session.endAt);
            if (hasWindow) {
                if (!(sStart < end! && sEnd > start!))
                    continue;
            }
            else if (dayFilter != null) {
                if (sStart.getFullYear() !== filterYear
                    || sStart.getMonth() + 1 !== filterMonth
                    || sStart.getDate() !== dayFilter) {
                    continue;
                }
            }
            else {
                // Oylik filtr — bandlarni yashirmaymiz (oylik grafik uchun)
                continue;
            }
            for (const student of session.students)
                ids.add(student.id);
        }
        return ids;
    }
    function StudentMultiSelect({ value, onChange, capacity, startAt, endAt, excludeSessionId, }: {
        value: string[];
        onChange: (next: string[]) => void;
        capacity?: number;
        startAt?: string;
        endAt?: string;
        excludeSessionId?: string | null;
    }) {
        const booked = bookedStudentIdsForSlot(startAt ?? '', endAt ?? '', excludeSessionId);
        const selectable = students.filter((student) => value.includes(student.id) || !booked.has(student.id));
        return (<div>
        <label className="field-label">
          O&apos;quvchilar {capacity ? `(maks ${capacity})` : ''} · {value.length} tanlandi
        </label>
        <div className="sch-checklist">
          {selectable.map((student) => {
                const checked = value.includes(student.id);
                const disabled = !checked && !!capacity && value.length >= capacity;
                return (<label key={student.id} className={`sch-checklist__item${disabled ? ' is-disabled' : ''}${checked ? ' is-checked' : ''}`}>
                <input type="checkbox" checked={checked} disabled={disabled} onChange={() => onChange(toggleId(value, student.id))}/>
                <span>{formatPersonDisplay(student)}</span>
              </label>);
            })}
          {!students.length && <div className="cell-muted">{createGroupIds.length || createGroupId ? 'Tanlangan guruhlarda o‘quvchi yo‘q' : 'Guruh tanlang'}</div>}
          {!!students.length && !selectable.length && (
            <div className="cell-muted">Bu vaqtda guruhdagi barcha o‘quvchilar allaqachon band</div>
          )}
        </div>
      </div>);
    }
    return (<PageShell className="page-shell--schedules">
      <div className="attendance-top attendance-top--compact page-head">
        <div className="attendance-top__head">
          <div className="page-head__title">
            <h1 className="attendance-top__title">Dars jadvali</h1>
            <p className="page-desc sch-meta">
              {groupName} · {filterDay === '' ? `${MONTH_LABELS[filterMonth - 1]} ${filterYear}` : `${filterDay} ${MONTH_LABELS[filterMonth - 1]} ${filterYear}`}
              {!canManage ? ' · Faqat ko‘rish' : ''}
              {' · '}kunlik tarix
            </p>
          </div>
          <div className="attendance-top__filters students-filters">
            <select
              className="select students-filter-select"
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              aria-label="Guruh"
            >
              <option value="">Barcha guruhlar</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{groupScheduleLabel(g)}</option>)}
            </select>
            <select
              className="select students-filter-select"
              value={filterMonth}
              onChange={(e) => {
                setFilterMonth(Number(e.target.value));
              }}
              aria-label="Oy"
            >
              {MONTH_LABELS.map((label, i) => (
                <option key={label} value={i + 1}>{label}</option>
              ))}
            </select>
            <select
              className="select students-filter-select"
              value={filterYear}
              onChange={(e) => setFilterYear(Number(e.target.value))}
              aria-label="Yil"
            >
              {filterYearOptions.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <select
              className="select students-filter-select"
              value={filterDay === '' ? '' : String(filterDay)}
              onChange={(e) => {
                const v = e.target.value;
                setFilterDay(v === '' ? '' : Number(v));
              }}
              aria-label="Kun"
            >
              <option value="">Butun oy (tarix)</option>
              {Array.from({ length: filterDayCount }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{d}-kun</option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                const n = new Date();
                setFilterYear(n.getFullYear());
                setFilterMonth(n.getMonth() + 1);
                setFilterDay(n.getDate());
              }}
              title="Bugungi kun"
            >
              Bugun
            </button>
            <a href="/jadval" target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
              Monitor
            </a>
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
          <div className="sch-actions">
            {canManage && (
              <>
                <button type="button" className="btn btn-secondary btn-sm" onClick={openCreateMonthly} disabled={!groups.length}>
                  Oylik grafik
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={openCreateTheory} disabled={!groups.length}>
                  Nazariy dars
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={openCreatePractical} disabled={!groups.length}>
                  Amaliy dars
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      <PageBody>
        {error && !creatingTheory && !creatingPractical && !creatingMonthly && !editing && !editingPractical && !swapTarget && (
          <div className="alert alert-error">{error}</div>
        )}

        {tab === 'practical' ? (<DataTable footer={`${practical.length} ta mashg‘ulot`}>
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Vaqt</th>
                {showGroupCol && <th>Guruh</th>}
                <th>Instruktor</th>
                <th>Avtomobil</th>
                <th>Marshrut</th>
                <th>Poligon</th>
                <th>Bandlik</th>
                <th>O&apos;quvchilar</th>
                <th>Holat</th>
                {canManage && <th className="col-actions">Amallar</th>}
              </tr>
            </thead>
            <tbody>
              {practical.map((session, i) => {
                const groupNames = [...new Set(session.students.map((s) => s.group?.name).filter(Boolean))];
                return (
                <tr key={session.id}>
                  <td className="col-no">{i + 1}</td>
                  <td>
                    <div className="sch-time">
                      <span className="cell-primary">{formatDateShort(session.startAt)}</span>
                      <span className="cell-muted">
                        {formatTimeShort(session.startAt)}–{formatTimeShort(session.endAt)}
                      </span>
                    </div>
                  </td>
                  {showGroupCol && (
                    <td>
                      {groupNames.length
                        ? <span className="cell-primary">{groupNames.join(', ')}</span>
                        : <span className="cell-muted">—</span>}
                    </td>
                  )}
                  <td>
                    <span className="cell-primary">
                      {formatPersonDisplay(session.instructor)}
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
                    {session.practiceArea?.name || session.tracking?.areaName ? (
                      <div className="sch-stack">
                        <span className="cell-primary">
                          {session.practiceArea?.name ?? session.tracking?.areaName}
                        </span>
                        {session.tracking?.reached ? (
                          <span className="cell-muted">
                            {session.tracking.insideNow ? 'Hozir poligonda' : 'Yetib borgan'}
                            {session.tracking.dwellMinutes ? ` · ${session.tracking.dwellMinutes} daq` : ''}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span className="cell-muted">—</span>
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
                        canSwapSession(session) ? (
                          <button
                            key={student.id}
                            type="button"
                            className="sch-chip sch-chip--action"
                            title={`${student.phone || ''} · Almashtirish`}
                            onClick={() => void openSwapStudent(session, student)}
                          >
                            {student.lastName} {student.firstName?.charAt(0)}.
                          </button>
                        ) : (
                          <span key={student.id} className="sch-chip" title={student.phone}>
                            {student.lastName} {student.firstName?.charAt(0)}.
                          </span>
                        )
                      ))}
                      {!session.students.length && <span className="cell-muted">—</span>}
                    </div>
                  </td>
                  <td><span className="badge badge-blue">{statusLabel(session.status)}</span></td>
                  {canManage && (
                    <td className="col-actions">
                      <RowActions
                        onEdit={() => void openEditPractical(session)}
                        onDelete={() => deletePractical(session)}
                        confirmMessage="Bu amaliy mashg‘ulotni o‘chirasizmi?"
                      />
                    </td>
                  )}
                </tr>
              );
              })}
              {!practical.length && (
                <tr><td colSpan={(canManage ? 10 : 9) + (showGroupCol ? 1 : 0)} className="empty">
                  Amaliy mashg‘ulotlar yo‘q
                </td></tr>
              )}
            </tbody>
          </DataTable>) : (<DataTable footer={`${schedules.length} ta dars`}>
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Dars</th>
                {showGroupCol && <th>Guruh</th>}
                <th>Turi</th>
                <th>Vaqt</th>
                <th>Joy</th>
                <th>O&apos;qituvchi</th>
                {canManage && <th className="col-actions">Amallar</th>}
              </tr>
            </thead>
            <tbody>
              {schedules.map((s, i) => (
                <tr key={s.id}>
                  <td className="col-no">{i + 1}</td>
                  <td>
                    <span className="cell-primary">
                      {s.title || LESSON_TYPE_LABELS[s.lessonType] || s.lessonType}
                    </span>
                  </td>
                  {showGroupCol && (
                    <td>
                      {s.group?.name
                        ? <span className="cell-primary">{s.group.name}</span>
                        : <span className="cell-muted">—</span>}
                    </td>
                  )}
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
                      ? <span className="cell-primary">{formatPersonDisplay(s.instructor)}</span>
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
                  <td colSpan={(canManage ? 7 : 6) + (showGroupCol ? 1 : 0)} className="empty">Jadval bo‘sh</td>
                </tr>
              )}
            </tbody>
          </DataTable>)}
      </PageBody>

      {swapTarget && (<div className="modal-overlay" onClick={() => !swapLoading && setSwapTarget(null)} role="presentation">
          <div className="modal-panel form-modal sch-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 className="sch-modal__title">O‘quvchini almashtirish</h2>
                <div className="cell-muted">
                  {formatPersonDisplay(swapTarget.student)}
                  {' · '}
                  {formatDateShort(swapTarget.session.startAt)} {formatTimeShort(swapTarget.session.startAt)}
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSwapTarget(null)} disabled={swapLoading}>✕</button>
            </div>
            <div className="sch-modal__body">
              {error && <div className="alert alert-error">{error}</div>}
              <p className="cell-muted" style={{ marginBottom: 12 }}>
                Faqat dars boshlanishidan oldin. Avval guruhni, keyin o‘quvchini tanlang.
              </p>
              <label className="field-label">Guruh</label>
              <select
                className="select"
                value={swapFilterGroupId}
                disabled={swapLoading || !swapCandidateGroups.length}
                onChange={(e) => {
                  const nextGroup = e.target.value;
                  setSwapFilterGroupId(nextGroup);
                  const nextList = nextGroup
                    ? swapCandidates.filter((c) => c.group?.id === nextGroup)
                    : swapCandidates;
                  setSwapNewStudentId(nextList[0]?.id ?? '');
                }}
                style={{ marginBottom: 12 }}
              >
                {!swapCandidateGroups.length && <option value="">Guruh yo‘q</option>}
                {swapCandidateGroups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <label className="field-label">Yangi o‘quvchi</label>
              <select
                className="select"
                value={swapNewStudentId}
                disabled={swapLoading || !filteredSwapCandidates.length}
                onChange={(e) => setSwapNewStudentId(e.target.value)}
              >
                {!filteredSwapCandidates.length && <option value="">Bo‘sh o‘quvchi yo‘q</option>}
                {filteredSwapCandidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatPersonDisplay(c)}
                    {c.phone ? ` · ${c.phone}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-modal__footer">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void confirmSwapStudent()}
                disabled={swapLoading || !swapNewStudentId}
              >
                {swapLoading ? 'Saqlanmoqda...' : 'Almashtirish'}
              </button>
            </div>
          </div>
        </div>)}

      {canManage && creatingTheory && (<div className="modal-overlay" onClick={() => setCreatingTheory(false)} role="presentation">
          <div className="modal-panel form-modal sch-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 className="sch-modal__title">Nazariy dars</h2>
                <div className="cell-muted">{createGroupName || 'Guruh tanlang'}</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCreatingTheory(false)}>✕</button>
            </div>
            <div className="sch-modal__body">
              {error && <div className="alert alert-error">{error}</div>}
              <div>
                <label className="field-label">Guruh</label>
                <select
                  className="select"
                  value={createGroupId}
                  onChange={(e) => applyCreateGroup(e.target.value)}
                >
                  <option value="">Tanlang</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{groupScheduleLabel(g)}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label">Mavzu</label>
                <input className="input" value={theoryForm.title} onChange={(e) => setTheoryForm((f) => ({ ...f, title: e.target.value }))}/>
              </div>
              <div>
                <label className="field-label">O&apos;qituvchi</label>
                <select className="select" value={theoryForm.instructorId} onChange={(e) => setTheoryForm((f) => ({ ...f, instructorId: e.target.value }))}>
                  <option value="">Tanlanmagan</option>
                  {theoryStaff.map((person) => (<option key={person.id} value={person.id}>{formatPersonDisplay(person)}</option>))}
                </select>
              </div>
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Boshlanish</label>
                  <input
                    className="input"
                    type="datetime-local"
                    value={theoryForm.startAt}
                    onChange={(e) => {
                      const startAt = e.target.value;
                      setTheoryForm((f) => {
                        const next = { ...f, startAt };
                        if (!f.endAt && startAt) {
                          const d = new Date(startAt);
                          if (!Number.isNaN(d.getTime())) {
                            d.setHours(d.getHours() + 1);
                            next.endAt = toLocalInput(d.toISOString());
                          }
                        }
                        return next;
                      });
                    }}
                  />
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
            </div>
            <div className="form-modal__footer">
              <button type="button" className="btn btn-primary" onClick={saveTheory} disabled={saving || !createGroupId || !theoryForm.startAt || !theoryForm.endAt}>
                {saving ? 'Saqlanmoqda...' : 'Yaratish'}
              </button>
            </div>
          </div>
        </div>)}

      {canManage && (creatingPractical || editingPractical) && (<div className="modal-overlay" onClick={() => { setCreatingPractical(false); setEditingPractical(null); }} role="presentation">
          <div className="modal-panel form-modal sch-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 className="sch-modal__title">{editingPractical ? 'Amaliy darsni tahrirlash' : 'Amaliy dars'}</h2>
                <div className="cell-muted">{createGroupNames || 'Guruh tanlang'}</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setCreatingPractical(false); setEditingPractical(null); }}>✕</button>
            </div>
            <div className="sch-modal__body">
              {error && <div className="alert alert-error">{error}</div>}
              <div>
                <label className="field-label">
                  Guruhlar · {createGroupIds.length} tanlandi
                </label>
                <div className="sch-checklist">
                  {groups.map((g) => {
                    const checked = createGroupIds.includes(g.id);
                    return (
                      <label key={g.id} className={`sch-checklist__item${checked ? ' is-checked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => applyPracticalGroups(toggleId(createGroupIds, g.id))}
                        />
                        <span>{groupScheduleLabel(g)}</span>
                      </label>
                    );
                  })}
                  {!groups.length && <div className="cell-muted">Guruh yo‘q</div>}
                </div>
              </div>
              <StudentMultiSelect
                value={practicalForm.studentIds}
                capacity={vehicles.find((v) => v.id === practicalForm.vehicleId)?.studentCapacity}
                startAt={practicalForm.startAt}
                endAt={practicalForm.endAt}
                excludeSessionId={editingPractical?.id}
                onChange={(studentIds) => setPracticalForm((f) => ({ ...f, studentIds }))}
              />
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Instruktor</label>
                  <select className="select" value={practicalForm.instructorId} onChange={(e) => setPracticalForm((f) => applyInstructorChoice(f, e.target.value))}>
                    <option value="">Tanlang</option>
                    {instructors.map((person) => (<option key={person.id} value={person.id}>{formatPersonDisplay(person)}</option>))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Avtomobil</label>
                  <select
                    className="select"
                    value={practicalForm.vehicleId}
                    onChange={(e) => setPracticalForm((f) => ({ ...f, vehicleId: e.target.value }))}
                  >
                    <option value="">Tanlang</option>
                    {vehicles.map((vehicle) => (<option key={vehicle.id} value={vehicle.id}>
                        {vehicle.plateNumber}{vehicle.studentCapacity ? ` (${vehicle.studentCapacity})` : ''}
                      </option>))}
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">Poligon</label>
                <select
                  className="select"
                  value={practicalForm.practiceAreaId}
                  onChange={(e) => setPracticalForm((f) => ({ ...f, practiceAreaId: e.target.value }))}
                >
                  <option value="">Tanlang</option>
                  {practiceAreas.map((area) => (
                    <option key={area.id} value={area.id}>{area.name}</option>
                  ))}
                </select>
                {!practiceAreas.length && (
                  <div className="cell-muted" style={{ marginTop: 6 }}>
                    Avval Avtopark → Poligonlarda mashq maydonini yarating
                  </div>
                )}
              </div>
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Boshlanish</label>
                  <input
                    className="input"
                    type="datetime-local"
                    value={practicalForm.startAt}
                    onChange={(e) => {
                      const startAt = e.target.value;
                      setPracticalForm((f) => {
                        const next = { ...f, startAt };
                        if (!f.endAt && startAt) {
                          const d = new Date(startAt);
                          if (!Number.isNaN(d.getTime())) {
                            d.setHours(d.getHours() + 1);
                            next.endAt = toLocalInput(d.toISOString());
                          }
                        }
                        const booked = bookedStudentIdsForSlot(next.startAt, next.endAt, editingPractical?.id);
                        next.studentIds = next.studentIds.filter((id) => !booked.has(id));
                        return next;
                      });
                    }}
                  />
                </div>
                <div>
                  <label className="field-label">Tugash</label>
                  <input
                    className="input"
                    type="datetime-local"
                    value={practicalForm.endAt}
                    onChange={(e) => setPracticalForm((f) => {
                      const endAt = e.target.value;
                      const booked = bookedStudentIdsForSlot(f.startAt, endAt, editingPractical?.id);
                      return {
                        ...f,
                        endAt,
                        studentIds: f.studentIds.filter((id) => !booked.has(id)),
                      };
                    })}
                  />
                </div>
              </div>
            </div>
            <div className="form-modal__footer">
              <button type="button" className="btn btn-primary" onClick={savePractical} disabled={saving
                || !createGroupIds.length
                || !practicalForm.studentIds.length
                || !practicalForm.instructorId
                || !practicalForm.vehicleId
                || !practicalForm.practiceAreaId
                || !practicalForm.startAt
                || !practicalForm.endAt}>
                {saving ? 'Saqlanmoqda...' : editingPractical ? 'Saqlash' : 'Yaratish'}
              </button>
            </div>
          </div>
        </div>)}

      {canManage && creatingMonthly && (<div className="modal-overlay" onClick={() => setCreatingMonthly(false)} role="presentation">
          <div className="modal-panel form-modal sch-modal sch-modal--wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 className="sch-modal__title">Oylik amaliy grafik</h2>
                <div className="cell-muted">{createGroupName || 'Guruh tanlang'}</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCreatingMonthly(false)}>✕</button>
            </div>
            <div className="sch-modal__body sch-modal__body--scroll">
              {error && <div className="alert alert-error">{error}</div>}
              {planResult && <div className="alert alert-success">{planResult}</div>}
              <div>
                <label className="field-label">Guruh</label>
                <select
                  className="select"
                  value={createGroupId}
                  onChange={(e) => {
                    applyCreateGroup(e.target.value);
                    setMonthlyForm((f) => ({ ...f, studentIds: [] }));
                  }}
                >
                  <option value="">Tanlang</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{groupScheduleLabel(g)}</option>)}
                </select>
              </div>
              <StudentMultiSelect
                value={monthlyForm.studentIds}
                capacity={vehicles.find((v) => v.id === monthlyForm.vehicleId)?.studentCapacity}
                onChange={(studentIds) => setMonthlyForm((f) => ({ ...f, studentIds }))}
              />
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Instruktor</label>
                  <select className="select" value={monthlyForm.instructorId} onChange={(e) => {
                    const instructorId = e.target.value;
                    setMonthlyForm((f) => {
                      const next = applyInstructorChoice(f, instructorId);
                      if (next.practiceAreaId)
                        void loadApproaches(next.practiceAreaId, next.vehicleId || undefined);
                      return next;
                    });
                  }}>
                    <option value="">Tanlang</option>
                    {instructors.map((person) => (<option key={person.id} value={person.id}>{formatPersonDisplay(person)}</option>))}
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
                <label className="field-label">Poligon</label>
                <select
                  className="select"
                  value={monthlyForm.practiceAreaId}
                  onChange={async (e) => {
                    const practiceAreaId = e.target.value;
                    setMonthlyForm((f) => ({ ...f, practiceAreaId, routeIds: [] }));
                    if (practiceAreaId) {
                      await loadApproaches(practiceAreaId, monthlyForm.vehicleId || undefined);
                    }
                    else {
                      setApproaches([]);
                    }
                  }}
                >
                  <option value="">Tanlang</option>
                  {practiceAreas.map((area) => (
                    <option key={area.id} value={area.id}>{area.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">Yo‘nalishlar (kunlar bo‘yicha navbat)</label>
                <div className="sch-route-picks">
                  {approachesLoading && <span className="cell-muted">Yo‘nalishlar yuklanmoqda...</span>}
                  {!approachesLoading && approaches.map((approach) => {
                    const checked = monthlyForm.routeIds.includes(approach.routeId || approach.key);
                    return (
                      <label key={approach.key} className={`sch-route-pick${checked ? ' is-on' : ''}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={async () => {
                            if (!monthlyForm.practiceAreaId)
                              return;
                            try {
                              const routeId = await resolveRouteId(
                                monthlyForm.practiceAreaId,
                                approach.key,
                                approach.routeId,
                                approach,
                              );
                              setMonthlyForm((f) => ({
                                ...f,
                                routeIds: toggleId(f.routeIds, routeId),
                              }));
                            }
                            catch (err) {
                              setError(err instanceof Error ? err.message : 'Yo‘nalish saqlanmadi');
                            }
                          }}
                        />
                        {approach.label}
                        {approach.distanceM != null ? ` · ${Math.round(approach.distanceM / 100) / 10} km` : ''}
                      </label>
                    );
                  })}
                  {!approachesLoading && !approaches.length && monthlyForm.practiceAreaId && (
                    <span className="cell-muted">Yo‘nalish topilmadi</span>
                  )}
                  {!monthlyForm.practiceAreaId && (
                    <span className="cell-muted">Avval poligon tanlang</span>
                  )}
                </div>
                <div className="cell-muted" style={{ marginTop: 6 }}>
                  Tanlanmasa — birinchi yo‘nalish avtomatik olinadi. Oxiri doim poligonda.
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
                    {MONTH_LABELS.map((label, i) => (<option key={label} value={i + 1}>{label}</option>))}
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
            <div className="form-modal__footer">
              <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={saveMonthly} disabled={saving
                || !createGroupId
                || !monthlyForm.studentIds.length
                || !monthlyForm.instructorId
                || !monthlyForm.vehicleId
                || !monthlyForm.practiceAreaId
                || !monthlyForm.days.length}>
                {saving ? 'Yaratilmoqda...' : 'Oylik grafikni yaratish'}
              </button>
            </div>
          </div>
        </div>)}

      {canManage && editing && (<div className="modal-overlay" onClick={() => setEditing(null)} role="presentation">
          <div className="modal-panel form-modal sch-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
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
            </div>
            <div className="form-modal__footer">
              <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={saving}>
                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </div>
          </div>
        </div>)}
    </PageShell>);
}
