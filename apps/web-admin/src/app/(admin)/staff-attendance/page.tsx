'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getApiUrl, getToken, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { PageHeader, SearchInput, Toolbar, type HeaderStat, type Tone } from '@/components/ui/PageHeader';
import { RowActions } from '@/components/ui/RowActions';
import StaffAttendanceHistoryModal from '@/components/StaffAttendanceHistoryModal';
import StaffMonitorModal from '@/components/StaffMonitorModal';
import { formatLabel, normalizePosition, formatPersonDisplay } from '@/lib/format-text';
import { localToday } from '@/lib/csv';
import { ROLE_LABELS, Permission, hasPermission } from '@/lib/permissions';
import { confirmDialog } from '@/components/ui/ConfirmDialog';
import '../staff/staff2.css';

type SalaryPeriod = 'HOUR' | 'DAY' | 'WEEK' | 'MONTH';
type AttendanceStatus = 'AT_WORK' | 'LATE' | 'ABSENT' | 'LEFT' | 'NO_SCHEDULE';
type CardFilter = 'all' | 'atWork' | 'late' | 'left' | 'absent' | 'noSchedule';

interface DashboardStats {
  total: number;
  atWork: number;
  late: number;
  left: number;
  absent: number;
  /** Bugun smenasi yo‘q xodimlar (dam olish kuni va h.k.) */
  noSchedule?: number;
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
  status: AttendanceStatus;
  checkInTime: string | null;
  checkInDelta: number | null;
  checkOutTime: string | null;
  checkOutDelta: number | null;
  canCheckIn: boolean;
  canCheckOut: boolean;
  baseSalary?: number;
  salaryPeriod?: SalaryPeriod;
  hasCustomRate?: boolean;
}

interface DashboardData {
  date: string;
  stats: DashboardStats;
  rows: AttendanceRow[];
}

const PERIOD_LABEL: Record<SalaryPeriod, string> = {
  HOUR: 'soat',
  DAY: 'kun',
  WEEK: 'hafta',
  MONTH: 'oy',
};

const FILTER_CARDS: Array<{
  id: CardFilter;
  label: string;
  tone: Tone;
}> = [
  { id: 'all', label: 'Jami xodimlar', tone: 'primary' },
  { id: 'atWork', label: 'Hozir ishda', tone: 'success' },
  { id: 'late', label: 'Kechikkanlar', tone: 'warning' },
  { id: 'left', label: 'Ketganlar', tone: 'info' },
  { id: 'absent', label: 'Kelmaganlar', tone: 'danger' },
  { id: 'noSchedule', label: 'Smenasi yo‘q', tone: 'neutral' },
];

function shiftIsoDate(iso: string, days: number) {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d + days);
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

