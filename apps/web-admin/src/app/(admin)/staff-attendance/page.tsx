'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getApiUrl, getToken, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import StaffAttendanceHistoryModal from '@/components/StaffAttendanceHistoryModal';
import StaffFleetHistoryModal from '@/components/StaffFleetHistoryModal';
import { formatAttendanceDelta, } from '@/lib/attendance-format';
import { Permission, hasPermission } from '@/lib/permissions';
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
function BonusModal({
    orgId,
    row,
    date,
    onClose,
    onDone,
}: {
    orgId: string;
    row: AttendanceRow;
    date: string;
    onClose: () => void;
    onDone: () => void;
}) {
    const [amount, setAmount] = useState('');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);
    useEffect(() => { inputRef.current?.focus(); }, []);
    const [year, month] = date.split('-').map(Number);
    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        const amt = Number(amount);
        if (!amt || amt <= 0) { setError('Miqdor 0 dan katta bo\'lishi kerak'); return; }
        if (!reason.trim() || reason.trim().length < 2) { setError('Sabab kamida 2 ta belgi'); return; }
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/staff/${row.id}/payroll/adjustments`, {
                method: 'POST',
                body: JSON.stringify({
                    type: 'BONUS',
                    amount: amt,
                    reason: reason.trim(),
                    periodYear: year,
                    periodMonth: month,
                }),
            });
            onDone();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
            setSaving(false);
        }
    }
    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal modal--sm" onClick={(e) => e.stopPropagation()}>
                <div className="modal__header">
                    <h3 className="modal__title">Bonus qo&apos;shish</h3>
                    <button type="button" className="modal__close" onClick={onClose}>✕</button>
                </div>
                <div className="modal__body">
                    <p className="bonus-modal-staff">
                        {row.firstName} {row.lastName} — {date}
                    </p>
                    {error && <div className="alert alert-error" style={{ marginBottom: 10 }}>{error}</div>}
                    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div>
                            <label className="field-label">Bonus miqdori (so&apos;m)</label>
                            <input
                                ref={inputRef}
                                className="input"
                                type="number"
                                min={1}
                                step={1000}
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                placeholder="50 000"
                            />
                        </div>
                        <div>
                            <label className="field-label">Sabab</label>
                            <input
                                className="input"
                                type="text"
                                maxLength={300}
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                placeholder="Erta keldi va qo'shimcha ish bajarди"
                            />
                        </div>
                        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                            <button type="button" className="btn btn-ghost" onClick={onClose}>Bekor</button>
                            <button type="submit" className="btn btn-primary" disabled={saving}>
                                {saving ? 'Saqlanmoqda...' : 'Bonus qo\'shish'}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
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
    const canViewFleetHistory = hasPermission(user?.permissions ?? [], [
        Permission.FLEET_MANAGE,
        Permission.VEHICLES_MANAGE,
    ]);
    const { activeBranchId, showBranchColumn, } = useBranchContext();
    const branchId = activeBranchId;
    const [date, setDate] = useState(todayInputValue());
    const [data, setData] = useState<DashboardData | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [acting, setActing] = useState<string | null>(null);
    const [historyStaff, setHistoryStaff] = useState<AttendanceRow | null>(null);
    const [fleetHistoryStaff, setFleetHistoryStaff] = useState<AttendanceRow | null>(null);
    const [bonusTarget, setBonusTarget] = useState<AttendanceRow | null>(null);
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
                      <button type="button" className="attendance-action-text attendance-action-text--bonus" onClick={() => setBonusTarget(row)} title="Bonus qo'shish">
                        +Bonus
                      </button>
                      {canViewFleetHistory && (<button type="button" className="attendance-action-text" onClick={() => setFleetHistoryStaff(row)} title="Avtopark tarixi">
                          Avtopark
                        </button>)}
                    </div>
                  </td>
                </tr>);
        })}
          </tbody>
        </DataTable>
      </PageBody>

      {historyStaff && orgId && (<StaffAttendanceHistoryModal orgId={orgId} staffId={historyStaff.id} staffName={`${historyStaff.firstName} ${historyStaff.lastName}`} showLocationInLabels={showBranchColumn} onClose={() => setHistoryStaff(null)}/>)}
      {fleetHistoryStaff && orgId && (<StaffFleetHistoryModal orgId={orgId} staffId={fleetHistoryStaff.id} staffName={`${fleetHistoryStaff.firstName} ${fleetHistoryStaff.lastName}`} onClose={() => setFleetHistoryStaff(null)}/>)}
      {bonusTarget && orgId && (
        <BonusModal
          orgId={orgId}
          row={bonusTarget}
          date={date}
          onClose={() => setBonusTarget(null)}
          onDone={() => { setBonusTarget(null); load(); }}
        />
      )}
    </PageShell>);
}
