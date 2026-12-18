'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { DataTable, PersonCell } from '@/components/ui/DataTable';
import { SearchInput, Toolbar } from '@/components/ui/PageHeader';
import { Modal } from '@/components/ui/Modal';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { ROLE_LABELS } from '@/lib/permissions';
import { formatLabel, normalizePosition, formatPersonDisplay, byPersonName } from '@/lib/format-text';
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
  toolbarExtra,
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
  /** Toolbar ichiga qo'shimcha element (masalan, oy tanlash) */
  toolbarExtra?: ReactNode;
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
      .sort(byPersonName);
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
      <DataTable
        toolbar={(
          <Toolbar
            end={(
              <button
                type="button"
                className={`btn btn-sm ${dueCount > 0 ? 'btn-primary' : 'btn-secondary'}`}
                disabled={dueCount === 0 || bulkBusy}
                onClick={() => setBulkOpen(true)}
              >
                <span>Qoldiqlarni berish{dueCount > 0 ? ` (${dueCount})` : ''}</span>
              </button>
            )}
          >
            <SearchInput value={q} onChange={setQ} placeholder="Ism, telefon, lavozim…" />
            {toolbarExtra}
            <button
              type="button"
              className={`fin-toggle${onlyDue ? ' is-active' : ''}`}
              aria-pressed={onlyDue}
              onClick={() => setOnlyDue((v) => !v)}
            >
              Faqat qoldig‘i bor
            </button>
          </Toolbar>
        )}
        footer={(
          <div className="pager">
            <span className="pager__info">
              {monthLabel} · {visible.length} ta xodim · qoldiqni to‘liq yoki qisman berish mumkin
            </span>
          </div>
        )}
      >
        <thead>
          <tr>
            <th className="col-no">№</th>
            <th>Xodim</th>
            <th>Lavozim</th>
            <th>Hisoblangan</th>
            <th>Berilgan</th>
            <th>Qoldiq</th>
            <th>Amal</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((r, i) => {
            const due = (r.remainingAmount ?? 0) > 0;
            return (
              <tr key={r.staffId}>
                <td className="col-no">{i + 1}</td>
                <td>
                  <PersonCell name={formatPersonDisplay(r)} />
                </td>
                <td>{normalizePosition(r.position || ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] || r.role)}</td>
                <td className="cell-money">{money(r.netPay)}</td>
                <td className="cell-muted">{(r.paidAmount ?? 0) > 0 ? money(r.paidAmount) : '—'}</td>
                <td>{due ? <span className="pay-debt">{money(r.remainingAmount)}</span> : <span className="cell-muted">0</span>}</td>
                <td>
                  {due ? (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openPay(r)}>
                      Berish
                    </button>
                  ) : (r.paidAmount ?? 0) > 0 ? (
                    <span className="badge badge-green">Berilgan</span>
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
      </DataTable>
      )}

      {error && !payTarget && <div className="alert alert-error">{error}</div>}

      {(mode === 'all' || mode === 'payouts') && (
      <DataTable
        toolbar={toolbarExtra ? <Toolbar>{toolbarExtra}</Toolbar> : undefined}
        footer={(
          <div className="pager">
            <span className="pager__info">
              {monthLabel} · {payouts.length} ta yozuv · jami {money(payouts.reduce((s, p) => s + (p.amount ?? 0), 0))}
            </span>
          </div>
        )}
      >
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
                <PersonCell name={formatPersonDisplay(p)} />
              </td>
              <td className="cell-money"><strong>{money(p.amount)}</strong></td>
              <td>{METHOD_LABEL[p.method] ?? p.method}</td>
              <td className="cell-muted cell-date">{formatDateTime(p.paidAt)}</td>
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
      </DataTable>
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
