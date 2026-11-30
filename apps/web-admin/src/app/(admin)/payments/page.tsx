'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { PageHeader, StatusBadge } from '@/components/ui/PageHeader';
import { PersonCell } from '@/components/ui/DataTable';
import { FormSection, Modal } from '@/components/ui/Modal';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { useBranchContext } from '@/lib/branch-context';
import { formatSom } from '@/components/charts/Charts';
import { downloadCsv, formatDate, formatDateTime, formatMonthUz, localMonthValue, localToday, monthRange } from '@/lib/csv';
import { ReportMonthPicker, defaultMonthRange } from '@/components/ReportMonthPicker';
import { statusLabel } from '@/lib/status-labels';
import { StaffPayPanel, type StaffPayRow, type StaffPayoutItem } from '@/components/StaffPayPanel';
import { formatPersonDisplay } from '@/lib/format-text';
import { ProviderBadge } from '@/lib/payment-providers';
import { formatMoney } from '@/lib/format';

function periodLabel(month: string, from: string, to: string) {
  const full = monthRange(month);
  if (from === full.from && to === full.to) return formatMonthUz(month);
  const fmt = (ymd: string) => `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}.${ymd.slice(0, 4)}`;
  if (from === to) return fmt(from);
  return `${fmt(from)} – ${fmt(to)}`;
}

interface Payment {
  id: string;
  amount: string | number;
  provider: string;
  status: string;
  paidAt: string | null;
  createdAt?: string;
  description?: string | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    phone?: string;
    group?: { name: string } | null;
  };
}

interface Debtor {
  id: string;
  firstName: string;
  lastName: string;
  phone?: string;
  debt: number;
  totalFee?: number;
  paidAmount?: number;
  group?: { name: string };
}

interface GroupStudent {
  id: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  totalFee: number;
  paidAmount: number;
  debt: number;
  payStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
}

interface PayGroup {
  id: string;
  name: string;
  category: string | null;
  isActive: boolean;
  studentCount: number;
  debtors: number;
  partial: number;
  paid: number;
  totalDebt: number;
  students: GroupStudent[];
}

interface Summary {
  completedAmount: number;
  completedCount: number;
  pendingCount: number;
  debtorsCount: number;
  totalDebt: number;
  byStatus: Array<{ status: string; count: number; amount: number }>;
  byProvider: Array<{ provider: string; count: number; amount: number }>;
}

interface StudentHit {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  totalFee?: string | number;
  paidAmount?: string | number;
  group?: { name: string } | null;
}

type TabId = 'payments' | 'debtors' | 'staff' | 'payouts';

const STAFF_PAY_ROLES = ['DIRECTOR', 'MODERATOR', 'ACCOUNTANT'];

const PROVIDERS = [
  { value: 'CASH', label: 'Naqd' },
  { value: 'CARD', label: 'Karta' },
  { value: 'PAYME', label: 'Payme' },
  { value: 'CLICK', label: 'Click' },
  { value: 'UZUM', label: 'Uzum' },
  { value: 'UZUM_NASIYA', label: 'Uzum Nasiya' },
] as const;

const PROVIDER_LABELS: Record<string, string> = Object.fromEntries(PROVIDERS.map((p) => [p.value, p.label]));

function somExact(n: number) {
  return `${Math.round(n).toLocaleString('ru-RU')} so‘m`;
}

function payStatusLabel(status: GroupStudent['payStatus']) {
  if (status === 'PAID') return 'To‘liq';
  if (status === 'PARTIAL') return 'Qisman';
  return 'Qarzi bor';
}

