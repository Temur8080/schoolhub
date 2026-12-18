'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, getUser } from '@/lib/api';
import { FilterSelect, PageHeader, SearchInput, StatusBadge, Toolbar, type HeaderStat, type HeaderTab } from '@/components/ui/PageHeader';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { FormSection, Modal } from '@/components/ui/Modal';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { PeriodRange, monthList } from '@/components/ui/MonthSwitcher';
import { InvoiceStatusBadge, type InvoiceRow } from '@/components/BillingPanel';
import { useBranchContext } from '@/lib/branch-context';
import { formatSom } from '@/components/charts/Charts';
import { downloadXlsx, formatDate, formatDateTime, formatMonthUz, localMonthValue, monthRange } from '@/lib/csv';
import { statusLabel } from '@/lib/status-labels';
import { byPersonName, formatPersonDisplay } from '@/lib/format-text';
import { ProviderBadge } from '@/lib/payment-providers';
import { formatMoney } from '@/lib/format';
import { ToolbarDownloadButton } from '@/components/ui/ToolbarIcons';
import './payments2.css';

type TabId = 'classes' | 'debtors' | 'history';

interface ClassRow {
  groupId: string;
  name: string;
  students: number;
  invoices: number;
  billed: number;
  paid: number;
  debt: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
}

interface Overview {
  period: string;
  totals: { invoices: number; billed: number; paid: number; debt: number; paidCount: number; partialCount: number; unpaidCount: number };
  classes: ClassRow[];
}

interface Summary {
  completedAmount: number;
  completedCount: number;
  pendingCount: number;
  debtorsCount: number;
  totalDebt: number;
}

interface Payment {
  id: string;
  amount: string | number;
  provider: string;
  status: string;
  paidAt: string | null;
  createdAt?: string;
  description?: string | null;
  student: { id: string; firstName: string; lastName: string; phone?: string; group?: { name: string } | null };
}

