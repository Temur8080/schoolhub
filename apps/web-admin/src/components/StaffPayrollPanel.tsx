'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
type SalaryPeriod = 'HOUR' | 'DAY' | 'WEEK' | 'MONTH';
type Adjustment = {
    id: string;
    type: 'BONUS' | 'FINE';
    amount: number;
    reason: string;
    periodYear: number;
    periodMonth: number;
    createdAt: string;
    createdBy?: {
        id: string;
        name: string;
    } | null;
};
type PayrollReport = {
    period: {
        year: number;
        month: number;
    };
    settings: {
        baseSalary: number;
        salaryPeriod: SalaryPeriod;
        latePenaltyPerMinute: number;
        lateGraceMinutes: number;
        maxLatePenalty: number;
        overtimeBonusPerMinute: number;
        overtimeGraceMinutes: number;
    };
    attendance: {
        attendedDays: number;
        expectedDays: number;
        absentDays: number;
        workedHours: number;
        lateMinutes: number;
        earlyLeaveMinutes: number;
    };
    calculation: {
        periodLabel: string;
        fullPeriodPay: number;
        earnedBase: number;
        attendanceDeduction: number;
        latePenalty: number;
        latePenaltyCapped?: boolean;
        overtimeBonus: number;
        bonuses: number;
        fines: number;
        netPay: number;
    };
    payout: {
        paidAmount: number;
        remainingAmount: number;
        status: 'UNPAID' | 'PARTIAL' | 'PAID';
    };
    adjustments: Adjustment[];
    payouts: Payout[];
};
type Payout = {
    id: string;
    amount: number;
    method: 'CASH' | 'CARD' | 'TRANSFER' | 'OTHER';
    note?: string | null;
    periodYear: number;
    periodMonth: number;
    paidAt: string;
    createdBy?: {
        id: string;
        name: string;
    } | null;
};
type HistoryItem = {
    year: number;
    month: number;
    baseSalary: number;
    salaryPeriod?: SalaryPeriod;
    earnedBase: number;
    bonuses: number;
    fines: number;
    latePenalty: number;
    overtimeBonus?: number;
    netPay: number;
    paidAmount?: number;
    remainingAmount?: number;
    payoutStatus?: 'UNPAID' | 'PARTIAL' | 'PAID';
    attendedDays: number;
    expectedDays: number;
    absentDays: number;
};
const MONTHS = [
    'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
    'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr',
];
const PERIOD_OPTIONS: Array<{
    value: SalaryPeriod;
    label: string;
    hint: string;
}> = [
    { value: 'HOUR', label: 'Soat', hint: 'Haqiqiy ishlangan soat × stavka' },
    { value: 'DAY', label: 'Kun', hint: 'Har kelgan ish kuni uchun' },
    { value: 'WEEK', label: 'Hafta', hint: 'Haftalik ÷ ish kunlari (kuniga)' },
    { value: 'MONTH', label: 'Oy', hint: 'Oylik ÷ oy ish kunlari (kuniga)' },
];
const PAYOUT_METHODS: Array<{
    value: Payout['method'];
    label: string;
}> = [
    { value: 'CASH', label: 'Naqd' },
    { value: 'CARD', label: 'Karta' },
    { value: 'TRANSFER', label: 'O‘tkazma' },
    { value: 'OTHER', label: 'Boshqa' },
];
function money(v: number) {
    return `${Math.round(v).toLocaleString('uz-UZ')} so‘m`;
}
function periodUnitLabel(p: SalaryPeriod) {
    switch (p) {
        case 'HOUR':
            return 'soatiga';
        case 'DAY':
            return 'kuniga';
        case 'WEEK':
            return 'haftasiga';
        default:
            return 'oyiga';
    }
}
function payoutStatusLabel(status: 'UNPAID' | 'PARTIAL' | 'PAID') {
    switch (status) {
        case 'PAID':
            return 'Berilgan';
        case 'PARTIAL':
            return 'Qisman';
        default:
            return 'Berilmagan';
    }
}
export function StaffPayrollPanel({ orgId, staffId, }: {
    orgId: string;
    staffId: string;
}) {
    const now = useMemo(() => new Date(), []);
    const [year, setYear] = useState(now.getFullYear());
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [report, setReport] = useState<PayrollReport | null>(null);
    const [history, setHistory] = useState<HistoryItem[]>([]);
    const [baseSalary, setBaseSalary] = useState('');
    const [salaryPeriod, setSalaryPeriod] = useState<SalaryPeriod>('MONTH');
    const [latePenalty, setLatePenalty] = useState('');
    const [lateGrace, setLateGrace] = useState('5');
    const [maxLatePenalty, setMaxLatePenalty] = useState('');
    const [overtimeBonus, setOvertimeBonus] = useState('');
    const [overtimeGrace, setOvertimeGrace] = useState('0');
    const [adjType, setAdjType] = useState<'BONUS' | 'FINE'>('BONUS');
    const [adjAmount, setAdjAmount] = useState('');
    const [adjReason, setAdjReason] = useState('');
    const [payoutAmount, setPayoutAmount] = useState('');
    const [payoutMethod, setPayoutMethod] = useState<Payout['method']>('CASH');
    const [payoutNote, setPayoutNote] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [ok, setOk] = useState('');
    const [tab, setTab] = useState<'month' | 'history'>('month');
    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const [r, h] = await Promise.all([
                api<PayrollReport>(`/organizations/${orgId}/staff/${staffId}/payroll?year=${year}&month=${month}`),
                api<{
                    items: HistoryItem[];
                }>(`/organizations/${orgId}/staff/${staffId}/payroll/history?months=12`),
            ]);
            setReport(r);
            setHistory(h.items ?? []);
            setBaseSalary(String(r.settings.baseSalary ?? 0));
            setSalaryPeriod(r.settings.salaryPeriod ?? 'MONTH');
            setLatePenalty(String(r.settings.latePenaltyPerMinute ?? 0));
            setLateGrace(String(r.settings.lateGraceMinutes ?? 5));
            setMaxLatePenalty(String(r.settings.maxLatePenalty ?? 0));
            setOvertimeBonus(String(r.settings.overtimeBonusPerMinute ?? 0));
            setOvertimeGrace(String(r.settings.overtimeGraceMinutes ?? 0));
            const remaining = r.payout?.remainingAmount ?? 0;
            setPayoutAmount(remaining > 0 ? String(remaining) : '');
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklash xatosi');
        }
        finally {
            setLoading(false);
        }
    }, [orgId, staffId, year, month]);
    useEffect(() => {
        void load();
    }, [load]);
    useEffect(() => {
        if (!ok)
            return;
        const t = window.setTimeout(() => setOk(''), 3500);
        return () => window.clearTimeout(t);
    }, [ok]);
    async function saveSettings(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        setError('');
        setOk('');
        try {
            await api(`/organizations/${orgId}/staff/${staffId}/payroll-settings`, {
                method: 'PATCH',
                body: JSON.stringify({
                    baseSalary: Number(baseSalary) || 0,
                    salaryPeriod,
                    latePenaltyPerMinute: Number(latePenalty) || 0,
                    lateGraceMinutes: Number(lateGrace) || 0,
                    maxLatePenalty: Number(maxLatePenalty) || 0,
                    overtimeBonusPerMinute: Number(overtimeBonus) || 0,
                    overtimeGraceMinutes: Number(overtimeGrace) || 0,
                }),
            });
            setOk('Ish haqqi sozlamalari saqlandi');
            await load();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function addAdjustment(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        setError('');
        setOk('');
        try {
            await api(`/organizations/${orgId}/staff/${staffId}/payroll/adjustments`, {
                method: 'POST',
                body: JSON.stringify({
                    type: adjType,
                    amount: Number(adjAmount),
                    reason: adjReason.trim(),
                    periodYear: year,
                    periodMonth: month,
                }),
            });
            setAdjAmount('');
            setAdjReason('');
            setOk(adjType === 'BONUS' ? 'Bonus qo‘shildi' : 'Jarima qo‘shildi');
            await load();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function removeAdjustment(id: string) {
        if (!confirm('Yozuvni o‘chirishni tasdiqlaysizmi?'))
            return;
        setSaving(true);
        try {
            await api(`/organizations/${orgId}/staff/${staffId}/payroll/adjustments/${id}`, { method: 'DELETE' });
            await load();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function addPayout(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        setError('');
        setOk('');
        try {
            const remaining = report?.payout?.remainingAmount ?? 0;
            const amount = payoutAmount.trim() ? Number(payoutAmount) : remaining;
            await api(`/organizations/${orgId}/staff/${staffId}/payroll/payouts`, {
                method: 'POST',
                body: JSON.stringify({
                    amount,
                    method: payoutMethod,
                    note: payoutNote.trim() || undefined,
                    periodYear: year,
                    periodMonth: month,
                }),
            });
            setPayoutNote('');
            setOk('Ish haqqi berildi deb qayd etildi');
            await load();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function payFullRemaining() {
        const remaining = report?.payout?.remainingAmount ?? 0;
        if (remaining <= 0)
            return;
        if (!confirm(`To‘liq berish: ${money(remaining)}?`))
            return;
        setSaving(true);
        setError('');
        setOk('');
        try {
            await api(`/organizations/${orgId}/staff/${staffId}/payroll/payouts`, {
                method: 'POST',
                body: JSON.stringify({
                    method: payoutMethod,
                    note: payoutNote.trim() || undefined,
                    periodYear: year,
                    periodMonth: month,
                }),
            });
            setPayoutNote('');
            setOk('To‘liq ish haqqi berildi');
            await load();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    async function removePayout(id: string) {
        if (!confirm('Berish yozuvini o‘chirishni tasdiqlaysizmi?'))
            return;
        setSaving(true);
        try {
            await api(`/organizations/${orgId}/staff/${staffId}/payroll/payouts/${id}`, { method: 'DELETE' });
            await load();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    const calc = report?.calculation;
    const att = report?.attendance;
    const selectedPeriod = PERIOD_OPTIONS.find((p) => p.value === salaryPeriod);
    return (<section className="staff-section payroll-panel">
      <div className="staff-section-head">
        <div className="staff-section-icon staff-section-icon--green">₸</div>
        <div>
          <h2 className="staff-section-title">Ish haqqi</h2>
          <p className="staff-section-desc">
            Kunlik hisob (Restocontrol): kelgan kunlar, kechikish/erta ketish, overtime
          </p>
        </div>
      </div>

      <div className="staff-section-body">
        {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
        {ok && <div className="alert alert-success" style={{ marginBottom: 12 }}>{ok}</div>}

        <form onSubmit={saveSettings} className="payroll-settings-form">
          <div className="payroll-period-pick">
            <span className="field-label">Ish haqqi davri</span>
            <div className="payroll-period-options">
              {PERIOD_OPTIONS.map((opt) => (<button key={opt.value} type="button" className={`payroll-period-option${salaryPeriod === opt.value ? ' is-active' : ''}`} onClick={() => setSalaryPeriod(opt.value)}>
                  <strong>{opt.label}</strong>
                  <small>{opt.hint}</small>
                </button>))}
            </div>
          </div>

          <div className="payroll-settings-grid">
            <div>
              <label className="field-label" htmlFor="baseSalary">
                Stavka ({periodUnitLabel(salaryPeriod)})
              </label>
              <input id="baseSalary" className="input" type="number" min={0} step={1000} value={baseSalary} onChange={(e) => setBaseSalary(e.target.value)} placeholder="0"/>
              <p className="payroll-field-hint">
                {selectedPeriod?.hint}
              </p>
            </div>

            <div>
              <label className="field-label" htmlFor="lateGrace">
                Jarimasiz limit (daqiqa)
              </label>
              <input id="lateGrace" className="input" type="number" min={0} max={180} step={1} value={lateGrace} onChange={(e) => setLateGrace(e.target.value)} placeholder="5"/>
              <p className="payroll-field-hint">
                Kechikish va erta ketish uchun grace (masalan 5)
              </p>
            </div>

            <div>
              <label className="field-label" htmlFor="latePenalty">
                Jarima (1 daqiqa)
              </label>
              <input id="latePenalty" className="input" type="number" min={0} step={100} value={latePenalty} onChange={(e) => setLatePenalty(e.target.value)} placeholder="0"/>
              <p className="payroll-field-hint">Kechikish + erta ketish daqiqasi</p>
            </div>

            <div>
              <label className="field-label" htmlFor="maxLatePenalty">
                Kunlik maksimal jarima
              </label>
              <input id="maxLatePenalty" className="input" type="number" min={0} step={1000} value={maxLatePenalty} onChange={(e) => setMaxLatePenalty(e.target.value)} placeholder="0"/>
              <p className="payroll-field-hint">0 = cheklov yo‘q (bir kun uchun)</p>
            </div>

            <div>
              <label className="field-label" htmlFor="overtimeBonus">
                Overtime bonus (1 daqiqa)
              </label>
              <input id="overtimeBonus" className="input" type="number" min={0} step={100} value={overtimeBonus} onChange={(e) => setOvertimeBonus(e.target.value)} placeholder="0"/>
              <p className="payroll-field-hint">Smnadan tashqari ishlagan daqiqa</p>
            </div>

            <div>
              <label className="field-label" htmlFor="overtimeGrace">
                Overtime grace (daqiqa)
              </label>
              <input id="overtimeGrace" className="input" type="number" min={0} max={480} step={1} value={overtimeGrace} onChange={(e) => setOvertimeGrace(e.target.value)} placeholder="0"/>
              <p className="payroll-field-hint">Shu daqiqagacha overtime bonus yo‘q</p>
            </div>
          </div>

          <div className="payroll-settings-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saqlanmoqda...' : 'Sozlamalarni saqlash'}
            </button>
          </div>
        </form>

        <div className="payroll-toolbar">
          <div className="payroll-toolbar__period">
            <select className="select" value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="Oy">
              {MONTHS.map((m, i) => (<option key={m} value={i + 1}>{m}</option>))}
            </select>
            <select className="select" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Yil">
              {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => (<option key={y} value={y}>{y}</option>))}
            </select>
          </div>
          <div className="payroll-tabs">
            <button type="button" className={tab === 'month' ? 'is-active' : undefined} onClick={() => setTab('month')}>
              Joriy oy
            </button>
            <button type="button" className={tab === 'history' ? 'is-active' : undefined} onClick={() => setTab('history')}>
              Tarix
            </button>
          </div>
        </div>

        {loading && <p className="cell-muted" style={{ margin: '12px 0 0' }}>Yuklanmoqda...</p>}

        {!loading && tab === 'month' && report && calc && att && (<div className="payroll-month">
            <div className="payroll-net">
              <span>To‘lanadigan summa</span>
              <strong>{money(calc.netPay)}</strong>
              <small>
                {MONTHS[month - 1]} {year} · {att.attendedDays}/{att.expectedDays} kun ·{' '}
                {att.workedHours} soat · stavka {money(report.settings.baseSalary)}{' '}
                {periodUnitLabel(report.settings.salaryPeriod)}
                {calc.latePenaltyCapped ? ' · ba’zi kunlarda jarima maksimumga yetdi' : ''}
              </small>
            </div>

            {report.payout && (<div className={`payroll-payout-status payroll-payout-status--${report.payout.status.toLowerCase()}`}>
                <div>
                  <strong>{payoutStatusLabel(report.payout.status)}</strong>
                  <span>
                    Berilgan: {money(report.payout.paidAmount)} · Qoldiq:{' '}
                    {money(report.payout.remainingAmount)}
                  </span>
                </div>
                {report.payout.remainingAmount > 0 && (<button type="button" className="btn btn-primary btn-sm" onClick={() => void payFullRemaining()} disabled={saving}>
                    To‘liq berish
                  </button>)}
              </div>)}

            <div className="payroll-breakdown">
              <div>
                <span>Hisoblangan baza</span>
                <strong className="is-plus">+{money(calc.earnedBase)}</strong>
              </div>
              <div>
                <span>Overtime + bonus</span>
                <strong className="is-plus">+{money(calc.bonuses)}</strong>
              </div>
              <div>
                <span>Qo‘lda jarima</span>
                <strong className="is-minus">−{money(calc.fines)}</strong>
              </div>
              <div>
                <span>Kechikish / erta ketish</span>
                <strong className="is-minus">−{money(calc.latePenalty)}</strong>
              </div>
              <div>
                <span>Kelmagan kunlar ta’siri</span>
                <strong className="is-minus">−{money(calc.attendanceDeduction)}</strong>
              </div>
            </div>

            <form onSubmit={addAdjustment} className="payroll-adj-form">
              <div>
                <label className="field-label">Turi</label>
                <select className="select" value={adjType} onChange={(e) => setAdjType(e.target.value as 'BONUS' | 'FINE')}>
                  <option value="BONUS">Bonus</option>
                  <option value="FINE">Jarima</option>
                </select>
              </div>
              <div>
                <label className="field-label">Summa</label>
                <input className="input" type="number" min={1} required value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)}/>
              </div>
              <div className="payroll-adj-form__reason">
                <label className="field-label">Sabab</label>
                <input className="input" required minLength={2} value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="Masalan: yaxshi natija"/>
              </div>
              <div className="payroll-adj-form__action">
                <button type="submit" className="btn btn-secondary" disabled={saving}>
                  Qo‘shish
                </button>
              </div>
            </form>

            <div className="payroll-adj-list">
              <h3>Bonus va jarimalar ({MONTHS[month - 1]})</h3>
              {report.adjustments.length === 0 ? (<p className="cell-muted">Bu oy uchun yozuv yo‘q</p>) : (<ul>
                  {report.adjustments.map((a) => (<li key={a.id}>
                      <div>
                        <strong className={a.type === 'BONUS' ? 'is-plus' : 'is-minus'}>
                          {a.type === 'BONUS' ? 'Bonus' : 'Jarima'} · {money(a.amount)}
                        </strong>
                        <span>{a.reason}</span>
                        <small>{a.createdBy?.name ?? '—'}</small>
                      </div>
                      <button type="button" className="btn btn-secondary" onClick={() => removeAdjustment(a.id)} disabled={saving}>
                        O‘chirish
                      </button>
                    </li>))}
                </ul>)}
            </div>

            <div className="payroll-payout-block">
              <h3>Ish haqini berish</h3>
              {(report.payout?.remainingAmount ?? 0) > 0 ? (<form onSubmit={addPayout} className="payroll-adj-form">
                  <div>
                    <label className="field-label">Usul</label>
                    <select className="select" value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value as Payout['method'])}>
                      {PAYOUT_METHODS.map((m) => (<option key={m.value} value={m.value}>{m.label}</option>))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Summa</label>
                    <input className="input" type="number" min={1} max={report.payout.remainingAmount} required value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)}/>
                  </div>
                  <div className="payroll-adj-form__reason">
                    <label className="field-label">Izoh</label>
                    <input className="input" value={payoutNote} onChange={(e) => setPayoutNote(e.target.value)} placeholder="Ixtiyoriy"/>
                  </div>
                  <div className="payroll-adj-form__action">
                    <button type="submit" className="btn btn-primary" disabled={saving}>
                      Berish
                    </button>
                  </div>
                </form>) : (<p className="cell-muted">Bu oy uchun beriladigan qarz yo‘q</p>)}

              <div className="payroll-adj-list">
                <h3>Berish tarixi</h3>
                {(report.payouts ?? []).length === 0 ? (<p className="cell-muted">Hali berilmagan</p>) : (<ul>
                    {(report.payouts ?? []).map((p) => (<li key={p.id}>
                        <div>
                          <strong className="is-plus">
                            {money(p.amount)} · {PAYOUT_METHODS.find((m) => m.value === p.method)?.label ?? p.method}
                          </strong>
                          <span>{p.note || '—'}</span>
                          <small>
                            {new Date(p.paidAt).toLocaleString('uz-UZ')} · {p.createdBy?.name ?? '—'}
                          </small>
                        </div>
                        <button type="button" className="btn btn-secondary" onClick={() => removePayout(p.id)} disabled={saving}>
                          O‘chirish
                        </button>
                      </li>))}
                  </ul>)}
              </div>
            </div>
          </div>)}

        {!loading && tab === 'history' && (<div className="payroll-history">
            {history.length === 0 ? (<p className="cell-muted">Tarix hali yo‘q</p>) : (<table className="table">
                <thead>
                  <tr>
                    <th>Oy</th>
                    <th>Baza</th>
                    <th>Bonus</th>
                    <th>Jarima</th>
                    <th>Netto</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (<tr key={`${h.year}-${h.month}`} onClick={() => {
                        setYear(h.year);
                        setMonth(h.month);
                        setTab('month');
                    }}>
                      <td>
                        <strong>
                          {MONTHS[h.month - 1]} {h.year}
                        </strong>
                      </td>
                      <td>{money(h.earnedBase)}</td>
                      <td className="is-plus">{money(h.bonuses)}</td>
                      <td className="is-minus">{money(h.fines + h.latePenalty)}</td>
                      <td>
                        <strong>{money(h.netPay)}</strong>
                      </td>
                      <td>
                        <span className={`payroll-status-pill payroll-status-pill--${(h.payoutStatus ?? 'UNPAID').toLowerCase()}`}>
                          {payoutStatusLabel(h.payoutStatus ?? 'UNPAID')}
                        </span>
                      </td>
                    </tr>))}
                </tbody>
              </table>)}
          </div>)}
      </div>
    </section>);
}
