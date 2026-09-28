'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { PageHeader } from '@/components/ui/PageHeader';
import { Modal } from '@/components/ui/Modal';
import { StaffPayrollDetailModal } from '@/components/StaffPayrollDetailModal';
import { ROLE_LABELS } from '@/lib/permissions';
import { formatLabel } from '@/lib/format-text';
import { downloadCsv, formatMonthUz, localMonthValue, monthRange } from '@/lib/csv';
import { ReportMonthPicker, defaultMonthRange } from '@/components/ReportMonthPicker';
import { PayrollMassPayModal } from '@/components/PayrollMassPayModal';
import { IconWallet, ToolbarDownloadButton } from '@/components/ui/ToolbarIcons';

type SalaryPeriod = 'HOUR' | 'DAY' | 'WEEK' | 'MONTH';
type PayoutMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'OTHER';
type ReportSegment = 'all' | 'with_pay' | 'HOUR' | 'DAY' | 'WEEK' | 'MONTH' | 'finished';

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

const PAYOUT_METHODS: Array<{ value: PayoutMethod; label: string }> = [
  { value: 'CASH', label: 'Naqd' },
  { value: 'CARD', label: 'Karta' },
  { value: 'TRANSFER', label: 'O‘tkazma' },
  { value: 'OTHER', label: 'Boshqa' },
];

const SEGMENTS: Array<{
  id: ReportSegment;
  label: string;
  total?: boolean;
}> = [
  { id: 'all', label: 'Jami', total: true },
  { id: 'with_pay', label: 'To‘lovi bor' },
  { id: 'HOUR', label: 'Soatlik' },
  { id: 'DAY', label: 'Kunlik' },
  { id: 'WEEK', label: 'Haftalik' },
  { id: 'MONTH', label: 'Oylik' },
  { id: 'finished', label: 'To‘langanlar' },
];

function money(v: number) {
  return `${Math.round(v).toLocaleString('uz-UZ')} so‘m`;
}

