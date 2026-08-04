'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { PageHeader } from '@/components/ui/PageHeader';
import { Modal } from '@/components/ui/Modal';
import { StaffPayrollPanel } from '@/components/StaffPayrollPanel';
import { ROLE_LABELS } from '@/lib/permissions';
import { downloadCsv, formatMonthUz, localMonthValue } from '@/lib/csv';

type SalaryPeriod = 'HOUR' | 'DAY' | 'WEEK' | 'MONTH';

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
  attendedDays: number;
  expectedDays: number;
  absentDays: number;
  workedHours: number;
  lateMinutes: number;
  earnedBase: number;
  bonuses: number;
  fines: number;
  latePenalty: number;
  overtimeBonus: number;
  netPay: number;
  paidAmount: number;
  remainingAmount: number;
  payoutStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
}

interface PayrollSummary {
  period: { year: number; month: number };
  totals: {
    staffCount: number;
    netPay: number;
    earnedBase: number;
    bonuses: number;
    fines: number;
    latePenalty: number;
    paidAmount: number;
    remainingAmount: number;
  };
  rows: PayrollRow[];
}

const PERIOD_LABEL: Record<SalaryPeriod, string> = {
  HOUR: 'soat',
  DAY: 'kun',
  WEEK: 'hafta',
  MONTH: 'oy',
};

function money(v: number) {
  return `${Math.round(v).toLocaleString('uz-UZ')} so‘m`;
}

function payoutStatusLabel(status: PayrollRow['payoutStatus']) {
  switch (status) {
    case 'PAID':
      return 'Berilgan';
    case 'PARTIAL':
      return 'Qisman';
    default:
      return 'Berilmagan';
  }
}

export default function PayrollPage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const { activeBranchId, showBranchColumn } = useBranchContext();
  const [month, setMonth] = useState(localMonthValue);
  const [search, setSearch] = useState('');
  const [data, setData] = useState<PayrollSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<PayrollRow | null>(null);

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
    });
    if (activeBranchId) params.set('branchId', activeBranchId);
    api<PayrollSummary>(`/organizations/${orgId}/payroll?${params}`)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Yuklashda xatolik'))
      .finally(() => setLoading(false));
  }, [orgId, year, monthNum, activeBranchId]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => {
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
        'Kelgan',
        'Kutilgan',
        'Asosiy',
        'Bonus',
        'Jarima',
        'Netto',
        'Berilgan',
        'Qoldiq',
        'Status',
      ],
      rows.map((r) => [
        `${r.firstName} ${r.lastName}`,
        r.position ?? '',
        ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role,
        r.branchName ?? '',
        Math.round(r.baseSalary),
        PERIOD_LABEL[r.salaryPeriod] ?? r.salaryPeriod,
        r.attendedDays,
        r.expectedDays,
        Math.round(r.earnedBase),
        Math.round(r.bonuses),
        Math.round(r.fines),
        Math.round(r.latePenalty),
        Math.round(r.netPay),
        Math.round(r.paidAmount ?? 0),
        Math.round(r.remainingAmount ?? 0),
        payoutStatusLabel(r.payoutStatus ?? 'UNPAID'),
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

  return (
    <PageShell>
      <PageHeader
        title="Ish haqqi"
        description="Hodimlar oylik hisobi, bonus va jarimalar"
        actions={
          <button type="button" className="btn btn-secondary" onClick={exportCsv} disabled={!rows.length}>
            CSV
          </button>
        }
      />

      {error && <div className="alert alert-error" style={{ marginBottom: 16 }}>{error}</div>}

      {data && (
        <div className="payroll-summary-cards">
          <div className="payroll-summary-card">
            <div className="payroll-summary-card__label">Hodimlar</div>
            <div className="payroll-summary-card__value">{data.totals.staffCount}</div>
          </div>
          <div className="payroll-summary-card">
            <div className="payroll-summary-card__label">Jami netto</div>
            <div className="payroll-summary-card__value payroll-summary-card__value--net">
              {money(data.totals.netPay)}
            </div>
          </div>
          <div className="payroll-summary-card">
            <div className="payroll-summary-card__label">Berilgan</div>
            <div className="payroll-summary-card__value">
              {money(data.totals.paidAmount ?? 0)}
            </div>
          </div>
          <div className="payroll-summary-card">
            <div className="payroll-summary-card__label">Qoldiq</div>
            <div className="payroll-summary-card__value payroll-summary-card__value--fine">
              {money(data.totals.remainingAmount ?? 0)}
            </div>
          </div>
        </div>
      )}

      <PageBody>
        <DataTable
          toolbar={
            <div className="pay-toolbar__filters">
              <label>
                Oy
                <input
                  className="input"
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value || localMonthValue())}
                />
              </label>
              <label className="pay-toolbar__search">
                Qidiruv
                <input
                  className="input"
                  placeholder="Ism, telefon, lavozim..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading}>
                {loading ? '...' : 'Yangilash'}
              </button>
            </div>
          }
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
              {showBranchColumn && <th>Filial</th>}
              <th>Stavka</th>
              <th>Davomat</th>
              <th>Asosiy</th>
              <th>Bonus</th>
              <th>Jarima</th>
              <th>Netto</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.staffId}>
                <td>
                  <PersonCell
                    name={`${r.firstName} ${r.lastName}`}
                    sub={r.position || (ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role)}
                    photoBase64={r.profilePhotoBase64}
                  />
                </td>
                {showBranchColumn && <td>{r.branchName || '—'}</td>}
                <td>
                  <div className="cell-primary">{money(r.baseSalary)}</div>
                  <div className="cell-muted">/{PERIOD_LABEL[r.salaryPeriod]}</div>
                </td>
                <td>
                  <div className="cell-primary">
                    {r.attendedDays}/{r.expectedDays}
                  </div>
                  <div className="cell-muted">
                    {r.workedHours} soat
                    {r.lateMinutes > 0 ? ` · ${r.lateMinutes} daq kech` : ''}
                  </div>
                </td>
                <td>{money(r.earnedBase)}</td>
                <td className="payroll-cell--plus">{money(r.bonuses)}</td>
                <td className="payroll-cell--minus">{money(r.fines + r.latePenalty)}</td>
                <td>
                  <strong>{money(r.netPay)}</strong>
                  <div className="cell-muted">
                    berilgan {money(r.paidAmount ?? 0)}
                  </div>
                </td>
                <td>
                  <span className={`payroll-status-pill payroll-status-pill--${(r.payoutStatus ?? 'UNPAID').toLowerCase()}`}>
                    {payoutStatusLabel(r.payoutStatus ?? 'UNPAID')}
                  </span>
                  {(r.remainingAmount ?? 0) > 0 && (
                    <div className="cell-muted">qoldiq {money(r.remainingAmount)}</div>
                  )}
                </td>
                <td className="col-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(r)}>
                    {r.payoutStatus === 'PAID' ? 'Batafsil' : 'Berish'}
                  </button>
                </td>
              </tr>
            ))}
            {!loading && !rows.length && (
              <tr>
                <td colSpan={showBranchColumn ? 10 : 9} className="empty">
                  Hodimlar topilmadi
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </PageBody>

      {selected && (
        <Modal
          title={`Ish haqqi — ${selected.firstName} ${selected.lastName}`}
          onClose={() => {
            setSelected(null);
            load();
          }}
          maxWidth={920}
        >
          <StaffPayrollPanel orgId={orgId} staffId={selected.staffId} />
        </Modal>
      )}
    </PageShell>
  );
}
