'use client';

import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ROLE_LABELS } from '@/lib/permissions';
import { formatPersonDisplay } from '@/lib/format-text';

export type MassPayStaffRow = {
  staffId: string;
  firstName: string;
  lastName: string;
  role: string;
  position?: string | null;
  branchName?: string | null;
  netPay: number;
  paidAmount: number;
  remainingAmount: number;
  salaryPeriod?: string;
};

type PayoutMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'OTHER';

const PAYOUT_METHODS: Array<{ value: PayoutMethod; label: string }> = [
  { value: 'CASH', label: 'Naqd' },
  { value: 'CARD', label: 'Karta' },
  { value: 'TRANSFER', label: 'O‘tkazma' },
  { value: 'OTHER', label: 'Boshqa' },
];

function money(v: number) {
  return `${Math.round(v).toLocaleString('ru-RU')} so‘m`;
}

export function PayrollMassPayModal({
  open,
  rows,
  periodLabel,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  rows: MassPayStaffRow[];
  periodLabel: string;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    staffIds: string[];
    method: PayoutMethod;
    note?: string;
  }) => Promise<void> | void;
}) {
  const [onlyDebtors, setOnlyDebtors] = useState(true);
  const [method, setMethod] = useState<PayoutMethod>('CASH');
  const [note, setNote] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');

  const visibleRows = useMemo(() => {
    const list = onlyDebtors
      ? rows.filter((r) => (r.remainingAmount ?? 0) > 0)
      : [...rows];
    return list.sort(
      (a, b) =>
        (b.remainingAmount ?? 0) - (a.remainingAmount ?? 0) ||
        `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'uz'),
    );
  }, [rows, onlyDebtors]);

  useEffect(() => {
    if (!open) return;
    setOnlyDebtors(true);
    setMethod('CASH');
    setNote('');
    setError('');
    setSelected(
      rows.filter((r) => (r.remainingAmount ?? 0) > 0).map((r) => r.staffId),
    );
  }, [open, rows]);

  useEffect(() => {
    if (!open) return;
    const ids = new Set(visibleRows.map((r) => r.staffId));
    setSelected((prev) => prev.filter((id) => ids.has(id)));
  }, [open, visibleRows]);

  const selectedRows = useMemo(
    () => visibleRows.filter((r) => selected.includes(r.staffId) && (r.remainingAmount ?? 0) > 0),
    [visibleRows, selected],
  );

  const total = selectedRows.reduce((s, r) => s + (r.remainingAmount ?? 0), 0);
  const allPayableIds = visibleRows
    .filter((r) => (r.remainingAmount ?? 0) > 0)
    .map((r) => r.staffId);
  const allSelected =
    allPayableIds.length > 0 && allPayableIds.every((id) => selected.includes(id));

  function toggleAll() {
    if (allSelected) {
      setSelected((prev) => prev.filter((id) => !allPayableIds.includes(id)));
    } else {
      setSelected((prev) => Array.from(new Set([...prev, ...allPayableIds])));
    }
  }

  function toggleOne(id: string, remaining: number) {
    if (remaining <= 0) return;
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function submit() {
    if (!selectedRows.length) {
      setError('Kamida bitta xodimni tanlang');
      return;
    }
    setError('');
    await onSubmit({
      staffIds: selectedRows.map((r) => r.staffId),
      method,
      note: note.trim() || undefined,
    });
  }

  if (!open) return null;

  return (
    <Modal
      title="Qoldiqlarni berish"
      subtitle={`${periodLabel} · tanlanganlarga to‘liq qoldiq beriladi`}
      onClose={onClose}
      size="lg"
      maxWidth={720}
      closeDisabled={busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Bekor
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void submit()}
            disabled={busy || selectedRows.length === 0}
          >
            {busy ? 'Berilmoqda...' : `Berish · ${money(total)}`}
          </button>
        </>
      }
    >
      {error ? <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div> : null}

      <div className="mass-pay-summary">
        <div className="mass-pay-summary__card">
          <span>Tanlangan</span>
          <strong>{selectedRows.length} ta</strong>
        </div>
        <div className="mass-pay-summary__card">
          <span>Jami qoldiq</span>
          <strong>{money(total)}</strong>
        </div>
        <div className="mass-pay-summary__card">
          <span>Ro‘yxatda</span>
          <strong>{visibleRows.length} ta</strong>
        </div>
      </div>

      <div className="mass-pay-filters">
        <label className="mass-pay-check">
          <input
            type="checkbox"
            checked={onlyDebtors}
            onChange={(e) => setOnlyDebtors(e.target.checked)}
            disabled={busy}
          />
          Faqat qarzdorlar
        </label>
        <label className="field-label mass-pay-field">
          Usul
          <select
            className="select"
            value={method}
            onChange={(e) => setMethod(e.target.value as PayoutMethod)}
            disabled={busy}
          >
            {PAYOUT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </label>
        <label className="field-label mass-pay-field mass-pay-field--grow">
          Izoh
          <input
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ixtiyoriy"
            disabled={busy}
          />
        </label>
      </div>

      <div className="mass-pay-list-head">
        <label className="mass-pay-check">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={toggleAll}
            disabled={busy || allPayableIds.length === 0}
          />
          Barchasini tanlash
        </label>
        <span className="cell-muted">{allPayableIds.length} ta beriladi</span>
      </div>

      <div className="mass-pay-list">
        {visibleRows.length === 0 ? (
          <p className="cell-muted" style={{ margin: 0 }}>Xodimlar topilmadi</p>
        ) : (
          visibleRows.map((r, i) => {
            const canPay = (r.remainingAmount ?? 0) > 0;
            const checked = selected.includes(r.staffId);
            return (
              <label
                key={r.staffId}
                className={`mass-pay-item${checked ? ' is-selected' : ''}${!canPay ? ' is-disabled' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={checked && canPay}
                  disabled={busy || !canPay}
                  onChange={() => toggleOne(r.staffId, r.remainingAmount ?? 0)}
                />
                <div className="mass-pay-item__main">
                  <strong>
                    <span className="list-no">{i + 1}</span>
                    {formatPersonDisplay(r)}
                  </strong>
                  <span>
                    {r.position || (ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role)}
                    {r.branchName ? ` · ${r.branchName}` : ''}
                  </span>
                </div>
                <div className="mass-pay-item__money">
                  <strong className={canPay ? 'is-due' : undefined}>
                    {money(r.remainingAmount ?? 0)}
                  </strong>
                  <span>
                    netto {money(r.netPay)}
                    {(r.paidAmount ?? 0) > 0 ? ` · berilgan ${money(r.paidAmount)}` : ''}
                  </span>
                </div>
              </label>
            );
          })
        )}
      </div>
    </Modal>
  );
}
