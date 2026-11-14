/**
 * Yagona formatlash qoidalari (sana, vaqt, pul, raqam, davlat raqami).
 *
 * `Intl` ning "uz" lokali brauzer va Node'da har xil ishlaydi ("2026 M11 14, Sat",
 * "1,704,001"), bu esa React hydration xatosiga ham olib keladi. Shu sababli oy va
 * hafta kunlari nomlari shu yerda qo'lda berilgan, raqamlar esa probel bilan guruhlanadi.
 */

export const TIME_ZONE = 'Asia/Tashkent';

export const UZ_MONTHS = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
] as const;

export const UZ_MONTHS_SHORT = [
  'yan', 'fev', 'mar', 'apr', 'may', 'iyn',
  'iyl', 'avg', 'sen', 'okt', 'noy', 'dek',
] as const;

export const UZ_WEEKDAYS = [
  'yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba',
] as const;

const NBSP = ' ';

type DateInput = Date | string | number | null | undefined;

function toDate(value: DateInput): Date | null {
  if (value == null || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Toshkent vaqti bo'yicha sana qismlari (brauzer qaysi zonada bo'lishidan qat'i nazar). */
function parts(d: Date) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const map: Record<string, string> = {};
  for (const p of fmt.formatToParts(d)) map[p.type] = p.value;
  const weekdayIdx = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(map.weekday ?? '');
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: map.hour === '24' ? '00' : (map.hour ?? '00'),
    minute: map.minute ?? '00',
    weekday: weekdayIdx < 0 ? 0 : weekdayIdx,
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 14.11.2026 */
export function formatDate(value: DateInput, fallback = '—'): string {
  const d = toDate(value);
  if (!d) return fallback;
  const p = parts(d);
  return `${pad(p.day)}.${pad(p.month)}.${p.year}`;
}

/** 14.11.2026, 15:15 */
export function formatDateTime(value: DateInput, fallback = '—'): string {
  const d = toDate(value);
  if (!d) return fallback;
  const p = parts(d);
  return `${pad(p.day)}.${pad(p.month)}.${p.year}, ${p.hour}:${p.minute}`;
}

/** 15:15 */
export function formatTime(value: DateInput, fallback = '—'): string {
  const d = toDate(value);
  if (!d) return fallback;
  const p = parts(d);
  return `${p.hour}:${p.minute}`;
}

/** 14-noyabr (yil joriy bo'lsa) yoki 14-noyabr 2025 */
export function formatDayMonth(value: DateInput, fallback = '—', withYear: boolean | 'auto' = 'auto'): string {
  const d = toDate(value);
  if (!d) return fallback;
  const p = parts(d);
  const showYear = withYear === 'auto' ? p.year !== parts(new Date()).year : withYear;
  return `${p.day}-${UZ_MONTHS[p.month - 1]}${showYear ? ` ${p.year}` : ''}`;
}

/** 14-noy */
export function formatDayMonthShort(value: DateInput, fallback = '—'): string {
  const d = toDate(value);
  if (!d) return fallback;
  const p = parts(d);
  return `${p.day}-${UZ_MONTHS_SHORT[p.month - 1]}`;
}

/** Shanba, 14-noyabr 2026 */
export function formatLongDate(value: DateInput = new Date(), fallback = '—'): string {
  const d = toDate(value);
  if (!d) return fallback;
  const p = parts(d);
  const wd = UZ_WEEKDAYS[p.weekday] ?? '';
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${p.day}-${UZ_MONTHS[p.month - 1]} ${p.year}`;
}

/** Noyabr 2026 */
export function formatMonthYear(value: DateInput, fallback = '—'): string {
  const d = toDate(value);
  if (!d) return fallback;
  const p = parts(d);
  const m = UZ_MONTHS[p.month - 1] ?? '';
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${p.year}`;
}

/** "2026-11" -> "Noy" (grafik o'qi uchun) */
export function formatMonthKeyShort(yyyyMm: string): string {
  const m = Number(yyyyMm.split('-')[1] ?? 1);
  const s = UZ_MONTHS_SHORT[(m - 1 + 12) % 12] ?? yyyyMm;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "5 daqiqa oldin", "3 soat oldin", "kecha" ... */
export function formatRelative(value: DateInput, fallback = '—'): string {
  const d = toDate(value);
  if (!d) return fallback;
  const diff = Date.now() - d.getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'hozirgina';
  if (min < 60) return `${min} daqiqa oldin`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} soat oldin`;
  const days = Math.round(h / 24);
  if (days === 1) return 'kecha';
  if (days < 7) return `${days} kun oldin`;
  return formatDate(d);
}

/** 1 704 001 (probel bilan guruhlangan). */
export function formatNumber(value: number | string | null | undefined, maxFractionDigits = 0): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return '0';
  const factor = 10 ** maxFractionDigits;
  const rounded = Math.round(n * factor) / factor;
  const negative = rounded < 0;
  const [intPart, frac = ''] = Math.abs(rounded).toFixed(maxFractionDigits).split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const fracTrim = frac.replace(/0+$/, '');
  return `${negative ? '−' : ''}${grouped}${fracTrim ? `,${fracTrim}` : ''}`;
}

/** 1 250 000 so'm */
export function formatMoney(value: number | string | null | undefined, opts: { currency?: boolean } = {}): string {
  const s = formatNumber(value);
  return opts.currency === false ? s : `${s}${NBSP}so‘m`;
}

/** 26,3 mln so'm — kartochkalar uchun qisqa ko'rinish. */
export function formatMoneyShort(value: number | string | null | undefined, opts: { currency?: boolean } = {}): string {
  const n = Number(value ?? 0);
  const abs = Math.abs(n);
  let s: string;
  if (abs >= 1e9) s = `${formatNumber(n / 1e9, 1)}${NBSP}mlrd`;
  else if (abs >= 1e6) s = `${formatNumber(n / 1e6, 1)}${NBSP}mln`;
  else if (abs >= 1e4) s = `${formatNumber(n / 1e3, 0)}${NBSP}ming`;
  else s = formatNumber(n);
  return opts.currency === false ? s : `${s}${NBSP}so‘m`;
}

/** +12% / −91% */
export function formatPercentDelta(value: number): string {
  const r = Math.round(value * 10) / 10;
  if (r === 0) return '0%';
  return `${r > 0 ? '+' : '−'}${formatNumber(Math.abs(r), 1)}%`;
}

/**
 * Davlat raqamini bitta ko'rinishga keltiradi:
 *   "90040MBA" -> "90 040 MBA", "90L529QA" -> "90 L 529 QA", "90 272 FBA" o'zgarmaydi.
 */
export function formatPlate(raw: string | null | undefined): string {
  if (!raw) return '';
  const s = raw.toUpperCase().replace(/[\s-]+/g, '');
  // Jismoniy shaxs: 01 123 ABC
  let m = s.match(/^(\d{2})(\d{3})([A-Z]{3})$/);
  if (m) return `${m[1]} ${m[2]} ${m[3]}`;
  // Eski format: 01 A 123 BC
  m = s.match(/^(\d{2})([A-Z])(\d{3})([A-Z]{2})$/);
  if (m) return `${m[1]} ${m[2]} ${m[3]} ${m[4]}`;
  // Yuridik shaxs: 01 123 AB / 01 1234 AB
  m = s.match(/^(\d{2})(\d{3,4})([A-Z]{2})$/);
  if (m) return `${m[1]} ${m[2]} ${m[3]}`;
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}

/** Uzbek telefon raqami: +998 99 962 44 04 */
export function formatPhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  const local = digits.startsWith('998') ? digits.slice(3) : digits;
  if (local.length !== 9) return raw;
  return `+998 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5, 7)} ${local.slice(7)}`;
}
