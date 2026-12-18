'use client';
import { formatDate, formatMonthUz, localMonthValue } from '@/lib/csv';
import { replayMotion } from '@/components/ui/CountUp';

export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** from..to oylar ro'yxati (teskari bo'lsa almashtiriladi, ko'pi 24 oy). */
export function monthList(from: string, to: string) {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const out: string[] = [];
  for (let m = a; m <= b && out.length < 24; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

/** Davr: [sana] – [sana]. Qiymatlar YYYY-MM-DD. */
export function PeriodRange({ value, onChange }: {
  value: { from: string; to: string };
  onChange: (v: { from: string; to: string }) => void;
}) {
  return (
    <div className="month-sw month-sw--range" role="group" aria-label="Davr">
      <label className="month-sw__label">
        <span>{formatDate(value.from)}</span>
        <input type="date" value={value.from} max={value.to} onChange={(e) => { if (e.target.value) { replayMotion(); onChange({ ...value, from: e.target.value }); } }} aria-label="Davr boshi" />
      </label>
      <span className="month-sw__dash" aria-hidden>–</span>
      <label className="month-sw__label">
        <span>{formatDate(value.to)}</span>
        <input type="date" value={value.to} min={value.from} onChange={(e) => { if (e.target.value) { replayMotion(); onChange({ ...value, to: e.target.value }); } }} aria-label="Davr oxiri" />
      </label>
    </div>
  );
}

/** ‹ Dekabr 2026 › — moliya sahifalaridagi yagona oy tanlagich (kelajak oylar yopiq). */
export function MonthSwitcher({ value, onChange }: { value: string; onChange: (month: string) => void }) {
  const max = localMonthValue();
  return (
    <div className="month-sw" role="group" aria-label="Oy">
      <button type="button" className="month-sw__arrow" aria-label="Oldingi oy" onClick={() => { replayMotion(); onChange(shiftMonth(value, -1)); }}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
      </button>
      <label className="month-sw__label">
        <span>{formatMonthUz(value)}</span>
        <input type="month" value={value} max={max} onChange={(e) => { if (e.target.value) { replayMotion(); onChange(e.target.value); } }} aria-label="Oyni tanlash" />
      </label>
      <button type="button" className="month-sw__arrow" aria-label="Keyingi oy" disabled={value >= max} onClick={() => { replayMotion(); onChange(shiftMonth(value, 1)); }}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
      </button>
    </div>
  );
}