export default function PaymentsPage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const canStaffPay = STAFF_PAY_ROLES.includes(user?.role ?? '');
  const { activeBranchId } = useBranchContext();

  const [tab, setTab] = useState<TabId>('payments');
  const [month, setMonth] = useState(localMonthValue);
  const [rangeFrom, setRangeFrom] = useState(() => monthRange(localMonthValue()).from);
  const [rangeTo, setRangeTo] = useState(() => monthRange(localMonthValue()).to);
  const [status, setStatus] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const from = rangeFrom;
  const to = rangeTo;
  const period = useMemo(() => periodLabel(month, from, to), [month, from, to]);
  const isFullMonth = from === monthRange(month).from && to === monthRange(month).to;

  const [payments, setPayments] = useState<Payment[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [debtors, setDebtors] = useState<Debtor[]>([]);
  const [groups, setGroups] = useState<PayGroup[]>([]);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [payFor, setPayFor] = useState<Debtor | null>(null);
  const [amount, setAmount] = useState('');
  const [provider, setProvider] = useState('CASH');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [paymentUrl, setPaymentUrl] = useState('');
  const [modalError, setModalError] = useState('');

  const [staffRows, setStaffRows] = useState<StaffPayRow[]>([]);
  const [staffPayouts, setStaffPayouts] = useState<StaffPayoutItem[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffRemaining, setStaffRemaining] = useState(0);
  const [staffPaid, setStaffPaid] = useState(0);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [studentQ, setStudentQ] = useState('');
  const [studentHits, setStudentHits] = useState<StudentHit[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);

  const loadSummary = useCallback(() => {
    if (!orgId) return;
    const rangeParams = new URLSearchParams({ from, to });
    if (activeBranchId) rangeParams.set('branchId', activeBranchId);
    api<Summary>(`/organizations/${orgId}/payments/summary?${rangeParams.toString()}`)
      .then(setSummary)
      .catch((e) => {
        console.error(e);
        setError(e instanceof Error ? e.message : 'Maʼlumot yuklanmadi');
      });
  }, [orgId, from, to, activeBranchId]);

  const loadDebtorsAndGroups = useCallback(() => {
    if (!orgId) return;
    const debtorsParams = activeBranchId
      ? `?branchId=${encodeURIComponent(activeBranchId)}`
      : '';
    Promise.all([
      api<Debtor[]>(`/organizations/${orgId}/payments/debtors${debtorsParams}`),
      api<{ groups: PayGroup[] }>(`/organizations/${orgId}/payments/groups${debtorsParams}`),
    ])
      .then(([d, g]) => {
        setDebtors(d);
        setGroups(Array.isArray(g?.groups) ? g.groups : []);
      })
      .catch((e) => {
        console.error(e);
        setError(e instanceof Error ? e.message : 'Maʼlumot yuklanmadi');
      });
  }, [orgId, activeBranchId]);

  const loadStaff = useCallback(() => {
    if (!orgId || !canStaffPay) return;
    const [y, m] = month.split('-').map(Number);
    if (!y || !m) return;
    setStaffLoading(true);
    const params = new URLSearchParams({ year: String(y), month: String(m) });
    if (activeBranchId) params.set('branchId', activeBranchId);
    const q = params.toString();
    Promise.all([
      api<{ totals?: { paidAmount?: number; remainingAmount?: number }; rows: StaffPayRow[] }>(
        `/organizations/${orgId}/payroll?${q}`,
      ),
      api<{ items: StaffPayoutItem[]; totalAmount: number }>(
        `/organizations/${orgId}/payroll/payouts?${q}`,
      ).catch(() => ({ items: [] as StaffPayoutItem[], totalAmount: 0 })),
    ])
      .then(([report, payouts]) => {
        const rows = Array.isArray(report?.rows) ? report.rows : [];
        setStaffRows(rows);
        setStaffRemaining(report?.totals?.remainingAmount ?? rows.reduce((s, r) => s + (r.remainingAmount ?? 0), 0));
        setStaffPaid(report?.totals?.paidAmount ?? 0);
        setStaffPayouts(Array.isArray(payouts?.items) ? payouts.items : []);
      })
      .catch((e) => {
        console.error(e);
        setError(e instanceof Error ? e.message : 'Xodim to‘lovlari yuklanmadi');
      })
      .finally(() => setStaffLoading(false));
  }, [orgId, canStaffPay, month, activeBranchId]);

  const loadPayments = useCallback((silent = false) => {
    if (!orgId) return;
    if (!silent) {
      setLoading(true);
      setError('');
      setPayments([]);
      setTotal(0);
    }
    const params = new URLSearchParams({
      page: String(page),
      limit: '30',
      from,
      to,
    });
    if (status) params.set('status', status);
    if (providerFilter) params.set('provider', providerFilter);
    if (search.trim()) params.set('q', search.trim());
    if (activeBranchId) params.set('branchId', activeBranchId);

    api<{ data: Payment[]; total: number; totalPages: number }>(
      `/organizations/${orgId}/payments?${params.toString()}`,
    )
      .then((p) => {
        setPayments(Array.isArray(p?.data) ? p.data : []);
        setTotal(p?.total ?? 0);
        setTotalPages(p?.totalPages || 1);
      })
      .catch((e) => {
        console.error(e);
        if (silent) return; // fon yangilanishida mavjud ro‘yxatni buzmaymiz
        setError(e instanceof Error ? e.message : 'Toʻlovlar yuklanmadi');
        setPayments([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [orgId, page, from, to, status, providerFilter, search, activeBranchId]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  // Kutilayotgan to‘lovlar 1 daqiqadan keyin ro‘yxatdan chiqadi — ro‘yxat va hisobni o‘zi yangilab turadi
  useEffect(() => {
    if (tab !== 'payments') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      loadPayments(true);
      loadSummary();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [tab, loadPayments, loadSummary]);

  useEffect(() => {
    if (tab === 'debtors') loadDebtorsAndGroups();
  }, [loadDebtorsAndGroups, tab]);

  // Payroll og‘ir — faqat xodim tablarida yuklash
  useEffect(() => {
    if (tab === 'staff' || tab === 'payouts') loadStaff();
  }, [loadStaff, tab]);

  useEffect(() => {
    setPage(1);
  }, [month, rangeFrom, rangeTo, status, providerFilter, search, activeBranchId]);

  function applyRange({ month: nextMonth, from: nextFrom, to: nextTo }: { month: string; from: string; to: string }) {
    setMonth(nextMonth);
    setRangeFrom(nextFrom);
    setRangeTo(nextTo);
    setPage(1);
    setPayments([]);
    setTotal(0);
    setSummary(null);
    // Davr tanlanganda shu kun/davrdagi to‘lovlar ko‘rinsin
    setTab('payments');
  }

  function openPay(d: Debtor) {
    setPayFor(d);
    setAmount(String(d.debt || ''));
    setProvider('CASH');
    setDescription('');
    setModalError('');
    setPaymentUrl('');
    setPickerOpen(false);
  }

  async function searchStudents(q: string) {
    setStudentQ(q);
    if (!orgId || q.trim().length < 2) {
      setStudentHits([]);
      return;
    }
    setSearchingStudents(true);
    try {
      const params = new URLSearchParams({ q: q.trim(), limit: '12' });
      if (activeBranchId) params.set('branchId', activeBranchId);
      const res = await api<{ data: StudentHit[] } | StudentHit[]>(
        `/organizations/${orgId}/students?${params.toString()}`,
      );
      const list = Array.isArray(res) ? res : res.data ?? [];
      setStudentHits(list);
    } catch (e) {
      console.error(e);
      setStudentHits([]);
    } finally {
      setSearchingStudents(false);
    }
  }

  function pickStudent(s: StudentHit) {
    const debt = Math.max(0, Number(s.totalFee || 0) - Number(s.paidAmount || 0));
    openPay({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
      phone: s.phone,
      debt,
      totalFee: Number(s.totalFee || 0),
      paidAmount: Number(s.paidAmount || 0),
      group: s.group ?? undefined,
    });
  }

  async function submitPayment() {
    if (!orgId || !payFor) return;
    const value = Number(amount);
    if (!value || value <= 0) {
      setModalError('Summani kiriting');
      return;
    }
    setSaving(true);
    setModalError('');
    setPaymentUrl('');
    try {
      const res = await api<{ paymentUrl?: string }>(`/organizations/${orgId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          studentId: payFor.id,
          amount: value,
          provider,
          description: description.trim() || undefined,
        }),
      });
      if (res.paymentUrl) {
        setPaymentUrl(res.paymentUrl);
        loadPayments();
        loadSummary();
        if (tab === 'debtors') loadDebtorsAndGroups();
        return;
      }
      setPayFor(null);
      loadPayments();
      loadSummary();
      if (tab === 'debtors') loadDebtorsAndGroups();
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'Xatolik');
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    if (tab === 'debtors') {
      downloadCsv(
        `guruh-qarz_${localToday()}`,
        ['Guruh', "O'quvchi", 'Qarzi bor', 'Qisman', "To'liq", 'Umumiy qarz'],
        groups.map((g) => [g.name, g.studentCount, g.debtors, g.partial, g.paid, Math.round(g.totalDebt)]),
      );
      return;
    }
    if (tab === 'staff') {
      downloadCsv(
        `xodim-qoldiq_${month}`,
        ['Xodim', 'Lavozim', 'Hisoblangan', 'Berilgan', 'Qoldiq'],
        staffRows.map((r) => [
          formatPersonDisplay(r),
          r.position || r.role,
          Math.round(r.netPay ?? 0),
          Math.round(r.paidAmount ?? 0),
          Math.round(r.remainingAmount ?? 0),
        ]),
      );
      return;
    }
    if (tab === 'payouts') {
      downloadCsv(
        `berilgan-ish-haqi_${month}`,
        ['Sana', 'Xodim', 'Summa', 'Usul', 'Izoh'],
        staffPayouts.map((p) => [
          formatDateTime(p.paidAt),
          formatPersonDisplay(p),
          Math.round(p.amount),
          p.method,
          p.note ?? '',
        ]),
      );
      return;
    }
    downloadCsv(
      `oy-daromadi_${month}`,
      ['Sana', "O'quvchi", 'Telefon', 'Guruh', 'Summa', 'Usul', 'Holat', 'Izoh'],
      payments.map((p) => [
        formatDateTime(p.paidAt ?? p.createdAt),
        formatPersonDisplay(p.student),
        p.student.phone ?? '',
        p.student.group?.name ?? '',
        Number(p.amount),
        PROVIDER_LABELS[p.provider] ?? p.provider,
        statusLabel(p.status),
        p.description ?? '',
      ]),
    );
  }

  const totalDebt = useMemo(
    () => summary?.totalDebt ?? debtors.reduce((s, d) => s + d.debt, 0),
    [summary, debtors],
  );

  return (
    <div className="page-shell page-shell--flow pay-page">
      <PageHeader
        title="To‘lovlar"
        description={`${period} · o‘quvchi va xodim to‘lovlari`}
        actions={(
          <div className="pay-header-actions">
            <ReportMonthPicker
              value={month}
              rangeFrom={rangeFrom}
              rangeTo={rangeTo}
              ariaLabel="Davr (oy / kun)"
              onRangeCommit={applyRange}
              onRangeClear={() => {
                const full = defaultMonthRange(month);
                applyRange({ month, from: full.from, to: full.to });
              }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                const m = localMonthValue();
                const full = defaultMonthRange(m);
                applyRange({ month: m, from: full.from, to: full.to });
              }}
              disabled={month === localMonthValue() && isFullMonth}
              title="Joriy oyga o‘tish"
            >
              Joriy oy
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                loadSummary();
                loadPayments();
                if (tab === 'debtors') loadDebtorsAndGroups();
                if (tab === 'staff' || tab === 'payouts') loadStaff();
              }}
              title="Ma’lumotlarni yangilash"
            >
              Yangilash
            </button>
            <span className="pay-header-actions__sep" aria-hidden />
            <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv} disabled={loading}>
              CSV
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setPickerOpen(true);
                setStudentQ('');
                setStudentHits([]);
                setModalError('');
              }}
            >
              Yangi to‘lov
            </button>
          </div>
        )}
      >
        <div className="page-head__stats" role="tablist" aria-label="To‘lov bo‘limlari">
          <button
            type="button"
            role="tab"
            className={`page-head__stat${tab === 'payments' ? ' is-active' : ''}`}
            aria-selected={tab === 'payments'}
            onClick={() => setTab('payments')}
          >
            <strong>{formatSom(summary?.completedAmount ?? 0)}</strong>
            <span>{isFullMonth ? 'Oy daromadi' : 'Davr daromadi'} · {summary?.completedCount ?? 0} ta</span>
          </button>
          <button
            type="button"
            role="tab"
            className={`page-head__stat${tab === 'debtors' ? ' is-active' : ''}`}
            aria-selected={tab === 'debtors'}
            onClick={() => setTab('debtors')}
          >
            <strong>{formatSom(totalDebt)}</strong>
            <span>O‘quvchilar qarzi · {summary?.debtorsCount ?? debtors.length} qarzdor</span>
          </button>
          {canStaffPay ? (
            <button
              type="button"
              role="tab"
              className={`page-head__stat${tab === 'staff' ? ' is-active' : ''}`}
              aria-selected={tab === 'staff'}
              onClick={() => setTab('staff')}
            >
              <strong>{formatSom(staffRemaining)}</strong>
              <span>Berilmagan ish haqi</span>
            </button>
          ) : (
            <div className="page-head__stat">
              <strong>{summary?.pendingCount ?? 0}</strong>
              <span>Kutilayotgan</span>
            </div>
          )}
          {canStaffPay ? (
            <button
              type="button"
              role="tab"
              className={`page-head__stat${tab === 'payouts' ? ' is-active' : ''}`}
              aria-selected={tab === 'payouts'}
              onClick={() => setTab('payouts')}
            >
              <strong>{formatSom(staffPaid)}</strong>
              <span>Berilgan ish haqi · {staffPayouts.length} ta</span>
            </button>
          ) : (
            <div className="page-head__stat">
              <strong>{period}</strong>
              <span>{from === to ? 'Tanlangan kun' : `${formatDate(from)} — ${formatDate(to)}`}</span>
            </div>
          )}
        </div>
      </PageHeader>

      {tab === 'payments' && (
        <div className="attendance-top__filters students-filters exp-filters" style={{ marginBottom: 10 }}>
          <select className="select students-filter-select" value={status} aria-label="Holat" onChange={(e) => setStatus(e.target.value)}>
            <option value="">Barcha holat</option>
            <option value="COMPLETED">To‘langan</option>
            <option value="PENDING">Kutilmoqda</option>
            <option value="FAILED">Muvaffaqiyatsiz</option>
            <option value="REFUNDED">Qaytarilgan</option>
          </select>
          <select className="select students-filter-select" value={providerFilter} aria-label="Usul" onChange={(e) => setProviderFilter(e.target.value)}>
            <option value="">Barcha usul</option>
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
          <input
            className="input students-filter-select exp-search"
            type="search"
            placeholder="Ism yoki telefon"
            aria-label="Qidiruv"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}

      {error && !payFor && <div className="alert alert-error">{error}</div>}
      {loading && tab === 'payments' && !payments.length && <div className="empty empty--loading">Yuklanmoqda…</div>}

      {tab === 'debtors' && (
        <div className="card pay-panel">
          <div className="pay-panel__head">
            <div>
              <h2>O‘quvchilar qarzi</h2>
              <p>Qarzi bor, qisman va to‘liq to‘laganlar — guruh bo‘yicha</p>
            </div>
          </div>
          {groups.length === 0 ? (
            <div className="empty empty--state" style={{ padding: 24 }}>
              Guruhlar yo‘q
            </div>
          ) : (
            <div className="pay-table-wrap">
              <table className="pay-table">
                <thead>
                  <tr>
                    <th className="col-no">№</th>
                    <th>Guruh</th>
                    <th>O‘quvchi</th>
                    <th>Qarzi bor</th>
                    <th>Qisman</th>
                    <th>To‘liq</th>
                    <th>Umumiy qarz</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g, gi) => {
                    const open = openGroupId === g.id;
                    return (
                      <Fragment key={g.id}>
                        <tr
                          className={`pay-group-row${open ? ' is-open' : ''}`}
                          onClick={() => setOpenGroupId(open ? null : g.id)}
                        >
                          <td className="col-no">{gi + 1}</td>
                          <td>
                            <strong>{g.name}</strong>
                            {g.category ? <span className="cell-muted"> · {g.category}</span> : null}
                          </td>
                          <td>{g.studentCount}</td>
                          <td>{g.debtors > 0 ? <span className="pay-debt">{g.debtors}</span> : 0}</td>
                          <td>{g.partial}</td>
                          <td>{g.paid}</td>
                          <td>
                            {g.totalDebt > 0 ? <span className="pay-debt">{somExact(g.totalDebt)}</span> : <span className="cell-muted">0</span>}
                          </td>
                        </tr>
                        {open && g.students.length === 0 && (
                          <tr key={`${g.id}-empty`} className="pay-group-sub">
                            <td colSpan={7} className="cell-muted">Bu guruhda o‘quvchi yo‘q</td>
                          </tr>
                        )}
                        {open && g.students.map((s, si) => (
                          <tr key={s.id} className="pay-group-sub">
                            <td className="col-no">{si + 1}</td>
                            <td>
                              <PersonCell name={formatPersonDisplay(s)} />
                            </td>
                            <td className="cell-muted">{payStatusLabel(s.payStatus)}</td>
                            <td colSpan={2} className="cell-muted">
                              {somExact(s.paidAmount)} / {somExact(s.totalFee)}
                            </td>
                            <td>
                              {s.debt > 0 ? <span className="pay-debt">{somExact(s.debt)}</span> : <span className="cell-muted">0</span>}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => openPay({
                                  id: s.id,
                                  firstName: s.firstName,
                                  lastName: s.lastName,
                                  phone: s.phone ?? undefined,
                                  debt: s.debt,
                                  totalFee: s.totalFee,
                                  paidAmount: s.paidAmount,
                                  group: g.id === '__none__' ? undefined : { name: g.name },
                                })}
                              >
                                To‘lov
                              </button>
                            </td>
                          </tr>
                        ))}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'staff' && canStaffPay && orgId && (
        <StaffPayPanel
          orgId={orgId}
          year={Number(month.slice(0, 4))}
          month={Number(month.slice(5, 7))}
          monthLabel={formatMonthUz(month)}
          branchId={activeBranchId || undefined}
          rows={staffRows}
          payouts={staffPayouts}
          loading={staffLoading}
          mode="balances"
          onChanged={() => {
            loadStaff();
            loadSummary();
          }}
        />
      )}

      {tab === 'payouts' && canStaffPay && orgId && (
        <StaffPayPanel
          orgId={orgId}
          year={Number(month.slice(0, 4))}
          month={Number(month.slice(5, 7))}
          monthLabel={formatMonthUz(month)}
          branchId={activeBranchId || undefined}
          rows={staffRows}
          payouts={staffPayouts}
          loading={staffLoading}
          mode="payouts"
          onChanged={() => {
            loadStaff();
            loadSummary();
          }}
        />
      )}

      {tab === 'payments' && (
        <div className="card pay-panel">
          <div className="pay-panel__head">
            <div>
              <h2>Oy daromadi</h2>
              <p>
                {period} · {total} ta yozuv
                {totalPages > 1 ? ` · sahifa ${page}/${totalPages}` : ''}
              </p>
            </div>
          </div>
          <div className="pay-table-wrap">
            <table className="pay-table">
              <thead>
                <tr>
                  <th className="col-no">№</th>
                  <th>O‘quvchi</th>
                  <th>Summa</th>
                  <th>Usul</th>
                  <th>Holat</th>
                  <th>Sana</th>
                  <th>Izoh</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p, i) => (
                  <tr key={p.id}>
                    <td className="col-no">{(page - 1) * 30 + i + 1}</td>
                    <td>
                      <PersonCell name={formatPersonDisplay(p.student) || 'Tashqi to‘lov'} />
                    </td>
                    <td className="cell-money">{formatMoney(Number(p.amount))}</td>
                    <td>
                      <ProviderBadge provider={p.provider} />
                    </td>
                    <td>
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="cell-muted cell-date">{formatDateTime(p.paidAt ?? p.createdAt)}</td>
                    <td className="cell-muted">{p.description || '—'}</td>
                  </tr>
                ))}
                {!payments.length && !loading && (
                  <tr>
                    <td colSpan={7} className="empty empty--state">
                      {period} uchun to‘lov yo‘q
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="pay-pager">
              <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Oldingi
              </button>
              <span>
                {page} / {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Keyingi
              </button>
            </div>
          )}
        </div>
      )}

      {pickerOpen && (
        <Modal title="O‘quvchi tanlash" subtitle="Ism yoki telefon bo‘yicha qidiring." onClose={() => setPickerOpen(false)}>
          <FormSection title="Qidiruv">
            <label className="field-label">Qidiruv</label>
            <input
              className="input"
              autoFocus
              placeholder="Ism yoki telefon (kamida 2 belgi)"
              value={studentQ}
              onChange={(e) => searchStudents(e.target.value)}
            />
            {searchingStudents && <p className="form-modal__hint">Qidirilmoqda…</p>}
            <div className="pay-student-hits">
              {studentHits.map((s, i) => {
                const debt = Math.max(0, Number(s.totalFee || 0) - Number(s.paidAmount || 0));
                return (
                  <button key={s.id} type="button" className="pay-student-hit" onClick={() => pickStudent(s)}>
                    <span className="list-no">{i + 1}</span>
                    <PersonCell name={formatPersonDisplay(s)} />
                    <span className={debt > 0 ? 'pay-debt' : 'cell-muted'}>
                      {debt > 0 ? `${formatSom(debt)} so‘m qarz` : 'Qarz yo‘q'}
                    </span>
                  </button>
                );
              })}
              {studentQ.trim().length >= 2 && !searchingStudents && studentHits.length === 0 && (
                <div className="empty empty--state">Topilmadi</div>
              )}
            </div>
            <p className="form-modal__hint">
              Yoki <Link href="/students">O‘quvchilar</Link> ro‘yxatidan oching.
            </p>
          </FormSection>
        </Modal>
      )}

      {payFor && (
        <Modal
          title={`To‘lov — ${formatPersonDisplay(payFor)}`}
          subtitle={`Qarz: ${formatSom(payFor.debt)} so‘m`}
          onClose={() => setPayFor(null)}
          footer={(
            <button type="button" className="btn btn-primary" onClick={submitPayment} disabled={saving}>
              {saving
                ? 'Saqlanmoqda...'
                : provider === 'CASH' || provider === 'CARD'
                  ? 'Qabul qilish'
                  : 'To‘lov linki yaratish'}
            </button>
          )}
        >
          {modalError && <div className="alert alert-error">{modalError}</div>}
          <FormSection title="To‘lov">
            <p className="form-modal__hint">
              {payFor.phone ? `${payFor.phone} · ` : ''}
              <Link href="/students">Profil</Link>
            </p>
            <div>
              <label className="field-label">Summa</label>
              <MoneyInput value={amount} onChange={setAmount} />
            </div>
            <div>
              <label className="field-label">Usul</label>
              <select className="input" value={provider} onChange={(e) => setProvider(e.target.value)}>
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label">Izoh (ixtiyoriy)</label>
              <input
                className="input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Masalan: oy uchun to‘lov"
              />
            </div>
          </FormSection>
          {paymentUrl && (
            <FormSection title="To‘lov havolasi">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input className="input" readOnly value={paymentUrl} style={{ flex: 1, fontSize: 12 }} />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigator.clipboard.writeText(paymentUrl)}
                >
                  Nusxa
                </button>
                <a className="btn btn-primary" href={paymentUrl} target="_blank" rel="noreferrer">
                  Ochish
                </a>
              </div>
              <p className="form-modal__hint">
                O‘quvchiga yuboring. To‘lov tasdiqlangach holat avtomatik yangilanadi.
              </p>
            </FormSection>
          )}
        </Modal>
      )}
    </div>
  );
}