interface Debtor {
  id: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  debt: number;
  totalFee?: number;
  paidAmount?: number;
  group?: { name: string } | null;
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

const FINANCE_ROLES = ['DIRECTOR', 'MODERATOR', 'ACCOUNTANT'];

const PROVIDERS = [
  { value: 'CASH', label: 'Naqd' },
  { value: 'CARD', label: 'Karta' },
  { value: 'PAYME', label: 'Payme' },
  { value: 'CLICK', label: 'Click' },
  { value: 'UZUM', label: 'Uzum' },
  { value: 'UZUM_NASIYA', label: 'Uzum Nasiya' },
] as const;
const PROVIDER_LABELS: Record<string, string> = Object.fromEntries(PROVIDERS.map((p) => [p.value, p.label]));

/** Bir necha oy obzorini bitta qilib jamlaydi (davr rejimi). */
function mergeOverviews(list: Overview[]): Overview {
  const totals = { invoices: 0, billed: 0, paid: 0, debt: 0, paidCount: 0, partialCount: 0, unpaidCount: 0 };
  const byGroup = new Map<string, ClassRow>();
  for (const o of list) {
    for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += o.totals[k];
    for (const c of o.classes) {
      const prev = byGroup.get(c.groupId);
      if (!prev) { byGroup.set(c.groupId, { ...c }); continue; }
      prev.students = Math.max(prev.students, c.students);
      prev.invoices += c.invoices; prev.billed += c.billed; prev.paid += c.paid; prev.debt += c.debt;
      prev.paidCount += c.paidCount; prev.partialCount += c.partialCount; prev.unpaidCount += c.unpaidCount;
    }
  }
  return { period: list[0]?.period ?? '', totals, classes: [...byGroup.values()] };
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function Progress({ value }: { value: number }) {
  const tone = value >= 80 ? 'good' : value >= 40 ? 'mid' : 'low';
  return (
    <span className={`fin-progress fin-progress--${tone}`} title={`${value}% yig‘ildi`}>
      <span className="fin-progress__bar"><span style={{ width: `${Math.min(100, value)}%` }} /></span>
      <b>{value}%</b>
    </span>
  );
}

export default function PaymentsPage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const isFinance = FINANCE_ROLES.includes(user?.role ?? '');
  const { activeBranchId } = useBranchContext();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [tab, setTab] = useState<TabId>(() => {
    const t = searchParams.get('tab');
    return t === 'debtors' || t === 'history' ? t : 'classes';
  });
  /** Kunlar oralig'i (YYYY-MM-DD), standart — joriy oy. */
  const [range, setRange] = useState(() => monthRange(localMonthValue()));
  const { from, to } = range;
  // Hisoblar oylik: davr tegib o'tgan barcha oylar olinadi, kirimlar esa aniq kunlar bo'yicha
  const months = useMemo(() => monthList(from.slice(0, 7), to.slice(0, 7)), [from, to]);
  const monthsKey = months.join(',');
  const isRange = months.length > 1;
  const monthsLabel = isRange ? `${formatMonthUz(months[0])} – ${formatMonthUz(months[months.length - 1])}` : formatMonthUz(months[0]);
  const periodLabel = `${formatDate(from)} – ${formatDate(to)}`;
  const branchQs = activeBranchId ? `&branchId=${encodeURIComponent(activeBranchId)}` : '';

  const [overview, setOverview] = useState<Overview | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Sinflar
  const [classQuery, setClassQuery] = useState('');
  const [onlyDebt, setOnlyDebt] = useState(false);
  const [openClass, setOpenClass] = useState<string | null>(null);
  const [classInvoices, setClassInvoices] = useState<Record<string, InvoiceRow[]>>({});
  const [generating, setGenerating] = useState(false);

  // Qarzdorlar
  const [debtors, setDebtors] = useState<Debtor[] | null>(null);
  const [debtQuery, setDebtQuery] = useState('');
  const [debtClass, setDebtClass] = useState('');
  const [reminding, setReminding] = useState(false);

  // Kirimlar tarixi
  const [payments, setPayments] = useState<Payment[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [search, setSearch] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);

  // To‘lov oynalari
  const [pickerOpen, setPickerOpen] = useState(false);
  const [studentQ, setStudentQ] = useState('');
  const [studentHits, setStudentHits] = useState<StudentHit[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [payFor, setPayFor] = useState<Debtor | null>(null);
  const [amount, setAmount] = useState('');
  const [provider, setProvider] = useState('CASH');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [paymentUrl, setPaymentUrl] = useState('');
  const [modalError, setModalError] = useState('');
  // O'quvchining barcha to'lovlari (Batafsil oynasi)
  const [detail, setDetail] = useState<{ id: string; name: string; group: string } | null>(null);
  const [detailRows, setDetailRows] = useState<Payment[] | null>(null);
  const [detailError, setDetailError] = useState('');
  function openDetail(student: { id: string; firstName: string; lastName: string }, group: string) {
    setDetail({ id: student.id, name: formatPersonDisplay(student), group });
    setDetailRows(null);
    setDetailError('');
    api<{ data: Payment[] }>(`/organizations/${orgId}/payments?studentId=${student.id}&limit=200`)
      .then((r) => setDetailRows(r.data ?? []))
      .catch((e) => setDetailError(e instanceof Error ? e.message : 'To‘lovlar yuklanmadi'));
  }

  const loadOverview = useCallback(() => {
    if (!orgId) return;
    setOverview(null);
    setClassInvoices({});
    Promise.all([
      Promise.all(monthsKey.split(',').map((m) => api<Overview>(`/organizations/${orgId}/billing/overview?period=${m}${branchQs}`))),
      api<Summary>(`/organizations/${orgId}/payments/summary?from=${from}&to=${to}${branchQs}`),
    ])
      .then(([list, s]) => { setOverview(mergeOverviews(list)); setSummary(s); })
      .catch((e) => setError(e instanceof Error ? e.message : 'Maʼlumot yuklanmadi'));
  }, [orgId, monthsKey, from, to, branchQs]);

  const loadDebtors = useCallback(() => {
    if (!orgId) return;
    api<Debtor[]>(`/organizations/${orgId}/payments/debtors${branchQs ? `?${branchQs.slice(1)}` : ''}`)
      .then(setDebtors)
      .catch((e) => setError(e instanceof Error ? e.message : 'Qarzdorlar yuklanmadi'));
  }, [orgId, branchQs]);

  const loadHistory = useCallback((silent = false) => {
    if (!orgId) return;
    if (!silent) setHistoryLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: '30', from, to });
    if (status) params.set('status', status);
    if (providerFilter) params.set('provider', providerFilter);
    if (search.trim()) params.set('q', search.trim());
    if (activeBranchId) params.set('branchId', activeBranchId);
    api<{ data: Payment[]; total: number; totalPages: number }>(`/organizations/${orgId}/payments?${params}`)
      .then((p) => {
        setPayments(p.data ?? []);
        setTotal(p.total ?? 0);
        setTotalPages(p.totalPages || 1);
      })
      .catch((e) => { if (!silent) setError(e instanceof Error ? e.message : 'To‘lovlar yuklanmadi'); })
      .finally(() => setHistoryLoading(false));
  }, [orgId, page, from, to, status, providerFilter, search, activeBranchId]);

