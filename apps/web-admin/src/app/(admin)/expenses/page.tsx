'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { FilterSelect, PageHeader, Panel, SearchInput, Toolbar, type HeaderStat, type HeaderTab } from '@/components/ui/PageHeader';
import { DataTable, PageBody, PageShell } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { FormSection, FormRow, Modal } from '@/components/ui/Modal';
import { PeriodRange } from '@/components/ui/MonthSwitcher';
import { StaffPayPanel, type StaffPayRow, type StaffPayoutItem } from '@/components/StaffPayPanel';
import { useBranchContext } from '@/lib/branch-context';
import { AreaLineChart, DonutChart, formatSom } from '@/components/charts/Charts';
import { downloadXlsx, formatDate, formatDateTime, formatMonthUz, localMonthValue, monthRange } from '@/lib/csv';
import { Permission, hasPermission } from '@/lib/permissions';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { formatMoney, formatPercentDelta } from '@/lib/format';
import { formatPersonDisplay, formatPersonName } from '@/lib/format-text';
import { ToolbarDownloadButton } from '@/components/ui/ToolbarIcons';
import '../payments/payments2.css';

type ExpenseSource = 'MANUAL' | 'VEHICLE_SERVICE' | 'PAYROLL';
type Tab = 'list' | 'analysis' | 'payroll';

interface ExpenseItem {
  id: string;
  source: ExpenseSource;
  sourceId: string;
  title: string;
  description?: string | null;
  amount: number;
  category: string;
  paymentMethod?: string | null;
  spentAt: string;
  branchId?: string | null;
  branchName?: string | null;
  refLabel?: string | null;
  createdBy?: { id: string; firstName: string; lastName: string } | null;
  canEdit: boolean;
  quantityM3?: number | null;
  fuelLocationId?: string | null;
}

interface FuelPrepaidBalance { purchasedM3: number; usedM3: number; remainingM3: number }
interface FuelLocOption { id: string; name: string }

interface Summary {
  totalAmount: number;
  totalCount: number;
  previousAmount: number;
  deltaPercent: number | null;
  byCategory: Array<{ category: string; count: number; amount: number }>;
  bySource: Array<{ source: string; count: number; amount: number }>;
  byMethod: Array<{ method: string; count: number; amount: number }>;
  byDay: Array<{ date: string; amount: number }>;
}

const CATEGORIES: Array<{ value: string; label: string; color: string }> = [
  { value: 'SALARY', label: 'Ish haqi', color: 'var(--primary)' },
  { value: 'RENT', label: 'Ijara', color: '#6366f1' },
  { value: 'UTILITIES', label: 'Kommunal', color: '#0ea5e9' },
  { value: 'FUEL', label: 'Yoqilg‘i', color: '#f97316' },
  { value: 'MAINTENANCE', label: 'Ta’mir / xizmat', color: '#14b8a6' },
  { value: 'OFFICE', label: 'Ofis', color: '#8b5cf6' },
  { value: 'MARKETING', label: 'Reklama', color: 'var(--warning)' },
  { value: 'TAX', label: 'Soliq', color: 'var(--danger)' },
  { value: 'OTHER', label: 'Boshqa', color: 'var(--text-muted)' },
];
const METHODS = [
  { value: 'CASH', label: 'Naqd' },
  { value: 'CARD', label: 'Karta' },
  { value: 'TRANSFER', label: 'O‘tkazma' },
  { value: 'OTHER', label: 'Boshqa' },
];
const SOURCES = [
  { value: 'MANUAL', label: 'Qo‘lda kiritilgan' },
  { value: 'VEHICLE_SERVICE', label: 'Avtoservis' },
  { value: 'PAYROLL', label: 'Ish haqi' },
];
const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label]));
const CATEGORY_COLORS: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.color]));
const METHOD_LABELS: Record<string, string> = { ...Object.fromEntries(METHODS.map((m) => [m.value, m.label])), UNKNOWN: 'Ko‘rsatilmagan' };
const SOURCE_LABELS: Record<string, string> = Object.fromEntries(SOURCES.map((s) => [s.value, s.label]));
const STAFF_PAY_ROLES = ['DIRECTOR', 'MODERATOR', 'ACCOUNTANT'];

