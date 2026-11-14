'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, getApiUrl, getToken, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { IconDelete } from '@/components/ui/ToolbarIcons';
import { statusLabel } from '@/lib/status-labels';
import { canManageSchedule, canManageWalkIn, canOrganizePracticalSchedule } from '@/lib/permissions';
import { formatGroupName, formatPersonDisplay } from '@/lib/format-text';
import { formatDayMonthShort, formatTime, formatPlate } from '@/lib/format';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import { CloseIcon } from '@/components/ui/Modal';

function IconReceipt() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z"/>
            <path d="M8 7h8M8 11h8M8 15h5"/>
        </svg>
    );
}
function IconComplete() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
            <polyline points="22 4 12 14.01 9 11.01"/>
        </svg>
    );
}
function IconEdit() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
        </svg>
    );
}
function IconCancel() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="12" cy="12" r="10"/>
            <line x1="15" y1="9" x2="9" y2="15"/>
            <line x1="9" y1="9" x2="15" y2="15"/>
        </svg>
    );
}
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
/** Vaqt oralig‘idagi bandlik — GET /bookings/availability */
interface ResourceConflict {
    kind: 'PRACTICAL' | 'WALK_IN';
    startAt: string;
    endAt: string;
    vehicleId: string | null;
}
interface ResourceAvailability {
    startAt: string;
    endAt: string;
    instructors: Record<string, {
        freeForPractical: boolean;
        freeForWalkIn: boolean;
        /** Shu vaqtda faqat shu mashinadagi sessiyada — boshqa mashinaga bo‘lmaydi */
        practicalOnlyVehicleId: string | null;
        conflicts: ResourceConflict[];
    }>;
    vehicles: Record<string, {
        capacity: number;
        occupancy: number;
        freeSeats: number;
        freeForPractical: boolean;
        freeForWalkIn: boolean;
        sessionInstructorIds: string[];
        conflicts: ResourceConflict[];
    }>;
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
    freeSeats?: number;
    createdBy?: {
        id: string;
        firstName: string;
        lastName: string;
        role?: string;
    } | null;
    instructor: {
        id: string;
        firstName: string;
        lastName: string;
    };
    instructors?: Array<{
        id: string;
        firstName: string;
        lastName: string;
    }>;
    mixedInstructors?: boolean;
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
        mine?: boolean;
        instructor?: {
            id: string;
            firstName: string;
            lastName: string;
        };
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
interface WalkInItem {
    id: string;
    customerName: string;
    customerPhone: string | null;
    category: string;
    billingMode?: 'HOURLY' | 'LAP';
    durationMinutes: number;
    laps?: number;
    hourlyRate: number;
    lapRate?: number;
    amount: number;
    receiptNumber: string;
    paidAt: string | null;
    paymentMethod?: 'CASH' | 'CLICK';
    payUrl?: string;
    status: string;
    instructor?: { id: string; firstName: string; lastName: string };
    vehicle?: { id: string; plateNumber: string; brand?: string | null; model?: string | null } | null;
    schedule?: { id: string; startAt: string; endAt: string; title: string | null; location: string | null; practiceAreaId?: string | null } | null;
    createdBy?: { id: string; firstName: string; lastName: string } | null;
}
interface WalkInPricing {
    categories: string[];
    hourlyPrices: Record<string, number>;
    lapPrices: Record<string, number>;
    organizationName?: string;
}
const WALK_IN_STATUS_LABELS: Record<string, string> = {
    PENDING_PAYMENT: 'Click kutilmoqda',
    PAID: 'To‘langan',
    IN_PROGRESS: 'Jarayonda',
    COMPLETED: 'Yakunlangan',
    CANCELLED: 'Bekor',
};
const emptyWalkIn = {
    customerName: '',
    customerPhone: '',
    category: 'B',
    billingMode: 'HOURLY' as 'HOURLY' | 'LAP',
    durationMinutes: 60,
    laps: 1,
    instructorId: '',
    vehicleId: '',
    practiceAreaId: '',
    startAt: '',
    paymentMethod: 'CASH' as 'CASH' | 'CLICK',
};
/** Safari async dan keyin window.open ni bloklaydi — iframe orqali chop etish (user gesture). */
function printReceiptHtml(html: string) {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
        iframe.remove();
        return;
    }
    // Avto-print skriptini olib tashlash — tugmadan chaqiramiz
    const clean = html.replace(/<script[\s\S]*?<\/script>/gi, '');
    doc.open();
    doc.write(clean);
    doc.close();
    const win = iframe.contentWindow;
    const run = () => {
        try {
            win?.focus();
            win?.print();
        }
        finally {
            setTimeout(() => iframe.remove(), 1500);
        }
    };
    if (iframe.contentDocument?.readyState === 'complete') {
        setTimeout(run, 50);
    }
    else {
        iframe.onload = () => setTimeout(run, 50);
    }
}
function moneyUz(n: number) {
    return n.toLocaleString('ru-RU');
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
function formatDateShort(iso?: string | null) {
    if (!iso) return '—';
    return formatDayMonthShort(iso);
}
function formatTimeShort(iso?: string | null) {
    if (!iso) return '—';
    return formatTime(iso);
}
function toLocalInput(iso?: string | null) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime()))
        return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/**
 * Oyna ichidagi xato. Oyna uzun bo‘lsa xato tepada qolib, "Saqlash" pastda
 * bosilganda ko‘rinmay qolardi — endi xato chiqqanda o‘zi ko‘rinadigan joyga
 * suriladi.
 */