  const loadClassInvoices = useCallback((groupId: string) => {
    if (!orgId) return;
    Promise.all(monthsKey.split(',').map((m) => api<{ items: InvoiceRow[] }>(`/organizations/${orgId}/billing/invoices?period=${m}&groupId=${groupId}&limit=500`)))
      .then((list) => setClassInvoices((m) => ({ ...m, [groupId]: list.flatMap((r) => r.items ?? []).sort((x, y) => byPersonName(x.student ?? {}, y.student ?? {}) || x.period.localeCompare(y.period)) })))
      .catch((e) => setError(e instanceof Error ? e.message : 'Hisoblar yuklanmadi'));
  }, [orgId, monthsKey]);

  useEffect(() => { loadOverview(); }, [loadOverview]);
  useEffect(() => { if (tab === 'debtors' && !debtors) loadDebtors(); }, [tab, debtors, loadDebtors]);
  useEffect(() => { setDebtors(null); }, [activeBranchId]);
  useEffect(() => { if (tab === 'history') loadHistory(); }, [tab, loadHistory]);
  useEffect(() => { setPage(1); }, [from, to, status, providerFilter, search, activeBranchId]);
  useEffect(() => { if (openClass && !classInvoices[openClass]) loadClassInvoices(openClass); }, [openClass, classInvoices, loadClassInvoices]);

  // Onlayn to‘lovlar tasdiqlanishi bilan tarix o‘zi yangilansin
  useEffect(() => {
    if (tab !== 'history') return;
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') loadHistory(true); }, 30_000);
    return () => window.clearInterval(t);
  }, [tab, loadHistory]);

  // `?new=1` — to‘lov qabul qilish oynasi, `?tab=…` — kerakli tab
  useEffect(() => {
    const qTab = searchParams.get('tab');
    const qNew = searchParams.get('new') === '1';
    if (!qTab && !qNew) return;
    if (qNew) openPicker();
    router.replace('/payments');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, router]);

  function refreshAll() {
    loadOverview();
    if (debtors) loadDebtors();
    if (tab === 'history') loadHistory();
  }

  function openPicker() {
    setPickerOpen(true);
    setStudentQ('');
    setStudentHits([]);
    setModalError('');
  }

  function openPay(d: Debtor, suggested?: number) {
    setPayFor(d);
    setAmount(String(suggested ?? d.debt ?? ''));
    setProvider('CASH');
    setDescription('');
    setModalError('');
    setPaymentUrl('');
    setPickerOpen(false);
  }

  async function searchStudents(q: string) {
    setStudentQ(q);
    if (!orgId || q.trim().length < 2) { setStudentHits([]); return; }
    setSearchingStudents(true);
    try {
      const params = new URLSearchParams({ q: q.trim(), limit: '12' });
      if (activeBranchId) params.set('branchId', activeBranchId);
      const res = await api<{ data: StudentHit[] } | StudentHit[]>(`/organizations/${orgId}/students?${params}`);
      setStudentHits(Array.isArray(res) ? res : res.data ?? []);
    } catch {
      setStudentHits([]);
    } finally {
      setSearchingStudents(false);
    }
  }

