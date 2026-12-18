'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

// "47,6 mln", "1 234", "92%", 14 — birinchi raqamni ajratib, qolgan matnni saqlaydi
const NUM_RE = /-?\d[\d\s\u00a0]*(?:[.,]\d+)?/;

export function parseCountable(text: string) {
  const m = NUM_RE.exec(text);
  if (!m) return null;
  const raw = m[0].replace(/[\s\u00a0]+$/, '');
  const dec = /[.,](\d+)$/.exec(raw);
  const value = Number(raw.replace(/[\s\u00a0]/g, '').replace(',', '.'));
  if (!Number.isFinite(value)) return null;
  return {
    value,
    decimals: dec ? dec[1].length : 0,
    decimalSep: raw.includes(',') ? ',' : '.',
    group: /\u00a0/.test(raw) ? '\u00a0' : /\s/.test(raw) ? ' ' : '',
    before: text.slice(0, m.index),
    after: text.slice(m.index + raw.length),
  };
}

export function formatCountable(n: number, p: NonNullable<ReturnType<typeof parseCountable>>) {
  const [int, frac] = Math.abs(n).toFixed(p.decimals).split('.');
  const grouped = p.group ? int.replace(/\B(?=(\d{3})+(?!\d))/g, p.group) : int;
  return `${p.before}${n < 0 ? '-' : ''}${grouped}${frac ? p.decimalSep + frac : ''}${p.after}`;
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Raqamni oldingi qiymatdan (birinchi safar 0 dan) yangisigacha silliq ko'taradi. */
export function CountUp({ value, duration = 900 }: { value: ReactNode; duration?: number }) {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value : null;
  const parsed = text != null ? parseCountable(text) : null;
  const target = parsed?.value ?? 0;
  const fromRef = useRef(0);
  const [shown, setShown] = useState<number | null>(null);

  useEffect(() => {
    if (!parsed) return;
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const from = fromRef.current;
    if (reduce || from === target || document.visibilityState === 'hidden') { fromRef.current = target; setShown(target); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / duration);
      const v = from + (target - from) * easeOut(t);
      setShown(v);
      fromRef.current = v;
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, text]);

  if (!parsed || text == null) return <>{value}</>;
  // Ekran o'quvchilar va nusxa olish uchun asl qiymat
  return <span aria-label={text}>{formatCountable(shown ?? 0, parsed)}</span>;
}

/** Filtr o'zgarganda chiziq/ustun/grafik animatsiyalarini boshidan qayta yurgizadi
 *  (html[data-replay] almashadi → CSS animation-name o'zgaradi → animatsiya qayta boshlanadi). */
export function replayMotion() {
  const el = document.documentElement;
  el.dataset.replay = el.dataset.replay === '2' ? '1' : '2';
}