const EMPTY_FORM = { category: 'OTHER', title: '', description: '', amount: '', paymentMethod: 'CASH', spentAt: '', branchId: '', quantityM3: '', fuelLocationId: '' };

const m3 = (v: number) => Number(v).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
const personName = (p?: { firstName: string; lastName: string } | null) => (p ? formatPersonName(`${p.lastName} ${p.firstName}`.trim()) : '');

export default function ExpensesPage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const canSeeIncome = hasPermission(user?.permissions ?? [], Permission.PAYMENTS_MANAGE);
  const canStaffPay = STAFF_PAY_ROLES.includes(user?.role ?? '');
  const { activeBranchId, branches, createBranchId, showBranchColumn } = useBranchContext();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [tab, setTab] = useState<Tab>(() => (searchParams.get('tab') === 'payroll' && canStaffPay ? 'payroll' : 'list'));
  /** Kunlar oralig'i (YYYY-MM-DD), standart — joriy oy. */
  const [range, setRange] = useState(() => monthRange(localMonthValue()));
  const { from, to } = range;
  const periodLabel = `${formatDate(from)} – ${formatDate(to)}`;
  // Ish haqi oylik: davr oxiridagi oy olinadi
  const month = to.slice(0, 7);
  const [category, setCategory] = useState('');
  const [source, setSource] = useState('');
  const [method, setMethod] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<ExpenseItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [income, setIncome] = useState<number | null>(null);
  const [metan, setMetan] = useState<FuelPrepaidBalance | null>(null);
  const [fuelLocations, setFuelLocations] = useState<FuelLocOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const [payMode, setPayMode] = useState<'balances' | 'payouts'>('balances');
  const [staffRows, setStaffRows] = useState<StaffPayRow[]>([]);
  const [staffPayouts, setStaffPayouts] = useState<StaffPayoutItem[]>([]);
  const [staffRemaining, setStaffRemaining] = useState<number | null>(null);
  const [staffLoading, setStaffLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseItem | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  const branchParam = activeBranchId ? `&branchId=${encodeURIComponent(activeBranchId)}` : '';

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadSummary = useCallback(() => {
    if (!orgId) return;
    const q = `from=${from}&to=${to}${branchParam}`;
    Promise.all([
      api<Summary>(`/organizations/${orgId}/expenses/summary?${q}`),
      canSeeIncome ? api<{ completedAmount: number }>(`/organizations/${orgId}/payments/summary?${q}`).catch(() => null) : Promise.resolve(null),
      api<FuelPrepaidBalance>(`/organizations/${orgId}/fuel-prepaid/balance${activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : ''}`).catch(() => null),
    ])
      .then(([s, pay, fuel]) => {
        setSummary(s);
        setIncome(pay ? Number(pay.completedAmount) || 0 : null);
        setMetan(fuel);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Maʼlumot yuklanmadi'));
  }, [orgId, from, to, branchParam, activeBranchId, canSeeIncome]);

  const listParams = useCallback((pageNo: number, limit: number) => {
    const p = new URLSearchParams({ from, to, page: String(pageNo), limit: String(limit) });
    if (activeBranchId) p.set('branchId', activeBranchId);
    if (category) p.set('category', category);
    if (source) p.set('source', source);
    if (method) p.set('method', method);
    if (debouncedSearch) p.set('q', debouncedSearch);
    return p;
  }, [from, to, activeBranchId, category, source, method, debouncedSearch]);

  const loadList = useCallback(() => {
    if (!orgId) return;
    setLoading(true);
    api<{ data: ExpenseItem[]; total: number; totalAmount: number; totalPages: number }>(`/organizations/${orgId}/expenses?${listParams(page, 30)}`)
      .then((r) => {
        setItems(r.data ?? []);
        setTotal(r.total ?? 0);
        setTotalAmount(r.totalAmount ?? 0);
        setTotalPages(r.totalPages ?? 1);
      })
      .catch((e) => { setError(e instanceof Error ? e.message : 'Ro‘yxat yuklanmadi'); setItems([]); })
      .finally(() => setLoading(false));
  }, [orgId, listParams, page]);

  const loadStaff = useCallback(() => {
    if (!orgId || !canStaffPay) return;
    setStaffLoading(true);
    const q = `year=${month.slice(0, 4)}&month=${Number(month.slice(5, 7))}${branchParam}`;
    Promise.all([
      api<{ totals?: { remainingAmount?: number }; rows: StaffPayRow[] }>(`/organizations/${orgId}/payroll?${q}`),
      api<{ items: StaffPayoutItem[] }>(`/organizations/${orgId}/payroll/payouts?${q}`).catch(() => ({ items: [] as StaffPayoutItem[] })),
    ])
      .then(([report, payouts]) => {
        const rows = report.rows ?? [];
        setStaffRows(rows);
        setStaffRemaining(report.totals?.remainingAmount ?? rows.reduce((s, r) => s + (r.remainingAmount ?? 0), 0));
        setStaffPayouts(payouts.items ?? []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Ish haqi yuklanmadi'))
      .finally(() => setStaffLoading(false));
  }, [orgId, canStaffPay, month, branchParam]);

  useEffect(() => { loadSummary(); }, [loadSummary]);
  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadStaff(); }, [loadStaff]);
  useEffect(() => { setPage(1); }, [from, to, category, source, method, debouncedSearch, activeBranchId]);

  useEffect(() => {
    if (!orgId) return;
    api<FuelLocOption[]>(`/organizations/${orgId}/telematics/fuel-locations${activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : ''}`)
      .then((rows) => setFuelLocations((rows ?? []).map((r) => ({ id: r.id, name: r.name }))))
      .catch(() => setFuelLocations([]));
  }, [orgId, activeBranchId]);

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, spentAt: new Date().toISOString().slice(0, 10), branchId: createBranchId || activeBranchId || '', category: category && category !== 'SALARY' ? category : 'OTHER' });
    setModalError('');
    setModalOpen(true);
  }

  function openEdit(item: ExpenseItem) {
    if (!item.canEdit) return;
    setEditing(item);
    setForm({
      category: item.category === 'SALARY' ? 'OTHER' : item.category,
      title: item.title,
      description: item.description ?? '',
      amount: String(item.amount),
      paymentMethod: item.paymentMethod || 'CASH',
      spentAt: item.spentAt.slice(0, 10),
      branchId: item.branchId ?? '',
      quantityM3: item.quantityM3 != null ? String(item.quantityM3) : '',
      fuelLocationId: item.fuelLocationId ?? '',
    });
    setModalError('');
    setModalOpen(true);
  }

  // "+ Yangi" menyusidan (`?new=1`) yoki `?tab=payroll` bilan kelganda
  useEffect(() => {
    if (searchParams.get('new') !== '1' && !searchParams.get('tab')) return;
    if (searchParams.get('new') === '1') openCreate();
    router.replace('/expenses');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, router]);

  async function submitForm() {
    if (!orgId) return;
    const amount = Number(form.amount);
    if (!form.title.trim()) { setModalError('Nima uchun sarflanganini yozing'); return; }
    if (!amount || amount <= 0) { setModalError('Summani kiriting'); return; }
    const quantityM3 = form.quantityM3.trim() ? Number(form.quantityM3) : null;
    if (form.category === 'FUEL' && form.quantityM3.trim() && (!quantityM3 || quantityM3 <= 0)) { setModalError('Metan hajmini to‘g‘ri kiriting (m³)'); return; }
    setSaving(true);
    setModalError('');
    try {
      const body: Record<string, unknown> = {
        category: form.category,
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        amount,
        paymentMethod: form.paymentMethod,
        spentAt: form.spentAt || undefined,
      };
      if (form.category === 'FUEL') {
        body.quantityM3 = quantityM3;
        body.fuelLocationId = form.fuelLocationId || null;
      } else if (editing?.quantityM3 != null) {
        body.quantityM3 = null;
        body.fuelLocationId = null;
      }
      if (editing) {
        body.branchId = form.branchId || null;
        await api(`/organizations/${orgId}/expenses/${editing.sourceId}`, { method: 'PATCH', body: JSON.stringify(body) });
      } else {
        if (form.branchId) body.branchId = form.branchId;
        await api(`/organizations/${orgId}/expenses`, { method: 'POST', body: JSON.stringify(body) });
      }
      setModalOpen(false);
      loadList();
      loadSummary();
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'Xatolik');
    } finally {
      setSaving(false);
    }
  }

  async function removeItem(item: ExpenseItem) {
    if (!orgId || !item.canEdit) return;
    try {
      await api(`/organizations/${orgId}/expenses/${item.sourceId}`, { method: 'DELETE' });
      loadList();
      loadSummary();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'O‘chirib bo‘lmadi');
    }
  }

  async function exportCsv() {
    if (!orgId) return;
    if (tab === 'payroll') {
      if (payMode === 'balances') {
        downloadXlsx(`ish-haqi-qoldiq_${month}`, ['Xodim', 'Lavozim', 'Hisoblangan', 'Berilgan', 'Qoldiq'],
          staffRows.map((r) => [formatPersonDisplay(r), r.position || r.role, Math.round(r.netPay ?? 0), Math.round(r.paidAmount ?? 0), Math.round(r.remainingAmount ?? 0)]));
      } else {
        downloadXlsx(`berilgan-ish-haqi_${month}`, ['Sana', 'Xodim', 'Summa', 'Usul', 'Izoh'],
          staffPayouts.map((p) => [formatDateTime(p.paidAt), formatPersonDisplay(p), Math.round(p.amount), p.method, p.note ?? '']));
      }
      return;
    }
    setExporting(true);
    try {
      const all: ExpenseItem[] = [];
      for (let pageNo = 1, pages = 1; pageNo <= pages && pageNo <= 5; pageNo += 1) {
        const r = await api<{ data: ExpenseItem[]; totalPages: number }>(`/organizations/${orgId}/expenses?${listParams(pageNo, 200)}`);
        all.push(...(r.data ?? []));
        pages = r.totalPages ?? 1;
      }
      downloadXlsx(`xarajatlar_${from}_${to}`, ['Sana', 'Kategoriya', 'Xarajat', 'Izoh', 'Summa', 'Usul', 'Manba', 'Filial', 'Kim kiritgan'],
        all.map((i) => [formatDateTime(i.spentAt), CATEGORY_LABELS[i.category] ?? i.category, i.title, i.description ?? '', i.amount, i.paymentMethod ? METHOD_LABELS[i.paymentMethod] ?? i.paymentMethod : '', SOURCE_LABELS[i.source] ?? i.source, i.branchName ?? '', personName(i.createdBy)]));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'CSV yuklanmadi');
    } finally {
      setExporting(false);
    }
  }

  const dayPoints = useMemo(() => (summary?.byDay ?? []).map((d) => ({ label: from.slice(0, 7) === to.slice(0, 7) ? String(Number(d.date.slice(8, 10))) : `${d.date.slice(8, 10)}.${d.date.slice(5, 7)}`, value: d.amount })), [summary, from, to]);

  if (!orgId) {
    return <PageShell><PageHeader title="Xarajatlar" description="Tashkilot topilmadi" /></PageShell>;
  }

  const delta = summary?.deltaPercent ?? null;
  const net = income != null && summary ? income - summary.totalAmount : null;
  const filtersOn = Boolean(category || source || method || debouncedSearch);
  const clearFilters = () => { setCategory(''); setSource(''); setMethod(''); setSearch(''); };
  const dueStaff = staffRows.filter((r) => (r.remainingAmount ?? 0) > 0).length;

  const stats: HeaderStat[] = [
    {
      label: 'Davr xarajati',
      value: formatSom(summary?.totalAmount ?? 0),
      hint: summary ? `${summary.totalCount} ta yozuv` : '…',
      tone: 'danger',
      active: tab === 'list' && !filtersOn,
      onClick: () => { setTab('list'); clearFilters(); },
    },
    {
      label: 'Oldingi davrga nisbatan',
      value: delta == null ? '—' : formatPercentDelta(delta),
      hint: delta == null ? 'taqqoslash uchun maʼlumot yo‘q' : `oldingi davr: ${formatSom(summary?.previousAmount ?? 0)}`,
      tone: delta == null ? 'neutral' : delta > 0 ? 'warning' : 'success',
      onClick: () => setTab('analysis'),
    },
  ];
  if (net != null) {
    stats.push({ label: 'Kirim − chiqim', value: formatSom(net), hint: `kirim: ${formatSom(income ?? 0)}`, tone: net < 0 ? 'danger' : 'success' });
  }
  if (canStaffPay) {
    stats.push({
      label: 'Berilmagan ish haqi',
      value: staffRemaining == null ? '…' : formatSom(staffRemaining),
      hint: staffRemaining == null ? '' : `${dueStaff} xodimga`,
      tone: 'violet',
      active: tab === 'payroll',
      onClick: () => { setTab('payroll'); setPayMode('balances'); },
    });
  }
  stats.push({
    label: 'Metan qoldig‘i',
    value: metan ? `${m3(metan.remainingM3)} m³` : '—',
    hint: metan ? `ishlatilgan ${m3(metan.usedM3)} / ${m3(metan.purchasedM3)} m³` : 'oldindan to‘langan yoqilg‘i',
    tone: 'info',
  });

  const tabs: HeaderTab<Tab>[] = [
    { value: 'list', label: 'Ro‘yxat', count: summary ? total : null },
    { value: 'analysis', label: 'Tahlil' },
  ];
  if (canStaffPay) tabs.push({ value: 'payroll', label: 'Ish haqi berish', count: staffRows.length ? dueStaff : null });

  const categoryChips = summary?.byCategory ?? [];
  const sumOf = summary?.totalAmount ?? 0;

  return (
    <PageShell className="page-shell--expenses">
      <PageHeader
        title="Xarajatlar"
        description={`${periodLabel} · barcha chiqimlar: qo‘lda kiritilgan, avtoservis va ish haqi`}
        actions={(
          <>
            <PeriodRange value={range} onChange={setRange} />
            <ToolbarDownloadButton label="Excelga yuklab olish" onClick={() => void exportCsv()} disabled={exporting} />
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
              <span>Xarajat qo‘shish</span>
            </button>
          </>
        )}
        stats={stats}
        tabs={tabs}
        tab={tab}
        onTab={setTab}
      />

      <PageBody>
        {error && <div className="alert alert-error" style={{ marginBottom: 12 }} onClick={() => setError('')}>{error}</div>}

        {tab === 'list' && (
          <DataTable
            toolbar={(
              <>
                <Toolbar end={filtersOn ? <button type="button" className="tb__clear" onClick={clearFilters}>Filtrlarni tozalash</button> : undefined}>
                  <SearchInput value={search} onChange={setSearch} placeholder="Nima uchun, izoh, avtobus, xodim…" />
                  <FilterSelect label="Kategoriya" value={category} onChange={setCategory}>
                    <option value="">Barchasi · {formatSom(sumOf)}</option>
                    {categoryChips.map((c) => <option key={c.category} value={c.category}>{CATEGORY_LABELS[c.category] ?? c.category} · {formatSom(c.amount)}</option>)}
                  </FilterSelect>
                  <FilterSelect label="Manba" value={source} onChange={setSource}>
                    <option value="">Barchasi</option>
                    {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </FilterSelect>
                  <FilterSelect label="Usul" value={method} onChange={setMethod}>
                    <option value="">Barchasi</option>
                    {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </FilterSelect>
                </Toolbar>
              </>
            )}
            footer={(
              <div className="pager">
                <span className="pager__info">
                  {total} ta yozuv · jami {formatMoney(totalAmount)}{loading ? ' · yuklanmoqda…' : ''}
                </span>
                {totalPages > 1 && (
                  <div className="pager__controls" role="navigation" aria-label="Sahifalar">
                    <button type="button" className="pager__btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Oldingi sahifa">←</button>
                    <span className="pager__info">{page} / {totalPages}</span>
                    <button type="button" className="pager__btn" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Keyingi sahifa">→</button>
                  </div>
                )}
              </div>
            )}
          >
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Sana</th>
                <th>Xarajat</th>
                <th>Kategoriya</th>
                <th className="num">Summa</th>
                <th>Usul</th>
                {showBranchColumn && <th>Filial</th>}
                <th>Kim kiritgan</th>
                <th style={{ width: 100 }} aria-label="Amallar" />
              </tr>
            </thead>
            <tbody>
              {loading && !items.length ? (
                <tr><td colSpan={showBranchColumn ? 9 : 8} className="empty empty--loading">Yuklanmoqda…</td></tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={showBranchColumn ? 9 : 8} className="empty empty--state">
                    <div className="fin-empty">
                      <strong>{filtersOn ? 'Bu filtr bo‘yicha xarajat topilmadi' : `${periodLabel} uchun xarajat yo‘q`}</strong>
                      {filtersOn
                        ? <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>Filtrlarni tozalash</button>
                        : <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>Xarajat qo‘shish</button>}
                    </div>
                  </td>
                </tr>
              ) : items.map((item, i) => (
                <tr key={item.id}>
                  <td className="col-no">{(page - 1) * 30 + i + 1}</td>
                  <td className="cell-muted cell-date">{formatDateTime(item.spentAt)}</td>
                  <td>
                    <div className="cell-primary">{item.title}</div>
                    <div className="cell-muted">
                      {SOURCE_LABELS[item.source] ?? item.source}
                      {item.refLabel ? ` · ${item.refLabel}` : ''}
                      {item.description ? ` · ${item.description}` : ''}
                    </div>
                  </td>
                  <td>
                    <span className="fin-cat">
                      <span className="fin-cat__dot" style={{ background: CATEGORY_COLORS[item.category] ?? 'var(--text-muted)' }} aria-hidden />
                      {CATEGORY_LABELS[item.category] ?? item.category}
                    </span>
                  </td>
                  <td className="num cell-money">{formatMoney(item.amount)}</td>
                  <td className="cell-muted">{item.paymentMethod ? METHOD_LABELS[item.paymentMethod] ?? item.paymentMethod : '—'}</td>
                  {showBranchColumn && <td className="cell-muted">{item.branchName || '—'}</td>}
                  <td className="cell-muted">{personName(item.createdBy) || '—'}</td>
                  <td>
                    {item.canEdit ? (
                      <RowActions onEdit={() => openEdit(item)} onDelete={() => void removeItem(item)} confirmMessage={`«${item.title}» o‘chirilsinmi?`} />
                    ) : item.source === 'PAYROLL' ? (
                      <Link href="/payroll" prefetch={false} className="badge badge-gray" title="Ish haqi bo‘limidan avtomatik">Ish haqi →</Link>
                    ) : (
                      <Link href="/avtopark" prefetch={false} className="badge badge-gray" title="Avtoparkdan avtomatik">Avtopark →</Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}

        {tab === 'analysis' && (
          <div className="fin-stack">
            <Panel title="Kunlik chiqim" sub={`${periodLabel} · kunlar kesimida`}>
              {dayPoints.every((p) => p.value === 0)
                ? <div className="fin-empty"><strong>Bu oyda xarajat yo‘q</strong></div>
                : <AreaLineChart points={dayPoints} color="var(--danger)" height={200} />}
            </Panel>
            <div className="grid-main-side">
              <Panel title="Kategoriyalar" sub="bosilsa — ro‘yxat shu kategoriya bo‘yicha ochiladi">
                {categoryChips.length === 0 ? <div className="fin-empty"><strong>Maʼlumot yo‘q</strong></div> : (
                  <ul className="fin-bars">
                    {categoryChips.map((c) => {
                      const share = sumOf ? Math.round((c.amount / sumOf) * 100) : 0;
                      return (
                        <li key={c.category}>
                          <button type="button" onClick={() => { setCategory(c.category); setTab('list'); }}>
                            <span className="fin-bars__name"><span className="fin-cat__dot" style={{ background: CATEGORY_COLORS[c.category] ?? 'var(--text-muted)' }} aria-hidden />{CATEGORY_LABELS[c.category] ?? c.category}</span>
                            <span className="fin-bars__track"><span style={{ width: `${share}%`, background: CATEGORY_COLORS[c.category] ?? 'var(--text-muted)' }} /></span>
                            <span className="fin-bars__pct">{share}%</span>
                            <b>{formatMoney(c.amount)}</b>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
              <Panel title="Ulush" sub={`${categoryChips.length} ta kategoriya`}>
                {categoryChips.length === 0 ? <div className="fin-empty"><strong>Maʼlumot yo‘q</strong></div> : (
                  <DonutChart
                    centerValue={formatSom(sumOf)}
                    centerLabel="jami"
                    slices={categoryChips.map((c) => ({ label: CATEGORY_LABELS[c.category] ?? c.category, value: c.amount, color: CATEGORY_COLORS[c.category] ?? 'var(--text-muted)' }))}
                  />
                )}
              </Panel>
            </div>
            <div className="grid-2">
              <Panel title="Qayerdan kelgan" sub="manba bo‘yicha">
                <ul className="fin-list">
                  {(summary?.bySource ?? []).map((s) => (
                    <li key={s.source}><span>{SOURCE_LABELS[s.source] ?? s.source}</span><em>{s.count} ta</em><b>{formatMoney(s.amount)}</b></li>
                  ))}
                  {(summary?.bySource.length ?? 0) === 0 && <li><span>Maʼlumot yo‘q</span></li>}
                </ul>
              </Panel>
              <Panel title="To‘lov usuli" sub="naqd, karta, o‘tkazma">
                <ul className="fin-list">
                  {(summary?.byMethod ?? []).map((m) => (
                    <li key={m.method}><span>{METHOD_LABELS[m.method] ?? m.method}</span><em>{m.count} ta</em><b>{formatMoney(m.amount)}</b></li>
                  ))}
                  {(summary?.byMethod.length ?? 0) === 0 && <li><span>Maʼlumot yo‘q</span></li>}
                </ul>
              </Panel>
            </div>
          </div>
        )}

        {tab === 'payroll' && canStaffPay && (
          <StaffPayPanel
            orgId={orgId}
            year={Number(month.slice(0, 4))}
            month={Number(month.slice(5, 7))}
            monthLabel={formatMonthUz(month)}
            branchId={activeBranchId || undefined}
            rows={staffRows}
            payouts={staffPayouts}
            loading={staffLoading}
            mode={payMode}
            toolbarExtra={(
              <div className="fin-seg" role="tablist" aria-label="Ish haqi ko‘rinishi">
                <button type="button" role="tab" aria-selected={payMode === 'balances'} className={`fin-seg__btn${payMode === 'balances' ? ' is-active' : ''}`} onClick={() => setPayMode('balances')}>Qoldiqlar</button>
                <button type="button" role="tab" aria-selected={payMode === 'payouts'} className={`fin-seg__btn${payMode === 'payouts' ? ' is-active' : ''}`} onClick={() => setPayMode('payouts')}>Berilganlar · {staffPayouts.length}</button>
              </div>
            )}
            onChanged={() => { loadStaff(); loadSummary(); loadList(); }}
          />
        )}
      </PageBody>

      {modalOpen && (
        <Modal
          title={editing ? 'Xarajatni tahrirlash' : 'Yangi xarajat'}
          subtitle="Ish haqi va avtoservis xarajatlari o‘z bo‘limidan avtomatik keladi."
          onClose={() => setModalOpen(false)}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Bekor</button>
              <button type="button" className="btn btn-primary" onClick={() => void submitForm()} disabled={saving}>{saving ? 'Saqlanmoqda…' : 'Saqlash'}</button>
            </>
          )}
        >
          {modalError && <div className="alert alert-error">{modalError}</div>}
          <FormSection title="Kategoriya">
            <div className="fin-seg" role="radiogroup" aria-label="Kategoriya">
              {CATEGORIES.filter((c) => c.value !== 'SALARY').map((c) => (
                <button key={c.value} type="button" role="radio" aria-checked={form.category === c.value} className={`fin-seg__btn${form.category === c.value ? ' is-active' : ''}`} onClick={() => setForm((f) => ({ ...f, category: c.value }))}>
                  {c.label}
                </button>
              ))}
            </div>
          </FormSection>
          <FormSection title="Maʼlumot">
            <FormRow>
              <div>
                <label className="field-label">Nima uchun</label>
                <input className="input" value={form.title} maxLength={200} placeholder="Masalan: dekabr ijarasi" onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
              </div>
              <div>
                <label className="field-label">Summa (so‘m)</label>
                <MoneyInput value={form.amount} onChange={(amount) => setForm((f) => ({ ...f, amount }))} />
              </div>
            </FormRow>
            {form.category === 'FUEL' && (
              <FormRow>
                <div>
                  <label className="field-label">Metan hajmi (m³)</label>
                  <input className="input" type="number" min={0} step="0.1" value={form.quantityM3} placeholder="Masalan: 100" onChange={(e) => setForm((f) => ({ ...f, quantityM3: e.target.value }))} />
                  <small className="field-hint">Oldindan to‘langan metan — keyin servisda avtobuslarga taqsimlanadi</small>
                </div>
                <div>
                  <label className="field-label">Quyish shoxobchasi</label>
                  <select className="select" value={form.fuelLocationId} onChange={(e) => setForm((f) => ({ ...f, fuelLocationId: e.target.value }))}>
                    <option value="">Tanlanmagan</option>
                    {fuelLocations.map((loc) => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
                  </select>
                </div>
              </FormRow>
            )}
            <FormRow>
              <div>
                <label className="field-label">Sana</label>
                <input className="input" type="date" value={form.spentAt} onChange={(e) => setForm((f) => ({ ...f, spentAt: e.target.value }))} />
              </div>
              <div>
                <label className="field-label">To‘lov usuli</label>
                <select className="select" value={form.paymentMethod} onChange={(e) => setForm((f) => ({ ...f, paymentMethod: e.target.value }))}>
                  {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
            </FormRow>
            {branches.length > 1 && (
              <div>
                <label className="field-label">Filial</label>
                <select className="select" value={form.branchId} onChange={(e) => setForm((f) => ({ ...f, branchId: e.target.value }))}>
                  <option value="">Butun tashkilot</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="field-label">Izoh (ixtiyoriy)</label>
              <textarea className="input" rows={2} value={form.description} maxLength={2000} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
            </div>
          </FormSection>
        </Modal>
      )}
    </PageShell>
  );
}
