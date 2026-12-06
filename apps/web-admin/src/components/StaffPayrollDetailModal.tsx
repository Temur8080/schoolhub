'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { confirmDialog } from '@/components/ui/ConfirmDialog';

type AdjType = 'BONUS' | 'FINE' | 'ADVANCE';

type Adjustment = {
  id: string;
  type: AdjType;
  amount: number;
  reason: string;
  periodYear: number;
  periodMonth: number;
  createdAt: string;
};

type DailyRow = {
  date: string;
  expected: boolean;
  checkInAt: string | null;
  checkOutAt: string | null;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  workedHours: number;
  dayPay: number;
  autoFine: number;
  overtimeBonus: number;
  locationName?: string | null;
};

type PayrollDetailReport = {
  staff: { id: string; firstName: string; lastName: string };
  period: { year: number; month: number };
  calculation: {
    earnedBase: number;
    overtimeBonus: number;
    manualBonuses: number;
    manualFines: number;
    advances?: number;
    bonuses: number;
    fines: number;
    latePenalty: number;
    adjustedTotal?: number;
    netPay: number;
  };
  payout: {
    paidAmount: number;
    remainingAmount: number;
    status: 'UNPAID' | 'PARTIAL' | 'PAID';
  };
  adjustments: Adjustment[];
  daily: DailyRow[];
};

type LedgerDay = {
  date: string;
  earned: number;
  bonus: number;
  fine: number;
  due: number;
  remaining: number;
  lateMin: number;
  earlyLeaveMin: number;
};

type LedgerItem = {
  id?: string;
  date: string;
  amount: number;
  auto: boolean;
  note: string;
  lateMin?: number;
  earlyLeaveMin?: number;
  extraMin?: number;
};

const MONTHS_SHORT = [
  'yan', 'fev', 'mar', 'apr', 'may', 'iyn',
  'iyl', 'avg', 'sen', 'okt', 'noy', 'dek',
];

const MONTHS_FULL = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
  'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr',
];

const WEEKDAYS = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];

const ADJ_LABEL: Record<AdjType, string> = {
  BONUS: 'Bonus',
  FINE: 'Jarima',
  ADVANCE: 'Avans',
};

function money(v: number) {
  return `${Math.round(v).toLocaleString('ru-RU')} so‘m`;
}

function formatDay(dateStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return `${d}-${MONTHS_SHORT[m - 1]}, ${y}`;
}

function dateKeyFromIso(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildMonthGrid(year: number, month: number) {
  const first = new Date(year, month - 1, 1, 12, 0, 0, 0);
  const lastDay = new Date(year, month, 0, 12, 0, 0, 0).getDate();
  const startOffset = (first.getDay() + 6) % 7; // Mon=0
  const cells: Array<{ key: string; date: string | null }> = [];
  for (let i = 0; i < startOffset; i++) cells.push({ key: `empty-start-${i}`, date: null });
  for (let d = 1; d <= lastDay; d++) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ key: date, date });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ key: `empty-end-${cells.length}`, date: null });
  }
  return cells;
}