function ModalError({ message }: { message: string }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (message)
            ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [message]);
    if (!message)
        return null;
    return <div ref={ref} className="alert alert-error" role="alert">{message}</div>;
}
function addMinutesLocal(localValue: string, minutes: number): string {
    const d = new Date(localValue);
    if (!localValue || Number.isNaN(d.getTime()))
        return '';
    d.setMinutes(d.getMinutes() + minutes);
    return toLocalInput(d.toISOString());
}
export default function SchedulesPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canManage = canOrganizePracticalSchedule(user?.role, user?.permissions) || canManageSchedule(user?.permissions);
    const canWalkIn = canManageWalkIn(user?.role, user?.permissions ?? []);
    const canSetWalkInPrice = user?.role === 'DIRECTOR' || user?.role === 'MODERATOR' || user?.role === 'SUPER_ADMIN';
    const canDeleteWalkIn = canSetWalkInPrice;
    const isPracticeDesk = user?.role === 'PRACTICE_DESK';
    const { activeBranchId, branchQuery, createBranchId, } = useBranchContext();
    const [groups, setGroups] = useState<Group[]>([]);
    const [schedules, setSchedules] = useState<Schedule[]>([]);
    const [practical, setPractical] = useState<PracticalSession[]>([]);
    const [walkIns, setWalkIns] = useState<WalkInItem[]>([]);
    const [walkInPricing, setWalkInPricing] = useState<WalkInPricing>({ categories: ['B'], hourlyPrices: {}, lapPrices: {} });
    const [instructors, setInstructors] = useState<StaffOption[]>([]);
    const [teachers, setTeachers] = useState<StaffOption[]>([]);
    const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
    const [practiceAreas, setPracticeAreas] = useState<PracticeAreaOption[]>([]);
    const [approaches, setApproaches] = useState<ApproachOption[]>([]);
    const [approachesLoading, setApproachesLoading] = useState(false);
    const [students, setStudents] = useState<StudentOption[]>([]);
    const [tab, setTab] = useState<'theory' | 'practical' | 'walkin'>(
        isPracticeDesk && canWalkIn ? 'walkin' : 'practical',
    );
    const [selectedGroup, setSelectedGroup] = useState('');
    const [filterYear, setFilterYear] = useState(() => new Date().getFullYear());
    const [filterMonth, setFilterMonth] = useState(() => new Date().getMonth() + 1);
    const [filterDay, setFilterDay] = useState<number | ''>(() => new Date().getDate());
    const [createGroupId, setCreateGroupId] = useState('');
    const [createGroupIds, setCreateGroupIds] = useState<string[]>([]);
    const [creatingTheory, setCreatingTheory] = useState(false);
    const [creatingPractical, setCreatingPractical] = useState(false);
    const [joiningPractical, setJoiningPractical] = useState<PracticalSession | null>(null);
    const [creatingMonthly, setCreatingMonthly] = useState(false);
    const [creatingWalkIn, setCreatingWalkIn] = useState(false);
    const [editingWalkIn, setEditingWalkIn] = useState<WalkInItem | null>(null);
    const [walkInForm, setWalkInForm] = useState(emptyWalkIn);
    const [walkInPriceEdit, setWalkInPriceEdit] = useState('');
    const [walkInLapPriceEdit, setWalkInLapPriceEdit] = useState('');
    const [walkInPriceCategory, setWalkInPriceCategory] = useState('B');
    const [receiptHtml, setReceiptHtml] = useState('');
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
    // Vaqt tanlangandan keyin shu oraliqda bo‘sh instruktor/mashinalar
    const [practicalAvail, setPracticalAvail] = useState<ResourceAvailability | null>(null);
    const [practicalAvailLoading, setPracticalAvailLoading] = useState(false);
    const [walkInAvail, setWalkInAvail] = useState<ResourceAvailability | null>(null);
    const [walkInAvailLoading, setWalkInAvailLoading] = useState(false);
    /** Saqlash xato bersa bandlikni qayta yuklash uchun */
    const [availNonce, setAvailNonce] = useState(0);
    const practicalAvailReq = useRef(0);
    const walkInAvailReq = useRef(0);
    const practicalModalOpen = creatingPractical || !!editingPractical;
    const practicalRange = useMemo(() => {
        const s = new Date(practicalForm.startAt);
        const e = new Date(practicalForm.endAt || addMinutesLocal(practicalForm.startAt, 60));
        if (!practicalForm.startAt || Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s)
            return null;
        return { startAt: s.toISOString(), endAt: e.toISOString() };
    }, [practicalForm.startAt, practicalForm.endAt]);
    const practicalExclude = editingPractical ? sessionBookingIds(editingPractical).join(',') : '';
    useEffect(() => {
        if (!orgId || !practicalModalOpen || !practicalRange) {
            setPracticalAvail(null);
            return;
        }
        const reqId = ++practicalAvailReq.current;
        setPracticalAvailLoading(true);
        const params = new URLSearchParams(practicalRange);
        if (practicalExclude)
            params.set('excludeBookingIds', practicalExclude);
        const t = window.setTimeout(() => {
            api<ResourceAvailability>(`/organizations/${orgId}/bookings/availability?${params}`)
                .then((res) => {
                    if (reqId === practicalAvailReq.current)
                        setPracticalAvail(res);
                })
                .catch((e) => {
                    if (reqId === practicalAvailReq.current) {
                        setPracticalAvail(null);
                        setError(e instanceof Error ? e.message : 'Bandlik yuklanmadi');
                    }
                })
                .finally(() => {
                    if (reqId === practicalAvailReq.current)
                        setPracticalAvailLoading(false);
                });
        }, 250);
        return () => window.clearTimeout(t);
    }, [orgId, practicalModalOpen, practicalRange, practicalExclude, availNonce]);
    const walkInRange = useMemo(() => {
        const s = new Date(walkInForm.startAt);
        const minutes = Number(walkInForm.durationMinutes) || 60;
        if (!walkInForm.startAt || Number.isNaN(s.getTime()))
            return null;
        const e = new Date(s.getTime() + minutes * 60000);
        return { startAt: s.toISOString(), endAt: e.toISOString() };
    }, [walkInForm.startAt, walkInForm.durationMinutes]);
    const walkInExclude = editingWalkIn?.id ?? '';
    useEffect(() => {
        if (!orgId || !creatingWalkIn || !walkInRange) {
            setWalkInAvail(null);
            return;
        }
        const reqId = ++walkInAvailReq.current;
        setWalkInAvailLoading(true);
        const params = new URLSearchParams(walkInRange);
        if (walkInExclude)
            params.set('excludeWalkInId', walkInExclude);
        const t = window.setTimeout(() => {
            api<ResourceAvailability>(`/organizations/${orgId}/bookings/availability?${params}`)
                .then((res) => {
                    if (reqId === walkInAvailReq.current)
                        setWalkInAvail(res);
                })
                .catch((e) => {
                    if (reqId === walkInAvailReq.current) {
                        setWalkInAvail(null);
                        setError(e instanceof Error ? e.message : 'Bandlik yuklanmadi');
                    }
                })
                .finally(() => {
                    if (reqId === walkInAvailReq.current)
                        setWalkInAvailLoading(false);
                });
        }, 250);
        return () => window.clearTimeout(t);
    }, [orgId, creatingWalkIn, walkInRange, walkInExclude, availNonce]);
    /** Amaliy: instruktor shu vaqtda (tanlangan mashina bilan) bo‘shmi */
    function practicalInstructorOk(instructorId: string, vehicleId: string) {
        const a = practicalAvail?.instructors[instructorId];
        if (!a)
            return true;
        if (a.freeForPractical)
            return true;
        return !!a.practicalOnlyVehicleId && (!vehicleId || vehicleId === a.practicalOnlyVehicleId);
    }
    function practicalVehicleOk(vehicleId: string, instructorId: string) {
        const v = practicalAvail?.vehicles[vehicleId];
        if (v && !v.freeForPractical)
            return false;
        const a = instructorId ? practicalAvail?.instructors[instructorId] : undefined;
        if (a && !a.freeForPractical && a.practicalOnlyVehicleId)
            return a.practicalOnlyVehicleId === vehicleId;
        return true;
    }
    function walkInInstructorOk(instructorId: string) {
        const a = walkInAvail?.instructors[instructorId];
        return !a || a.freeForWalkIn;
    }
    function walkInVehicleOk(vehicleId: string) {
        const v = walkInAvail?.vehicles[vehicleId];
        return !v || v.freeForWalkIn;
    }
    // Vaqt o‘zgarib, tanlangan instruktor/mashina band bo‘lib qolsa — tanlovni bo‘shatamiz
    useEffect(() => {
        if (!practicalAvail)
            return;
        setPracticalForm((f) => {
            let next = f;
            if (f.instructorId && !practicalInstructorOk(f.instructorId, joiningPractical ? f.vehicleId : '')) {
                next = { ...next, instructorId: '' };
            }
            if (!joiningPractical && next.vehicleId && !practicalVehicleOk(next.vehicleId, next.instructorId)) {
                next = { ...next, vehicleId: '' };
            }
            return next;
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [practicalAvail]);
    useEffect(() => {
        if (!walkInAvail)
            return;
        setWalkInForm((f) => {
            let next = f;
            if (f.instructorId && !walkInInstructorOk(f.instructorId))
                next = { ...next, instructorId: '' };
            if (next.vehicleId && !walkInVehicleOk(next.vehicleId))
                next = { ...next, vehicleId: '' };
            return next;
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [walkInAvail]);
    function conflictLabel(c?: ResourceConflict) {
        if (!c)
            return '';
        return `${formatTimeShort(c.startAt)}–${formatTimeShort(c.endAt)}${c.kind === 'WALK_IN' ? ' (tashqi)' : ''}`;
    }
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
    function loadWalkIns() {
        if (!orgId || !canWalkIn) {
            setWalkIns([]);
            return;
        }
        const { from, to } = filterRange(filterYear, filterMonth, filterDay);
        const params = new URLSearchParams({ from, to });
        if (activeBranchId) params.set('branchId', activeBranchId);
        api<WalkInItem[]>(`/organizations/${orgId}/walk-ins?${params.toString()}`)
            .then(setWalkIns)
            .catch((e) => setError(e instanceof Error ? e.message : 'Tashqi amaliy yuklanmadi'));
    }
    function loadWalkInPricing() {
        if (!orgId || !canWalkIn) return;
        api<WalkInPricing>(`/organizations/${orgId}/walk-ins/pricing`)
            .then((p) => {
                const next: WalkInPricing = {
                    categories: p.categories?.length ? p.categories : ['B'],
                    hourlyPrices: p.hourlyPrices ?? {},
                    lapPrices: p.lapPrices ?? {},
                    organizationName: p.organizationName,
                };
                setWalkInPricing(next);
                const cats = next.categories;
                setWalkInPriceCategory((prev) => {
                    const cat = cats.includes(prev) ? prev : cats[0];
                    setWalkInPriceEdit(next.hourlyPrices[cat] != null ? String(next.hourlyPrices[cat]) : '');
                    setWalkInLapPriceEdit(next.lapPrices[cat] != null ? String(next.lapPrices[cat]) : '');
                    return cat;
                });
                setWalkInForm((f) => ({
                    ...f,
                    category: cats.includes(f.category) ? f.category : cats[0],
                }));
            })
            .catch(console.error);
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
        if (!canWalkIn && tab === 'walkin')
            setTab('practical');
    }, [canWalkIn, tab]);
    useEffect(() => {
        if (!orgId) {
            setSchedules([]);
            setPractical([]);
            setWalkIns([]);
            setStudents([]);
            return;
        }
        loadSchedules(selectedGroup || undefined);
        loadPractical(selectedGroup || undefined);
        loadWalkIns();
        loadWalkInPricing();
        if (selectedGroup)
            loadStudents(selectedGroup);
        else
            setStudents([]);
    }, [selectedGroup, orgId, activeBranchId, filterYear, filterMonth, filterDay, canWalkIn]);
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
    function openCreateWalkIn() {
        if (!canWalkIn)
            return;
        setError('');
        setEditingWalkIn(null);
        setCreatingWalkIn(true);
        loadWalkInPricing();
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const startAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
        // Instruktor/mashina oldindan tanlanmaydi — avval vaqt, keyin shu vaqtda
        // bo‘shlar ro‘yxatidan tanlanadi.
        setWalkInForm({
            ...emptyWalkIn,
            category: walkInPricing.categories[0] || 'B',
            practiceAreaId: solePracticeAreaId(practiceAreas),
            startAt,
        });
    }
    function openEditWalkIn(w: WalkInItem) {
        setError('');
        setEditingWalkIn(w);
        setCreatingWalkIn(true);
        setWalkInForm({
            ...emptyWalkIn,
            customerName: w.customerName,
            customerPhone: w.customerPhone || '',
            category: w.category,
            billingMode: w.billingMode || 'HOURLY',
            durationMinutes: w.durationMinutes,
            laps: w.laps || 1,
            instructorId: w.instructor?.id || '',
            vehicleId: w.vehicle?.id || '',
            practiceAreaId: w.schedule?.practiceAreaId || '',
            startAt: toLocalInput(w.schedule?.startAt || w.paidAt || undefined),
            paymentMethod: w.paymentMethod || 'CASH',
        });
    }
    async function saveWalkInPrice(unit: 'hourly' | 'lap') {
        if (!orgId || !canSetWalkInPrice) return;
        setSaving(true);
        setError('');
        try {
            const priceRaw = (unit === 'lap' ? walkInLapPriceEdit : walkInPriceEdit).trim();
            const price = priceRaw === '' ? null : Number(priceRaw.replace(/\s/g, ''));
            if (price != null && (!Number.isFinite(price) || price < 0)) {
                throw new Error('Narx noto‘g‘ri');
            }
            const res = await api<WalkInPricing & { hourlyPrices: Record<string, number>; lapPrices?: Record<string, number> }>(
                `/organizations/${orgId}/walk-ins/pricing`,
                {
                    method: 'POST',
                    body: JSON.stringify({ category: walkInPriceCategory, price, unit }),
                },
            );
            const next: WalkInPricing = {
                categories: res.categories ?? walkInPricing.categories,
                hourlyPrices: res.hourlyPrices ?? {},
                lapPrices: res.lapPrices ?? {},
            };
            setWalkInPricing(next);
            setWalkInPriceEdit(next.hourlyPrices[walkInPriceCategory] != null ? String(next.hourlyPrices[walkInPriceCategory]) : '');
            setWalkInLapPriceEdit(next.lapPrices[walkInPriceCategory] != null ? String(next.lapPrices[walkInPriceCategory]) : '');
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Narx saqlanmadi');
        }
        finally {
            setSaving(false);
        }
    }
    async function submitWalkIn() {
        if (!orgId) return;
        setSaving(true);
        setError('');
        try {
            if (!walkInForm.customerName.trim()) throw new Error('Mijoz ismini kiriting');
            if (!walkInForm.instructorId) throw new Error('Instruktor tanlang');
            if (!walkInForm.category) throw new Error('Toifa tanlang');
            if (editingWalkIn) {
                await api(`/organizations/${orgId}/walk-ins/${editingWalkIn.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                        customerName: walkInForm.customerName.trim(),
                        customerPhone: walkInForm.customerPhone.trim() || null,
                        instructorId: walkInForm.instructorId,
                        vehicleId: walkInForm.vehicleId || null,
                        practiceAreaId: walkInForm.practiceAreaId || null,
                        durationMinutes: Number(walkInForm.durationMinutes),
                        startAt: walkInForm.startAt
                            ? new Date(walkInForm.startAt).toISOString()
                            : undefined,
                    }),
                });
                setCreatingWalkIn(false);
                setEditingWalkIn(null);
                setWalkInForm(emptyWalkIn);
                loadWalkIns();
                loadPractical();
                return;
            }
            const res = await api<WalkInItem & { receiptHtml?: string }>(
                `/organizations/${orgId}/walk-ins/checkout`,
                {
                    method: 'POST',
                    body: JSON.stringify({
                        customerName: walkInForm.customerName.trim(),
                        customerPhone: walkInForm.customerPhone.trim() || undefined,
                        category: walkInForm.category,
                        billingMode: walkInForm.billingMode,
                        durationMinutes: Number(walkInForm.durationMinutes),
                        laps: walkInForm.billingMode === 'LAP' ? Number(walkInForm.laps) : undefined,
                        instructorId: walkInForm.instructorId,
                        vehicleId: walkInForm.vehicleId || null,
                        practiceAreaId: walkInForm.practiceAreaId || null,
                        startAt: walkInForm.startAt
                            ? new Date(walkInForm.startAt).toISOString()
                            : undefined,
                        branchId: createBranchId || activeBranchId || undefined,
                        paymentMethod: walkInForm.paymentMethod,
                    }),
                },
            );
            setCreatingWalkIn(false);
            setWalkInForm(emptyWalkIn);
            loadWalkIns();
            setTab('walkin');
            if (res.receiptHtml) {
                setReceiptHtml(res.receiptHtml.replace(/<script[\s\S]*?<\/script>/gi, ''));
            }
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlashda xato');
            setAvailNonce((n) => n + 1);
        }
        finally {
            setSaving(false);
        }
    }
    async function reprintWalkIn(id: string) {
        if (!orgId) return;
        try {
            const token = getToken();
            const res = await fetch(`${getApiUrl()}/organizations/${orgId}/walk-ins/${id}/receipt`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            if (!res.ok) throw new Error('Chek yuklanmadi');
            const html = await res.text();
            setReceiptHtml(html.replace(/<script[\s\S]*?<\/script>/gi, ''));
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Chek ochilmadi');
        }
    }
    async function completeWalkIn(id: string) {
        if (!orgId) return;
        try {
            await api(`/organizations/${orgId}/walk-ins/${id}/complete`, { method: 'PATCH' });
            loadWalkIns();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Yakunlashda xato');
        }
    }
    async function cancelWalkIn(id: string) {
        if (!orgId) return;
        if (!await confirmDialog('Tashqi amaliyni bekor qilasizmi?')) return;
        try {
            await api(`/organizations/${orgId}/walk-ins/${id}/cancel`, { method: 'PATCH' });
            loadWalkIns();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Bekor qilishda xato');
        }
    }
    async function deleteWalkIn(id: string) {
        if (!orgId || !canDeleteWalkIn) return;
        if (!await confirmDialog('Tashqi amaliy yozuvini butunlay o‘chirasizmi? Bu amalni qaytarib bo‘lmaydi.')) return;
        try {
            await api(`/organizations/${orgId}/walk-ins/${id}`, { method: 'DELETE' });
            loadWalkIns();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'O‘chirishda xato');
        }
    }
    function openCreateTheory() {
        setCreatingTheory(true);
        setTheoryForm(emptyTheory);
        applyCreateGroup(pickCreateGroupId());
        setError('');
    }
    function openCreatePractical() {
        setEditingPractical(null);
        setJoiningPractical(null);
        setCreatingPractical(true);
        setPracticalForm({
            ...emptyPractical,
            practiceAreaId: solePracticeAreaId(practiceAreas),
        });
        setApproaches([]);
        applyPracticalGroups(selectedGroup ? [selectedGroup] : (groups[0] ? [groups[0].id] : []));
        setError('');
    }
    function sessionFreeSeats(session: PracticalSession) {
        if (typeof session.freeSeats === 'number')
            return Math.max(0, session.freeSeats);
        return Math.max(0, (session.capacity || 0) - (session.occupancy || 0));
    }
    function openJoinPractical(session: PracticalSession) {
        const free = sessionFreeSeats(session);
        if (free <= 0 || !session.vehicle?.id)
            return;
        setEditingPractical(null);
        setJoiningPractical(session);
        setCreatingPractical(true);
        setError('');
        const groupIds = selectedGroup
            ? [selectedGroup]
            : [...new Set(session.students.map((s) => s.group?.id).filter((id): id is string => !!id))];
        applyPracticalGroups(groupIds.length ? groupIds : (groups[0] ? [groups[0].id] : []));
        setPracticalForm({
            studentIds: [],
            instructorId: session.instructor.id,
            vehicleId: session.vehicle.id,
            practiceAreaId: session.practiceArea?.id ?? solePracticeAreaId(practiceAreas),
            startAt: toLocalInput(session.startAt),
            endAt: toLocalInput(session.endAt || session.startAt),
        });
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
        setJoiningPractical(null);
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
                // Yangi yoki mavjud slotga qo‘shish — backend merge qiladi
                await api(`/organizations/${orgId}/bookings/session`, {
                    method: 'POST',
                    body: JSON.stringify(payload),
                });
                setCreatingPractical(false);
                setJoiningPractical(null);
            }
            loadPractical(selectedGroup || undefined);
            loadOptions();
            setTab('practical');
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
            // Boshqa xodim shu payt band qilgan bo‘lishi mumkin — ro‘yxatni yangilaymiz
            setAvailNonce((n) => n + 1);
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
    function StudentMultiSelect({ value, onChange, capacity, startAt, endAt, excludeSessionId, excludeStudentIds, capacityHint, }: {
        value: string[];
        onChange: (next: string[]) => void;
        capacity?: number;
        startAt?: string;
        endAt?: string;
        excludeSessionId?: string | null;
        excludeStudentIds?: string[];
        capacityHint?: string;
    }) {
        const booked = bookedStudentIdsForSlot(startAt ?? '', endAt ?? '', excludeSessionId);
        const excluded = new Set(excludeStudentIds ?? []);
        const selectable = students.filter((student) => {
            if (excluded.has(student.id) && !value.includes(student.id))
                return false;
            return value.includes(student.id) || !booked.has(student.id);
        });
        return (<div>
        <label className="field-label">
          O&apos;quvchilar {capacity ? `(maks ${capacity})` : ''} · {value.length} tanlandi
          {capacityHint ? ` · ${capacityHint}` : ''}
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
            {canWalkIn && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'walkin'}
                className={`sch-tab${tab === 'walkin' ? ' is-active' : ''}`}
                onClick={() => setTab('walkin')}
              >
                Tashqi
                <span className="sch-tab__count">{walkIns.length}</span>
              </button>
            )}
            {!isPracticeDesk && (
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
            )}
          </div>
          <div className="sch-actions">
            {canManage && (
              <>
                <span className="sch-actions__label">Qo‘shish:</span>
                {canWalkIn && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={openCreateWalkIn} title="Yangi tashqi amaliy dars yozish">
                    + Tashqi amaliy
                  </button>
                )}
                {!isPracticeDesk && (
                  <>
                    <button type="button" className="modal-close" onClick={openCreateMonthly} disabled={!groups.length}>
                      + Oylik grafik
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={openCreateTheory} disabled={!groups.length}>
                      + Nazariy dars
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={openCreatePractical} disabled={!groups.length}>
                      + Amaliy dars
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      <PageBody>
        {error && !creatingTheory && !creatingPractical && !creatingMonthly && !creatingWalkIn && !editing && !editingPractical && !swapTarget && (
          <div className="alert alert-error">{error}</div>
        )}

        {tab === 'walkin' && canWalkIn ? (<DataTable footer={`${walkIns.length} ta tashqi amaliy`}>
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Chek</th>
                <th>Vaqt</th>
                <th>Mijoz</th>
                <th>Toifa</th>
                <th>Summa</th>
                <th>Instruktor</th>
                <th>Avtomobil</th>
                <th>Holat</th>
                {canManage && <th className="col-actions">Amallar</th>}
              </tr>
            </thead>
            <tbody>
              {walkIns.map((w, i) => (
                <tr key={w.id}>
                  <td className="col-no">{i + 1}</td>
                  <td><span className="cell-primary">{w.receiptNumber}</span></td>
                  <td>
                    <div className="sch-time">
                      <span className="cell-primary">{formatDateShort(w.schedule?.startAt ?? w.paidAt ?? undefined)}</span>
                      <span className="cell-muted">
                        {w.schedule
                          ? `${formatTimeShort(w.schedule.startAt)}–${formatTimeShort(w.schedule.endAt)}`
                          : w.paidAt
                            ? formatTimeShort(w.paidAt)
                            : '—'}
                      </span>
                    </div>
                  </td>
                  <td>
                    <div className="sch-stack">
                      <span className="cell-primary">{w.customerName}</span>
                      <span className="cell-muted">{w.customerPhone || '—'}</span>
                    </div>
                  </td>
                  <td>
                    <span className="cell-primary">{w.category}</span>
                    <div className="cell-muted">
                      {w.billingMode === 'LAP' ? `${w.laps ?? 0} krug` : `${w.durationMinutes} daq`}
                    </div>
                  </td>
                  <td>
                    <span className="cell-primary">{moneyUz(w.amount)} so‘m</span>
                    <div className="cell-muted">
                      {w.billingMode === 'LAP' && w.lapRate
                        ? `${w.laps} × ${moneyUz(w.lapRate)}`
                        : w.paymentMethod === 'CLICK'
                          ? 'Click'
                          : 'Naqd'}
                    </div>
                  </td>
                  <td>
                    {w.instructor
                      ? <span className="cell-primary">{formatPersonDisplay(w.instructor)}</span>
                      : <span className="cell-muted">—</span>}
                  </td>
                  <td>
                    {w.vehicle
                      ? <span className="cell-primary">{formatPlate(w.vehicle.plateNumber)}</span>
                      : <span className="cell-muted">Faqat instruktor</span>}
                  </td>
                  <td>
                    <span className={`badge ${w.status === 'CANCELLED' ? 'badge-red' : w.status === 'PENDING_PAYMENT' ? 'badge-amber' : w.status === 'COMPLETED' || w.status === 'PAID' ? 'badge-green' : 'badge-blue'}`}>
                      {WALK_IN_STATUS_LABELS[w.status] ?? w.status}
                    </span>
                  </td>
                  {canManage && (
                    <td className="col-actions">
                      <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                        {w.status !== 'CANCELLED' && (
                          <button
                            type="button"
                            className="icon-btn icon-btn-edit"
                            title="Tahrirlash"
                            aria-label="Tahrirlash"
                            onClick={() => openEditWalkIn(w)}
                          >
                            <IconEdit />
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn icon-btn-schedule"
                          title="Chek"
                          aria-label="Chek"
                          onClick={() => void reprintWalkIn(w.id)}
                        >
                          <IconReceipt />
                        </button>
                        {w.status !== 'CANCELLED' && w.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            className="icon-btn icon-btn-edit"
                            title="Yakunlash"
                            aria-label="Yakunlash"
                            onClick={() => void completeWalkIn(w.id)}
                          >
                            <IconComplete />
                          </button>
                        )}
                        {w.status !== 'CANCELLED' && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Bekor qilish"
                            aria-label="Bekor qilish"
                            onClick={() => void cancelWalkIn(w.id)}
                          >
                            <IconCancel />
                          </button>
                        )}
                        {canDeleteWalkIn && (
                          <button
                            type="button"
                            className="icon-btn icon-btn-delete"
                            title="O‘chirish"
                            aria-label="O‘chirish"
                            onClick={() => void deleteWalkIn(w.id)}
                          >
                            <IconDelete />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {!walkIns.length && (
                <tr>
                  <td colSpan={canManage ? 10 : 9} className="empty empty--state">Tashqi amaliy yo‘q — «Tashqi amaliy» tugmasidan qo‘shing</td>
                </tr>
              )}
            </tbody>
          </DataTable>) : tab === 'practical' ? (<DataTable footer={`${practical.length} ta mashg‘ulot`}>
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
                <th>Qo&apos;shgan</th>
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
                    {session.mixedInstructors && session.instructors?.length ? (
                      <div className="sch-stack">
                        <span className="cell-primary">
                          {session.instructors.map((i) => formatPersonDisplay(i)).join(', ')}
                        </span>
                        <span className="cell-muted">aralash — bir nechta instruktor</span>
                      </div>
                    ) : (
                      <span className="cell-primary">
                        {formatPersonDisplay(session.instructor)}
                      </span>
                    )}
                  </td>
                  <td>
                    {session.vehicle ? (
                      <div className="sch-stack">
                        <span className="cell-primary">{formatPlate(session.vehicle.plateNumber)}</span>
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
                    {(() => {
                      const free = sessionFreeSeats(session);
                      const full = free <= 0;
                      return (
                        <div className="sch-stack">
                          <span className={`badge ${full ? 'badge-red' : 'badge-green'}`}>
                            {session.occupancy}/{session.capacity}
                          </span>
                          {!full && (
                            <span className="cell-muted">{free} joy bo‘sh</span>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td>
                    <div className="sch-chips">
                      {session.students.map((student) => {
                        const otherGroup = student.mine === false;
                        const label = `${student.lastName} ${student.firstName?.charAt(0)}.`;
                        const otherInstructor = session.mixedInstructors && student.instructor && student.instructor.id !== session.instructor.id;
                        const title = [
                          student.phone || '',
                          student.group?.name || '',
                          otherGroup ? 'boshqa guruh' : '',
                          otherInstructor ? `instruktor: ${formatPersonDisplay(student.instructor!)}` : '',
                        ].filter(Boolean).join(' · ');
                        if (canSwapSession(session) && !otherGroup) {
                          return (
                            <button
                              key={student.id}
                              type="button"
                              className="sch-chip sch-chip--action"
                              title={`${title} · Almashtirish`}
                              onClick={() => void openSwapStudent(session, student)}
                            >
                              {label}
                            </button>
                          );
                        }
                        return (
                          <span
                            key={student.id}
                            className={`sch-chip${otherGroup ? ' sch-chip--muted' : ''}`}
                            title={title}
                          >
                            {label}
                          </span>
                        );
                      })}
                      {!session.students.length && <span className="cell-muted">—</span>}
                    </div>
                  </td>
                  <td>
                    {session.createdBy
                      ? <span className="cell-muted">{formatPersonDisplay(session.createdBy)}</span>
                      : <span className="cell-muted">—</span>}
                  </td>
                  <td><span className="badge badge-blue">{statusLabel(session.status)}</span></td>
                  {canManage && (
                    <td className="col-actions">
                      <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                        {sessionFreeSeats(session) > 0 && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            title="Bo‘sh joyga o‘quvchi qo‘shish"
                            onClick={() => openJoinPractical(session)}
                          >
                            Joyga qo‘shish
                          </button>
                        )}
                        <RowActions
                          onEdit={() => void openEditPractical(session)}
                          onDelete={() => deletePractical(session)}
                          confirmMessage="Bu amaliy mashg‘ulotni o‘chirasizmi?"
                        />
                      </div>
                    </td>
                  )}
                </tr>
              );
              })}
              {!practical.length && (
                <tr><td colSpan={(canManage ? 11 : 10) + (showGroupCol ? 1 : 0)} className="empty empty--state">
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
                        ? <span className="cell-primary">{formatGroupName(s.group.name)}</span>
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
                  <td colSpan={(canManage ? 7 : 6) + (showGroupCol ? 1 : 0)} className="empty empty--state">Jadval bo‘sh</td>
                </tr>
              )}
            </tbody>
          </DataTable>)}
      </PageBody>

      {!!receiptHtml && (
        <div className="modal-overlay" onClick={() => setReceiptHtml('')} role="presentation">
          <div
            className="modal-panel form-modal sch-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 440 }}
          >
            <div className="modal-header">
              <div>
                <h2 className="sch-modal__title">Chek</h2>
                <div className="cell-muted">Chop etish / PDF saqlash</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReceiptHtml('')} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
            </div>
            <div className="sch-modal__body" style={{ padding: 0 }}>
              <iframe
                title="Chek"
                srcDoc={receiptHtml}
                style={{ width: '100%', height: 480, border: 'none', background: '#fff' }}
              />
            </div>
            <div className="form-modal__footer">
              <button type="button" className="modal-close" onClick={() => setReceiptHtml('')}>
                Yopish
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => printReceiptHtml(receiptHtml)}
              >
                Chop etish / PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {canWalkIn && creatingWalkIn && (
        <div className="modal-overlay" onClick={() => { if (!saving) { setCreatingWalkIn(false); setEditingWalkIn(null); } }} role="presentation">
          <div className="modal-panel form-modal sch-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 className="sch-modal__title">{editingWalkIn ? 'Tashqi amaliyni tahrirlash' : 'Tashqi amaliy (naqd / Click + chek)'}</h2>
                <div className="cell-muted">
                  {editingWalkIn
                    ? `Chek ${editingWalkIn.receiptNumber} · ${moneyUz(editingWalkIn.amount)} so‘m o‘zgarmaydi`
                    : 'Maktabda o‘qimaydigan mijoz · Naqd yoki Click QR'}
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setCreatingWalkIn(false); setEditingWalkIn(null); }} disabled={saving} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
            </div>
            <div className="sch-modal__body">
              <ModalError message={error} />
              {canSetWalkInPrice && !editingWalkIn && (
                <div className="sch-stack" style={{ marginBottom: 16, padding: 12, border: '1px solid var(--border, #e5e7eb)', borderRadius: 8 }}>
                  <div className="cell-muted" style={{ marginBottom: 8 }}>Tariflar (Direktor / Moderator)</div>
                  <label className="field-label">Toifa</label>
                  <select
                    className="select"
                    value={walkInPriceCategory}
                    onChange={(e) => {
                      const cat = e.target.value;
                      setWalkInPriceCategory(cat);
                      const hourly = walkInPricing.hourlyPrices[cat];
                      const lap = walkInPricing.lapPrices[cat];
                      setWalkInPriceEdit(hourly != null ? String(hourly) : '');
                      setWalkInLapPriceEdit(lap != null ? String(lap) : '');
                    }}
                    style={{ marginBottom: 10 }}
                  >
                    {(walkInPricing.categories.length ? walkInPricing.categories : ['B']).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
                    <span className="cell-muted" style={{ minWidth: 72 }}>Soatlik</span>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      placeholder="Masalan 300000"
                      value={walkInPriceEdit}
                      onChange={(e) => setWalkInPriceEdit(e.target.value)}
                      style={{ maxWidth: 160 }}
                    />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void saveWalkInPrice('hourly')} disabled={saving}>
                      Saqlash
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className="cell-muted" style={{ minWidth: 72 }}>1 krug</span>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      placeholder="Masalan 50000"
                      value={walkInLapPriceEdit}
                      onChange={(e) => setWalkInLapPriceEdit(e.target.value)}
                      style={{ maxWidth: 160 }}
                    />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void saveWalkInPrice('lap')} disabled={saving}>
                      Saqlash
                    </button>
                  </div>
                </div>
              )}
              <label className="field-label">Mijoz F.I.Sh.</label>
              <input
                className="input"
                value={walkInForm.customerName}
                onChange={(e) => setWalkInForm((f) => ({ ...f, customerName: e.target.value }))}
                placeholder="Karimov Sardor"
                style={{ marginBottom: 12 }}
              />
              {!editingWalkIn && (
                <div style={{ marginBottom: 12 }}>
                  <label className="field-label">To‘lov usuli</label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={walkInForm.paymentMethod === 'CASH' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                      onClick={() => setWalkInForm((f) => ({ ...f, paymentMethod: 'CASH' }))}
                    >
                      Naqd
                    </button>
                    <button
                      type="button"
                      className={walkInForm.paymentMethod === 'CLICK' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                      onClick={() => setWalkInForm((f) => ({ ...f, paymentMethod: 'CLICK' }))}
                    >
                      Click (QR)
                    </button>
                  </div>
                  {walkInForm.paymentMethod === 'CLICK' ? (
                    <div className="cell-muted" style={{ marginTop: 6, fontSize: 12 }}>
                      Chekdagi QR orqali mijoz Click dan to‘laydi
                    </div>
                  ) : null}
                </div>
              )}
              <label className="field-label">Telefon</label>
              <input
                className="input"
                value={walkInForm.customerPhone}
                onChange={(e) => setWalkInForm((f) => ({ ...f, customerPhone: e.target.value }))}
                placeholder="+99890..."
                style={{ marginBottom: 12 }}
              />
              {!editingWalkIn && <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <button
                  type="button"
                  className={walkInForm.billingMode === 'HOURLY' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                  onClick={() => setWalkInForm((f) => ({ ...f, billingMode: 'HOURLY' }))}
                >
                  Soat bo‘yicha
                </button>
                <button
                  type="button"
                  className={walkInForm.billingMode === 'LAP' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                  onClick={() => setWalkInForm((f) => ({ ...f, billingMode: 'LAP' }))}
                >
                  Krug bo‘yicha
                </button>
              </div>}
              {editingWalkIn && (
                <div style={{ marginBottom: 12 }}>
                  <label className="field-label">Davomiylik (daqiqa)</label>
                  <select
                    className="select"
                    value={walkInForm.durationMinutes}
                    onChange={(e) => setWalkInForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))}
                  >
                    {[30, 45, 60, 90, 120, 180].map((m) => (
                      <option key={m} value={m}>{m} daqiqa</option>
                    ))}
                  </select>
                </div>
              )}
              {!editingWalkIn && (
              <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                <div>
                  <label className="field-label">Toifa</label>
                  <select
                    className="select"
                    value={walkInForm.category}
                    onChange={(e) => setWalkInForm((f) => ({ ...f, category: e.target.value }))}
                  >
                    {(walkInPricing.categories.length ? walkInPricing.categories : ['B']).map((c) => {
                      const hourly = walkInPricing.hourlyPrices[c];
                      const lap = walkInPricing.lapPrices[c];
                      const hint = walkInForm.billingMode === 'LAP'
                        ? (lap != null ? ` · ${moneyUz(lap)} / krug` : ' · krug narxi yo‘q')
                        : (hourly != null ? ` · ${moneyUz(hourly)} / soat` : ' · narx yo‘q');
                      return (
                        <option key={c} value={c}>{c}{hint}</option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  {walkInForm.billingMode === 'LAP' ? (
                    <>
                      <label className="field-label">Krug soni</label>
                      <input
                        className="input"
                        type="number"
                        min={1}
                        max={50}
                        value={walkInForm.laps}
                        onChange={(e) => setWalkInForm((f) => ({ ...f, laps: Math.max(1, Number(e.target.value) || 1) }))}
                      />
                    </>
                  ) : (
                    <>
                      <label className="field-label">Davomiylik (daqiqa)</label>
                      <select
                        className="select"
                        value={walkInForm.durationMinutes}
                        onChange={(e) => setWalkInForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))}
                      >
                        {[30, 45, 60, 90, 120, 180].map((m) => (
                          <option key={m} value={m}>{m} daqiqa</option>
                        ))}
                      </select>
                    </>
                  )}
                </div>
              </div>
              {walkInForm.billingMode === 'LAP' && (
                <div style={{ marginBottom: 12 }}>
                  <label className="field-label">Jadval vaqti (daqiqa)</label>
                  <select
                    className="select"
                    value={walkInForm.durationMinutes}
                    onChange={(e) => setWalkInForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))}
                  >
                    {[30, 45, 60, 90, 120, 180].map((m) => (
                      <option key={m} value={m}>{m} daqiqa</option>
                    ))}
                  </select>
                  <div className="cell-muted" style={{ marginTop: 4 }}>Narx krugdan hisoblanadi. Vaqt instruktor jadvalini band qiladi.</div>
                </div>
              )}
              <div className="cell-muted" style={{ marginBottom: 12 }}>
                Hisob:{' '}
                <strong>
                  {(() => {
                    if (walkInForm.billingMode === 'LAP') {
                      const rate = walkInPricing.lapPrices[walkInForm.category];
                      if (!rate) return '1 krug narxi belgilanmagan';
                      const laps = Math.max(1, Number(walkInForm.laps) || 1);
                      return `${laps} × ${moneyUz(rate)} = ${moneyUz(rate * laps)} so‘m (naqd)`;
                    }
                    const rate = walkInPricing.hourlyPrices[walkInForm.category];
                    if (!rate) return 'narx belgilanmagan';
                    return `${moneyUz(Math.round((rate * walkInForm.durationMinutes) / 60))} so‘m (naqd)`;
                  })()}
                </strong>
              </div>
              </>
              )}
              <div className="sch-step-label"><span className="sch-step-num">1</span> Vaqt</div>
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Boshlanish</label>
                  <input
                    className="input"
                    type="datetime-local"
                    value={walkInForm.startAt}
                    onChange={(e) => setWalkInForm((f) => ({ ...f, startAt: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="field-label">Tugash</label>
                  <input
                    className="input"
                    type="text"
                    readOnly
                    disabled
                    value={walkInRange ? `${formatTimeShort(walkInRange.endAt)} · ${walkInForm.durationMinutes} daqiqa` : '—'}
                  />
                </div>
              </div>
              <div className="sch-step-label"><span className="sch-step-num">2</span> Instruktor va avtomobil</div>
              {(() => {
                if (!walkInRange) {
                  return <div className="sch-avail-note">Avval vaqtni belgilang — keyin shu vaqtda bo‘sh instruktor va mashinalar ro‘yxatda chiqadi.</div>;
                }
                if (walkInAvailLoading && !walkInAvail) {
                  return <div className="sch-avail-note">Bandlik tekshirilmoqda…</div>;
                }
                const busyInstructors = instructors.filter((p) => !walkInInstructorOk(p.id));
                const busyVehicles = vehicles.filter((v) => !walkInVehicleOk(v.id));
                if (!busyInstructors.length && !busyVehicles.length) {
                  return <div className="sch-avail-note sch-avail-note--ok">Shu vaqtda barcha instruktor va mashinalar bo‘sh.</div>;
                }
                return (
                  <details className="sch-avail-note">
                    <summary>
                      Shu vaqtda {busyInstructors.length} ta instruktor va {busyVehicles.length} ta mashina band — ro‘yxatda ko‘rsatilmadi
                    </summary>
                    <ul className="sch-avail-list">
                      {busyInstructors.map((p) => (
                        <li key={p.id}>{formatPersonDisplay(p)} — {conflictLabel(walkInAvail?.instructors[p.id]?.conflicts[0])}</li>
                      ))}
                      {busyVehicles.map((v) => (
                        <li key={v.id}>{formatPlate(v.plateNumber)} — {conflictLabel(walkInAvail?.vehicles[v.id]?.conflicts[0])}</li>
                      ))}
                    </ul>
                  </details>
                );
              })()}
              <label className="field-label">Instruktor</label>
              <select
                className="select"
                value={walkInForm.instructorId}
                disabled={!walkInRange || (walkInAvailLoading && !walkInAvail)}
                onChange={(e) => {
                  const instructorId = e.target.value;
                  setWalkInForm((f) => {
                    const assigned = instructorAssignedVehicleId(vehicles, instructorId);
                    return {
                      ...f,
                      instructorId,
                      // Biriktirilgan mashina bo‘sh bo‘lsagina avtomatik qo‘yamiz
                      vehicleId: assigned && walkInVehicleOk(assigned) ? assigned : f.vehicleId,
                    };
                  });
                }}
                style={{ marginBottom: 12 }}
              >
                <option value="">{walkInRange ? 'Tanlang' : 'Avval vaqt'}</option>
                {instructors
                  .filter((i) => i.id === walkInForm.instructorId || walkInInstructorOk(i.id))
                  .map((i) => (
                    <option key={i.id} value={i.id}>{formatPersonDisplay(i)}</option>
                  ))}
              </select>
              <label className="field-label">Avtomobil (ixtiyoriy)</label>
              <select
                className="select"
                value={walkInForm.vehicleId}
                disabled={!walkInRange || (walkInAvailLoading && !walkInAvail)}
                onChange={(e) => setWalkInForm((f) => ({ ...f, vehicleId: e.target.value }))}
                style={{ marginBottom: 12 }}
              >
                <option value="">Faqat instruktor</option>
                {vehicles
                  .filter((v) => v.id === walkInForm.vehicleId || walkInVehicleOk(v.id))
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {formatPlate(v.plateNumber)}
                      {[v.brand, v.model].filter(Boolean).length ? ` · ${[v.brand, v.model].filter(Boolean).join(' ')}` : ''}
                    </option>
                  ))}
              </select>
              <label className="field-label">Poligon</label>
              <select
                className="select"
                value={walkInForm.practiceAreaId}
                onChange={(e) => setWalkInForm((f) => ({ ...f, practiceAreaId: e.target.value }))}
                style={{ marginBottom: 12 }}
              >
                <option value="">—</option>
                {practiceAreas.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div className="form-modal__footer">
              <button type="button" className="btn btn-secondary" onClick={() => { setCreatingWalkIn(false); setEditingWalkIn(null); }} disabled={saving}>
                Bekor
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void submitWalkIn()}
                disabled={saving || !walkInForm.customerName.trim() || !walkInForm.instructorId || (!editingWalkIn && (walkInForm.billingMode === 'LAP' ? !walkInPricing.lapPrices[walkInForm.category] : !walkInPricing.hourlyPrices[walkInForm.category]))}
              >
                {saving ? 'Saqlanmoqda...' : editingWalkIn ? 'O‘zgarishni saqlash' : 'Naqd olish + chek + jadval'}
              </button>
            </div>
          </div>
        </div>
      )}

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
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSwapTarget(null)} disabled={swapLoading} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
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
              <button type="button" className="modal-close" onClick={() => setCreatingTheory(false)} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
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

      {canManage && (creatingPractical || editingPractical) && (<div className="modal-overlay" onClick={() => { setCreatingPractical(false); setEditingPractical(null); setJoiningPractical(null); }} role="presentation">
          <div className="modal-panel form-modal sch-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 className="sch-modal__title">
                  {editingPractical
                    ? 'Amaliy darsni tahrirlash'
                    : joiningPractical
                      ? 'Bo‘sh joyga qo‘shish'
                      : 'Amaliy dars'}
                </h2>
                <div className="cell-muted">
                  {joiningPractical
                    ? `${joiningPractical.occupancy}/${joiningPractical.capacity} band · ${sessionFreeSeats(joiningPractical)} joy bo‘sh`
                    : (createGroupNames || 'Guruh tanlang')}
                </div>
              </div>
              <button type="button" className="modal-close" onClick={() => { setCreatingPractical(false); setEditingPractical(null); setJoiningPractical(null); }} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
            </div>
            <div className="sch-modal__body">
              <ModalError message={error} />
              {joiningPractical && (
                <div className="cell-muted" style={{ marginBottom: 8 }}>
                  Mavjud mashg‘ulotga qo‘shiladi — vaqt va mashina o‘zgarmaydi. Instruktorni
                  xohlasangiz o‘zgartirishingiz mumkin — bir mashinada turli instruktorlarning
                  o‘quvchilari birga bo‘lishi mumkin.
                </div>
              )}
              <div className="sch-step-label"><span className="sch-step-num">1</span> Vaqt</div>
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Boshlanish</label>
                  <input
                    className="input"
                    type="datetime-local"
                    value={practicalForm.startAt}
                    disabled={!!joiningPractical}
                    onChange={(e) => {
                      const startAt = e.target.value;
                      setPracticalForm((f) => {
                        const next = { ...f, startAt };
                        // Davomiylikni saqlab qolamiz (default 1 soat)
                        const prevStart = new Date(f.startAt);
                        const prevEnd = new Date(f.endAt);
                        const keepMinutes = f.startAt && f.endAt && !Number.isNaN(prevStart.getTime()) && !Number.isNaN(prevEnd.getTime()) && prevEnd > prevStart
                          ? Math.round((prevEnd.getTime() - prevStart.getTime()) / 60000)
                          : 60;
                        if (startAt)
                          next.endAt = addMinutesLocal(startAt, keepMinutes);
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
                    disabled={!!joiningPractical}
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
              <div className="sch-step-label"><span className="sch-step-num">2</span> Instruktor va avtomobil</div>
              {(() => {
                if (!practicalRange) {
                  return <div className="sch-avail-note">Avval vaqtni belgilang — keyin shu vaqtda bo‘sh instruktor va mashinalar ro‘yxatda chiqadi.</div>;
                }
                if (practicalAvailLoading && !practicalAvail) {
                  return <div className="sch-avail-note">Bandlik tekshirilmoqda…</div>;
                }
                const busyInstructors = instructors.filter((p) => {
                  const a = practicalAvail?.instructors[p.id];
                  return !!a && !a.freeForPractical && !a.practicalOnlyVehicleId;
                });
                const busyVehicles = vehicles.filter((v) => practicalAvail?.vehicles[v.id] && !practicalAvail.vehicles[v.id].freeForPractical);
                if (!busyInstructors.length && !busyVehicles.length) {
                  return <div className="sch-avail-note sch-avail-note--ok">Shu vaqtda barcha instruktor va mashinalar bo‘sh.</div>;
                }
                return (
                  <details className="sch-avail-note">
                    <summary>
                      Shu vaqtda {busyInstructors.length} ta instruktor va {busyVehicles.length} ta mashina band — ro‘yxatda ko‘rsatilmadi
                    </summary>
                    <ul className="sch-avail-list">
                      {busyInstructors.map((p) => (
                        <li key={p.id}>{formatPersonDisplay(p)} — {conflictLabel(practicalAvail?.instructors[p.id]?.conflicts[0])}</li>
                      ))}
                      {busyVehicles.map((v) => {
                        const a = practicalAvail!.vehicles[v.id];
                        const why = a.conflicts.some((c) => c.kind === 'WALK_IN')
                          ? 'tashqi amaliyotda'
                          : a.occupancy >= a.capacity
                            ? `to‘la (${a.occupancy}/${a.capacity})`
                            : 'boshqa vaqt oralig‘ida band';
                        return <li key={v.id}>{formatPlate(v.plateNumber)} — {why} · {conflictLabel(a.conflicts[0])}</li>;
                      })}
                    </ul>
                  </details>
                );
              })()}
              <div className="sch-modal__row">
                <div>
                  <label className="field-label">Instruktor</label>
                  <select
                    className="select"
                    value={practicalForm.instructorId}
                    disabled={!practicalRange || (practicalAvailLoading && !practicalAvail)}
                    onChange={(e) => {
                      const instructorId = e.target.value;
                      setPracticalForm((f) => {
                        if (joiningPractical)
                          // Joyga qo‘shishda mashina va vaqt o‘zgarmaydi — faqat instruktor.
                          return { ...f, instructorId };
                        const next = applyInstructorChoice(f, instructorId);
                        // Instruktor shu vaqtda faqat bitta mashinadagi sessiyada bo‘la oladi — o‘shani qo‘yamiz
                        const onlyVehicle = practicalAvail?.instructors[instructorId]?.practicalOnlyVehicleId;
                        if (onlyVehicle && !practicalAvail?.instructors[instructorId]?.freeForPractical) {
                            return { ...next, vehicleId: onlyVehicle };
                        }
                        // Instruktorga biriktirilgan mashina band bo‘lsa — avvalgisini (bo‘sh bo‘lsa) qoldiramiz
                        if (next.vehicleId && !practicalVehicleOk(next.vehicleId, instructorId)) {
                          return {
                            ...next,
                            vehicleId: f.vehicleId && practicalVehicleOk(f.vehicleId, instructorId) ? f.vehicleId : '',
                          };
                        }
                        return next;
                      });
                    }}
                  >
                    <option value="">{practicalRange ? 'Tanlang' : 'Avval vaqt'}</option>
                    {instructors
                      .filter((person) => person.id === practicalForm.instructorId || practicalInstructorOk(person.id, practicalForm.vehicleId))
                      .map((person) => (<option key={person.id} value={person.id}>{formatPersonDisplay(person)}</option>))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Avtomobil</label>
                  <select
                    className="select"
                    value={practicalForm.vehicleId}
                    disabled={!!joiningPractical || !practicalRange || (practicalAvailLoading && !practicalAvail)}
                    onChange={(e) => setPracticalForm((f) => ({ ...f, vehicleId: e.target.value }))}
                  >
                    <option value="">{practicalRange ? 'Tanlang' : 'Avval vaqt'}</option>
                    {vehicles
                      .filter((vehicle) => !!joiningPractical || vehicle.id === practicalForm.vehicleId || practicalVehicleOk(vehicle.id, practicalForm.instructorId))
                      .map((vehicle) => {
                        const a = practicalAvail?.vehicles[vehicle.id];
                        const suffix = a && a.occupancy > 0
                          ? ` · ${a.occupancy}/${a.capacity} band, ${a.freeSeats} joy bo‘sh`
                          : vehicle.studentCapacity ? ` (${vehicle.studentCapacity} o‘rin)` : '';
                        return (<option key={vehicle.id} value={vehicle.id}>{formatPlate(vehicle.plateNumber)}{suffix}</option>);
                      })}
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">Poligon</label>
                <select
                  className="select"
                  value={practicalForm.practiceAreaId}
                  disabled={!!joiningPractical}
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
              <div className="sch-step-label"><span className="sch-step-num">3</span> O‘quvchilar</div>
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
              {(() => {
                const vAvail = practicalForm.vehicleId ? practicalAvail?.vehicles[practicalForm.vehicleId] : undefined;
                const seats = joiningPractical
                  ? sessionFreeSeats(joiningPractical)
                  : vAvail
                    ? vAvail.freeSeats
                    : vehicles.find((v) => v.id === practicalForm.vehicleId)?.studentCapacity;
                const hint = joiningPractical
                  ? `${sessionFreeSeats(joiningPractical)} bo‘sh joy`
                  : vAvail && vAvail.occupancy > 0
                    ? `mashinada ${vAvail.occupancy} ta o‘quvchi bor, ${vAvail.freeSeats} joy bo‘sh`
                    : undefined;
                return (
                  <StudentMultiSelect
                    value={practicalForm.studentIds}
                    capacity={seats}
                    capacityHint={hint}
                    startAt={practicalForm.startAt}
                    endAt={practicalForm.endAt}
                    excludeSessionId={editingPractical?.id ?? joiningPractical?.id}
                    excludeStudentIds={joiningPractical?.students.map((s) => s.id)}
                    onChange={(studentIds) => setPracticalForm((f) => ({ ...f, studentIds }))}
                  />
                );
              })()}
            </div>
            <div className="form-modal__footer">
              <button type="button" className="btn btn-primary" onClick={savePractical} disabled={saving
                || !createGroupIds.length
                || !practicalForm.studentIds.length
                || !practicalForm.instructorId
                || !practicalForm.vehicleId
                || !practicalForm.practiceAreaId
                || !practicalForm.startAt
                || !practicalForm.endAt
                || (!!joiningPractical && practicalForm.studentIds.length > sessionFreeSeats(joiningPractical))}>
                {saving
                  ? 'Saqlanmoqda...'
                  : editingPractical
                    ? 'Saqlash'
                    : joiningPractical
                      ? 'Joyga qo‘shish'
                      : 'Yaratish'}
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
              <button type="button" className="modal-close" onClick={() => setCreatingMonthly(false)} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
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
                    {vehicles.map((vehicle) => (<option key={vehicle.id} value={vehicle.id}>{formatPlate(vehicle.plateNumber)}</option>))}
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
              <button type="button" className="modal-close" onClick={() => setEditing(null)} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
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
