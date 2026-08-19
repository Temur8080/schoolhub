'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api, getUser } from '@/lib/api';
import { PageHeader, StatusBadge } from '@/components/ui/PageHeader';
import { PersonCell } from '@/components/ui/DataTable';
import { FormSection, Modal } from '@/components/ui/Modal';
import { useBranchContext } from '@/lib/branch-context';
import { formatSom } from '@/components/charts/Charts';
import { downloadCsv, formatDateTime, formatMonthUz, localMonthValue, localToday, monthRange } from '@/lib/csv';
import { statusLabel } from '@/lib/status-labels';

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

type TabId = 'debtors' | 'payments' | 'stats';

const PROVIDERS = [
  { value: 'CASH', label: 'Naqd' },
  { value: 'CARD', label: 'Karta' },
  { value: 'PAYME', label: 'Payme' },
  { value: 'CLICK', label: 'Click' },
  { value: 'UZUM', label: 'Uzum' },
  { value: 'UZUM_NASIYA', label: 'Uzum Nasiya' },
] as const;

const PROVIDER_LABELS: Record<string, string> = Object.fromEntries(PROVIDERS.map((p) => [p.value, p.label]));

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'debtors', label: 'Qarzdorlar' },
  { id: 'payments', label: "To'lovlar" },
  { id: 'stats', label: 'Statistika' },
];

