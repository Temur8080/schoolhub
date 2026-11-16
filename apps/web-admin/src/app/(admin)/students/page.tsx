'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, apiBlob, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { StatusBadge } from '@/components/ui/PageHeader';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { comparePersonName, formatGroupName, formatLabel, formatPersonDisplay } from '@/lib/format-text';
import { RowActions } from '@/components/ui/RowActions';
import { StudentPaymentModal } from '@/components/StudentPaymentModal';
import { StudentAttendanceHistoryModal } from '@/components/StudentAttendanceHistoryModal';
import { STUDENT_STATUS_LABELS, TRANSMISSION_LABELS, FUEL_TYPE_LABELS, DRIVER_GENDER_LABELS } from '@/lib/status-labels';
import { Permission, ROLE_LABELS, hasPermission } from '@/lib/permissions';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { MoneyInput, PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';
import { LicenseCategorySelect } from '@/components/LicenseCategorySelect';
import {
    StudentDrivingPrefs,
    emptyDrivingPrefs,
    prefsFromStudent,
    prefsPayload,
    type StudentDrivingPrefsValue,
} from '@/components/StudentDrivingPrefs';
import {
    getLicenseCategoriesSnapshot,
    getLicenseCategoryPrice,
    subscribeLicenseCategories,
} from '@/lib/license-categories';
import { formatDate, formatMoney } from '@/lib/format';
import { CloseIcon } from '@/components/ui/Modal';
interface Student {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    middleName?: string | null;
    phone?: string | null;
    birthDate?: string | null;
    address?: string | null;
    category?: string | null;
    preferredTransmission?: string | null;
    preferredFuelType?: string | null;
    preferredDriverGender?: string | null;
    status?: string | null;
    totalFee?: string | number | null;
    paidAmount?: string | number | null;
    group?: {
        id: string;
        name: string;
    };
    user?: {
        id: string;
        login?: string | null;
        appPasswordPlain?: string | null;
    } | null;
    referredBy?: {
        id: string;
        firstName: string;
        lastName: string;
        role: string;
    } | null;
    documents: StudentDocument[];
    contracts?: { id: string; status: string; createdAt: string; signedAt?: string | null }[];
}
interface Group {
    id: string;
    name: string;
}
interface StaffOption {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    role?: string | null;
    isActive?: boolean;
}
const REFERRAL_STAFF_ROLES = new Set([
    'DIRECTOR',
    'MODERATOR',
    'INSTRUCTOR',
    'REGISTRAR',
    'GROUP_LEADER',
    'ACCOUNTANT',
    'THEORY_TEACHER',
    'MECHANIC',
    'MARKETOLOG',
]);
interface StudentDocument {
    id: string;
    type: 'PASSPORT' | 'MEDICAL_083' | 'MEDICAL_086' | 'PHOTO' | 'EDUCATION' | 'CONTRACT' | 'OTHER';
    fileName: string;
    mimeType?: string | null;
    sizeBytes?: number | null;
    uploadedAt: string;
}

function latestContractOf(student: Pick<Student, 'contracts'>) {
    return [...(student.contracts ?? [])]
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
}
const STATUSES = Object.keys(STUDENT_STATUS_LABELS).filter((s) => s !== 'DROPPED');

type PaymentFilter = '' | 'PAID' | 'PARTIAL' | 'UNPAID';

function CopyIcon() {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="9" y="9" width="13" height="13" rx="2"/>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
      </svg>
    );
}

function EyeIcon() {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
        <circle cx="12" cy="12" r="3"/>
      </svg>
    );
}

function DownloadIcon() {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
        <polyline points="7 10 12 15 17 10"/>
        <line x1="12" y1="15" x2="12" y2="3"/>
      </svg>
    );
}

function RefreshIcon() {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <polyline points="23 4 23 10 17 10"/>
        <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
      </svg>
    );
}

function UploadIcon() {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
        <polyline points="17 8 12 3 7 8"/>
        <line x1="12" y1="3" x2="12" y2="15"/>
      </svg>
    );
}

function SendIcon() {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <line x1="22" y1="2" x2="11" y2="13"/>
        <polygon points="22 2 15 22 11 13 2 9 22 2"/>
      </svg>
    );
}

function CheckIcon() {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <polyline points="20 6 9 17 4 12"/>
      </svg>
    );
}

function CopyButton({ text, title = 'Nusxa olish' }: { text: string; title?: string }) {
    return (
      <button
        type="button"
        className="icon-btn icon-btn-copy"
        title={title}
        aria-label={title}
        onClick={() => void navigator.clipboard?.writeText(text)}
      >
        <CopyIcon />
      </button>
    );
}

function paymentBucket(s: Student): PaymentFilter {
    const total = Number(s.totalFee) || 0;
    const paid = Number(s.paidAmount) || 0;
    if (total <= 0) return paid > 0 ? 'PAID' : 'UNPAID';
    if (paid <= 0) return 'UNPAID';
    if (paid + 0.01 >= total) return 'PAID';
    return 'PARTIAL';
}

