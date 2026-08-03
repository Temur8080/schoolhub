'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, getApiUrl, getToken, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import StaffAttendanceHistoryModal from '@/components/StaffAttendanceHistoryModal';
import { formatAttendanceDelta, } from '@/lib/attendance-format';
interface DashboardStats {
    total: number;
    atWork: number;
    late: number;
    left: number;
    absent: number;
}
interface AttendanceRow {
    id: string;
    firstName: string;
    lastName: string;
    profilePhotoBase64?: string | null;
    position?: string | null;
    role: string;
    branchName: string;
    scheduleId: string | null;
    shiftStart: string | null;
    shiftEnd: string | null;
    status: 'AT_WORK' | 'ABSENT' | 'LEFT' | 'NO_SCHEDULE';
    checkInTime: string | null;
    checkInDelta: number | null;
    checkOutTime: string | null;
    checkOutDelta: number | null;
    canCheckIn: boolean;
    canCheckOut: boolean;
}
interface DashboardData {
    date: string;
    stats: DashboardStats;
    rows: AttendanceRow[];
}
function todayInputValue() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}
function AttendanceKeldiKetdi({ row }: {
    row: AttendanceRow;
}) {
    const inTone = row.checkInDelta != null && row.checkInDelta > 0
        ? 'attendance-inline--late-in'
        : row.checkInDelta != null && row.checkInDelta < 0
            ? 'attendance-inline--early-in'
            : 'attendance-inline--in';
    const outTone = row.checkOutDelta != null && row.checkOutDelta < 0
        ? 'attendance-inline--early-out'
        : row.checkOutDelta != null && row.checkOutDelta > 0
            ? 'attendance-inline--late-out'
            : 'attendance-inline--out';
    return (<span className="attendance-inline">
      <span className={row.checkInTime ? inTone : 'attendance-inline--empty'}>
        {row.checkInTime
            ? `${row.checkInTime} ${formatAttendanceDelta(row.checkInDelta)}`
            : '--:--'}
      </span>
      <span className="attendance-inline__sep"> / </span>
      <span className={row.checkOutTime ? outTone : 'attendance-inline--empty'}>
        {row.checkOutTime
            ? `${row.checkOutTime} ${formatAttendanceDelta(row.checkOutDelta)}`
            : '--:--'}
      </span>
    </span>);
}
function attendanceStatusLabel(status: AttendanceRow['status']) {
    switch (status) {
        case 'AT_WORK': return 'Ishda';
        case 'ABSENT': return 'Kelmagan';
        case 'LEFT': return 'Ketgan';
        default: return 'Smena yo\'q';
    }
}
function statusTextClass(status: AttendanceRow['status']) {
    switch (status) {
        case 'AT_WORK': return 'attendance-status attendance-status--work';
        case 'ABSENT': return 'attendance-status attendance-status--absent';
        case 'LEFT': return 'attendance-status attendance-status--left';
        default: return 'attendance-status attendance-status--muted';
    }
}
export default function StaffAttendancePage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const { activeBranchId, showBranchColumn, } = useBranchContext();
    const branchId = activeBranchId;
    const [date, setDate] = useState(todayInputValue());
    const [data, setData] = useState<DashboardData | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [acting, setActing] = useState<string | null>(null);
    const [historyStaff, setHistoryStaff] = useState<AttendanceRow | null>(null);
    const load = useCallback(() => {
        if (!orgId)
            return;
        setLoading(true);
        setError('');
        const params = new URLSearchParams({ date });
        if (branchId)
            params.set('branchId', branchId);
        api<DashboardData>(`/organizations/${orgId}/staff-attendance/dashboard?${params}`)
            .then(setData)
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
    }, [orgId, date, branchId]);
    const loadSilent = useCallback(() => {
        if (!orgId)
            return;
        const params = new URLSearchParams({ date });
        if (branchId)
            params.set('branchId', branchId);
        api<DashboardData>(`/organizations/${orgId}/staff-attendance/dashboard?${params}`)
            .then(setData)
            .catch(console.error);
    }, [orgId, date, branchId]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => {
        if (!orgId)
            return;
        const poll = window.setInterval(loadSilent, 12000);
        return () => window.clearInterval(poll);
    }, [orgId, loadSilent]);
    useEffect(() => {
        if (!orgId)
            return;
        const token = getToken();
        if (!token)
            return;
        const params = new URLSearchParams({ date, token });
        if (branchId)
            params.set('branchId', branchId);
        const url = `${getApiUrl()}/organizations/${orgId}/staff-attendance/stream?${params}`;
        const source = new EventSource(url);
        source.onmessage = (event) => {
            try {
                const payload = JSON.parse(event.data) as {
                    type?: string;
                };
                if (payload.type === 'ping')
                    return;
            }
            catch {
            }
            loadSilent();
        };
        return () => source.close();
    }, [orgId, date, branchId, loadSilent]);
    async function handleCheck(row: AttendanceRow, checkType: 'CHECK_IN' | 'CHECK_OUT') {
        if (!orgId || !row.scheduleId)
            return;
        const label = checkType === 'CHECK_IN' ? 'Keldi' : 'Ketdi';
        if (!confirm(`${row.firstName} ${row.lastName} — ${label} deb belgilansinmi?`))
            return;
        setActing(`${row.id}:${checkType}`);
        try {
            await api(`/organizations/${orgId}/staff-attendance/admin-check`, {
                method: 'POST',
                body: JSON.stringify({
                    userId: row.id,
                    scheduleId: row.scheduleId,
                    checkType,
                    date,
                }),
            });
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setActing(null);
        }
    }
    const stats = data?.stats ?? { total: 0, atWork: 0, late: 0, left: 0, absent: 0 };
    const rows = data?.rows ?? [];
    const tableColSpan = showBranchColumn ? 7 : 6;
    const statCards = [
        { key: 'total', label: 'Jami', value: stats.total, tone: 'indigo' },
        { key: 'atWork', label: 'Ishda', value: stats.atWork, tone: 'blue' },
        { key: 'late', label: 'Kechikkan', value: stats.late, tone: 'amber' },
        { key: 'left', label: 'Ketgan', value: stats.left, tone: 'slate' },
        { key: 'absent', label: 'Kelmagan', value: stats.absent, tone: 'red' },
    ] as const;
    return (<PageShell className="page-shell--flow">
      <div className="attendance-top">
        <div className="attendance-top__head">
          <h1 className="attendance-top__title">Keldi / Ketdi</h1>
          <div className="attendance-top__filters">
            <input type="date" className="input attendance-top__date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Sana"/>
          </div>
        </div>

        <div className="attendance-stats">
          {statCards.map((c) => (<div key={c.key} className={`attendance-stat attendance-stat--${c.tone}`}>
              <span className="attendance-stat__value">{c.value}</span>
              <span className="attendance-stat__label">{c.label}</span>
            </div>))}
        </div>
      </div>

      <PageBody>
        {error && <div className="alert alert-error">{error}</div>}

        <DataTable fill={false} footer={`${rows.length} ta hodim`}>
          <thead>
            <tr>
              <th>Hodim</th>
              <th>Lavozim</th>
              {showBranchColumn && <th>Filial</th>}
              <th>Smena</th>
              <th>Holat</th>
              <th>Keldi / Ketdi</th>
              <th className="col-actions">Amallar</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (<tr><td colSpan={tableColSpan} className="empty">Yuklanmoqda...</td></tr>) : rows.length === 0 ? (<tr><td colSpan={tableColSpan} className="empty">Hodimlar topilmadi</td></tr>) : rows.map((row) => {
            const checkInBusy = acting === `${row.id}:CHECK_IN`;
            const checkOutBusy = acting === `${row.id}:CHECK_OUT`;
            return (<tr key={row.id} className="attendance-row-clickable" onClick={() => setHistoryStaff(row)}>
                  <td>
                    <PersonCell name={`${row.firstName} ${row.lastName}`} sub={row.role} photoBase64={row.profilePhotoBase64}/>
                  </td>
                  <td>{row.position ?? row.role}</td>
                  {showBranchColumn && <td>{row.branchName}</td>}
                  <td>
                    {row.shiftStart && row.shiftEnd
                    ? `${row.shiftStart} – ${row.shiftEnd}`
                    : '—'}
                  </td>
                  <td>
                    <span className={statusTextClass(row.status)}>
                      {attendanceStatusLabel(row.status)}
                    </span>
                  </td>
                  <td>
                    <AttendanceKeldiKetdi row={row}/>
                  </td>
                  <td className="col-actions" onClick={(e) => e.stopPropagation()}>
                    <div className="attendance-row-actions">
                      <button type="button" className="attendance-action-text" disabled={!row.canCheckIn || checkInBusy} onClick={() => handleCheck(row, 'CHECK_IN')}>
                        {checkInBusy ? '...' : 'Keldi'}
                      </button>
                      <button type="button" className="attendance-action-text" disabled={!row.canCheckOut || checkOutBusy} onClick={() => handleCheck(row, 'CHECK_OUT')}>
                        {checkOutBusy ? '...' : 'Ketdi'}
                      </button>
                      <Link href={`/staff/${row.id}`} className="icon-btn icon-btn-edit" title="Hodim profili">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                        </svg>
                      </Link>
                    </div>
                  </td>
                </tr>);
        })}
          </tbody>
        </DataTable>
      </PageBody>

      {historyStaff && orgId && (<StaffAttendanceHistoryModal orgId={orgId} staffId={historyStaff.id} staffName={`${historyStaff.firstName} ${historyStaff.lastName}`} showLocationInLabels={showBranchColumn} onClose={() => setHistoryStaff(null)}/>)}
    </PageShell>);
}