function shiftMonth(year: number, month: number, delta: number) {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export function StaffPayrollDetailModal({
  orgId,
  staffId,
  staffName,
  year,
  month,
  onClose,
  onChanged,
}: {
  orgId: string;
  staffId: string;
  staffName: string;
  year: number;
  month: number;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [viewYear, setViewYear] = useState(year);
  const [viewMonth, setViewMonth] = useState(month);
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = new Date();
    if (today.getFullYear() === year && today.getMonth() + 1 === month) {
      return `${year}-${String(month).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    }
    return `${year}-${String(month).padStart(2, '0')}-01`;
  });
  const [report, setReport] = useState<PayrollDetailReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [formType, setFormType] = useState<AdjType>('BONUS');
  const [formAmount, setFormAmount] = useState('');
  const [formReason, setFormReason] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    setViewYear(year);
    setViewMonth(month);
  }, [year, month]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await api<PayrollDetailReport>(
        `/organizations/${orgId}/staff/${staffId}/payroll?year=${viewYear}&month=${viewMonth}`,
      );
      setReport(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yuklash xatosi');
    } finally {
      setLoading(false);
    }
  }, [orgId, staffId, viewYear, viewMonth]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setSelectedDate((prev) => {
      if (prev.startsWith(`${viewYear}-${String(viewMonth).padStart(2, '0')}`)) return prev;
      return `${viewYear}-${String(viewMonth).padStart(2, '0')}-01`;
    });
  }, [viewYear, viewMonth]);

  const ledger = useMemo(() => {
    if (!report) {
      return {
        salaryItems: [] as LedgerDay[],
        bonusItems: [] as LedgerItem[],
        fineItems: [] as LedgerItem[],
        advanceItems: [] as LedgerItem[],
        salaryTotal: 0,
        adjustedTotal: 0,
        paidTotal: 0,
        remainingTotal: 0,
        bonusTotal: 0,
        fineTotal: 0,
        advanceTotal: 0,
        netTotal: 0,
        calendarByDate: new Map<string, { due: number; paid: number; remaining: number; settled: boolean }>(),
        calendarCells: buildMonthGrid(viewYear, viewMonth),
      };
    }

    const monthPaid = report.payout.paidAmount;
    const monthRemaining = report.payout.remainingAmount;
    const monthSettled = monthRemaining <= 0 && monthPaid > 0;
    const salaryItems: LedgerDay[] = [];
    const bonusItems: LedgerItem[] = [];
    const fineItems: LedgerItem[] = [];

    for (const day of report.daily ?? []) {
      const earned = Math.max(0, Math.round(day.dayPay || 0));
      const bonus = Math.max(0, Math.round(day.overtimeBonus || 0));
      const fine = Math.max(0, Math.round(day.autoFine || 0));
      if (earned <= 0 && bonus <= 0 && fine <= 0) continue;

      const due = Math.max(0, earned + bonus - fine);
      const remaining = monthSettled ? 0 : due;
      salaryItems.push({
        date: day.date,
        earned,
        bonus,
        fine,
        due,
        remaining,
        lateMin: day.lateMinutes || 0,
        earlyLeaveMin: day.earlyLeaveMinutes || 0,
      });

      if (bonus > 0) {
        bonusItems.push({
          date: day.date,
          amount: bonus,
          auto: true,
          note: 'Ko‘p ishlagan',
          extraMin: day.workedHours ? Math.round(day.workedHours * 60) : undefined,
        });
      }
      if (fine > 0) {
        fineItems.push({
          date: day.date,
          amount: fine,
          auto: true,
          note: 'Kechikish / erta ketish',
          lateMin: day.lateMinutes || 0,
          earlyLeaveMin: day.earlyLeaveMinutes || 0,
        });
      }
    }

    for (const a of report.adjustments ?? []) {
      const date = dateKeyFromIso(a.createdAt) || `${viewYear}-${String(viewMonth).padStart(2, '0')}-01`;
      const item: LedgerItem = {
        id: a.id,
        date,
        amount: Math.round(a.amount),
        auto: false,
        note: a.reason,
      };
      if (a.type === 'BONUS') bonusItems.push(item);
      else if (a.type === 'FINE') fineItems.push(item);
    }

    const advanceItems: LedgerItem[] = (report.adjustments ?? [])
      .filter((a) => a.type === 'ADVANCE')
      .map((a) => ({
        id: a.id,
        date: dateKeyFromIso(a.createdAt) || `${viewYear}-${String(viewMonth).padStart(2, '0')}-01`,
        amount: Math.round(a.amount),
        auto: false,
        note: a.reason,
      }));

    const salaryTotal = Math.round(report.calculation.earnedBase);
    const bonusTotal = Math.round(report.calculation.bonuses);
    const fineTotal = Math.round(
      (report.calculation.fines || 0) + (report.calculation.latePenalty || 0),
    );
    const advanceTotal = Math.round(report.calculation.advances ?? 0);
    const adjustedTotal = Math.round(
      report.calculation.adjustedTotal ?? report.calculation.netPay,
    );

    const calendarByDate = new Map(
      salaryItems.map((x) => [
        x.date,
        {
          due: x.due,
          paid: monthSettled ? x.due : Math.max(0, x.due - x.remaining),
          remaining: x.remaining,
          settled: monthSettled && x.due > 0,
        },
      ]),
    );

    return {
      salaryItems: salaryItems.sort((a, b) => a.date.localeCompare(b.date)),
      bonusItems,
      fineItems,
      advanceItems,
      salaryTotal,
      adjustedTotal,
      paidTotal: monthPaid,
      remainingTotal: monthRemaining,
      bonusTotal,
      fineTotal,
      advanceTotal,
      netTotal: monthRemaining,
      calendarByDate,
      calendarCells: buildMonthGrid(viewYear, viewMonth),
    };
  }, [report, viewYear, viewMonth]);

  function changeMonth(delta: number) {
    const next = shiftMonth(viewYear, viewMonth, delta);
    setViewYear(next.year);
    setViewMonth(next.month);
  }

  function openAdd(type: AdjType) {
    setFormType(type);
    setFormAmount('');
    setFormReason(
      type === 'BONUS' ? 'Qo‘lda bonus' : type === 'FINE' ? 'Qo‘lda jarima' : 'Avans',
    );
    setEditingId(null);
    setFormOpen(true);
  }

  function openEdit(type: AdjType, item: LedgerItem) {
    if (!item.id) return;
    setFormType(type);
    setFormAmount(String(item.amount));
    setFormReason(item.note || '');
    setEditingId(item.id);
    setFormOpen(true);
  }

  async function submitAdjustment(e: FormEvent) {
    e.preventDefault();
    if (!report) return;
    setSaving(true);
    setError('');
    try {
      if (editingId) {
        await api(`/organizations/${orgId}/staff/${staffId}/payroll/adjustments/${editingId}`, {
          method: 'DELETE',
        });
      }
      await api(`/organizations/${orgId}/staff/${staffId}/payroll/adjustments`, {
        method: 'POST',
        body: JSON.stringify({
          type: formType,
          amount: Number(formAmount),
          reason: formReason.trim() || ADJ_LABEL[formType],
          periodYear: viewYear,
          periodMonth: viewMonth,
        }),
      });
      setFormOpen(false);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlash xatosi');
    } finally {
      setSaving(false);
    }
  }

  async function removeAdjustment(id: string) {
    if (!await confirmDialog('O‘chirishni tasdiqlaysizmi?')) return;
    setSaving(true);
    setError('');
    try {
      await api(`/organizations/${orgId}/staff/${staffId}/payroll/adjustments/${id}`, {
        method: 'DELETE',
      });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'O‘chirish xatosi');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={staffName}
      onClose={onClose}
      size="xl"
      maxWidth={980}
      closeDisabled={saving}
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose} disabled={saving}>
          Yopish
        </button>
      }
    >
      {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
      {loading && <p className="cell-muted">Yuklanmoqda...</p>}

      {!loading && report && (
        <div className="payroll-detail">
          <section className="payroll-detail-metrics">
            <div className="payroll-detail-metric">
              <p>Maosh</p>
              <strong>{money(ledger.salaryTotal)}</strong>
            </div>
            <div className="payroll-detail-metric">
              <p>Tuzatilgan</p>
              <strong>{money(ledger.adjustedTotal)}</strong>
            </div>
            <div className="payroll-detail-metric is-ok">
              <p>To‘langan</p>
              <strong>{money(ledger.paidTotal)}</strong>
            </div>
            <div className="payroll-detail-metric">
              <p>Qoldiq</p>
              <strong>{money(ledger.remainingTotal)}</strong>
            </div>
            <div className="payroll-detail-metric">
              <p>Bonus</p>
              <strong>{money(ledger.bonusTotal)}</strong>
            </div>
            <div className="payroll-detail-metric is-danger">
              <p>Jarima</p>
              <strong>{money(ledger.fineTotal)}</strong>
            </div>
            <div className="payroll-detail-metric">
              <p>Avans</p>
              <strong>{money(ledger.advanceTotal)}</strong>
            </div>
            <div className="payroll-detail-metric is-total">
              <p>Jami</p>
              <strong>{money(ledger.netTotal)}</strong>
            </div>
          </section>

          <section className="payroll-detail-grid">
            <article className="payroll-detail-card payroll-detail-card--salary">
              <h4>Maoshlar</h4>
              {ledger.salaryItems.length === 0 ? (
                <p className="payroll-detail-empty">Yozuv yo‘q</p>
              ) : (
                <div className="payroll-detail-list">
                  {[...ledger.salaryItems].reverse().map((item, idx) => {
                    const mainAmount = item.remaining > 0 ? item.remaining : item.due;
                    const showSub =
                      item.bonus > 0 ||
                      item.fine > 0 ||
                      Math.round(item.earned) !== Math.round(mainAmount);
                    return (
                      <div key={`sal-${item.date}`} className="payroll-detail-row">
                        <div>
                          <strong><span className="list-no">{idx + 1}</span>{formatDay(item.date)}</strong>
                          <small>{item.remaining > 0 ? 'Qoldi' : 'To‘langan'}</small>
                        </div>
                        <div className="payroll-detail-row__right payroll-detail-row__right--col">
                          <span>{money(mainAmount)}</span>
                          {showSub ? (
                            <small className="payroll-detail-row__sub">
                              Hisob: {money(item.earned)}
                              {item.bonus > 0 ? ` · +${money(item.bonus)}` : ''}
                              {item.fine > 0 ? ` · −${money(item.fine)}` : ''}
                            </small>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>

            <article className="payroll-detail-card">
              <div className="payroll-detail-card__head">
                <h4>Bonuslar</h4>
                <button
                  type="button"
                  className="payroll-detail-icon-btn"
                  onClick={() => openAdd('BONUS')}
                  aria-label="Bonus qo‘shish"
                  title="Bonus qo‘shish"
                >
                  +
                </button>
              </div>
              {ledger.bonusItems.length === 0 ? (
                <p className="payroll-detail-empty">Yozuv yo‘q</p>
              ) : (
                <div className="payroll-detail-list">
                  {[...ledger.bonusItems].reverse().map((item, idx) => (
                    <div key={`bonus-${item.id || `${item.date}-${idx}`}`} className="payroll-detail-row">
                      <div>
                        <strong><span className="list-no">{idx + 1}</span>{formatDay(item.date)}</strong>
                        <small>
                          {item.auto
                            ? `Avto bonus${item.extraMin ? `: +${item.extraMin} daq` : ''}`
                            : item.note || 'Qo‘lda bonus'}
                        </small>
                      </div>
                      <div className="payroll-detail-row__right">
                        <span>{money(item.amount)}</span>
                        {!item.auto && item.id ? (
                          <>
                            <button
                              type="button"
                              className="payroll-detail-icon-btn"
                              onClick={() => openEdit('BONUS', item)}
                              aria-label="Tahrirlash"
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              className="payroll-detail-icon-btn is-danger"
                              onClick={() => void removeAdjustment(item.id!)}
                              aria-label="O‘chirish"
                            >
                              🗑
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="payroll-detail-card">
              <div className="payroll-detail-card__head">
                <h4>Jarimalar</h4>
                <button
                  type="button"
                  className="payroll-detail-icon-btn"
                  onClick={() => openAdd('FINE')}
                  aria-label="Jarima qo‘shish"
                >
                  +
                </button>
              </div>
              {ledger.fineItems.length === 0 ? (
                <p className="payroll-detail-empty">Yozuv yo‘q</p>
              ) : (
                <div className="payroll-detail-list">
                  {[...ledger.fineItems].reverse().map((item, idx) => (
                    <div
                      key={`fine-${item.id || `${item.date}-${idx}`}`}
                      className="payroll-detail-row is-danger"
                    >
                      <div>
                        <strong><span className="list-no">{idx + 1}</span>{formatDay(item.date)}</strong>
                        <small>
                          {item.auto
                            ? [
                                (item.lateMin || 0) > 0 ? `Kechikish: ${item.lateMin} daq` : '',
                                (item.earlyLeaveMin || 0) > 0
                                  ? `Erta ketish: ${item.earlyLeaveMin} daq`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' / ') || 'Avto jarima'
                            : item.note || 'Qo‘lda jarima'}
                        </small>
                      </div>
                      <div className="payroll-detail-row__right">
                        <span>{money(item.amount)}</span>
                        {!item.auto && item.id ? (
                          <>
                            <button
                              type="button"
                              className="payroll-detail-icon-btn"
                              onClick={() => openEdit('FINE', item)}
                              aria-label="Tahrirlash"
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              className="payroll-detail-icon-btn is-danger"
                              onClick={() => void removeAdjustment(item.id!)}
                              aria-label="O‘chirish"
                            >
                              🗑
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="payroll-detail-card">
              <div className="payroll-detail-card__head">
                <h4>Avanslar</h4>
                <button
                  type="button"
                  className="payroll-detail-icon-btn"
                  onClick={() => openAdd('ADVANCE')}
                  aria-label="Avans qo‘shish"
                >
                  +
                </button>
              </div>
              {ledger.advanceItems.length === 0 ? (
                <p className="payroll-detail-empty">Yozuv yo‘q</p>
              ) : (
                <div className="payroll-detail-list">
                  {[...ledger.advanceItems].reverse().map((item, idx) => (
                    <div key={`adv-${item.id || idx}`} className="payroll-detail-row">
                      <div>
                        <strong><span className="list-no">{idx + 1}</span>{formatDay(item.date)}</strong>
                        <small>{item.note || 'Avans'}</small>
                      </div>
                      <div className="payroll-detail-row__right">
                        <span>{money(item.amount)}</span>
                        {item.id ? (
                          <>
                            <button
                              type="button"
                              className="payroll-detail-icon-btn"
                              onClick={() => openEdit('ADVANCE', item)}
                              aria-label="Tahrirlash"
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              className="payroll-detail-icon-btn is-danger"
                              onClick={() => void removeAdjustment(item.id!)}
                              aria-label="O‘chirish"
                            >
                              🗑
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </section>

          <section className="payroll-detail-calendar">
            <div className="payroll-cal-head">
              <button
                type="button"
                className="payroll-cal-nav"
                onClick={() => changeMonth(-1)}
                aria-label="Oldingi oy"
              >
                {'<'}
              </button>
              <strong>
                {MONTHS_FULL[viewMonth - 1]}, {viewYear}
              </strong>
              <button
                type="button"
                className="payroll-cal-nav"
                onClick={() => changeMonth(1)}
                aria-label="Keyingi oy"
              >
                {'>'}
              </button>
            </div>
            <div className="payroll-cal-weekdays">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="payroll-cal-grid">
              {ledger.calendarCells.map((cell) => {
                if (!cell.date) {
                  return <div key={cell.key} className="payroll-cal-day is-empty" />;
                }
                const day = Number(cell.date.slice(-2));
                const cal = ledger.calendarByDate.get(cell.date) ?? null;
                const active = cell.date === selectedDate;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    className={[
                      'payroll-cal-day',
                      active ? 'is-active' : '',
                      (cal?.paid ?? 0) > 0 ? 'is-paid' : '',
                      cal?.settled ? 'is-settled' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => setSelectedDate(cell.date!)}
                  >
                    <span>{day}</span>
                    {(cal?.due ?? 0) > 0 ? <small>{money(cal!.due)}</small> : null}
                    {cal?.settled ? (
                      <em>To‘langan</em>
                    ) : (cal?.remaining ?? 0) > 0 ? (
                      <em>Qoldi</em>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {formOpen && (
        <div className="payroll-detail-form-backdrop" role="presentation">
          <form className="payroll-detail-form" onSubmit={(e) => void submitAdjustment(e)}>
            <h4>{editingId ? `${ADJ_LABEL[formType]}ni tahrirlash` : `${ADJ_LABEL[formType]} qo‘shish`}</h4>
            <label className="field-label">
              Summa
              <MoneyInput
                required
                value={formAmount}
                onChange={setFormAmount}
                autoFocus
              />
            </label>
            <label className="field-label">
              Izoh
              <input
                className="input"
                required
                minLength={2}
                value={formReason}
                onChange={(e) => setFormReason(e.target.value)}
              />
            </label>
            <div className="payroll-detail-form__actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setFormOpen(false)}
                disabled={saving}
              >
                Bekor
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? '...' : 'Saqlash'}
              </button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
}