function formatDisplayDate(iso: string) {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}.${m}.${y}`;
}

function money(v: number) {
  return `${Math.round(v).toLocaleString('ru-RU')} so‘m`;
}

function bracketMinutes(delta: number | null) {
  if (delta == null || delta === 0) return null;
  return Math.abs(Math.round(delta));
}

function AttendanceKeldiKetdi({ row }: { row: AttendanceRow }) {
  const inLate = row.checkInDelta != null && row.checkInDelta > 0;
  const inEarly = row.checkInDelta != null && row.checkInDelta < 0;
  const outEarly = row.checkOutDelta != null && row.checkOutDelta < 0;
  const outLate = row.checkOutDelta != null && row.checkOutDelta > 0;
  const inBracket = bracketMinutes(row.checkInDelta);
  const outBracket = bracketMinutes(row.checkOutDelta);

  return (
    <span className="check-in-out-cell-pair">
      <span
        className={
          !row.checkInTime
            ? 'check-in-out-part check-in-out-empty'
            : inLate
              ? 'check-in-out-part check-in-out-part-in is-late'
              : inEarly
                ? 'check-in-out-part check-in-out-part-in is-early'
                : 'check-in-out-part check-in-out-part-in'
        }
      >
        {row.checkInTime ?? '--:--'}
        {row.checkInTime && inBracket != null ? (
          <span className="attn-time-bracket">[{inBracket}]</span>
        ) : null}
      </span>
      <span className="check-in-out-sep" aria-hidden>
        {' / '}
      </span>
      <span
        className={
          !row.checkOutTime
            ? 'check-in-out-part check-in-out-empty'
            : outEarly
              ? 'check-in-out-part check-in-out-part-out is-early'
              : outLate
                ? 'check-in-out-part check-in-out-part-out is-late'
                : 'check-in-out-part check-in-out-part-out'
        }
      >
        {row.checkOutTime ?? '--:--'}
        {row.checkOutTime && outBracket != null ? (
          <span className="attn-time-bracket">[{outBracket}]</span>
        ) : null}
      </span>
    </span>
  );
}

function attendanceStatusLabel(status: AttendanceStatus) {
  switch (status) {
    case 'AT_WORK':
      return 'Ishda';
    case 'LATE':
      return 'Kechikkan';
    case 'ABSENT':
      return 'Kelmagan';
    case 'LEFT':
      return 'Ketgan';
    default:
      return 'Smena yo‘q';
  }
}

function statusTextClass(status: AttendanceStatus) {
  switch (status) {
    case 'AT_WORK':
      return 'attendance-status attendance-status--work';
    case 'LATE':
      return 'attendance-status attendance-status--late';
    case 'ABSENT':
      return 'attendance-status attendance-status--absent';
    case 'LEFT':
      return 'attendance-status attendance-status--left';
    default:
      return 'attendance-status attendance-status--muted';
  }
}

export default function StaffAttendancePage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const canViewFleetHistory = hasPermission(user?.permissions ?? [], [
    Permission.FLEET_MANAGE,
    Permission.VEHICLES_MANAGE,
  ]);
  const { activeBranchId, branches, showBranchColumn } = useBranchContext();
  const branchId = activeBranchId;
  const [date, setDate] = useState(localToday());
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [cardFilter, setCardFilter] = useState<CardFilter>('all');
  const [search, setSearch] = useState('');
  const [historyStaff, setHistoryStaff] = useState<AttendanceRow | null>(null);
  const [fleetHistoryStaff, setFleetHistoryStaff] = useState<AttendanceRow | null>(null);

  const branchLabel = useMemo(() => {
    if (!branchId) return 'Barcha filiallar';
    return branches.find((b) => b.id === branchId)?.name ?? 'Filial';
  }, [branchId, branches]);

  const load = useCallback(() => {
    if (!orgId) return;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ date });
    if (branchId) params.set('branchId', branchId);
    api<DashboardData>(`/organizations/${orgId}/staff-attendance/dashboard?${params}`)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [orgId, date, branchId]);

  const loadSilent = useCallback(() => {
    if (!orgId) return;
    const params = new URLSearchParams({ date });
    if (branchId) params.set('branchId', branchId);
    api<DashboardData>(`/organizations/${orgId}/staff-attendance/dashboard?${params}`)
      .then(setData)
      .catch(console.error);
  }, [orgId, date, branchId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!ok) return;
    const t = window.setTimeout(() => setOk(''), 3000);
    return () => window.clearTimeout(t);
  }, [ok]);

  useEffect(() => {
    if (!orgId) return;
    const token = getToken();
    if (!token) return;
    const params = new URLSearchParams({ date, token });
    if (branchId) params.set('branchId', branchId);
    const url = `${getApiUrl()}/organizations/${orgId}/staff-attendance/stream?${params}`;
    const source = new EventSource(url);
    let debounceTimer: number | undefined;
    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as { type?: string };
        if (payload.type === 'ping') return;
      } catch {
        /* ignore */
      }
      // Burst of check events → one silent refresh
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(loadSilent, 800);
    };
    return () => {
      window.clearTimeout(debounceTimer);
      source.close();
    };
  }, [orgId, date, branchId, loadSilent]);

  // SSE primary; slow poll only as fallback when stream is quiet
  useEffect(() => {
    if (!orgId) return;
    const poll = window.setInterval(loadSilent, 60000);
    return () => window.clearInterval(poll);
  }, [orgId, loadSilent]);

  async function handleCheck(row: AttendanceRow, checkType: 'CHECK_IN' | 'CHECK_OUT') {
    if (!orgId || !row.scheduleId) return;
    const label = checkType === 'CHECK_IN' ? 'Keldi' : 'Ketdi';
    if (!await confirmDialog(`${row.firstName} ${row.lastName} — ${label} deb belgilansinmi?`)) return;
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Xatolik');
    } finally {
      setActing(null);
    }
  }

  const stats: DashboardStats = data?.stats ?? { total: 0, atWork: 0, late: 0, left: 0, absent: 0, noSchedule: 0 };

  const filteredRows = useMemo(() => {
    let list = data?.rows ?? [];
    if (cardFilter === 'atWork') {
      list = list.filter((r) => r.status === 'AT_WORK' || r.status === 'LATE');
    } else if (cardFilter === 'late') {
      list = list.filter((r) => r.status === 'LATE');
    } else if (cardFilter === 'left') {
      list = list.filter((r) => r.status === 'LEFT');
    } else if (cardFilter === 'absent') {
      list = list.filter((r) => r.status === 'ABSENT');
    } else if (cardFilter === 'noSchedule') {
      list = list.filter((r) => r.status === 'NO_SCHEDULE');
    }
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((r) => {
        const name = `${r.firstName} ${r.lastName}`.toLowerCase();
        const role = (ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role).toLowerCase();
        const pos = (r.position ?? '').toLowerCase();
        return name.includes(q) || role.includes(q) || pos.includes(q) || r.branchName.toLowerCase().includes(q);
      });
    }
    return list;
  }, [data?.rows, cardFilter, search]);

  const cardValue = (id: CardFilter) => {
    switch (id) {
      case 'all':
        return stats.total;
      case 'atWork':
        return stats.atWork;
      case 'late':
        return stats.late;
      case 'left':
        return stats.left;
      case 'absent':
        return stats.absent;
      case 'noSchedule':
        return stats.noSchedule ?? (data?.rows ?? []).filter((r) => r.status === 'NO_SCHEDULE').length;
    }
  };

  const tableColSpan = showBranchColumn ? 9 : 8;

  if (!orgId) {
    return (
      <PageShell>
        <PageHeader title="Keldi / Ketdi" description="Tashkilot tanlanmagan" />
      </PageShell>
    );
  }

  const today = localToday();
  const headerStats: HeaderStat[] = FILTER_CARDS.map((c) => ({
    label: c.label,
    value: loading && !data ? '—' : cardValue(c.id),
    tone: c.tone,
    hint: c.id === 'atWork' && stats.total > 0 ? `${Math.round((stats.atWork / stats.total) * 100)}% xodim` : undefined,
    active: cardFilter === c.id,
    onClick: () => setCardFilter(c.id === cardFilter && c.id !== 'all' ? 'all' : c.id),
  }));
  const hasFilters = cardFilter !== 'all' || !!search.trim() || date !== today;
  const activeCardLabel = FILTER_CARDS.find((c) => c.id === cardFilter)?.label;

  return (
    <PageShell className="page-shell--staff-attendance">
      <PageHeader
        eyebrow="Xodimlar"
        title="Keldi / Ketdi"
        description={`${branchLabel} · ${formatDisplayDate(date)}${date === today ? ' (bugun)' : ''} · real vaqtda yangilanadi`}
        stats={headerStats}
      />

      {error ? <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div> : null}
      {ok ? <div className="alert alert-success" style={{ marginBottom: 16 }}>{ok}</div> : null}

      <PageBody>
        <DataTable
          fill={false}
          toolbar={
            <Toolbar
              end={hasFilters ? (
                <button
                  type="button"
                  className="tb__clear"
                  onClick={() => { setCardFilter('all'); setSearch(''); setDate(today); }}
                >
                  Filtrlarni tozalash
                </button>
              ) : undefined}
            >
              <SearchInput value={search} onChange={setSearch} placeholder="Ism, lavozim yoki filial…" />
              <div className="date-pill">
                <span className="date-pill__label">Sana</span>
                <button type="button" className="date-pill__step" aria-label="Oldingi kun" onClick={() => setDate((d) => shiftIsoDate(d, -1))}>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m15 6-6 6 6 6" /></svg>
                </button>
                <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Sana" />
                <button type="button" className="date-pill__step" aria-label="Keyingi kun" onClick={() => setDate((d) => shiftIsoDate(d, 1))}>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
                </button>
                {date !== today ? (
                  <button type="button" className="date-pill__today" onClick={() => setDate(today)}>Bugun</button>
                ) : null}
              </div>
              {cardFilter !== 'all' && activeCardLabel ? (
                <span className="chip chip--primary">{activeCardLabel}</span>
              ) : null}
            </Toolbar>
          }
          footer={`${filteredRows.length} ta xodim${loading ? ' · yuklanmoqda...' : ''}`}
        >
          <thead>
            <tr>
              <th className="col-no">№</th>
              <th>Xodim</th>
              <th>Lavozim</th>
              <th>Ish haqqi</th>
              {showBranchColumn ? <th>Filial</th> : null}
              <th>Smena</th>
              <th>Holat</th>
              <th className="th-check-in-out">
                <span className="check-in-out-cell-pair check-in-out-header-pair">
                  <span className="check-in-out-part check-in-out-part-in">Keldi</span>
                  <span className="check-in-out-sep" aria-hidden>
                    {' / '}
                  </span>
                  <span className="check-in-out-part check-in-out-part-out">Ketdi</span>
                </span>
              </th>
              <th className="col-actions attendance-actions-col">Amallar</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={tableColSpan} className="empty empty--loading">
                  Yuklanmoqda...
                </td>
              </tr>
            ) : filteredRows.length === 0 ? (
              <tr>
                <td colSpan={tableColSpan} className="empty empty--state">
                  {(data?.rows?.length ?? 0) === 0
                    ? 'Bu sana uchun xodimlar ma’lumoti yo‘q'
                    : 'Filtrga mos xodim topilmadi'}
                </td>
              </tr>
            ) : (
              filteredRows.map((row, i) => {
                const checkInBusy = acting === `${row.id}:CHECK_IN`;
                const checkOutBusy = acting === `${row.id}:CHECK_OUT`;
                const period = row.salaryPeriod ?? 'MONTH';
                return (
                  <tr
                    key={row.id}
                    className="attendance-row-clickable"
                    onClick={() => setHistoryStaff(row)}
                  >
                    <td className="col-no">{i + 1}</td>
                    <td>
                      <PersonCell
                        name={formatPersonDisplay(row)}
                        photoBase64={row.profilePhotoBase64}
                      />
                    </td>
                    <td>
                      {normalizePosition(row.position || (ROLE_LABELS[row.role as keyof typeof ROLE_LABELS] ?? row.role))}
                    </td>
                    <td>
                      <div className="payroll-stavka">
                        <span className="payroll-stavka__amount">
                          {(row.baseSalary ?? 0) > 0
                            ? `${money(row.baseSalary ?? 0)} / ${PERIOD_LABEL[period]}`
                            : '—'}
                        </span>
                        {row.hasCustomRate ? (
                          <span className="payroll-stavka__badge">ALOHIDA</span>
                        ) : null}
                      </div>
                    </td>
                    {showBranchColumn ? <td>{row.branchName}</td> : null}
                    <td className="attendance-shift-cell">
                      {row.shiftStart && row.shiftEnd
                        ? `${row.shiftStart} – ${row.shiftEnd}`
                        : '—'}
                    </td>
                    <td>
                      <span className={statusTextClass(row.status)}>
                        {attendanceStatusLabel(row.status)}
                      </span>
                    </td>
                    <td className="td-check-in-out">
                      <AttendanceKeldiKetdi row={row} />
                    </td>
                    <td className="col-actions attendance-actions-col" onClick={(e) => e.stopPropagation()}>
                      <div className="attendance-row-actions">
                        <button
                          type="button"
                          className="attendance-action-text"
                          disabled={!row.canCheckIn || checkInBusy}
                          onClick={() => handleCheck(row, 'CHECK_IN')}
                        >
                          {checkInBusy ? '...' : 'Keldi'}
                        </button>
                        <button
                          type="button"
                          className="attendance-action-text"
                          disabled={!row.canCheckOut || checkOutBusy}
                          onClick={() => handleCheck(row, 'CHECK_OUT')}
                        >
                          {checkOutBusy ? '...' : 'Ketdi'}
                        </button>
                        <RowActions
                          showEdit={false}
                          showDelete={false}
                          showMonitor={canViewFleetHistory}
                          onMonitor={() => setFleetHistoryStaff(row)}
                          monitorTitle="Avtobuslar"
                        />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </DataTable>
      </PageBody>

      {historyStaff && orgId ? (
        <StaffAttendanceHistoryModal
          orgId={orgId}
          staffId={historyStaff.id}
          staffName={`${historyStaff.firstName} ${historyStaff.lastName}`}
          showLocationInLabels={showBranchColumn}
          onClose={() => setHistoryStaff(null)}
        />
      ) : null}
      {fleetHistoryStaff ? (
        <StaffMonitorModal
          staff={{
            id: fleetHistoryStaff.id,
            firstName: fleetHistoryStaff.firstName,
            lastName: fleetHistoryStaff.lastName,
            role: fleetHistoryStaff.role,
          }}
          onClose={() => setFleetHistoryStaff(null)}
        />
      ) : null}
    </PageShell>
  );
}
