'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { DataTable } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { FormSection, FormRow, Modal } from '@/components/ui/Modal';
import { useBranchContext } from '@/lib/branch-context';
import { AreaLineChart, DonutChart, HorizontalBars, formatSom } from '@/components/charts/Charts';
import { downloadCsv, formatDateTime, formatMonthUz, localMonthValue, monthRange } from '@/lib/csv';
import { ReportMonthPicker, defaultMonthRange } from '@/components/ReportMonthPicker';
import { Permission, hasPermission } from '@/lib/permissions';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { formatMoney, formatPercentDelta } from '@/lib/format';
import { formatPersonName } from '@/lib/format-text';

type ExpenseSource = 'MANUAL' | 'VEHICLE_SERVICE' | 'PAYROLL';
type Tab = 'list' | 'analysis';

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
  fuelLocationName?: string | null;
  prepaidUsedM3?: number | null;
}

interface FuelPrepaidBalance {
  purchasedM3: number;
  usedM3: number;
  remainingM3: number;
  amount: number;
  unitPrice: number;
}

interface FuelLocOption {
  id: string;
  name: string;
}

interface Summary {
  totalAmount: number;
  totalCount: number;
  averageAmount: number;
  previousAmount: number;
  previousCount: number;
  deltaPercent: number | null;
  byCategory: Array<{ category: string; count: number; amount: number }>;
  bySource: Array<{ source: string; count: number; amount: number }>;
  byMethod: Array<{ method: string; count: number; amount: number }>;
  byDay: Array<{ date: string; amount: number }>;
}

const CATEGORIES: Array<{ value: string; label: string; color: string }> = [
  { value: 'RENT', label: 'Ijara', color: '#6366f1' },
  { value: 'UTILITIES', label: 'Kommunal', color: '#0ea5e9' },
  { value: 'OFFICE', label: 'Ofis', color: '#8b5cf6' },
  { value: 'MARKETING', label: 'Reklama', color: '#f59e0b' },
  { value: 'TAX', label: 'Soliq', color: '#ef4444' },
  { value: 'FUEL', label: 'Yoqilg‘i', color: '#f97316' },
  { value: 'MAINTENANCE', label: 'Ta’mir / xizmat', color: '#14b8a6' },
  { value: 'SALARY', label: 'Ish haqi', color: '#2563eb' },
  { value: 'OTHER', label: 'Boshqa', color: '#64748b' },
];

const METHODS: Array<{ value: string; label: string }> = [
  { value: 'CASH', label: 'Naqd' },
  { value: 'CARD', label: 'Karta' },
  { value: 'TRANSFER', label: 'O‘tkazma' },
  { value: 'OTHER', label: 'Boshqa' },
];

const SOURCES: Array<{ value: string; label: string }> = [
  { value: 'MANUAL', label: 'Qo‘lda' },
  { value: 'VEHICLE_SERVICE', label: 'Avtoservis' },
  { value: 'PAYROLL', label: 'Ish haqi' },
];

const CATEGORY_LABELS = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label]));
const CATEGORY_COLORS = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.color]));
const METHOD_LABELS: Record<string, string> = {
  ...Object.fromEntries(METHODS.map((m) => [m.value, m.label])),
  UNKNOWN: 'Ko‘rsatilmagan',
};
const SOURCE_LABELS = Object.fromEntries(SOURCES.map((s) => [s.value, s.label]));

const EMPTY_FORM = {
  category: 'OTHER',
  title: '',
  description: '',
  amount: '',
  paymentMethod: 'CASH',
  spentAt: '',
  branchId: '',
  quantityM3: '',
  fuelLocationId: '',
};

function exactSom(value: number) {
  return formatMoney(value);
}

function periodLabel(month: string, from: string, to: string) {
  const full = monthRange(month);
  if (from === full.from && to === full.to) return formatMonthUz(month);
  const fmt = (ymd: string) => `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}.${ymd.slice(0, 4)}`;
  if (from === to) return fmt(from);
  return `${fmt(from)} – ${fmt(to)}`;
}

