'use client';

import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { PersonCell } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { ROLE_LABELS } from '@/lib/permissions';
import { formatLabel, normalizePosition } from '@/lib/format-text';
import { formatDateTime } from '@/lib/csv';
import { PayrollMassPayModal, type MassPayStaffRow } from '@/components/PayrollMassPayModal';

export interface StaffPayRow extends MassPayStaffRow {
  phone?: string;
}

export interface StaffPayoutItem {
  id: string;
  staffId: string;
  firstName: string;
  lastName: string;
  amount: number;
  method: string;
  note?: string | null;
  paidAt: string;
}

type PayoutMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'OTHER';

const METHODS: Array<{ value: PayoutMethod; label: string }> = [
  { value: 'CASH', label: 'Naqd' },
  { value: 'CARD', label: 'Karta' },
  { value: 'TRANSFER', label: 'O‘tkazma' },
  { value: 'OTHER', label: 'Boshqa' },
];

const METHOD_LABEL: Record<string, string> = Object.fromEntries(METHODS.map((m) => [m.value, m.label]));

function money(v: number) {
  return `${Math.round(v).toLocaleString('ru-RU')} so‘m`;
}

export function StaffPayPanel({
  orgId,
  year,
  month,
  monthLabel,
  branchId,
  rows,
  payouts,
  loading,
  onChanged,
  mode = 'all',
}: {
  orgId: string;
  year: number;
  month: number;
  monthLabel: string;
  branchId?: string;
  rows: StaffPayRow[];
  payouts: StaffPayoutItem[];
  loading: boolean;
  onChanged: () => void;
  mode?: 'all' | 'balances' | 'payouts';
}) {
  const [q, setQ] = useState('');
  const [onlyDue, setOnlyDue] = useState(true);
  const [payTarget, setPayTarget] = useState<StaffPayRow | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayoutMethod>('CASH');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const dueCount = rows.filter((r) => (r.remainingAmount ?? 0) > 0).length;

  const visible = useMemo(() => {
    const query = q.trim().toLowerCase();
    return rows
      .filter((r) => (onlyDue ? (r.remainingAmount ?? 0) > 0 : true))
      .filter((r) => {
        if (!query) return true;
        const name = `${r.firstName} ${r.lastName}`.toLowerCase();
        const role = (ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role).toLowerCase();
        return name.includes(query) || (r.phone ?? '').includes(query) || role.includes(query) || (r.position ?? '').toLowerCase().includes(query);
      })
      .sort((a, b) => (b.remainingAmount ?? 0) - (a.remainingAmount ?? 0));
  }, [rows, q, onlyDue]);

  function openPay(row: StaffPayRow) {
    if ((row.remainingAmount ?? 0) <= 0) return;
    setPayTarget(row);
    setAmount(String(Math.round(row.remainingAmount)));
    setMethod('CASH');
    setNote('');
    setError('');
  }

  async function submitPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    const remaining = payTarget.remainingAmount ?? 0;
    const value = Math.round(Number(amount) || remaining);
    if (value <= 0) {
      setError('Summani kiriting');
      return;
    }
    if (value > remaining + 1) {
      setError(`Maksimum: ${money(remaining)}`);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api(`/organizations/${orgId}/staff/${payTarget.staffId}/payroll/payouts`, {
        method: 'POST',
        body: JSON.stringify({
          amount: value,
          method,
          note: note.trim() || undefined,
          periodYear: year,
          periodMonth: month,
        }),
      });
      setPayTarget(null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'To‘lov saqlanmadi');
    } finally {
      setSaving(false);
    }
  }

  async function submitBulk(payload: { staffIds: string[]; method: PayoutMethod; note?: string }) {
    if (!payload.staffIds.length) return;
    setBulkBusy(true);
    setError('');
    try {
      await api(`/organizations/${orgId}/payroll/payouts/bulk`, {
        method: 'POST',
        body: JSON.stringify({
          periodYear: year,
          periodMonth: month,
          method: payload.method,
          note: payload.note,
          staffIds: payload.staffIds,
          ...(branchId ? { branchId } : {}),
        }),
      });
      setBulkOpen(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ommaviy to‘lov xatosi');
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <div className="pay-stack">
      {(mode === 'all' || mode === 'balances') && (
      <div className="card pay-panel">
        <div className="pay-panel__head">
          <div>
            <h2>Xodim qoldiqlari</h2>
            <p>{monthLabel} · qoldiqni to‘liq yoki qisman berish</p>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${dueCount > 0 ? 'btn-primary' : 'btn-secondary'}`}
            disabled={dueCount === 0 || bulkBusy}
            onClick={() => setBulkOpen(true)}
          >
            Qoldiqlarni berish{dueCount > 0 ? ` (${dueCount})` : ''}
          </button>
        </div>
        <div className="attendance-top__filters students-filters exp-filters" style={{ marginBottom: 12 }}>
          <input
            className="input students-filter-select exp-search"
            type="search"
            placeholder="Ism, telefon, lavozim"
            aria-label="Xodim qidiruv"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button
            type="button"
            className={`exp-chip${onlyDue ? ' is-active' : ''}`}
            onClick={() => setOnlyDue((v) => !v)}
          >
            Faqat qoldig‘i bor
          </button>
        </div>
        {error && !payTarget && <div className="alert alert-error">{error}</div>}
        <div className="pay-table-wrap">
          <table className="pay-table">
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Xodim</th>
                <th>Lavozim</th>
                <th>Hisoblangan</th>
                <th>Berilgan</th>
                <th>Qoldiq</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((r, i) => {
                const due = (r.remainingAmount ?? 0) > 0;
                return (
                  <tr key={r.staffId}>
                    <td className="col-no">{i + 1}</td>
                    <td>
                      <PersonCell name={`${r.firstName} ${r.lastName}`} />
                    </td>
                    <td>{normalizePosition(r.position || ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] || r.role)}</td>
                    <td>{money(r.netPay)}</td>
                    <td className="cell-muted">{(r.paidAmount ?? 0) > 0 ? money(r.paidAmount) : '—'}</td>
                    <td>{due ? <span className="pay-debt">{money(r.remainingAmount)}</span> : <span className="cell-muted">0</span>}</td>
                    <td>
                      {due ? (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => openPay(r)}>
                          Berish
                        </button>
                      ) : (r.paidAmount ?? 0) > 0 ? (
                        <span className="cell-muted">Berilgan</span>
                      ) : (
                        <span className="cell-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!loading && visible.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty empty--state">
                    {onlyDue ? 'Beriladigan qoldiq yo‘q' : 'Xodim topilmadi'}
                  </td>
                </tr>
              )}
              {loading && visible.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty empty--loading">Yuklanmoqda…</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {(mode === 'all' || mode === 'payouts') && (
      <div className="card pay-panel">
        <div className="pay-panel__head">
          <div>
            <h2>Berilgan ish haqi</h2>
            <p>{monthLabel} · {payouts.length} ta yozuv</p>
          </div>
        </div>
        <div className="pay-table-wrap">
          <table className="pay-table">
            <thead>
              <tr>
                <th className="col-no">№</th>
                <th>Xodim</th>
                <th>Summa</th>
                <th>Usul</th>
                <th>Sana</th>
                <th>Izoh</th>
              </tr>
            </thead>
            <tbody>
              {payouts.map((p, i) => (
                <tr key={p.id}>
                  <td className="col-no">{i + 1}</td>
                  <td>
                    <PersonCell name={`${p.firstName} ${p.lastName}`} />
                  </td>
                  <td><strong>{money(p.amount)}</strong></td>
                  <td>{METHOD_LABEL[p.method] ?? p.method}</td>
                  <td className="cell-muted">{formatDateTime(p.paidAt)}</td>
                  <td className="cell-muted">{p.note || '—'}</td>
                </tr>
              ))}
              {!loading && payouts.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty empty--state">Bu oy xodimga to‘lov yozilmagan</td>
                </tr>
              )}
              {loading && payouts.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty empty--loading">Yuklanmoqda…</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {payTarget && (
        <Modal
          title={`Ish haqi — ${payTarget.firstName} ${payTarget.lastName}`}
          subtitle={`${monthLabel} · qoldiq ${money(payTarget.remainingAmount)}`}
          onClose={() => { if (!saving) setPayTarget(null); }}
          closeDisabled={saving}
          size="sm"
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setPayTarget(null)} disabled={saving}>Yopish</button>
              <button type="submit" form="staff-pay-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saqlanmoqda...' : 'Berish'}
              </button>
            </>
          )}
        >
          {error && <div className="alert alert-error">{error}</div>}
          <form id="staff-pay-form" className="svc-form" onSubmit={(e) => void submitPay(e)}>
            <p className="form-modal__hint">
              Hisoblangan {money(payTarget.netPay)} · berilgan {money(payTarget.paidAmount ?? 0)}
            </p>
            <div>
              <label className="field-label">Summa (so‘m)</label>
              <MoneyInput value={amount} onChange={setAmount} />
            </div>
            <div>
              <label className="field-label">Usul</label>
              <select className="select" value={method} onChange={(e) => setMethod(e.target.value as PayoutMethod)}>
                {METHODS.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label">Izoh</label>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Masalan: sentabr oyi" />
            </div>
          </form>
        </Modal>
      )}

      <PayrollMassPayModal
        open={bulkOpen}
        rows={rows}
        periodLabel={monthLabel}
        busy={bulkBusy}
        onClose={() => { if (!bulkBusy) setBulkOpen(false); }}
        onSubmit={submitBulk}
      />
    </div>
  );
}