export default function StudentsPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const perms = (user?.permissions as Permission[] | undefined) ?? [];
    const role = user?.role ?? '';
    const canAccessStudents =
        hasPermission(perms, Permission.STUDENTS_MANAGE) ||
        hasPermission(perms, Permission.SCHEDULE_MANAGE) ||
        ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'GROUP_LEADER', 'INSTRUCTOR', 'THEORY_TEACHER', 'MECHANIC', 'MARKETOLOG', 'SUPER_ADMIN'].includes(role);
    const canMutateStudents = hasPermission(perms, Permission.STUDENTS_MANAGE);
    const canAssignReferrer = ['DIRECTOR', 'MODERATOR', 'SUPER_ADMIN'].includes(role);
    const canSendContract = canMutateStudents;
    const canManagePayments =
        ['DIRECTOR', 'ACCOUNTANT', 'REGISTRAR', 'MODERATOR', 'SUPER_ADMIN'].includes(role) ||
        hasPermission(perms, Permission.PAYMENTS_MANAGE);
    const router = useRouter();
    const searchParams = useSearchParams();
    const { activeBranchId, branchQuery, createBranchId, } = useBranchContext();
    const licenseCategories = useSyncExternalStore(
        subscribeLicenseCategories,
        getLicenseCategoriesSnapshot,
        getLicenseCategoriesSnapshot,
    );
    const [students, setStudents] = useState<Student[]>([]);
    const [studentsTotal, setStudentsTotal] = useState(0);
    const [studentsPage, setStudentsPage] = useState(1);
    const [studentsTotalPages, setStudentsTotalPages] = useState(1);
    const [groups, setGroups] = useState<Group[]>([]);
    const [staffOptions, setStaffOptions] = useState<StaffOption[]>([]);
    const [query, setQuery] = useState('');
    const [debouncedQuery, setDebouncedQuery] = useState('');
    const loadSeq = useRef(0);
    const [statusFilter, setStatusFilter] = useState('');
    const [groupFilter, setGroupFilter] = useState(() => searchParams.get('groupId') ?? '');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('');
    const [editing, setEditing] = useState<Student | null>(null);
    const [creating, setCreating] = useState(false);
    const [documentStudent, setDocumentStudent] = useState<Student | null>(null);
    const [paymentStudent, setPaymentStudent] = useState<Student | null>(null);
    const [attendanceStudent, setAttendanceStudent] = useState<Student | null>(null);
    const [openingDocument, setOpeningDocument] = useState<string | null>(null);
    const [form, setForm] = useState({
        firstName: '',
        lastName: '',
        middleName: '',
        phone: '',
        birthDate: '',
        address: '',
        category: 'B',
        status: 'ACTIVE',
        totalFee: '',
        paidAmount: '',
        referredByUserId: '',
        prefs: emptyDrivingPrefs(),
    });
    const [createForm, setCreateForm] = useState({
        firstName: '',
        lastName: '',
        middleName: '',
        phone: '',
        birthDate: '',
        address: '',
        category: 'B',
        groupId: '',
        totalFee: '',
        paidAmount: '',
        referredByUserId: '',
        prefs: emptyDrivingPrefs(),
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [loadError, setLoadError] = useState('');
    const [loadingStudents, setLoadingStudents] = useState(false);
    const [createdCreds, setCreatedCreds] = useState<{
        name: string;
        login: string;
        password: string;
    } | null>(null);
    const [credBusyId, setCredBusyId] = useState<string | null>(null);
    const [sendingContract, setSendingContract] = useState(false);

    useEffect(() => {
        if (!canAccessStudents) {
            router.replace('/dashboard');
        }
    }, [canAccessStudents, router]);

    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
        return () => window.clearTimeout(timer);
    }, [query]);

    function loadStudents(page = studentsPage) {
        if (!orgId || !canAccessStudents)
            return;
        const seq = ++loadSeq.current;
        setLoadingStudents(true);
        setLoadError('');
        const studentParams = new URLSearchParams({
            limit: groupFilter && groupFilter !== '__none__' ? '100' : '50',
            page: String(page),
        });
        if (activeBranchId)
            studentParams.set('branchId', activeBranchId);
        if (groupFilter && groupFilter !== '__none__')
            studentParams.set('groupId', groupFilter);
        if (statusFilter)
            studentParams.set('status', statusFilter);
        if (debouncedQuery)
            studentParams.set('q', debouncedQuery);
        api<{
            data: Student[];
            total: number;
            page: number;
            totalPages: number;
        }>(`/organizations/${orgId}/students?${studentParams}`)
            .then((res) => {
                if (seq !== loadSeq.current)
                    return;
                const next = res.data;
                setStudents(next);
                setStudentsTotal(res.total ?? next.length);
                setStudentsPage(res.page ?? page);
                setStudentsTotalPages(Math.max(1, res.totalPages ?? 1));
                setDocumentStudent((prev) => (prev ? next.find((s) => s.id === prev.id) ?? prev : null));
            })
            .catch((e) => {
                if (seq !== loadSeq.current)
                    return;
                setLoadError(e instanceof Error ? e.message : 'O‘quvchilarni yuklab bo‘lmadi');
            })
            .finally(() => {
                if (seq === loadSeq.current)
                    setLoadingStudents(false);
            });
    }

    function loadLookups() {
        if (!orgId || !canAccessStudents)
            return;
        const gParams = new URLSearchParams();
        if (branchQuery.startsWith('?')) {
            new URLSearchParams(branchQuery.slice(1)).forEach((v, k) => gParams.set(k, v));
        }
        gParams.set('status', 'open');
        gParams.set('kind', 'STANDARD');
        gParams.set('fields', 'minimal');
        api<Group[]>(`/organizations/${orgId}/groups?${gParams}`).then(setGroups).catch(console.error);
        if (canAssignReferrer) {
            api<StaffOption[]>(`/organizations/${orgId}/staff${branchQuery}`)
                .then((list) => setStaffOptions(
                    (list ?? []).filter((s) => s.isActive !== false && REFERRAL_STAFF_ROLES.has(s.role ?? '')),
                ))
                .catch(console.error);
        }
        else {
            setStaffOptions([]);
        }
    }

    useEffect(() => { loadStudents(1); }, [orgId, activeBranchId, groupFilter, statusFilter, debouncedQuery]);
    useEffect(() => { loadLookups(); }, [orgId, branchQuery, canAssignReferrer]);

    async function refreshDocumentStudent(studentId: string) {
        if (!orgId)
            return;
        try {
            const fresh = await api<{
                documents: StudentDocument[];
                contracts: Student['contracts'];
            }>(`/organizations/${orgId}/students/${studentId}/documents`);
            const latest = latestContractOf({ contracts: fresh.contracts });
            const contracts = latest ? [latest] : [];
            setDocumentStudent((prev) => {
                if (!prev || prev.id !== studentId)
                    return prev;
                return { ...prev, documents: fresh.documents ?? prev.documents, contracts };
            });
            setStudents((prev) => prev.map((row) => (
                row.id !== studentId
                    ? row
                    : { ...row, documents: fresh.documents ?? row.documents, contracts }
            )));
        }
        catch {
            /* polling: ignore transient errors */
        }
    }

    useEffect(() => {
        if (!documentStudent || !orgId)
            return;
        const studentId = documentStudent.id;
        void refreshDocumentStudent(studentId);
        const timer = window.setInterval(() => {
            void refreshDocumentStudent(studentId);
        }, 15000);
        return () => window.clearInterval(timer);
    }, [documentStudent?.id, orgId]);

    useEffect(() => {
        const groupId = searchParams.get('groupId');
        if (groupId) setGroupFilter(groupId);
        const status = searchParams.get('status');
        if (status) setStatusFilter(status);
    }, [searchParams]);

    const categoryOptions = useMemo(() => {
        const fromStudents = students
            .map((s) => s.category)
            .filter((c): c is string => typeof c === 'string' && c.length > 0);
        return [...new Set([...licenseCategories, ...fromStudents])].sort();
    }, [students, licenseCategories]);

    const hasActiveFilters = Boolean(
        query.trim() || statusFilter || groupFilter || categoryFilter || paymentFilter,
    );

    const filtered = useMemo(() => {
        return students.filter((s) => {
            if (groupFilter === '__none__' && s.group?.id) return false;
            if (categoryFilter && s.category !== categoryFilter) return false;
            if (paymentFilter && paymentBucket(s) !== paymentFilter) return false;
            return true;
        }).sort(comparePersonName);
    }, [students, groupFilter, categoryFilter, paymentFilter]);

    function clearFilters() {
        setQuery('');
        setStatusFilter('');
        setGroupFilter('');
        setCategoryFilter('');
        setPaymentFilter('');
        if (searchParams.get('groupId')) router.replace('/students');
    }

    function openEdit(s: Student) {
        setEditing(s);
        setForm({
            firstName: s.firstName ?? '',
            lastName: s.lastName ?? '',
            middleName: s.middleName ?? '',
            phone: s.phone ?? '',
            birthDate: s.birthDate ? s.birthDate.slice(0, 10) : '',
            address: s.address ?? '',
            category: s.category || 'B',
            status: s.status || 'ACTIVE',
            totalFee: String(Number(s.totalFee) || 0),
            paidAmount: String(Number(s.paidAmount) || 0),
            referredByUserId: s.referredBy?.id ?? '',
            prefs: prefsFromStudent(s),
        });
        setError('');
    }
    async function saveEdit() {
        if (!orgId || !editing)
            return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/students/${editing.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    firstName: form.firstName,
                    lastName: form.lastName,
                    middleName: form.middleName.trim() || null,
                    phone: phonePayload(form.phone),
                    category: form.category,
                    status: form.status,
                    ...(form.birthDate ? { birthDate: form.birthDate } : { birthDate: null }),
                    address: form.address.trim() || null,
                    totalFee: Number(form.totalFee) || 0,
                    paidAmount: Number(form.paidAmount) || 0,
                    ...prefsPayload(form.prefs, 'update'),
                    ...(canAssignReferrer
                        ? { referredByUserId: form.referredByUserId.trim() || null }
                        : {}),
                }),
            });
            setEditing(null);
            loadStudents();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function deleteStudent(id: string) {
        if (!orgId)
            return;
        await api(`/organizations/${orgId}/students/${id}`, { method: 'DELETE' });
        loadStudents();
    }
    async function createStudent() {
        if (!orgId)
            return;
        setSaving(true);
        setError('');
        try {
            const created = await api<{
                firstName: string;
                lastName: string;
                credentials?: {
                    login: string;
                    password: string;
                };
                user?: {
                    login?: string | null;
                    appPasswordPlain?: string | null;
                };
            }>(`/organizations/${orgId}/students`, {
                method: 'POST',
                body: JSON.stringify({
                    firstName: createForm.firstName,
                    lastName: createForm.lastName,
                    middleName: createForm.middleName,
                    ...(phonePayload(createForm.phone) ? { phone: phonePayload(createForm.phone) } : {}),
                    category: createForm.category,
                    groupId: createForm.groupId,
                    ...(createForm.birthDate ? { birthDate: createForm.birthDate } : {}),
                    ...(createForm.address.trim() ? { address: createForm.address.trim() } : {}),
                    ...(createForm.totalFee.trim() !== ''
                        ? { totalFee: Number(createForm.totalFee.replace(/\s/g, '')) }
                        : {}),
                    ...(createForm.paidAmount.trim() !== ''
                        ? { paidAmount: Number(createForm.paidAmount.replace(/\s/g, '')) }
                        : {}),
                    ...prefsPayload(createForm.prefs, 'create'),
                    branchId: createBranchId || undefined,
                    ...(canAssignReferrer && createForm.referredByUserId.trim()
                        ? { referredByUserId: createForm.referredByUserId.trim() }
                        : {}),
                }),
            });
            const login = created.credentials?.login ?? created.user?.login ?? '';
            const password = created.credentials?.password ?? created.user?.appPasswordPlain ?? '';
            setCreating(false);
            setCreateForm({
                firstName: '',
                lastName: '',
                middleName: '',
                phone: '',
                birthDate: '',
                address: '',
                category: 'B',
                groupId: '',
                totalFee: '',
                paidAmount: '',
                referredByUserId: '',
                prefs: emptyDrivingPrefs(),
            });
            if (login && password) {
                setCreatedCreds({
                    name: formatPersonDisplay(created),
                    login,
                    password,
                });
            }
            loadStudents();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function ensureCredentials(student: Student) {
        if (!orgId)
            return;
        if (student.user?.login && student.user?.appPasswordPlain) {
            if (editing?.id === student.id)
                setEditing({ ...student });
            return;
        }
        setCredBusyId(student.id);
        setError('');
        try {
            const res = await api<{
                studentId: string;
                login: string;
                password: string;
            }>(`/organizations/${orgId}/students/${student.id}/credentials/regenerate`, {
                method: 'POST',
            });
            const nextUser = {
                id: student.user?.id ?? '',
                login: res.login,
                appPasswordPlain: res.password,
            };
            setStudents((list) => list.map((s) => (s.id === student.id ? { ...s, user: nextUser } : s)));
            if (editing?.id === student.id) {
                setEditing((prev) => (prev ? { ...prev, user: nextUser } : prev));
            }
            else {
                loadStudents();
            }
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Login/parol yaratilmadi');
        }
        finally {
            setCredBusyId(null);
        }
    }
    async function uploadDocument(student: Student, type: string, file?: File) {
        if (!orgId || !file)
            return;
        setOpeningDocument(type);
        setError('');
        try {
            const body = new FormData();
            body.append('type', type);
            body.append('file', file);
            const uploaded = await api<StudentDocument>(`/organizations/${orgId}/students/${student.id}/documents`, {
                method: 'POST',
                body,
            });
            setDocumentStudent((prev) => {
                if (!prev)
                    return prev;
                return {
                    ...prev,
                    documents: [uploaded, ...(prev.documents ?? []).filter((item) => item.type !== type && item.id !== uploaded.id)],
                };
            });
            loadStudents();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Hujjatni yuklab bo‘lmadi');
        }
        finally {
            setOpeningDocument(null);
        }
    }
    async function sendContract(student: Student) {
        if (!orgId)
            return;
        setSendingContract(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/students/${student.id}/contracts`, {
                method: 'POST',
                body: JSON.stringify({}),
            });
            loadStudents();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        } finally {
            setSendingContract(false);
        }
    }
    async function openDocument(student: Student, document: StudentDocument, download = false) {
        if (!orgId)
            return;
        const previewWindow = download ? null : window.open('', '_blank');
        if (previewWindow)
            previewWindow.opener = null;
        setOpeningDocument(document.id);
        setError('');
        try {
            const blob = await apiBlob(`/organizations/${orgId}/students/${student.id}/documents/${document.id}/content`);
            const url = URL.createObjectURL(blob);
            if (download) {
                const anchor = window.document.createElement('a');
                anchor.href = url;
                anchor.download = document.fileName;
                anchor.click();
            }
            else {
                if (previewWindow) {
                    previewWindow.location.href = url;
                }
                else {
                    const anchor = window.document.createElement('a');
                    anchor.href = url;
                    anchor.target = '_blank';
                    anchor.rel = 'noopener noreferrer';
                    anchor.click();
                }
            }
            window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
        catch (e) {
            previewWindow?.close();
            setError(e instanceof Error ? e.message : 'Hujjatni ochib bo‘lmadi');
        }
        finally {
            setOpeningDocument(null);
        }
    }
    if (!canAccessStudents) {
        return (<PageShell className="page-shell--students">
        <div className="attendance-top attendance-top--compact page-head">
          <div className="attendance-top__head">
            <div className="page-head__title">
              <h1 className="attendance-top__title">O&apos;quvchilar</h1>
              <p className="page-desc">Bu bo‘lim uchun huquq yo‘q</p>
            </div>
          </div>
        </div>
      </PageShell>);
    }
    return (<PageShell className="page-shell--students">
      <div className="attendance-top attendance-top--compact page-head">
        <div className="attendance-top__head">
          <div className="page-head__title">
            <h1 className="attendance-top__title">O&apos;quvchilar</h1>
            <p className="page-desc">
              Jami {studentsTotal} ta o‘quvchi{studentsTotalPages > 1 ? ` · ${studentsPage}-sahifa / ${studentsTotalPages}` : ''}
            </p>
          </div>
          <div className="attendance-top__filters students-filters">
            <select className="select students-filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Holat">
              <option value="">Barcha holat</option>
              {STATUSES.map((s) => (<option key={s} value={s}>{STUDENT_STATUS_LABELS[s] ?? s}</option>))}
            </select>
            <select className="select students-filter-select" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} aria-label="Guruh">
              <option value="">Barcha guruh</option>
              <option value="__none__">Guruhsiz</option>
              {groups.map((g) => (<option key={g.id} value={g.id}>{formatGroupName(g.name)}</option>))}
            </select>
            <select className="select students-filter-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Toifa">
              <option value="">Barcha toifa</option>
              {categoryOptions.map((c) => (<option key={c} value={c}>{c}</option>))}
            </select>
            <select className="select students-filter-select" value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value as PaymentFilter)} aria-label="To‘lov">
              <option value="">Barcha to‘lov</option>
              <option value="PAID">To‘liq to‘langan</option>
              <option value="PARTIAL">Qisman</option>
              <option value="UNPAID">To‘lanmagan</option>
            </select>
            {hasActiveFilters && (
              <button type="button" className="modal-close" onClick={clearFilters}>
                Tozalash
              </button>
            )}
            {canMutateStudents && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setError('');
                  setCreating(true);
                }}
              >
                O‘quvchi qo‘shish
              </button>
            )}
          </div>
        </div>
      </div>
      <PageBody>
        {loadError && (
          <div className="alert alert-error" style={{ marginBottom: 12 }}>
            {loadError}
            <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: 12 }} onClick={() => loadStudents()}>
              Qayta urinish
            </button>
          </div>
        )}
        <DataTable compact toolbar={(<>
              <input className="input toolbar-search" placeholder="Ism, telefon, login yoki guruh..." value={query} onChange={(e) => setQuery(e.target.value)}/>
            </>)} footer={(
              <div className="pager">
                <span className="pager__info">
                  {filtered.length} ta ko‘rsatilmoqda · jami {studentsTotal} ta o‘quvchi
                </span>
                {studentsTotalPages > 1 && (
                  <div className="pager__controls" role="navigation" aria-label="Sahifalar">
                    <button
                      type="button"
                      className="pager__btn"
                      disabled={studentsPage <= 1 || loadingStudents}
                      onClick={() => loadStudents(studentsPage - 1)}
                      aria-label="Oldingi sahifa"
                    >
                      ←
                    </button>
                    {pageWindow(studentsPage, studentsTotalPages).map((p, idx) => p === 0 ? (
                      <span key={`gap-${idx}`} className="pager__gap">…</span>
                    ) : (
                      <button
                        key={p}
                        type="button"
                        className={`pager__btn${p === studentsPage ? ' is-active' : ''}`}
                        aria-current={p === studentsPage ? 'page' : undefined}
                        disabled={loadingStudents}
                        onClick={() => loadStudents(p)}
                      >
                        {p}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="pager__btn"
                      disabled={studentsPage >= studentsTotalPages || loadingStudents}
                      onClick={() => loadStudents(studentsPage + 1)}
                      aria-label="Keyingi sahifa"
                    >
                      →
                    </button>
                  </div>
                )}
              </div>
            )}>
          <thead>
            <tr>
              <th className="col-no">№</th>
              <th>O'quvchi</th>
              <th>Toifa</th>
              <th>Guruh</th>
              <th>Holat</th>
              {canAssignReferrer && <th>Kim olib kelgan</th>}
              <th>To'lov</th>
              <th>Hujjatlar</th>
              <th className="col-actions">Amallar</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canAssignReferrer ? 9 : 8} className={`empty ${loadingStudents ? 'empty--loading' : 'empty--state'}`}>
                  {loadingStudents
                    ? 'Yuklanmoqda...'
                    : loadError
                      ? 'Ro‘yxatni yuklab bo‘lmadi'
                      : students.length === 0
                        ? 'O‘quvchilar yo‘q'
                        : 'Filter bo‘yicha natija topilmadi'}
                </td>
              </tr>
            ) : filtered.map((s, i) => (<tr key={s.id}>
                <td className="col-no">{(studentsPage - 1) * (groupFilter && groupFilter !== '__none__' ? 100 : 50) + i + 1}</td>
                <td>
                  <Link href={`/students/${s.id}`} className="sc-name-link" title="O‘quvchi kartasi">
                    <PersonCell name={formatPersonDisplay(s) || 'Ism kiritilmagan'}/>
                  </Link>
                </td>
                <td>
                  <div className="category-cell">
                    <span className="badge badge-blue">{s.category}</span>
                    {(s.preferredTransmission || s.preferredFuelType) && (
                      <span
                        className="cell-muted category-cell__prefs"
                        title={[
                          s.preferredTransmission && TRANSMISSION_LABELS[s.preferredTransmission],
                          s.preferredFuelType && FUEL_TYPE_LABELS[s.preferredFuelType],
                          s.preferredDriverGender && `Instruktor: ${DRIVER_GENDER_LABELS[s.preferredDriverGender]}`,
                        ].filter(Boolean).join(' · ')}
                      >
                        {[
                          s.preferredTransmission && TRANSMISSION_LABELS[s.preferredTransmission],
                          s.preferredFuelType && FUEL_TYPE_LABELS[s.preferredFuelType],
                        ].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </div>
                </td>
                <td>{s.group?.name ? formatGroupName(s.group.name) : '—'}</td>
                <td><StatusBadge status={s.status ?? 'ACTIVE'}/></td>
                {canAssignReferrer && (
                  <td>
                    {s.referredBy ? (<span title={ROLE_LABELS[s.referredBy.role as keyof typeof ROLE_LABELS] ?? s.referredBy.role}>
                        {formatPersonDisplay(s.referredBy)}
                      </span>) : (<span className="cell-muted">—</span>)}
                  </td>
                )}
                <td>
                  <PaymentProgress paid={Number(s.paidAmount)} total={Number(s.totalFee)} />
                </td>
                <td>
                  <button
                    type="button"
                    className="btn btn-secondary student-docs-chip"
                    onClick={() => {
                      setError('');
                      setDocumentStudent(s);
                    }}
                    title="Pasport, 086 va shartnoma"
                  >
                    <span className={s.documents?.some((d) => d.type === 'PASSPORT') ? 'is-ok' : 'is-miss'}>P</span>
                    <span className={s.documents?.some((d) => d.type === 'MEDICAL_086') ? 'is-ok' : 'is-miss'}>086</span>
                    <span
                      className={
                        latestContractOf(s)?.status === 'ACCEPTED'
                          ? 'is-ok'
                          : latestContractOf(s)?.status === 'SENT'
                            ? 'is-wait'
                            : s.documents?.some((d) => d.type === 'CONTRACT')
                              ? 'is-wait'
                              : 'is-miss'
                      }
                      title={
                        latestContractOf(s)?.status === 'ACCEPTED'
                          ? 'Shartnoma imzolangan'
                          : latestContractOf(s)?.status === 'SENT'
                            ? 'Shartnoma yuborilgan, imzo kutilmoqda'
                            : s.documents?.some((d) => d.type === 'CONTRACT')
                              ? 'Shartnoma yuklangan, hali yuborilmagan'
                              : 'Shartnoma yo‘q'
                      }
                    >SH</span>
                  </button>
                </td>
                <td className="col-actions">
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
                    {(canMutateStudents || canManagePayments) ? (
                      <RowActions
                        showEdit={canMutateStudents}
                        showDelete={canMutateStudents}
                        onEdit={canMutateStudents ? () => openEdit(s) : undefined}
                        onDelete={canMutateStudents ? () => deleteStudent(s.id) : undefined}
                        showHistory
                        onHistory={() => setAttendanceStudent(s)}
                        historyTitle="Dars tarixi"
                        showPayment={canManagePayments}
                        onPayment={canManagePayments ? () => setPaymentStudent(s) : undefined}
                        paymentTitle="To‘lov"
                      />
                    ) : (
                      <RowActions
                        showEdit={false}
                        showDelete={false}
                        showHistory
                        onHistory={() => setAttendanceStudent(s)}
                        historyTitle="Dars tarixi"
                      />
                    )}
                  </div>
                </td>
              </tr>))}
          </tbody>
        </DataTable>
      </PageBody>

      {documentStudent && (<div className="modal-overlay" onClick={() => setDocumentStudent(null)} role="presentation">
          <div className="modal-panel" style={{ maxWidth: 620 }} onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="O‘quvchi hujjatlari">
            <div className="modal-header">
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                  {formatPersonDisplay(documentStudent) || 'Ism kiritilmagan'}
                </h2>
                <div className="cell-muted" style={{ marginTop: 4 }}>
                  Pasport, tibbiy ma&apos;lumotnoma va shartnoma
                </div>
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => setDocumentStudent(null)} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
            </div>
            <div style={{ padding: '20px 24px', display: 'grid', gap: 12 }}>
              {error && <div className="alert alert-error">{error}</div>}
              {[
                { type: 'PASSPORT', label: 'Pasport', accept: 'image/jpeg,image/png,image/webp' },
                { type: 'MEDICAL_086', label: '086-shakl tibbiy ma’lumotnoma', accept: 'image/jpeg,image/png,image/webp' },
                { type: 'MEDICAL_083', label: '083-shakl (eski tur)', accept: 'image/jpeg,image/png,image/webp' },
                { type: 'CONTRACT', label: 'O‘qish shartnomasi', accept: 'application/pdf,.pdf,application/msword,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,image/jpeg,image/png,image/webp' },
            ].map((slot) => {
                const document = documentStudent.documents
                    ?.filter((item) => item.type === slot.type)
                    .sort((a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt))[0];
                const latestContract = latestContractOf(documentStudent);
                const contractSent = slot.type === 'CONTRACT' && latestContract?.status === 'SENT';
                const contractAccepted = slot.type === 'CONTRACT' && latestContract?.status === 'ACCEPTED';
                const canSend = slot.type === 'CONTRACT' &&
                    canSendContract &&
                    document &&
                    documentStudent.status !== 'GRADUATED' &&
                    documentStudent.status !== 'DROPPED' &&
                    !contractSent;
                return (<div key={slot.type} style={{
                        border: contractAccepted ? '1px solid #86efac' : '1px solid var(--border)',
                        background: contractAccepted ? 'rgba(22, 163, 74, 0.06)' : undefined,
                        borderRadius: 14,
                        padding: 16,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        flexWrap: 'wrap',
                    }}>
                    <div style={{ fontSize: 28 }}>{contractAccepted ? '✍️' : document ? '✅' : '📄'}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="cell-primary">{slot.label}</div>
                      <div className="cell-muted" style={{ marginTop: 4 }}>
                        {document
                        ? `${document.fileName} · ${formatDate(document.uploadedAt)}`
                        : 'Hali yuklanmagan'}
                        {contractAccepted
                          ? ` · Imzolangan${latestContract?.signedAt ? ` · ${formatDate(latestContract.signedAt)}` : ''}`
                          : contractSent ? ' · O‘quvchiga yuborilgan, imzo kutilmoqda' : ''}
                      </div>
                    </div>
                    {document && (<div style={{ display: 'flex', gap: 6, flexWrap: 'nowrap' }}>
                        <button
                          type="button"
                          className="icon-btn icon-btn-schedule"
                          disabled={openingDocument === document.id}
                          title="Ko‘rish"
                          aria-label="Ko‘rish"
                          onClick={() => openDocument(documentStudent, document)}
                        >
                          <EyeIcon />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-copy"
                          disabled={openingDocument === document.id}
                          title="Yuklab olish"
                          aria-label="Yuklab olish"
                          onClick={() => openDocument(documentStudent, document, true)}
                        >
                          <DownloadIcon />
                        </button>
                      </div>)}
                    <label
                      className="icon-btn icon-btn-edit"
                      style={{ cursor: openingDocument === slot.type ? 'wait' : 'pointer' }}
                      title={document ? 'Yangilash' : 'Yuklash'}
                      aria-label={document ? 'Yangilash' : 'Yuklash'}
                    >
                      {document ? <RefreshIcon /> : <UploadIcon />}
                      <input type="file" accept={slot.accept} hidden disabled={openingDocument === slot.type} onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        void uploadDocument(documentStudent, slot.type, file);
                      }}/>
                    </label>
                    {slot.type === 'CONTRACT' && canSendContract && (
                      <button
                        type="button"
                        className="icon-btn icon-btn-schedule"
                        disabled={!canSend || sendingContract}
                        title={!document ? 'Avval shartnoma faylini yuklang' : sendingContract ? 'Yuborilmoqda...' : contractAccepted ? 'Qayta yuborish' : contractSent ? 'Yuborilgan' : 'Yuborish'}
                        aria-label={sendingContract ? 'Yuborilmoqda...' : contractAccepted ? 'Qayta yuborish' : contractSent ? 'Yuborilgan' : 'Yuborish'}
                        onClick={() => void sendContract(documentStudent)}
                      >
                        {sendingContract ? (
                          <span className="icon-btn__spin" aria-hidden />
                        ) : contractAccepted ? (
                          <SendIcon />
                        ) : contractSent ? (
                          <CheckIcon />
                        ) : (
                          <SendIcon />
                        )}
                      </button>
                    )}
                  </div>);
            })}
            </div>
          </div>
        </div>)}

      {createdCreds && (
        <Modal
          title="Login va parol"
          subtitle={`${createdCreds.name} uchun mobil ilova kirish ma’lumotlari.`}
          onClose={() => setCreatedCreds(null)}
          size="sm"
          footer={(
            <button type="button" className="btn btn-primary" onClick={() => setCreatedCreds(null)}>Tushunarli</button>
          )}
        >
          <FormSection title="Kirish">
            <div>
              <label className="field-label">Login</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <code className="input" style={{ flex: 1, display: 'flex', alignItems: 'center' }}>{createdCreds.login}</code>
                <CopyButton text={createdCreds.login} />
              </div>
            </div>
            <div>
              <label className="field-label">Parol</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <code className="input" style={{ flex: 1, display: 'flex', alignItems: 'center' }}>{createdCreds.password}</code>
                <CopyButton text={createdCreds.password} />
              </div>
            </div>
          </FormSection>
        </Modal>
      )}

      {creating && (
        <Modal
          title="Yangi o‘quvchi"
          subtitle="Shaxs, guruh va to‘lov ma’lumotlarini kiriting."
          onClose={() => setCreating(false)}
          footer={(
            <button type="button" className="btn btn-primary" onClick={createStudent} disabled={saving ||
              !createForm.firstName ||
              !createForm.lastName ||
              !createForm.middleName ||
              !createForm.groupId ||
              createForm.totalFee.trim() === '' ||
              Number(createForm.totalFee) < 0 ||
              (createForm.paidAmount.trim() !== '' && Number(createForm.paidAmount) < 0)}>
              {saving ? 'Saqlanmoqda...' : 'O‘quvchini yaratish'}
            </button>
          )}
        >
          {error && <div className="alert alert-error">{error}</div>}
          <FormSection title="Shaxs">
            <FormRow>
              <div>
                <label className="field-label">Familiya</label>
                <input className="input" value={createForm.lastName} onChange={(e) => setCreateForm((f) => ({ ...f, lastName: e.target.value }))}/>
              </div>
              <div>
                <label className="field-label">Ism</label>
                <input className="input" value={createForm.firstName} onChange={(e) => setCreateForm((f) => ({ ...f, firstName: e.target.value }))}/>
              </div>
            </FormRow>
            <FormRow>
              <div>
                <label className="field-label">Sharif</label>
                <input className="input" value={createForm.middleName} onChange={(e) => setCreateForm((f) => ({ ...f, middleName: e.target.value }))}/>
              </div>
              <div>
                <label className="field-label">Telefon <span className="cell-muted">(ixtiyoriy)</span></label>
                <PhoneInput value={createForm.phone} onChange={(phone) => setCreateForm((f) => ({ ...f, phone }))}/>
              </div>
            </FormRow>
            <FormRow>
              <div>
                <label className="field-label">Tug‘ilgan kun</label>
                <input className="input" type="date" value={createForm.birthDate} onChange={(e) => setCreateForm((f) => ({ ...f, birthDate: e.target.value }))}/>
              </div>
              <div>
                <label className="field-label">Manzil</label>
                <input className="input" value={createForm.address} onChange={(e) => setCreateForm((f) => ({ ...f, address: e.target.value }))}/>
              </div>
            </FormRow>
          </FormSection>
          <FormSection title="O‘qish">
            <FormRow>
              <div>
                <label className="field-label">Toifa</label>
                <LicenseCategorySelect
                  value={createForm.category}
                  onChange={(category) => {
                    setCreateForm((f) => {
                      const next = { ...f, category };
                      const price = getLicenseCategoryPrice(category);
                      if (price != null) next.totalFee = String(price);
                      return next;
                    });
                  }}
                />
              </div>
              <div>
                <label className="field-label">Guruh</label>
                <select className="select" value={createForm.groupId} onChange={(e) => setCreateForm((f) => ({ ...f, groupId: e.target.value }))} disabled={groups.length === 0}>
                  <option value="">{groups.length ? 'Guruhni tanlang' : 'Avval guruh yarating'}</option>
                  {groups.map((group) => <option key={group.id} value={group.id}>{formatGroupName(group.name)}</option>)}
                </select>
                {groups.length === 0 && (<p className="form-modal__hint">
                    Guruh yo&apos;q.{' '}
                    <Link href="/group-intake" className="camera-link-btn" onClick={() => setCreating(false)}>
                      Guruh yig‘ish →
                    </Link>
                  </p>)}
              </div>
            </FormRow>
            <StudentDrivingPrefs
              value={createForm.prefs}
              onChange={(prefs: StudentDrivingPrefsValue) => setCreateForm((f) => ({ ...f, prefs }))}
            />
            {canAssignReferrer && (
              <FormRow>
                <div>
                  <label className="field-label">Kim olib kelgan <span className="cell-muted">(ixtiyoriy)</span></label>
                  <select
                    className="select"
                    value={createForm.referredByUserId}
                    onChange={(e) => setCreateForm((f) => ({ ...f, referredByUserId: e.target.value }))}
                  >
                    <option value="">Tanlanmagan</option>
                    {staffOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {formatPersonDisplay(s)}
                        {s.role ? ` · ${ROLE_LABELS[s.role as keyof typeof ROLE_LABELS] ?? s.role}` : ''}
                      </option>
                    ))}
                  </select>
                  <p className="form-modal__hint">Tanlangan xodimga oylikda referral bonus yoziladi.</p>
                </div>
              </FormRow>
            )}
          </FormSection>
          <FormSection title="To‘lov">
            <FormRow>
              <div>
                <label className="field-label">To‘lov summasi (so‘m)</label>
                <MoneyInput
                  placeholder="Masalan: 3 500 000"
                  value={createForm.totalFee}
                  onChange={(totalFee) => setCreateForm((f) => ({ ...f, totalFee }))}
                />
              </div>
              <div>
                <label className="field-label">To‘langan (so‘m)</label>
                <MoneyInput
                  placeholder="0"
                  value={createForm.paidAmount}
                  onChange={(paidAmount) => setCreateForm((f) => ({ ...f, paidAmount }))}
                />
              </div>
            </FormRow>
          </FormSection>
        </Modal>
      )}

      {editing && (
        <Modal
          title="O‘quvchini tahrirlash"
          subtitle={formatPersonDisplay(editing) || 'Ism kiritilmagan'}
          onClose={() => setEditing(null)}
          footer={(
            <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={saving || !form.firstName.trim() || !form.lastName.trim()}>
              {saving ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          )}
        >
          {error && <div className="alert alert-error">{error}</div>}
          <FormSection title="Shaxs">
            <FormRow>
              <div>
                <label className="field-label">Familiya</label>
                <input className="input" value={form.lastName} onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}/>
              </div>
              <div>
                <label className="field-label">Ism</label>
                <input className="input" value={form.firstName} onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}/>
              </div>
            </FormRow>
            <FormRow>
              <div>
                <label className="field-label">Sharif</label>
                <input className="input" value={form.middleName} onChange={(e) => setForm((f) => ({ ...f, middleName: e.target.value }))}/>
              </div>
              <div>
                <label className="field-label">Telefon <span className="cell-muted">(ixtiyoriy)</span></label>
                <PhoneInput value={form.phone} onChange={(phone) => setForm((f) => ({ ...f, phone }))}/>
              </div>
            </FormRow>
            <FormRow>
              <div>
                <label className="field-label">Tug‘ilgan kun</label>
                <input className="input" type="date" value={form.birthDate} onChange={(e) => setForm((f) => ({ ...f, birthDate: e.target.value }))}/>
              </div>
              <div>
                <label className="field-label">Manzil</label>
                <input className="input" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}/>
              </div>
            </FormRow>
          </FormSection>
          <FormSection title="O‘qish">
            <FormRow>
              <div>
                <label className="field-label">Toifa</label>
                <LicenseCategorySelect
                  value={form.category}
                  onChange={(category) => {
                    setForm((f) => {
                      const next = { ...f, category };
                      const price = getLicenseCategoryPrice(category);
                      if (price != null) next.totalFee = String(price);
                      return next;
                    });
                  }}
                />
              </div>
              <div>
                <label className="field-label">Holat</label>
                <select className="select" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                  {STATUSES.map((st) => (<option key={st} value={st}>{STUDENT_STATUS_LABELS[st] ?? st}</option>))}
                </select>
              </div>
            </FormRow>
            <StudentDrivingPrefs
              value={form.prefs}
              onChange={(prefs: StudentDrivingPrefsValue) => setForm((f) => ({ ...f, prefs }))}
            />
            {canAssignReferrer && (
              <FormRow>
                <div>
                  <label className="field-label">Kim olib kelgan <span className="cell-muted">(ixtiyoriy)</span></label>
                  <select
                    className="select"
                    value={form.referredByUserId}
                    onChange={(e) => setForm((f) => ({ ...f, referredByUserId: e.target.value }))}
                  >
                    <option value="">Tanlanmagan</option>
                    {staffOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {formatPersonDisplay(s)}
                        {s.role ? ` · ${ROLE_LABELS[s.role as keyof typeof ROLE_LABELS] ?? s.role}` : ''}
                      </option>
                    ))}
                  </select>
                  {!editing.referredBy?.id && form.referredByUserId ? (
                    <p className="form-modal__hint">Birinchi marta belgilashda xodimga referral bonus yoziladi.</p>
                  ) : null}
                </div>
              </FormRow>
            )}
          </FormSection>
          <FormSection title="To‘lov">
            <FormRow>
              <div>
                <label className="field-label">To‘lov summasi (so‘m)</label>
                <MoneyInput
                  value={form.totalFee}
                  onChange={(totalFee) => setForm((f) => ({ ...f, totalFee }))}
                />
              </div>
              <div>
                <label className="field-label">To‘langan (so‘m)</label>
                <MoneyInput
                  value={form.paidAmount}
                  onChange={(paidAmount) => setForm((f) => ({ ...f, paidAmount }))}
                />
              </div>
            </FormRow>
          </FormSection>
          <FormSection title="Mobil login / parol">
            {editing.user?.login ? (
              <FormRow>
                <div>
                  <label className="field-label">Login</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <code className="input student-creds-box__value">{editing.user.login}</code>
                    <CopyButton text={editing.user.login} />
                  </div>
                </div>
                <div>
                  <label className="field-label">Parol</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {editing.user.appPasswordPlain ? (
                      <>
                        <code className="input student-creds-box__value">{editing.user.appPasswordPlain}</code>
                        <CopyButton text={editing.user.appPasswordPlain} />
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ width: '100%' }}
                        disabled={credBusyId === editing.id}
                        onClick={() => ensureCredentials(editing)}
                      >
                        {credBusyId === editing.id ? '...' : 'Parolni ko‘rsatish'}
                      </button>
                    )}
                  </div>
                </div>
              </FormRow>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={credBusyId === editing.id || !editing.group}
                onClick={() => ensureCredentials(editing)}
              >
                {credBusyId === editing.id ? '...' : editing.group ? 'Login va parol yaratish' : 'Avval guruhga biriktirilsin'}
              </button>
            )}
          </FormSection>
        </Modal>
      )}

      {paymentStudent && orgId && (
        <StudentPaymentModal
          orgId={orgId}
          studentId={paymentStudent.id}
          studentName={formatPersonDisplay(paymentStudent) || 'O‘quvchi'}
          onClose={() => setPaymentStudent(null)}
          onChanged={() => {
            loadStudents();
          }}
        />
      )}

      {attendanceStudent && (
        <StudentAttendanceHistoryModal
          studentId={attendanceStudent.id}
          studentName={formatPersonDisplay(attendanceStudent) || 'O‘quvchi'}
          onClose={() => setAttendanceStudent(null)}
        />
      )}
    </PageShell>);
}

/** Sahifa raqamlari: 1 … 4 5 6 … 16 (0 = bo‘shliq). */
function pageWindow(current: number, total: number): number[] {
    if (total <= 7)
        return Array.from({ length: total }, (_, i) => i + 1);
    const pages = new Set<number>([1, total, current, current - 1, current + 1]);
    const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
    const out: number[] = [];
    for (let i = 0; i < sorted.length; i += 1) {
        if (i > 0 && sorted[i] - sorted[i - 1] > 1)
            out.push(0);
        out.push(sorted[i]);
    }
    return out;
}

function PaymentProgress({ paid, total }: {
    paid: number;
    total: number;
}) {
    const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
    const tone = total <= 0 ? 'none' : pct >= 100 ? 'done' : pct > 0 ? 'part' : 'zero';
    return (<div className={`pay-progress pay-progress--${tone}`} title={total > 0 ? `${pct}% to‘langan` : 'Kurs narxi kiritilmagan'}>
      <div className="pay-progress__nums">
        <span className="cell-money">{formatMoney(paid, { currency: false })}</span>
        <span className="cell-muted"> / {total > 0 ? formatMoney(total) : '—'}</span>
      </div>
      {total > 0 && (<div className="pay-progress__bar"><span style={{ width: `${pct}%` }}/></div>)}
    </div>);
}
