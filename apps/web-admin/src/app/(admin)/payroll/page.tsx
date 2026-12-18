'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { PageHeader, SearchInput, Toolbar, type HeaderStat, type HeaderTab } from '@/components/ui/PageHeader';
import { StaffPayrollDetailModal } from '@/components/StaffPayrollDetailModal';
import { ROLE_LABELS } from '@/lib/permissions';
import { formatLabel, normalizePosition, formatPersonDisplay } from '@/lib/format-text';
import { formatSom } from '@/components/charts/Charts';
import { downloadXlsx, formatMonthUz, localMonthValue, monthRange } from '@/lib/csv';
import { ReportMonthPicker, defaultMonthRange } from '@/components/ReportMonthPicker';
import { ToolbarDownloadButton } from '@/components/ui/ToolbarIcons';
import '../payments/payments2.css';

type SalaryPeriod = 'HOUR' | 'DAY' | 'WEEK' | 'MONTH';
type ReportSegment = 'all' | 'with_pay' | 'finished';
type PeriodFilter = '' | SalaryPeriod;

interface PayrollRow {
  staffId: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: string;
  position?: string | null;
  profilePhotoBase64?: string | null;
  branchName?: string | null;
  baseSalary: number;
  salaryPeriod: SalaryPeriod;
  hasCustomRate?: boolean;
  attendedDays: number;
  expectedDays: number;
  absentDays: number;
  workedHours: number;
  workedMinutes?: number;
  remainingWorkedMinutes?: number;
  payableDays?: number;
  remainingDays?: number;
  paidDays?: number;
  lateMinutes: number;
  earnedBase: number;
  bonuses: number;
  fines: number;
  advances?: number;
  latePenalty: number;
  overtimeBonus: number;
  netPay: number;
  paidAmount: number;
  remainingAmount: number;
  payoutStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
  scheduleMissing?: boolean;
}

interface PayrollSummary {
  period: { year: number; month: number; from?: string; to?: string };
  totals: {
    staffCount: number;
    netPay: number;
    earnedBase: number;
    bonuses: number;
    fines: number;
    advances?: number;
    latePenalty: number;
    paidAmount: number;
    remainingAmount: number;
  };
  dailyTotals?: Record<string, number>;
  rows: PayrollRow[];
}

const PERIOD_LABEL: Record<SalaryPeriod, string> = {
  HOUR: 'soat',
  DAY: 'kun',
  WEEK: 'hafta',
  MONTH: 'oy',
};

const PERIOD_TABS: Array<{ value: PeriodFilter; label: string }> = [
  { value: '', label: 'Barchasi' },
  { value: 'HOUR', label: 'Soatlik' },
  { value: 'DAY', label: 'Kunlik' },
  { value: 'WEEK', label: 'Haftalik' },
  { value: 'MONTH', label: 'Oylik' },
];

function money(v: number) {
  return `${Math.round(v).toLocaleString('ru-RU')} so‘m`;
}