  async function submitPayment() {
    if (!orgId || !payFor) return;
    const value = Number(amount);
    if (!value || value <= 0) { setModalError('Summani kiriting'); return; }
    setSaving(true);
    setModalError('');
    try {
      const res = await api<{ paymentUrl?: string }>(`/organizations/${orgId}/payments`, {
        method: 'POST',
        body: JSON.stringify({ studentId: payFor.id, amount: value, provider, description: description.trim() || undefined }),
      });
      if (res.paymentUrl) setPaymentUrl(res.paymentUrl);
      else setPayFor(null);
      refreshAll();
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'Xatolik');
    } finally {
      setSaving(false);
    }
  }

  async function generateInvoices() {
    if (!orgId) return;
    setGenerating(true);
    try {
      const r = await api<{ created: number }>(`/organizations/${orgId}/billing/generate`, { method: 'POST', body: JSON.stringify({ period: months[0] }) });
      setNotice(r.created ? `${monthsLabel} uchun ${r.created} ta hisob yaratildi` : 'Yangi hisob yaratilmadi: oylik to‘lov belgilangan o‘quvchi topilmadi');
      loadOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Hisoblar yaratilmadi');
    } finally {
      setGenerating(false);
    }
  }

  async function remindDebtors() {
    if (!orgId) return;
    if (!window.confirm('Muddati o‘tgan qarzi bor o‘quvchilarning vasiylariga SMS eslatma yuborilsinmi?')) return;
    setReminding(true);
    try {
      const r = await api<{ sent: number; skipped: number; debtors: number }>(`/organizations/${orgId}/billing/reminders`, { method: 'POST', body: JSON.stringify({ overdueOnly: true }) });
      setNotice(`${r.sent} ta SMS yuborildi${r.skipped ? ` · ${r.skipped} ta telefon raqami yo‘q` : ''}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Eslatma yuborilmadi');
    } finally {
      setReminding(false);
    }
  }

  // ---------- hosilalar ----------
  const t = overview?.totals;
  const collectedPct = t ? pct(t.paid, t.billed) : 0;
  const classQ = classQuery.trim().toLowerCase();
  const visibleClasses = useMemo(() => (overview?.classes ?? [])
    .filter((c) => c.invoices > 0 || c.students > 0)
    .filter((c) => !onlyDebt || c.debt > 0)
    .filter((c) => !classQ || c.name.toLowerCase().includes(classQ)), [overview, onlyDebt, classQ]);

  const debtQ = debtQuery.trim().toLowerCase();
  const debtClassNames = useMemo(() => [...new Set((debtors ?? []).map((d) => d.group?.name ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'uz', { numeric: true })), [debtors]);
  const visibleDebtors = useMemo(() => (debtors ?? [])
    .filter((d) => !debtClass || (d.group?.name ?? '') === debtClass)
    .filter((d) => !debtQ || formatPersonDisplay(d).toLowerCase().includes(debtQ) || (d.phone ?? '').includes(debtQ))
    .sort(byPersonName), [debtors, debtClass, debtQ]);
  const visibleDebtSum = visibleDebtors.reduce((s, d) => s + d.debt, 0);

  function exportCsv() {
    if (tab === 'classes') {
      downloadXlsx(`sinflar-tolov_${from}_${to}`, ['Sinf', "O'quvchi", 'Hisoblangan', "Yig'ildi", 'Qarz', "Yig'ilish %", "To'liq", 'Qisman', "To'lanmagan"],
        visibleClasses.map((c) => [c.name, c.students, Math.round(c.billed), Math.round(c.paid), Math.round(c.debt), pct(c.paid, c.billed), c.paidCount, c.partialCount, c.unpaidCount]));
    } else if (tab === 'debtors') {
      downloadXlsx(`qarzdorlar_${from}_${to}`, ["O'quvchi", 'Telefon', 'Sinf', 'Hisoblangan', "To'langan", 'Qarz'],
        visibleDebtors.map((d) => [formatPersonDisplay(d), d.phone ?? '', d.group?.name ?? '', Math.round(d.totalFee ?? 0), Math.round(d.paidAmount ?? 0), Math.round(d.debt)]));
    } else {
      downloadXlsx(`kirimlar_${from}_${to}`, ['Sana', "O'quvchi", 'Telefon', 'Sinf', 'Summa', 'Usul', 'Holat', 'Izoh'],
        payments.map((p) => [formatDateTime(p.paidAt ?? p.createdAt), formatPersonDisplay(p.student), p.student.phone ?? '', p.student.group?.name ?? '', Number(p.amount), PROVIDER_LABELS[p.provider] ?? p.provider, statusLabel(p.status), p.description ?? '']));
    }
  }

  const stats: HeaderStat[] = [
    {
      label: 'Hisoblangan',
      value: formatSom(t?.billed ?? 0),
      hint: t ? `${t.invoices} ta oylik hisob${isRange ? ` · ${monthsLabel}` : ''}` : '…',
      tone: 'primary',
      active: tab === 'classes' && !onlyDebt,
      onClick: () => { setTab('classes'); setOnlyDebt(false); },
    },
    {
      label: 'Yig‘ildi',
      value: formatSom(t?.paid ?? 0),
      hint: t ? `${collectedPct}% · ${t.paidCount} ta to‘liq` : '…',
      tone: 'success',
    },
    {
      label: 'Davr qarzi',
      value: formatSom(t?.debt ?? 0),
      hint: t ? `${t.unpaidCount + t.partialCount} o‘quvchi to‘lamagan` : '…',
      tone: 'warning',
      active: tab === 'classes' && onlyDebt,
      onClick: () => { setTab('classes'); setOnlyDebt(true); },
    },
    {
      label: 'Umumiy qarz',
      value: formatSom(summary?.totalDebt ?? 0),
      hint: summary ? `${summary.debtorsCount} qarzdor · barcha oylar` : '…',
      tone: 'danger',
      active: tab === 'debtors',
      onClick: () => setTab('debtors'),
    },
    {
      label: 'Kassaga tushdi',
      value: formatSom(summary?.completedAmount ?? 0),
      hint: summary ? `${summary.completedCount} ta to‘lov${summary.pendingCount ? ` · ${summary.pendingCount} kutilmoqda` : ''}` : '…',
      tone: 'info',
      active: tab === 'history',
      onClick: () => setTab('history'),
    },
  ];

  const tabs: HeaderTab<TabId>[] = [
    { value: 'classes', label: 'Sinflar bo‘yicha', count: overview ? visibleClasses.length : null },
    { value: 'debtors', label: 'Qarzdorlar', count: summary?.debtorsCount ?? null },
    { value: 'history', label: 'Kirimlar tarixi', count: tab === 'history' ? total : summary?.completedCount ?? null },
  ];

  return (
    <PageShell className="page-shell--payments">
      <PageHeader
        title="To‘lovlar"
        description={`${periodLabel} · o‘quvchilardan tushum va qarzdorlik`}
        actions={(
          <>
            <PeriodRange value={range} onChange={setRange} />
            <ToolbarDownloadButton label="Excelga yuklab olish" onClick={exportCsv} />
            <button type="button" className="btn btn-primary" onClick={openPicker}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
              <span>To‘lov qabul qilish</span>
            </button>
          </>
        )}
        stats={stats}
        tabs={tabs}
        tab={tab}
        onTab={setTab}
      />

      <PageBody>
        {error && !payFor && <div className="alert alert-error" style={{ marginBottom: 12 }} onClick={() => setError('')}>{error}</div>}
        {notice && <div className="alert alert-success" style={{ marginBottom: 12 }} onClick={() => setNotice('')}>{notice}</div>}

        {tab === 'classes' && (
          <DataTable
            mobileCards={false}
            toolbar={(
              <Toolbar end={(classQuery || onlyDebt) ? <button type="button" className="tb__clear" onClick={() => { setClassQuery(''); setOnlyDebt(false); }}>Filtrlarni tozalash</button> : undefined}>
                <SearchInput value={classQuery} onChange={setClassQuery} placeholder="Sinf nomi…" />
                <button type="button" className={`fin-toggle${onlyDebt ? ' is-active' : ''}`} aria-pressed={onlyDebt} onClick={() => setOnlyDebt((v) => !v)}>
                  Faqat qarzi borlar
                </button>
              </Toolbar>
            )}
            footer={(
              <div className="pager">
                <span className="pager__info">
                  {monthsLabel} oylik hisoblari · {visibleClasses.length} ta sinf · sinfni bosib o‘quvchilarni oching
                </span>
              </div>
            )}
          >
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Sinf</th>
                <th>O‘quvchi</th>
                <th className="num">Hisoblangan</th>
                <th className="num">Yig‘ildi</th>
                <th className="num">Qarz</th>
                <th>Yig‘ilish</th>
                <th>To‘liq / qisman / yo‘q</th>
              </tr>
            </thead>
            <tbody>
              {!overview && <tr><td colSpan={8} className="empty empty--loading">Yuklanmoqda…</td></tr>}
              {overview && t?.invoices === 0 && (
                <tr>
                  <td colSpan={8} className="empty empty--state">
                    <div className="fin-empty">
                      <strong>{monthsLabel} uchun oylik hisoblar hali yaratilmagan</strong>
                      {isFinance && !isRange && (
                        <button type="button" className="btn btn-primary btn-sm" disabled={generating} onClick={() => void generateInvoices()}>
                          {generating ? 'Yaratilmoqda…' : 'Oylik hisoblarni yaratish'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
              {overview && (t?.invoices ?? 0) > 0 && visibleClasses.map((c, i) => {
                const open = openClass === c.groupId;
                const rows = classInvoices[c.groupId];
                return (
                  <Fragment key={c.groupId}>
                    <tr className={`pay-group-row${open ? ' is-open' : ''}`} onClick={() => setOpenClass(open ? null : c.groupId)}>
                      <td className="col-no">{i + 1}</td>
                      <td>
                        <span className="fin-group-name">
                          <span className={`fin-caret${open ? ' is-open' : ''}`} aria-hidden>›</span>
                          <strong>{c.name}</strong>
                        </span>
                      </td>
                      <td>{c.students}</td>
                      <td className="num cell-money">{formatMoney(c.billed)}</td>
                      <td className="num cell-money">{formatMoney(c.paid)}</td>
                      <td className="num">{c.debt > 0 ? <span className="pay-debt">{formatMoney(c.debt)}</span> : <span className="cell-muted">0</span>}</td>
                      <td><Progress value={pct(c.paid, c.billed)} /></td>
                      <td>
                        <span className="fin-counts">
                          <span className="fin-counts__ok">{c.paidCount}</span>
                          <span className="fin-counts__mid">{c.partialCount}</span>
                          <span className="fin-counts__bad">{c.unpaidCount}</span>
                        </span>
                      </td>
                    </tr>
                    {open && !rows && <tr className="pay-group-sub"><td colSpan={8} className="cell-muted">Yuklanmoqda…</td></tr>}
                    {open && rows?.length === 0 && <tr className="pay-group-sub"><td colSpan={8} className="cell-muted">Bu sinfda {monthsLabel} uchun hisob yo‘q</td></tr>}
                    {open && rows?.map((inv, si) => (
                      <tr key={inv.id} className="pay-group-sub">
                        <td className="col-no">{si + 1}</td>
                        <td colSpan={2}>
                          <PersonCell name={inv.student ? formatPersonDisplay(inv.student) : '—'} sub={isRange ? formatMonthUz(inv.period) : inv.student?.phone ?? undefined} />
                        </td>
                        <td className="num cell-money">{formatMoney(inv.amount)}</td>
                        <td className="num cell-money">{formatMoney(inv.paidAmount)}</td>
                        <td className="num">{inv.remaining > 0 ? <span className="pay-debt">{formatMoney(inv.remaining)}</span> : <span className="cell-muted">0</span>}</td>
                        <td><InvoiceStatusBadge status={inv.status} overdue={inv.overdue} /></td>
                        <td>
                          <span className="pay-row-actions">
                          {inv.student && (
                            <button
                              type="button"
                              className="btn btn-sm pay-detail-btn"
                              onClick={(e) => { e.stopPropagation(); openDetail(inv.student!, c.name); }}
                            >
                              Batafsil
                            </button>
                          )}
                          {inv.remaining > 0 && inv.student && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                openPay({ id: inv.student!.id, firstName: inv.student!.firstName, lastName: inv.student!.lastName, phone: inv.student!.phone, debt: inv.remaining, group: { name: c.name } }, inv.remaining);
                              }}
                            >
                              To‘lov
                            </button>
                          )}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
              {overview && (t?.invoices ?? 0) > 0 && visibleClasses.length === 0 && (
                <tr><td colSpan={8} className="empty empty--state">Bu filtr bo‘yicha sinf topilmadi</td></tr>
              )}
            </tbody>
          </DataTable>
        )}

        {tab === 'debtors' && (
          <DataTable
            toolbar={(
              <Toolbar end={isFinance ? (
                <button type="button" className="btn btn-sm pay-sms-btn" disabled={reminding} onClick={() => void remindDebtors()}>
                  {reminding ? 'Yuborilmoqda…' : 'SMS eslatma yuborish'}
                </button>
              ) : undefined}>
                <SearchInput value={debtQuery} onChange={setDebtQuery} placeholder="Ism yoki telefon…" />
                <FilterSelect label="Sinf" value={debtClass} onChange={setDebtClass}>
                  <option value="">Barchasi</option>
                  {debtClassNames.map((n) => <option key={n} value={n}>{n}</option>)}
                </FilterSelect>
              </Toolbar>
            )}
            footer={(
              <div className="pager">
                <span className="pager__info">
                  {visibleDebtors.length} ta qarzdor · jami {formatMoney(visibleDebtSum)} · eng katta qarz tepada
                </span>
              </div>
            )}
          >
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>O‘quvchi</th>
                <th>Sinf</th>
                <th className="num">Hisoblangan</th>
                <th className="num">To‘langan</th>
                <th className="num">Qarz</th>
                <th className="pay-actions-col">Amallar</th>
              </tr>
            </thead>
            <tbody>
              {!debtors && <tr><td colSpan={7} className="empty empty--loading">Yuklanmoqda…</td></tr>}
              {visibleDebtors.map((d, i) => (
                <tr key={d.id}>
                  <td className="col-no">{i + 1}</td>
                  <td><PersonCell name={formatPersonDisplay(d)} sub={d.phone ?? undefined} /></td>
                  <td className="cell-muted">{d.group?.name ?? '—'}</td>
                  <td className="num cell-money">{formatMoney(d.totalFee ?? 0)}</td>
                  <td className="num cell-money">{formatMoney(d.paidAmount ?? 0)}</td>
                  <td className="num"><span className="pay-debt">{formatMoney(d.debt)}</span></td>
                  <td className="pay-actions-col">
                    <span className="row-actions">
                      <Link href={`/students/${d.id}`} className="btn btn-ghost btn-sm" prefetch={false}>Profil</Link>
                      <button type="button" className="btn btn-sm pay-detail-btn" onClick={() => openDetail(d, d.group?.name ?? '—')}>Batafsil</button>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => openPay(d)}>To‘lov</button>
                    </span>
                  </td>
                </tr>
              ))}
              {debtors && visibleDebtors.length === 0 && (
                <tr><td colSpan={7} className="empty empty--state">{debtors.length === 0 ? 'Qarzdor o‘quvchi yo‘q' : 'Bu filtr bo‘yicha topilmadi'}</td></tr>
              )}
            </tbody>
          </DataTable>
        )}

        {tab === 'history' && (
          <DataTable
            toolbar={(
              <Toolbar end={(status || providerFilter || search) ? <button type="button" className="tb__clear" onClick={() => { setStatus(''); setProviderFilter(''); setSearch(''); }}>Filtrlarni tozalash</button> : undefined}>
                <SearchInput value={search} onChange={setSearch} placeholder="Ism yoki telefon…" />
                <FilterSelect label="Holat" value={status} onChange={setStatus}>
                  <option value="">Barchasi</option>
                  <option value="COMPLETED">To‘langan</option>
                  <option value="PENDING">Kutilmoqda</option>
                  <option value="FAILED">Muvaffaqiyatsiz</option>
                  <option value="REFUNDED">Qaytarilgan</option>
                </FilterSelect>
                <FilterSelect label="Usul" value={providerFilter} onChange={setProviderFilter}>
                  <option value="">Barchasi</option>
                  {PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </FilterSelect>
              </Toolbar>
            )}
            footer={(
              <div className="pager">
                <span className="pager__info">{periodLabel} · {total} ta yozuv{historyLoading ? ' · yuklanmoqda…' : ''}</span>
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
                <th>O‘quvchi</th>
                <th className="num">Summa</th>
                <th>Usul</th>
                <th>Holat</th>
                <th>Izoh</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p, i) => (
                <tr key={p.id}>
                  <td className="col-no">{(page - 1) * 30 + i + 1}</td>
                  <td className="cell-muted cell-date">{formatDateTime(p.paidAt ?? p.createdAt)}</td>
                  <td><PersonCell name={formatPersonDisplay(p.student) || 'Tashqi to‘lov'} sub={p.student?.group?.name ?? undefined} /></td>
                  <td className="num cell-money">{formatMoney(Number(p.amount))}</td>
                  <td><ProviderBadge provider={p.provider} /></td>
                  <td><StatusBadge status={p.status} /></td>
                  <td className="cell-muted">{p.description || '—'}</td>
                </tr>
              ))}
              {historyLoading && !payments.length && <tr><td colSpan={7} className="empty empty--loading">Yuklanmoqda…</td></tr>}
              {!historyLoading && !payments.length && (
                <tr><td colSpan={7} className="empty empty--state">{periodLabel} uchun to‘lov topilmadi</td></tr>
              )}
            </tbody>
          </DataTable>
        )}
      </PageBody>

      {detail && (
        <Modal
          title={detail.name}
          subtitle={`${detail.group} · barcha to‘lovlar tarixi`}
          size="lg"
          onClose={() => setDetail(null)}
          autoFocus={false}
        >
          {detailError && <div className="alert alert-error">{detailError}</div>}
          {!detailError && !detailRows && <div className="empty empty--loading">Yuklanmoqda…</div>}
          {detailRows && detailRows.length === 0 && <div className="empty empty--state">Bu o‘quvchi hali to‘lov qilmagan</div>}
          {detailRows && detailRows.length > 0 && (() => {
            const done = detailRows.filter((p) => p.status === 'COMPLETED');
            const sum = done.reduce((a, p) => a + Number(p.amount), 0);
            return (
              <>
                <div className="pay-detail__sum">
                  <span>{done.length} ta to‘lov</span>
                  <strong>{formatMoney(sum)}</strong>
                </div>
                <div className="pay-detail__list">
                  <table className="table">
                    <thead>
                      <tr>
                        <th className="col-no">№</th>
                        <th>Sana</th>
                        <th className="num">Summa</th>
                        <th>Usul</th>
                        <th>Holat</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailRows.map((p, i) => (
                        <tr key={p.id}>
                          <td className="col-no">{i + 1}</td>
                          <td>{formatDateTime(p.paidAt ?? p.createdAt)}{p.description ? <div className="cell-muted">{p.description}</div> : null}</td>
                          <td className="num cell-money">{formatMoney(Number(p.amount))}</td>
                          <td><ProviderBadge provider={p.provider} /></td>
                          <td><StatusBadge status={p.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}
        </Modal>
      )}

      {pickerOpen && (
        <Modal title="O‘quvchi tanlash" subtitle="Ism yoki telefon bo‘yicha qidiring." onClose={() => setPickerOpen(false)}>
          <FormSection title="Qidiruv">
            <input className="input" autoFocus placeholder="Ism yoki telefon (kamida 2 belgi)" value={studentQ} onChange={(e) => void searchStudents(e.target.value)} />
            {searchingStudents && <p className="form-modal__hint">Qidirilmoqda…</p>}
            <div className="pay-student-hits">
              {studentHits.map((s, i) => {
                const debt = Math.max(0, Number(s.totalFee || 0) - Number(s.paidAmount || 0));
                return (
                  <button
                    key={s.id}
                    type="button"
                    className="pay-student-hit"
                    onClick={() => openPay({ id: s.id, firstName: s.firstName, lastName: s.lastName, phone: s.phone, debt, totalFee: Number(s.totalFee || 0), paidAmount: Number(s.paidAmount || 0), group: s.group ?? undefined })}
                  >
                    <span className="list-no">{i + 1}</span>
                    <PersonCell name={formatPersonDisplay(s)} sub={s.group?.name ?? undefined} />
                    <span className={debt > 0 ? 'pay-debt' : 'cell-muted'}>{debt > 0 ? `${formatSom(debt)} qarz` : 'Qarz yo‘q'}</span>
                  </button>
                );
              })}
              {studentQ.trim().length >= 2 && !searchingStudents && studentHits.length === 0 && <div className="empty empty--state">Topilmadi</div>}
            </div>
          </FormSection>
        </Modal>
      )}

      {payFor && (
        <Modal
          title={`To‘lov — ${formatPersonDisplay(payFor)}`}
          subtitle={payFor.debt > 0 ? `Qarz: ${formatMoney(payFor.debt)}` : 'Qarzi yo‘q — oldindan to‘lov'}
          onClose={() => setPayFor(null)}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setPayFor(null)} disabled={saving}>Bekor</button>
              <button type="button" className="btn btn-primary" onClick={() => void submitPayment()} disabled={saving}>
                {saving ? 'Saqlanmoqda…' : provider === 'CASH' || provider === 'CARD' ? 'Qabul qilish' : 'To‘lov havolasini yaratish'}
              </button>
            </>
          )}
        >
          {modalError && <div className="alert alert-error">{modalError}</div>}
          <FormSection title="To‘lov">
            <p className="form-modal__hint">
              {[payFor.group?.name, payFor.phone].filter(Boolean).join(' · ')}
              {' · '}<Link href={`/students/${payFor.id}`} prefetch={false}>Profil</Link>
            </p>
            <div>
              <label className="field-label">Summa</label>
              <MoneyInput value={amount} onChange={setAmount} />
            </div>
            <div>
              <label className="field-label">Usul</label>
              <div className="fin-seg" role="radiogroup" aria-label="To‘lov usuli">
                {PROVIDERS.map((p) => (
                  <button key={p.value} type="button" role="radio" aria-checked={provider === p.value} className={`fin-seg__btn${provider === p.value ? ' is-active' : ''}`} onClick={() => setProvider(p.value)}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="field-label">Izoh (ixtiyoriy)</label>
              <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Masalan: dekabr oyi uchun" />
            </div>
          </FormSection>
          {paymentUrl && (
            <FormSection title="To‘lov havolasi">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input className="input" readOnly value={paymentUrl} style={{ flex: 1, fontSize: 12 }} />
                <button type="button" className="btn btn-secondary" onClick={() => void navigator.clipboard.writeText(paymentUrl)}>Nusxa</button>
                <a className="btn btn-primary" href={paymentUrl} target="_blank" rel="noreferrer">Ochish</a>
              </div>
              <p className="form-modal__hint">O‘quvchiga yuboring. To‘lov tasdiqlangach holat o‘zi yangilanadi.</p>
            </FormSection>
          )}
        </Modal>
      )}
    </PageShell>
  );
}