export default function PaymentsPage() {
  const user = getUser();
  const orgId = user?.organizationId;
  const { activeBranchId } = useBranchContext();

  const [tab, setTab] = useState<TabId>('debtors');
  const [month, setMonth] = useState(localMonthValue);
  const [status, setStatus] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { from, to } = useMemo(() => monthRange(month), [month]);

  const [payments, setPayments] = useState<Payment[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [debtors, setDebtors] = useState<Debtor[]>([]);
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

  const [pickerOpen, setPickerOpen] = useState(false);
  const [studentQ, setStudentQ] = useState('');
  const [studentHits, setStudentHits] = useState<StudentHit[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);

  const loadSummaryAndDebtors = useCallback(() => {
    if (!orgId) return;
    const rangeParams = new URLSearchParams({ from, to });
    if (activeBranchId) rangeParams.set('branchId', activeBranchId);
    const debtorsParams = activeBranchId
      ? `?branchId=${encodeURIComponent(activeBranchId)}`
      : '';
    Promise.all([
      api<Summary>(`/organizations/${orgId}/payments/summary?${rangeParams.toString()}`),
      api<Debtor[]>(`/organizations/${orgId}/payments/debtors${debtorsParams}`),
    ])
      .then(([s, d]) => {
        setSummary(s);
        setDebtors(d);
      })
      .catch((e) => {
        console.error(e);
        setError(e instanceof Error ? e.message : 'Maʼlumot yuklanmadi');
      });
  }, [orgId, from, to, activeBranchId]);

  const loadPayments = useCallback(() => {
    if (!orgId) return;
    setLoading(true);
    setError('');
    setPayments([]);
    setTotal(0);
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
        setError(e instanceof Error ? e.message : 'Toʻlovlar yuklanmadi');
        setPayments([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [orgId, page, from, to, status, providerFilter, search, activeBranchId]);

  useEffect(() => {
    loadSummaryAndDebtors();
  }, [loadSummaryAndDebtors]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  useEffect(() => {
    setPage(1);
  }, [month, status, providerFilter, search, activeBranchId]);

  function changeMonth(next: string) {
    setMonth(next);
    setPage(1);
    setPayments([]);
    setTotal(0);
    setSummary(null);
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
        loadSummaryAndDebtors();
        return;
      }
      setPayFor(null);
      loadPayments();
      loadSummaryAndDebtors();
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'Xatolik');
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    if (tab === 'debtors') {
      downloadCsv(
        `qarzdorlar_${localToday()}`,
        ["O'quvchi", 'Telefon', 'Guruh', 'Jami kurs', "To'langan", 'Qarz'],
        debtors.map((d) => [
          `${d.firstName} ${d.lastName}`,
          d.phone ?? '',
          d.group?.name ?? '',
          d.totalFee ?? '',
          d.paidAmount ?? '',
          d.debt,
        ]),
      );
      return;
    }
    downloadCsv(
      `tolovlar_${month}`,
      ['Sana', "O'quvchi", 'Telefon', 'Guruh', 'Summa', 'Usul', 'Holat', 'Izoh'],
      payments.map((p) => [
        formatDateTime(p.paidAt ?? p.createdAt),
        `${p.student.firstName} ${p.student.lastName}`,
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
        description="Qarzdorlar, to‘lov tarixi va moliyaviy ko‘rsatkichlar"
        actions={
          <div className="pay-header-actions">
            <button type="button" className="btn btn-secondary" onClick={exportCsv} disabled={loading}>
              CSV yuklab olish
            </button>
            <button
              type="button"
              className="btn btn-primary"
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
        }
      />

      <section className="pay-kpi-row">
        <div className="pay-kpi pay-kpi--green">
          <span>Oy daromadi</span>
          <strong>{formatSom(summary?.completedAmount ?? 0)} so‘m</strong>
          <small>{summary?.completedCount ?? 0} ta to‘lov</small>
        </div>
        <div className="pay-kpi pay-kpi--rose">
          <span>Umumiy qarz</span>
          <strong>{formatSom(totalDebt)} so‘m</strong>
          <small>{summary?.debtorsCount ?? debtors.length} qarzdor</small>
        </div>
        <div className="pay-kpi pay-kpi--amber">
          <span>Kutilayotgan</span>
          <strong>{summary?.pendingCount ?? 0}</strong>
          <small>onlayn / jarayonda</small>
        </div>
        <div className="pay-kpi pay-kpi--sky">
          <span>Tanlangan oy</span>
          <strong className="pay-kpi__period">{formatMonthUz(month)}</strong>
          <small>
            {from} — {to}
          </small>
        </div>
      </section>

      <section className="pay-toolbar card">
        <div className="pay-toolbar__filters">
          <label>
            <span>Oy</span>
            <input
              type="month"
              value={month}
              onChange={(e) => changeMonth(e.target.value || localMonthValue())}
            />
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => changeMonth(localMonthValue())}
            disabled={month === localMonthValue()}
          >
            Joriy oy
          </button>
          {tab === 'payments' && (
            <>
              <label>
                <span>Holat</span>
                <select value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">Hammasi</option>
                  <option value="COMPLETED">To‘langan</option>
                  <option value="PENDING">Kutilmoqda</option>
                  <option value="FAILED">Muvaffaqiyatsiz</option>
                  <option value="REFUNDED">Qaytarilgan</option>
                </select>
              </label>
              <label>
                <span>Usul</span>
                <select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)}>
                  <option value="">Hammasi</option>
                  {PROVIDERS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="pay-toolbar__search">
                <span>Qidiruv</span>
                <input
                  type="search"
                  placeholder="Ism yoki telefon"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              loadSummaryAndDebtors();
              loadPayments();
            }}
          >
            Yangilash
          </button>
        </div>
      </section>

      <nav className="pay-tabs" aria-label="To‘lov bo‘limlari">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`pay-tabs__btn${tab === t.id ? ' is-active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'debtors' && debtors.length > 0 ? ` (${debtors.length})` : ''}
          </button>
        ))}
      </nav>

      {error && !payFor && <div className="alert alert-error">{error}</div>}
      {loading && tab === 'payments' && !payments.length && <div className="empty">Yuklanmoqda…</div>}

      {tab === 'debtors' && (
        <div className="card pay-panel">
          <div className="pay-panel__head">
            <div>
              <h2>Qarzdorlar</h2>
              <p>Faol o‘quvchilar — kurs to‘lovi qoldig‘i</p>
            </div>
          </div>
          {debtors.length === 0 ? (
            <div className="empty" style={{ padding: 24 }}>
              Qarzdorlar yo‘q
            </div>
          ) : (
            <div className="pay-table-wrap">
              <table className="pay-table">
                <thead>
                  <tr>
                    <th>O‘quvchi</th>
                    <th>Guruh</th>
                    <th>Jami / to‘langan</th>
                    <th>Qarz</th>
                    <th>Amal</th>
                  </tr>
                </thead>
                <tbody>
                  {debtors.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <PersonCell name={`${d.firstName} ${d.lastName}`} sub={d.phone} />
                      </td>
                      <td>{d.group?.name || '—'}</td>
                      <td className="cell-muted">
                        {formatSom(d.totalFee ?? d.debt + (d.paidAmount ?? 0))} / {formatSom(d.paidAmount ?? 0)}
                      </td>
                      <td>
                        <span className="pay-debt">{formatSom(d.debt)} so‘m</span>
                      </td>
                      <td>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => openPay(d)}>
                          To‘lov
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'payments' && (
        <div className="card pay-panel">
          <div className="pay-panel__head">
            <div>
              <h2>To‘lovlar tarixi</h2>
              <p>
                {formatMonthUz(month)} · {total} ta yozuv · sahifa {page}/{totalPages}
              </p>
            </div>
          </div>
          <div className="pay-table-wrap">
            <table className="pay-table">
              <thead>
                <tr>
                  <th>O‘quvchi</th>
                  <th>Summa</th>
                  <th>Usul</th>
                  <th>Holat</th>
                  <th>Sana</th>
                  <th>Izoh</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <PersonCell
                        name={`${p.student.firstName} ${p.student.lastName}`}
                        sub={p.student.group?.name || p.student.phone}
                      />
                    </td>
                    <td>
                      <strong>{formatSom(Number(p.amount))} so‘m</strong>
                    </td>
                    <td>{PROVIDER_LABELS[p.provider] ?? statusLabel(p.provider)}</td>
                    <td>
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="cell-muted">{formatDateTime(p.paidAt ?? p.createdAt)}</td>
                    <td className="cell-muted">{p.description || '—'}</td>
                  </tr>
                ))}
                {!payments.length && !loading && (
                  <tr>
                    <td colSpan={6} className="empty">
                      {formatMonthUz(month)} oyida to‘lov yo‘q — tarix 0 dan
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

      {tab === 'stats' && (
        <div className="pay-stack">
          <section className="pay-grid pay-grid--2">
            <div className="card pay-panel">
              <div className="pay-panel__head">
                <h2>Holat bo‘yicha</h2>
              </div>
              {(summary?.byStatus ?? []).length === 0 ? (
                <div className="empty">Maʼlumot yoʻq</div>
              ) : (
                <ul className="pay-stat-list">
                  {summary!.byStatus.map((s) => (
                    <li key={s.status}>
                      <span>{statusLabel(s.status)}</span>
                      <b>{s.count}</b>
                      <em>{formatSom(s.amount)} so‘m</em>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="card pay-panel">
              <div className="pay-panel__head">
                <h2>To‘lov usuli</h2>
                <p>Faqat yakunlangan</p>
              </div>
              {(summary?.byProvider ?? []).length === 0 ? (
                <div className="empty">Maʼlumot yoʻq</div>
              ) : (
                <ul className="pay-stat-list">
                  {summary!.byProvider.map((p) => (
                    <li key={p.provider}>
                      <span>{PROVIDER_LABELS[p.provider] ?? statusLabel(p.provider)}</span>
                      <b>{p.count}</b>
                      <em>{formatSom(p.amount)} so‘m</em>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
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
              {studentHits.map((s) => {
                const debt = Math.max(0, Number(s.totalFee || 0) - Number(s.paidAmount || 0));
                return (
                  <button key={s.id} type="button" className="pay-student-hit" onClick={() => pickStudent(s)}>
                    <PersonCell name={`${s.firstName} ${s.lastName}`} sub={s.phone} />
                    <span className={debt > 0 ? 'pay-debt' : 'cell-muted'}>
                      {debt > 0 ? `${formatSom(debt)} so‘m qarz` : 'Qarz yo‘q'}
                    </span>
                  </button>
                );
              })}
              {studentQ.trim().length >= 2 && !searchingStudents && studentHits.length === 0 && (
                <div className="empty">Topilmadi</div>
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
          title={`To‘lov — ${payFor.firstName} ${payFor.lastName}`}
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
              <input
                className="input"
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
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