function fmtHours(minutes: number) {
  const m = Math.max(0, Math.round(minutes || 0));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${h}:${String(mm).padStart(2, '0')} soat`;
}

function rowMatchesSegment(r: PayrollRow, segment: ReportSegment) {
  switch (segment) {
    case 'with_pay':
      return (r.remainingAmount ?? 0) > 0;
    case 'finished':
      return (r.paidAmount ?? 0) > 0;
    default:
      return true;
  }
}

function displayPay(r: PayrollRow, segment: ReportSegment) {
  // "Hisoblangan maosh" — doim netto hisob; To‘langanlar filtrida berilgan summa
  if (segment === 'finished') return r.paidAmount ?? 0;
  return r.netPay ?? 0;
}

function displayMinutes(r: PayrollRow, _segment: ReportSegment) {
  return r.workedMinutes ?? Math.round((r.workedHours || 0) * 60);
}

function displayDays(r: PayrollRow, segment: ReportSegment) {
  if (segment === 'finished') {
    return r.paidDays ?? (r.paidAmount > 0 ? r.payableDays ?? r.attendedDays : 0);
  }
  return r.payableDays ?? r.attendedDays ?? 0;
}

export default function PayrollPage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const { activeBranchId, showBranchColumn } = useBranchContext();
  const [month, setMonth] = useState(localMonthValue);
  const [rangeFrom, setRangeFrom] = useState(() => monthRange(localMonthValue()).from);
  const [rangeTo, setRangeTo] = useState(() => monthRange(localMonthValue()).to);
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState<ReportSegment>('all');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('');
  const [data, setData] = useState<PayrollSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailTarget, setDetailTarget] = useState<PayrollRow | null>(null);

  const { year, monthNum } = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    return { year: y, monthNum: m };
  }, [month]);

  const load = useCallback(() => {
    if (!orgId) return;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({
      year: String(year),
      month: String(monthNum),
      from: rangeFrom,
      to: rangeTo,
    });
    if (activeBranchId) params.set('branchId', activeBranchId);
    api<PayrollSummary>(`/organizations/${orgId}/payroll?${params}`)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Yuklashda xatolik'))
      .finally(() => setLoading(false));
  }, [orgId, year, monthNum, activeBranchId, rangeFrom, rangeTo]);

  useEffect(() => {
    load();
  }, [load]);

  const searchedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !data) return data?.rows ?? [];
    return data.rows.filter((r) => {
      const name = `${r.firstName} ${r.lastName}`.toLowerCase();
      const role = (ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role).toLowerCase();
      return (
        name.includes(q) ||
        (r.phone ?? '').includes(q) ||
        role.includes(q) ||
        (r.position ?? '').toLowerCase().includes(q) ||
        (r.branchName ?? '').toLowerCase().includes(q)
      );
    });
  }, [data, search]);

  // Davr turi bo‘yicha sonlar (tablar uchun) — qidiruvdan keyin
  const periodCounts = useMemo(() => {
    const counts: Record<string, number> = { '': searchedRows.length };
    for (const r of searchedRows) counts[r.salaryPeriod] = (counts[r.salaryPeriod] ?? 0) + 1;
    return counts;
  }, [searchedRows]);

  const periodRows = useMemo(
    () => (periodFilter ? searchedRows.filter((r) => r.salaryPeriod === periodFilter) : searchedRows),
    [searchedRows, periodFilter],
  );

  const breakdown = useMemo(() => {
    const withPay = periodRows.filter((r) => (r.remainingAmount ?? 0) > 0);
    const finished = periodRows.filter((r) => (r.paidAmount ?? 0) > 0);
    return {
      staff: periodRows.length,
      netPay: periodRows.reduce((s, r) => s + (r.netPay ?? 0), 0),
      remaining: withPay.reduce((s, r) => s + (r.remainingAmount ?? 0), 0),
      withPayN: withPay.length,
      paid: finished.reduce((s, r) => s + (r.paidAmount ?? 0), 0),
      finishedN: finished.length,
      noRate: periodRows.filter((r) => !(r.baseSalary > 0)).length,
    };
  }, [periodRows]);

  const rows = useMemo(
    () => periodRows.filter((r) => rowMatchesSegment(r, segment)),
    [periodRows, segment],
  );

  function toggleSegment(next: ReportSegment) {
    setSegment((prev) => (next === 'all' ? 'all' : prev === next ? 'all' : next));
  }

  const filtersOn = Boolean(search.trim() || segment !== 'all' || periodFilter);
  const clearFilters = () => {
    setSearch('');
    setSegment('all');
    setPeriodFilter('');
  };

  function exportCsv() {
    if (!data) return;
    downloadXlsx(
      `ish-haqqi-${month}.csv`,
      [
        'Ism',
        'Lavozim',
        'Rol',
        'Filial',
        'Stavka',
        'Davr',
        'Alohida',
        'Ishlagan soat',
        'Hisoblangan',
        'Bonus',
        'Jarima',
        'Avans',
        'To‘langan',
        'Qoldiq',
        'To‘lovli kunlar',
        'Status',
      ],
      rows.map((r) => [
        formatPersonDisplay(r),
        r.position ?? '',
        ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role,
        r.branchName ?? '',
        Math.round(r.baseSalary),
        PERIOD_LABEL[r.salaryPeriod] ?? r.salaryPeriod,
        r.hasCustomRate ? 'ha' : '',
        fmtHours(displayMinutes(r, segment)),
        Math.round(r.netPay),
        Math.round(r.bonuses),
        Math.round(r.fines + r.latePenalty),
        Math.round(r.advances ?? 0),
        Math.round(r.paidAmount ?? 0),
        Math.round(r.remainingAmount ?? 0),
        displayDays(r, segment),
        r.payoutStatus,
      ]),
    );
  }

  if (!orgId) {
    return (
      <PageShell>
        <PageHeader title="Ish haqqi" description="Tashkilot tanlanmagan" />
      </PageShell>
    );
  }

  const isPartialRange = Boolean(rangeFrom && rangeTo && (rangeFrom !== monthRange(month).from || rangeTo !== monthRange(month).to));
  const periodText = isPartialRange
    ? `${formatMonthUz(month)} · ${rangeFrom.slice(8)}.${rangeFrom.slice(5, 7)}–${rangeTo.slice(8)}.${rangeTo.slice(5, 7)}`
    : formatMonthUz(month);

  const headerStats: HeaderStat[] = [
    {
      label: 'Jami hisoblangan',
      value: formatSom(breakdown.netPay),
      hint: `${breakdown.staff} xodim · ${periodText}`,
      tone: 'primary',
      active: segment === 'all',
      onClick: () => setSegment('all'),
    },
    {
      label: 'To‘langan',
      value: formatSom(breakdown.paid),
      hint: `${breakdown.finishedN} xodimga berilgan`,
      tone: 'success',
      active: segment === 'finished',
      onClick: () => toggleSegment('finished'),
    },
    {
      label: 'Qoldiq',
      value: formatSom(breakdown.remaining),
      hint: `${breakdown.withPayN} xodimga berilishi kerak`,
      tone: 'warning',
      active: segment === 'with_pay',
      onClick: () => toggleSegment('with_pay'),
    },
    {
      label: 'Xodimlar',
      value: `${data?.totals.staffCount ?? breakdown.staff} ta`,
      hint: breakdown.noRate > 0 ? `${breakdown.noRate} tasida stavka yo‘q` : 'hammasida stavka bor',
      tone: breakdown.noRate > 0 ? 'danger' : 'neutral',
    },
  ];

  const periodTabs: HeaderTab<PeriodFilter>[] = PERIOD_TABS
    .map((t) => ({ value: t.value, label: t.label, count: data ? periodCounts[t.value] ?? 0 : null }))
    .filter((t) => t.value === '' || t.value === periodFilter || (t.count ?? 0) > 0);

  const segmentLabel = segment === 'with_pay' ? 'qoldig‘i bor' : segment === 'finished' ? 'to‘langan' : '';

  return (
    <PageShell className="page-shell--payroll">
      <PageHeader
        title="Ish haqqi"
        description={`${periodText} · xodimlar maoshi hisob-kitobi`}
        actions={(
          <ToolbarDownloadButton
            label="Excelga yuklab olish"
            onClick={exportCsv}
            disabled={!rows.length || loading}
          />
        )}
        stats={headerStats}
        tabs={periodTabs}
        tab={periodFilter}
        onTab={setPeriodFilter}
      />

      <PageBody>
        {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
        <DataTable
          toolbar={(
            <Toolbar end={filtersOn ? <button type="button" className="tb__clear" onClick={clearFilters}>Filtrlarni tozalash</button> : undefined}>
              <SearchInput value={search} onChange={setSearch} placeholder="Ism, telefon, lavozim, filial…" />
              <ReportMonthPicker
                value={month}
                rangeFrom={rangeFrom}
                rangeTo={rangeTo}
                dayAmounts={
                  data?.dailyTotals &&
                  Object.keys(data.dailyTotals).some((k) => k.startsWith(month))
                    ? data.dailyTotals
                    : undefined
                }
                onRangeCommit={({ month: nextMonth, from, to }) => {
                  setMonth(nextMonth);
                  setRangeFrom(from);
                  setRangeTo(to);
                }}
                onRangeClear={() => {
                  const full = defaultMonthRange(month);
                  setRangeFrom(full.from);
                  setRangeTo(full.to);
                }}
              />
              <button
                type="button"
                className={`fin-toggle${segment === 'with_pay' ? ' is-active' : ''}`}
                aria-pressed={segment === 'with_pay'}
                onClick={() => toggleSegment('with_pay')}
              >
                Qoldig‘i bor
              </button>
              <button
                type="button"
                className={`fin-toggle${segment === 'finished' ? ' is-active' : ''}`}
                aria-pressed={segment === 'finished'}
                onClick={() => toggleSegment('finished')}
              >
                To‘langanlar
              </button>
            </Toolbar>
          )}
          footer={(
            <div className="pager">
              <span className="pager__info">
                {periodText} · {rows.length} ta xodim{segmentLabel ? ` (${segmentLabel})` : ''}
                {loading ? ' · yuklanmoqda…' : ' · qatorni bosib batafsil ko‘ring'}
              </span>
            </div>
          )}
        >
          <thead>
            <tr>
              <th className="col-no">№</th>
              <th>Xodim</th>
              <th>Lavozim</th>
              <th>Stavka</th>
              <th>Ishlagan soat</th>
              <th>{segment === 'finished' ? 'Berilgan summa' : 'Hisoblangan maosh'}</th>
              <th>To‘lovli kunlar</th>
              {showBranchColumn && <th>Filial</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr
                key={r.staffId}
                className="payroll-row--clickable"
                onClick={() => setDetailTarget(r)}
              >
                <td className="col-no">{i + 1}</td>
                <td>
                  <PersonCell
                    name={formatPersonDisplay(r)}
                    sub={r.phone || undefined}
                    photoBase64={r.profilePhotoBase64}
                  />
                </td>
                <td>{normalizePosition(r.position || ROLE_LABELS[r.role as keyof typeof ROLE_LABELS]) || '—'}</td>
                <td>
                  <div className="payroll-stavka">
                    {(r.baseSalary ?? 0) > 0 ? (
                      <span className="payroll-stavka__amount">
                        {money(r.baseSalary)} / {PERIOD_LABEL[r.salaryPeriod]}
                      </span>
                    ) : (
                      <span
                        className="badge badge-amber"
                        title="Stavka kiritilmagan — ish haqi hisoblanmaydi. Xodimlar → Lavozim va ish haqqi bo‘limida kiriting."
                      >
                        Stavka yo‘q
                      </span>
                    )}
                    {r.hasCustomRate ? <span className="payroll-stavka__badge">ALOHIDA</span> : null}
                  </div>
                </td>
                <td>
                  <span className="payroll-hours">{fmtHours(displayMinutes(r, segment))}</span>
                </td>
                <td>
                  <strong className="payroll-pay-strong">{money(displayPay(r, segment))}</strong>
                  {(r.bonuses ?? 0) > 0 || (r.fines ?? 0) + (r.latePenalty ?? 0) > 0 ? (
                    <div className="cell-muted">
                      asosiy {money(r.earnedBase)}
                      {(r.bonuses ?? 0) > 0 ? ` · +${money(r.bonuses)} bonus` : ''}
                      {(r.fines ?? 0) + (r.latePenalty ?? 0) > 0 ? ` · −${money((r.fines ?? 0) + (r.latePenalty ?? 0))} jarima` : ''}
                    </div>
                  ) : null}
                  {segment !== 'finished' && (r.remainingAmount ?? 0) !== (r.netPay ?? 0) ? (
                    <div className="cell-muted">
                      qoldiq {money(r.remainingAmount ?? 0)}
                      {(r.paidAmount ?? 0) > 0 ? ` · berilgan ${money(r.paidAmount)}` : ''}
                    </div>
                  ) : null}
                </td>
                <td className="cell-nowrap">{displayDays(r, segment)}</td>
                {showBranchColumn && <td>{r.branchName || '—'}</td>}
              </tr>
            ))}
            {loading && !rows.length && (
              <tr>
                <td colSpan={showBranchColumn ? 8 : 7} className="empty empty--loading">Yuklanmoqda…</td>
              </tr>
            )}
            {!loading && !rows.length && (
              <tr>
                <td colSpan={showBranchColumn ? 8 : 7} className="empty empty--state">
                  <div className="fin-empty">
                    <strong>{filtersOn ? 'Bu filtr bo‘yicha xodim topilmadi' : 'Bu davr uchun xodimlar topilmadi'}</strong>
                    {filtersOn && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>Filtrlarni tozalash</button>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </PageBody>

      {detailTarget && (
        <StaffPayrollDetailModal
          orgId={orgId}
          staffId={detailTarget.staffId}
          staffName={formatPersonDisplay(detailTarget)}
          year={year}
          month={monthNum}
          onClose={() => setDetailTarget(null)}
          onChanged={load}
        />
      )}

    </PageShell>
  );
}