function fmtHours(minutes: number) {
  const m = Math.max(0, Math.round(minutes || 0));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${h}:${String(mm).padStart(2, '0')} soat`;
}

function rowMatchesSegment(r: PayrollRow, segment: ReportSegment) {
  switch (segment) {
    case 'all':
      return true;
    case 'with_pay':
      return (r.remainingAmount ?? 0) > 0;
    case 'HOUR':
    case 'DAY':
    case 'WEEK':
    case 'MONTH':
      return r.salaryPeriod === segment;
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
  const [data, setData] = useState<PayrollSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [detailTarget, setDetailTarget] = useState<PayrollRow | null>(null);
  const [payTarget, setPayTarget] = useState<PayrollRow | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PayoutMethod>('CASH');
  const [paying, setPaying] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkPaying, setBulkPaying] = useState(false);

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

  useEffect(() => {
    if (!ok) return;
    const t = window.setTimeout(() => setOk(''), 3500);
    return () => window.clearTimeout(t);
  }, [ok]);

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

  const breakdown = useMemo(() => {
    const rows = searchedRows;
    const agg = (
      pred: (r: PayrollRow) => boolean,
      amountFn: (r: PayrollRow) => number = (r) => r.remainingAmount ?? 0,
    ) => {
      const filtered = rows.filter(pred);
      return {
        n: filtered.length,
        sum: filtered.reduce((s, r) => s + amountFn(r), 0),
      };
    };
    return {
      all: { n: rows.length, sum: rows.reduce((s, r) => s + (r.remainingAmount ?? 0), 0) },
      with_pay: agg((r) => (r.remainingAmount ?? 0) > 0),
      HOUR: agg((r) => r.salaryPeriod === 'HOUR'),
      DAY: agg((r) => r.salaryPeriod === 'DAY'),
      WEEK: agg((r) => r.salaryPeriod === 'WEEK'),
      MONTH: agg((r) => r.salaryPeriod === 'MONTH'),
      finished: agg((r) => (r.paidAmount ?? 0) > 0, (r) => r.paidAmount ?? 0),
    } as Record<ReportSegment, { n: number; sum: number }>;
  }, [searchedRows]);

  const rows = useMemo(
    () => searchedRows.filter((r) => rowMatchesSegment(r, segment)),
    [searchedRows, segment],
  );

  function toggleSegment(next: ReportSegment) {
    setSegment((prev) => (next === 'all' ? 'all' : prev === next ? 'all' : next));
  }

  function openPay(row: PayrollRow) {
    const remaining = row.remainingAmount ?? 0;
    if (remaining <= 0) return;
    setPayTarget(row);
    setPayAmount(String(remaining));
    setPayMethod('CASH');
    setError('');
  }

  function closePay() {
    setPayTarget(null);
    setPayAmount('');
    setPaying(false);
  }

  async function submitPay(e: React.FormEvent) {
    e.preventDefault();
    if (!orgId || !payTarget) return;
    const remaining = payTarget.remainingAmount ?? 0;
    const amount = Math.round(Number(payAmount) || remaining);
    if (amount <= 0) {
      setError('Summa 0 dan katta bo‘lishi kerak');
      return;
    }
    if (amount > remaining + 1) {
      setError(`Maksimum: ${money(remaining)}`);
      return;
    }
    setPaying(true);
    setError('');
    try {
      await api(`/organizations/${orgId}/staff/${payTarget.staffId}/payroll/payouts`, {
        method: 'POST',
        body: JSON.stringify({
          amount,
          method: payMethod,
          periodYear: year,
          periodMonth: monthNum,
        }),
      });
      setOk(`${payTarget.firstName} ${payTarget.lastName} — ${money(amount)} berildi`);
      closePay();
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Berish amalga oshmadi');
    } finally {
      setPaying(false);
    }
  }

  function exportCsv() {
    if (!data) return;
    downloadCsv(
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
        `${r.firstName} ${r.lastName}`,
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

  async function submitBulkPay(payload: {
    staffIds: string[];
    method: PayoutMethod;
    note?: string;
  }) {
    if (!orgId) return;
    if (!payload.staffIds.length) {
      setError('Kamida bitta hodimni tanlang');
      return;
    }
    setBulkPaying(true);
    setError('');
    try {
      await api(`/organizations/${orgId}/payroll/payouts/bulk`, {
        method: 'POST',
        body: JSON.stringify({
          periodYear: year,
          periodMonth: monthNum,
          method: payload.method,
          note: payload.note,
          staffIds: payload.staffIds,
          ...(activeBranchId ? { branchId: activeBranchId } : {}),
        }),
      });
      setOk(`${payload.staffIds.length} ta hodimga to‘lov qayd etildi`);
      setBulkModalOpen(false);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ommaviy to‘lov xatosi');
    } finally {
      setBulkPaying(false);
    }
  }

  if (!orgId) {
    return (
      <PageShell>
        <PageHeader title="Ish haqqi" description="Tashkilot tanlanmagan" />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        title="Ish haqqi"
        description={
          rangeFrom && rangeTo && (rangeFrom !== monthRange(month).from || rangeTo !== monthRange(month).to)
            ? `${formatMonthUz(month)} · ${rangeFrom.slice(8)}.${rangeFrom.slice(5, 7)}–${rangeTo.slice(8)}.${rangeTo.slice(5, 7)} · Ish haqqi hisoboti`
            : `${formatMonthUz(month)} · Ish haqqi hisoboti`
        }
        actions={
          <div className="payroll-report-actions">
            <label className="payroll-search-field">
              <span className="sr-only">Qidiruv</span>
              <input
                className="input"
                placeholder="Qidiruv..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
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
              className="btn btn-primary btn-sm payroll-bulk-pay-btn"
              onClick={() => setBulkModalOpen(true)}
              disabled={bulkPaying || !(breakdown.with_pay.n > 0)}
              title={
                breakdown.with_pay.n > 0
                  ? `${breakdown.with_pay.n} ta hodim · ${money(breakdown.with_pay.sum)}`
                  : 'Beriladigan qoldiq yo‘q'
              }
            >
              <IconWallet size={16} />
              <span>Qoldiqlarni berish</span>
              {breakdown.with_pay.n > 0 ? (
                <span className="payroll-bulk-pay-btn__badge">{breakdown.with_pay.n}</span>
              ) : null}
            </button>
            <ToolbarDownloadButton
              label="CSV yuklab olish"
              onClick={exportCsv}
              disabled={!rows.length || loading}
            />
          </div>
        }
      />

      {error && <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>}
      {ok && <div className="alert alert-success" style={{ marginBottom: 16 }}>{ok}</div>}

      <div className="payroll-segment-cards">
        {SEGMENTS.map((s) => {
          const b = breakdown[s.id];
          const active = segment === s.id;
          return (
            <button
              key={s.id}
              type="button"
              className={[
                'payroll-segment-card',
                s.total ? 'is-total' : '',
                active ? 'is-active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => toggleSegment(s.id)}
              aria-pressed={active}
            >
              <div className="payroll-segment-card__label">
                {s.label} ({b.n})
              </div>
              <div className="payroll-segment-card__value">{money(b.sum)}</div>
            </button>
          );
        })}
      </div>

      <PageBody>
        <DataTable
          footer={
            <span className="cell-muted">
              {formatMonthUz(month)} · {rows.length} ta hodim
              {loading ? ' · yuklanmoqda...' : ''}
            </span>
          }
        >
          <thead>
            <tr>
              <th>Hodim</th>
              <th>Lavozim</th>
              <th>Stavka</th>
              <th>Ishlagan soat</th>
              <th>Hisoblangan maosh</th>
              <th>To‘lovli kunlar</th>
              <th className="payroll-actions-col">Amallar</th>
              {showBranchColumn && <th>Filial</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const canPay = (r.remainingAmount ?? 0) > 0;
              return (
                <tr
                  key={r.staffId}
                  className="payroll-row--clickable"
                  onClick={() => setDetailTarget(r)}
                >
                  <td>
                    <PersonCell
                      name={`${r.firstName} ${r.lastName}`}
                      photoBase64={r.profilePhotoBase64}
                    />
                  </td>
                  <td>{formatLabel(r.position || ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] || '—')}</td>
                  <td>
                    <div className="payroll-stavka">
                      <span className="payroll-stavka__amount">
                        {money(r.baseSalary)} / {PERIOD_LABEL[r.salaryPeriod]}
                      </span>
                      {r.hasCustomRate ? <span className="payroll-stavka__badge">ALOHIDA</span> : null}
                    </div>
                  </td>
                  <td>
                    <span className="payroll-hours">{fmtHours(displayMinutes(r, segment))}</span>
                  </td>
                  <td>
                    <strong className="payroll-pay-strong">{money(displayPay(r, segment))}</strong>
                    {segment !== 'finished' && (r.remainingAmount ?? 0) !== (r.netPay ?? 0) ? (
                      <div className="cell-muted">
                        qoldiq {money(r.remainingAmount ?? 0)}
                        {(r.paidAmount ?? 0) > 0 ? ` · berilgan ${money(r.paidAmount)}` : ''}
                      </div>
                    ) : null}
                  </td>
                  <td>{displayDays(r, segment)}</td>
                  <td className="payroll-actions-col" onClick={(e) => e.stopPropagation()}>
                    {canPay ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => openPay(r)}
                      >
                        Berish
                      </button>
                    ) : (
                      <span className="cell-muted">—</span>
                    )}
                  </td>
                  {showBranchColumn && <td>{r.branchName || '—'}</td>}
                </tr>
              );
            })}
            {!loading && !rows.length && (
              <tr>
                <td colSpan={showBranchColumn ? 8 : 7} className="empty">
                  Hodimlar topilmadi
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
          staffName={`${detailTarget.firstName} ${detailTarget.lastName}`}
          year={year}
          month={monthNum}
          onClose={() => setDetailTarget(null)}
          onChanged={load}
        />
      )}

      {payTarget && (
        <Modal
          title="Ish haqini berish"
          subtitle={`${payTarget.firstName} ${payTarget.lastName} · ${formatMonthUz(month)}`}
          onClose={closePay}
          size="sm"
          closeDisabled={paying}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={closePay} disabled={paying}>
                Bekor
              </button>
              <button type="submit" form="payroll-pay-form" className="btn btn-primary" disabled={paying}>
                {paying ? '...' : 'Berish'}
              </button>
            </>
          }
        >
          <form id="payroll-pay-form" onSubmit={(e) => void submitPay(e)} className="settings-form-grid" style={{ maxWidth: '100%' }}>
            <div className="settings-form-grid__full" style={{ display: 'grid', gap: 8 }}>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Netto: <strong>{money(payTarget.netPay)}</strong>
                {' · '}
                Berilgan: <strong>{money(payTarget.paidAmount ?? 0)}</strong>
                {' · '}
                Qoldiq: <strong>{money(payTarget.remainingAmount ?? 0)}</strong>
              </div>
            </div>
            <div className="settings-form-grid__full">
              <label className="field-label" htmlFor="pay-amount">Summa (so‘m)</label>
              <input
                id="pay-amount"
                className="input"
                type="number"
                min={1}
                max={payTarget.remainingAmount}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </div>
            <div className="settings-form-grid__full">
              <label className="field-label" htmlFor="pay-method">Usul</label>
              <select
                id="pay-method"
                className="select"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PayoutMethod)}
              >
                {PAYOUT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
          </form>
        </Modal>
      )}

      <PayrollMassPayModal
        open={bulkModalOpen}
        rows={searchedRows}
        periodLabel={formatMonthUz(month)}
        busy={bulkPaying}
        onClose={() => {
          if (!bulkPaying) setBulkModalOpen(false);
        }}
        onSubmit={submitBulkPay}
      />
    </PageShell>
  );
}