function personName(person?: { firstName: string; lastName: string } | null) {
  if (!person) return '';
  return formatPersonName(`${person.lastName} ${person.firstName}`.trim());
}

export default function ExpensesPage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const canSeeIncome = hasPermission(user?.permissions ?? [], Permission.PAYMENTS_MANAGE);
  const { activeBranchId, branches, createBranchId, showBranchColumn } = useBranchContext();

  const [month, setMonth] = useState(localMonthValue);
  const [rangeFrom, setRangeFrom] = useState(() => monthRange(localMonthValue()).from);
  const [rangeTo, setRangeTo] = useState(() => monthRange(localMonthValue()).to);
  const [category, setCategory] = useState('');
  const [source, setSource] = useState('');
  const [method, setMethod] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<Tab>('list');

  const from = rangeFrom;
  const to = rangeTo;
  const period = useMemo(() => periodLabel(month, from, to), [month, from, to]);
  const isFullMonth = from === monthRange(month).from && to === monthRange(month).to;

  const [items, setItems] = useState<ExpenseItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [income, setIncome] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseItem | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const [metanBalance, setMetanBalance] = useState<FuelPrepaidBalance | null>(null);
  const [fuelLocations, setFuelLocations] = useState<FuelLocOption[]>([]);

  const filtersOn = Boolean(category || source || method || debouncedSearch);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadMetanBalance = useCallback(() => {
    if (!orgId) return;
    const params = new URLSearchParams();
    if (activeBranchId) params.set('branchId', activeBranchId);
    const q = params.toString() ? `?${params}` : '';
    api<FuelPrepaidBalance>(`/organizations/${orgId}/fuel-prepaid/balance${q}`)
      .then(setMetanBalance)
      .catch(() => setMetanBalance(null));
  }, [orgId, activeBranchId]);

  const loadSummary = useCallback(() => {
    if (!orgId) return;
    const params = new URLSearchParams({ from, to });
    if (activeBranchId) params.set('branchId', activeBranchId);
    const summaryReq = api<Summary>(`/organizations/${orgId}/expenses/summary?${params}`);
    const incomeReq = canSeeIncome
      ? api<{ completedAmount: number }>(`/organizations/${orgId}/payments/summary?${params}`).catch(() => null)
      : Promise.resolve(null);
    Promise.all([summaryReq, incomeReq])
      .then(([sum, pay]) => {
        setSummary(sum);
        setIncome(pay ? Number(pay.completedAmount) || 0 : null);
      })
      .catch((e) => {
        console.error(e);
        setError(e instanceof Error ? e.message : 'Maʼlumot yuklanmadi');
      });
    loadMetanBalance();
  }, [orgId, from, to, activeBranchId, canSeeIncome, loadMetanBalance]);

  useEffect(() => {
    if (!orgId) return;
    const params = new URLSearchParams();
    if (activeBranchId) params.set('branchId', activeBranchId);
    const q = params.toString() ? `?${params}` : '';
    api<FuelLocOption[]>(`/organizations/${orgId}/telematics/fuel-locations${q}`)
      .then((rows) => setFuelLocations((rows ?? []).map((r) => ({ id: r.id, name: r.name }))))
      .catch(() => setFuelLocations([]));
  }, [orgId, activeBranchId]);

  const listParams = useCallback(
    (pageNo: number, limit: number) => {
      const params = new URLSearchParams({
        from,
        to,
        page: String(pageNo),
        limit: String(limit),
      });
      if (activeBranchId) params.set('branchId', activeBranchId);
      if (category) params.set('category', category);
      if (source) params.set('source', source);
      if (method) params.set('method', method);
      if (debouncedSearch) params.set('q', debouncedSearch);
      return params;
    },
    [from, to, activeBranchId, category, source, method, debouncedSearch],
  );

  const loadList = useCallback(() => {
    if (!orgId) return;
    setLoading(true);
    setError('');
    api<{ data: ExpenseItem[]; total: number; totalAmount: number; totalPages: number }>(
      `/organizations/${orgId}/expenses?${listParams(page, 30)}`,
    )
      .then((res) => {
        setItems(res.data ?? []);
        setTotal(res.total ?? 0);
        setTotalPages(res.totalPages ?? 1);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : 'Ro‘yxat yuklanmadi');
        setItems([]);
      })
      .finally(() => setLoading(false));
  }, [orgId, listParams, page]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    setPage(1);
  }, [month, rangeFrom, rangeTo, category, source, method, debouncedSearch, activeBranchId]);

  function applyRange({ month: nextMonth, from: nextFrom, to: nextTo }: { month: string; from: string; to: string }) {
    setMonth(nextMonth);
    setRangeFrom(nextFrom);
    setRangeTo(nextTo);
    setPage(1);
  }

  function openCreate() {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      spentAt: new Date().toISOString().slice(0, 10),
      branchId: createBranchId || activeBranchId || '',
    });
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

  async function submitForm() {
    if (!orgId) return;
    const amount = Number(form.amount);
    if (!form.title.trim()) {
      setModalError('Sarlavha kiriting');
      return;
    }
    if (!amount || amount <= 0) {
      setModalError('Summani kiriting');
      return;
    }
    const quantityM3 = form.quantityM3.trim() ? Number(form.quantityM3) : null;
    if (form.category === 'FUEL' && form.quantityM3.trim() && (!quantityM3 || quantityM3 <= 0)) {
      setModalError('Metan hajmini to‘g‘ri kiriting (m³)');
      return;
    }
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
        await api(`/organizations/${orgId}/expenses/${editing.sourceId}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      } else {
        if (form.branchId) body.branchId = form.branchId;
        await api(`/organizations/${orgId}/expenses`, {
          method: 'POST',
          body: JSON.stringify(body),
        });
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
    setExporting(true);
    try {
      const all: ExpenseItem[] = [];
      let pageNo = 1;
      let pages = 1;
      do {
        const res = await api<{ data: ExpenseItem[]; totalPages: number }>(
          `/organizations/${orgId}/expenses?${listParams(pageNo, 200)}`,
        );
        all.push(...(res.data ?? []));
        pages = res.totalPages ?? 1;
        pageNo += 1;
      } while (pageNo <= pages && pageNo <= 5);
      downloadCsv(
        `xarajatlar_${month}`,
        ['Sana', 'Manba', 'Kategoriya', 'Sarlavha', 'Izoh', 'Summa', 'Usul', 'Filial', 'Bog‘lanish', 'Kim'],
        all.map((i) => [
          formatDateTime(i.spentAt),
          SOURCE_LABELS[i.source] ?? i.source,
          CATEGORY_LABELS[i.category] ?? i.category,
          i.title,
          i.description ?? '',
          i.amount,
          i.paymentMethod ? METHOD_LABELS[i.paymentMethod] ?? i.paymentMethod : '',
          i.branchName ?? '',
          i.refLabel ?? '',
          personName(i.createdBy),
        ]),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'CSV yuklanmadi');
    } finally {
      setExporting(false);
    }
  }

  const delta = summary?.deltaPercent ?? null;
  const net = income != null && summary ? income - summary.totalAmount : null;
  const dayPoints = (summary?.byDay ?? []).map((d) => ({
    label: String(Number(d.date.slice(8, 10))),
    value: d.amount,
  }));
  const dayAmounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of summary?.byDay ?? []) {
      if (d.date) map[d.date.slice(0, 10)] = d.amount;
    }
    return map;
  }, [summary]);

  if (!orgId) {
    return <div className="card card-pad">Tashkilot topilmadi</div>;
  }

  return (
    <div>
      <PageHeader
        title="Xarajatlar"
        description={`Umumiy chiqimlar, avtoservis va ish haqi — ${period}`}
        actions={(
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void exportCsv()} disabled={exporting || loading || !total}>
              {exporting ? 'CSV...' : 'CSV'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
              + Xarajat
            </button>
          </>
        )}
      >
        <div className="page-head__stats page-head__stats--row">
          <div className="page-head__stat">
            <strong>{formatSom(summary?.totalAmount ?? 0)} so‘m</strong>
            <span>{isFullMonth ? 'Oy jami' : 'Davr jami'} · {summary?.totalCount ?? 0} ta</span>
          </div>
          <div className="page-head__stat">
            <strong className={delta == null ? undefined : delta > 0 ? 'exp-delta--up' : delta < 0 ? 'exp-delta--down' : undefined}>
              {delta == null ? '—' : formatPercentDelta(delta)}
            </strong>
            <span>
              {delta == null
                ? (isFullMonth ? 'Oldingi oyga nisbatan' : 'Oldingi davrga nisbatan')
                : `Xarajat oldingi ${isFullMonth ? 'oyga' : 'davrga'} nisbatan ${delta > 0 ? 'ko‘p' : delta < 0 ? 'kam' : 'teng'}`}
            </span>
          </div>
          {income != null ? (
            <div className="page-head__stat">
              <strong>{formatSom(income)} so‘m</strong>
              <span>Daromad · {isFullMonth ? 'shu oy' : 'shu davr'}</span>
            </div>
          ) : (
            <div className="page-head__stat">
              <strong>
                {summary?.byCategory[0]
                  ? CATEGORY_LABELS[summary.byCategory[0].category] ?? summary.byCategory[0].category
                  : '—'}
              </strong>
              <span>Eng katta kategoriya</span>
            </div>
          )}
          {net != null ? (
            <div className="page-head__stat">
              <strong className={net < 0 ? 'exp-delta--up' : undefined}>{formatSom(net)} so‘m</strong>
              <span>Sof (daromad − xarajat)</span>
            </div>
          ) : (
            <div className="page-head__stat">
              <strong>{period}</strong>
              <span>Davr</span>
            </div>
          )}
          <div className="page-head__stat">
            <strong>
              {metanBalance
                ? `${Number(metanBalance.remainingM3).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} m³`
                : '—'}
            </strong>
            <span>
              Metan qoldiq
              {metanBalance
                ? ` · ${Number(metanBalance.usedM3).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}/${Number(metanBalance.purchasedM3).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}`
                : ''}
            </span>
          </div>
        </div>
      </PageHeader>

      <div className="sch-toolbar" style={{ marginBottom: 12 }}>
        <div className="sch-tabs" role="tablist" aria-label="Xarajat bo‘limlari">
          <button type="button" role="tab" className={`sch-tab${tab === 'list' ? ' is-active' : ''}`} onClick={() => setTab('list')}>
            Ro‘yxat{total ? ` (${total})` : ''}
          </button>
          <button type="button" role="tab" className={`sch-tab${tab === 'analysis' ? ' is-active' : ''}`} onClick={() => setTab('analysis')}>
            Tahlil
          </button>
        </div>
        <div className="sch-actions">
          <ReportMonthPicker
            value={month}
            rangeFrom={rangeFrom}
            rangeTo={rangeTo}
            dayAmounts={Object.keys(dayAmounts).length ? dayAmounts : undefined}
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
          >
            Joriy oy
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

      {tab === 'list' && (
        <div className="attendance-top__filters students-filters exp-filters" style={{ marginBottom: 10 }}>
          <select className="select students-filter-select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Kategoriya">
            <option value="">Barcha kategoriya</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <select className="select students-filter-select" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Manba">
            <option value="">Barcha manba</option>
            {SOURCES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <select className="select students-filter-select" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="To‘lov usuli">
            <option value="">Barcha usul</option>
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
          <input
            className="input students-filter-select exp-search"
            type="search"
            placeholder="Sarlavha, izoh, mashina, xodim"
            aria-label="Qidiruv"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {filtersOn && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setCategory('');
                setSource('');
                setMethod('');
                setSearch('');
              }}
            >
              Tozalash
            </button>
          )}
        </div>
      )}

      {tab === 'list' && (
        <DataTable
          footer={totalPages > 1 ? (
            <div className="pay-pager" style={{ margin: 0, border: 'none', padding: 0 }}>
              <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Oldingi</button>
              <span>{page} / {totalPages}</span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Keyingi</button>
            </div>
          ) : undefined}
        >
          <thead>
            <tr>
              <th className="col-no">№</th>
              <th>Sana</th>
              <th>Xarajat</th>
              <th>Kategoriya</th>
              <th>Summa</th>
              <th>Usul</th>
              {showBranchColumn && <th>Filial</th>}
              <th>Kim</th>
              <th style={{ width: 100 }}>Amallar</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={showBranchColumn ? 9 : 8} className="empty empty--loading">Yuklanmoqda...</td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={showBranchColumn ? 9 : 8} className="empty empty--state">
                  {filtersOn
                    ? 'Bu filtr bo‘yicha xarajat topilmadi'
                    : `${period} uchun xarajat yo‘q`}
                </td>
              </tr>
            ) : (
              items.map((item, i) => (
                <tr key={item.id}>
                  <td className="col-no">{(page - 1) * 30 + i + 1}</td>
                  <td className="cell-muted cell-date">{formatDateTime(item.spentAt)}</td>
                  <td>
                    <div className="cell-primary">{item.title}</div>
                    <div className="cell-muted">
                      {SOURCE_LABELS[item.source] ?? item.source}
                      {item.refLabel ? ` · ${item.refLabel}` : ''}
                      {item.description ? ` · ${item.description}` : ''}
                      {item.source === 'VEHICLE_SERVICE' && (
                        <> · <Link href="/avtopark">Avtopark</Link></>
                      )}
                      {item.source === 'PAYROLL' && (
                        <> · <Link href="/payroll">Ish haqi</Link></>
                      )}
                    </div>
                  </td>
                  <td>{CATEGORY_LABELS[item.category] ?? item.category}</td>
                  <td className="cell-money">{exactSom(item.amount)}</td>
                  <td className="cell-muted">{item.paymentMethod ? METHOD_LABELS[item.paymentMethod] ?? item.paymentMethod : '—'}</td>
                  {showBranchColumn && <td className="cell-muted">{item.branchName || '—'}</td>}
                  <td className="cell-muted">{personName(item.createdBy) || '—'}</td>
                  <td>
                    {item.canEdit ? (
                      <RowActions
                        onEdit={() => openEdit(item)}
                        onDelete={() => removeItem(item)}
                        confirmMessage={`«${item.title}» o‘chirilsinmi?`}
                      />
                    ) : (
                      <span
                        className="badge badge-gray"
                        title={item.source === 'PAYROLL' ? 'Ish haqi bo‘limidan avtomatik — o‘sha yerda tahrirlanadi' : 'Avtoparkdan avtomatik — o‘sha yerda tahrirlanadi'}
                      >
                        Avtomatik
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </DataTable>
      )}

      {tab === 'analysis' && (
        <div className="pay-stack">
          <section className="card card-pad">
            <h2 style={{ margin: '0 0 4px', fontSize: 16 }}>Kunlik chiqim</h2>
            <p className="cell-muted" style={{ margin: '0 0 16px' }}>{period} · so‘m</p>
            {dayPoints.every((p) => p.value === 0) ? (
              <div className="empty empty--state">Bu davrda xarajat yo‘q</div>
            ) : (
              <AreaLineChart points={dayPoints} color="#2563eb" height={200} />
            )}
          </section>
          <section className="pay-grid pay-grid--2">
            <div className="card card-pad">
              <h2 style={{ margin: '0 0 16px', fontSize: 16 }}>Kategoriya</h2>
              {(summary?.byCategory.length ?? 0) === 0 ? (
                <div className="empty empty--state">Maʼlumot yo‘q</div>
              ) : (
                <>
                  <DonutChart
                    centerValue={formatSom(summary?.totalAmount ?? 0)}
                    centerLabel="jami"
                    slices={(summary?.byCategory ?? []).map((c) => ({
                      label: CATEGORY_LABELS[c.category] ?? c.category,
                      value: c.amount,
                      color: CATEGORY_COLORS[c.category] ?? '#64748b',
                    }))}
                  />
                  <div style={{ marginTop: 16 }}>
                    <HorizontalBars
                      color="#2563eb"
                      items={(summary?.byCategory ?? []).map((c) => ({
                        label: CATEGORY_LABELS[c.category] ?? c.category,
                        value: c.amount,
                        hint: `${formatSom(c.amount)} · ${c.count}`,
                      }))}
                    />
                  </div>
                </>
              )}
            </div>
            <div className="card card-pad">
              <h2 style={{ margin: '0 0 16px', fontSize: 16 }}>Manba va usul</h2>
              <ul className="pay-stat-list">
                {(summary?.bySource ?? []).map((s) => (
                  <li key={s.source}>
                    <span>{SOURCE_LABELS[s.source] ?? s.source}</span>
                    <em>{s.count} ta</em>
                    <b>{exactSom(s.amount)}</b>
                  </li>
                ))}
                {(summary?.byMethod ?? []).map((m) => (
                  <li key={m.method}>
                    <span>{METHOD_LABELS[m.method] ?? m.method}</span>
                    <em>{m.count} ta</em>
                    <b>{exactSom(m.amount)}</b>
                  </li>
                ))}
                {(summary?.bySource.length ?? 0) === 0 && <li><span>Maʼlumot yo‘q</span></li>}
              </ul>
            </div>
          </section>
        </div>
      )}

      {modalOpen && (
        <Modal
          title={editing ? 'Xarajatni tahrirlash' : 'Yangi xarajat'}
          subtitle="Avtoservis va ish haqi o‘z bo‘limidan keladi. Bu yerda qo‘lda kiritilgan chiqim saqlanadi."
          onClose={() => setModalOpen(false)}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Bekor</button>
              <button type="button" className="btn btn-primary" onClick={() => void submitForm()} disabled={saving}>
                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </>
          )}
        >
          {modalError && <div className="alert alert-error">{modalError}</div>}
          <FormSection title="Asosiy">
            <FormRow>
              <div>
                <label className="field-label">Kategoriya</label>
                <select className="select" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                  {CATEGORIES.filter((c) => c.value !== 'SALARY').map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">To‘lov usuli</label>
                <select className="select" value={form.paymentMethod} onChange={(e) => setForm((f) => ({ ...f, paymentMethod: e.target.value }))}>
                  {METHODS.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>
            </FormRow>
            <FormRow>
              <div>
                <label className="field-label">Sarlavha</label>
                <input className="input" value={form.title} maxLength={200} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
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
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step="0.1"
                    value={form.quantityM3}
                    onChange={(e) => setForm((f) => ({ ...f, quantityM3: e.target.value }))}
                    placeholder="Masalan: 100"
                  />
                  <small className="field-hint">Oldindan to‘langan metan — keyin servisda mashinalarga taqsimlanadi</small>
                </div>
                <div>
                  <label className="field-label">Quyish shaxobchasi</label>
                  <select
                    className="select"
                    value={form.fuelLocationId}
                    onChange={(e) => setForm((f) => ({ ...f, fuelLocationId: e.target.value }))}
                  >
                    <option value="">Tanlanmagan</option>
                    {fuelLocations.map((loc) => (
                      <option key={loc.id} value={loc.id}>{loc.name}</option>
                    ))}
                  </select>
                </div>
              </FormRow>
            )}
            <FormRow>
              <div>
                <label className="field-label">Sana</label>
                <input className="input" type="date" value={form.spentAt} onChange={(e) => setForm((f) => ({ ...f, spentAt: e.target.value }))} />
              </div>
              {branches.length > 1 ? (
                <div>
                  <label className="field-label">Filial</label>
                  <select className="select" value={form.branchId} onChange={(e) => setForm((f) => ({ ...f, branchId: e.target.value }))}>
                    <option value="">Butun tashkilot</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="field-label">Izoh</label>
                  <input className="input" value={form.description} maxLength={2000} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
                </div>
              )}
            </FormRow>
            {branches.length > 1 && (
              <div>
                <label className="field-label">Izoh</label>
                <textarea className="input" rows={3} value={form.description} maxLength={2000} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
              </div>
            )}
          </FormSection>
        </Modal>
      )}
    </div>
  );
}
