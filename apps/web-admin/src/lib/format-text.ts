/**
 * Display helpers: DB/input often stores ALL CAPS names.
 * Show Title Case without changing stored values.
 */

function upperFirst(part: string): string {
  if (!part) return part;
  const lower = part.toLocaleLowerCase('uz');
  return lower.charAt(0).toLocaleUpperCase('uz') + lower.slice(1);
}

/** Keep short codes (B, BC, A1, BE) uppercase; title-case longer words. */
function formatToken(token: string): string {
  if (/^\d+$/.test(token)) return token;
  // Short license / group codes: B, BC, A1, BE, CE, DE
  if (/^[A-Za-z]{1,3}\d{0,2}$/.test(token)) {
    return token.toUpperCase();
  }
  return token
    .split('-')
    .map((part) => upperFirst(part))
    .join('-');
}

/** Person names: "NARGIZA ALLABERGANOVA" → "Nargiza Allaberganova" */
export function formatPersonName(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => formatToken(w))
    .join(' ');
}

/** Familiya Ism (Sharif): ko‘rsatish tartibi. */
export function personDisplayName(
  p?: {
    firstName?: string | null;
    lastName?: string | null;
    middleName?: string | null;
  } | null,
): string {
  if (!p) return '';
  return [p.lastName, p.firstName, p.middleName].filter((x) => !!x && String(x).trim()).join(' ');
}

/** Familiya Ism + Title Case. */
export function formatPersonDisplay(
  p?: {
    firstName?: string | null;
    lastName?: string | null;
    middleName?: string | null;
  } | null,
): string {
  return formatPersonName(personDisplayName(p));
}

/**
 * Roles, positions, group titles:
 * "INSTRUKTOR" → "Instruktor"
 * "21 B AMALIY" → "21 B Amaliy"
 */
export function formatLabel(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => formatToken(w))
    .join(' ');
}

/** Familiya, so‘ng ism. */
export function comparePersonName(
  a: { firstName?: string | null; lastName?: string | null },
  b: { firstName?: string | null; lastName?: string | null },
): number {
  const last = (a.lastName ?? '').localeCompare(b.lastName ?? '', 'uz', { sensitivity: 'base' });
  if (last !== 0) return last;
  return (a.firstName ?? '').localeCompare(b.firstName ?? '', 'uz', { sensitivity: 'base' });
}

/**
 * Lavozim nomlarini bitta yozilishga keltiradi.
 * "Haydovchi", "Driver" -> "Avtobus haydovchisi"; "Class teacher" -> "Sinf rahbari" va h.k.
 * Saqlashda ham ishlatiladi, shunda yangi xato variantlar paydo bo‘lmaydi.
 */
const POSITION_ALIASES: Array<[RegExp, string]> = [
  [/^(avtobus[\s_-]*)?(haydovchi|haydovchisi|driver|bus[\s_-]*driver)$/i, 'Avtobus haydovchisi'],
  [/^(fan[\s_-]*|nazariy[\s_-]*)?o[‘'`ʻ’]?qituvchi(si)?$/i, 'O‘qituvchi'],
  [/^(teacher)$/i, 'O‘qituvchi'],
  [/^(class[\s_-]*teacher|sinf[\s_-]*rahbari|sinf[\s_-]*rahbari)$/i, 'Sinf rahbari'],
  [/^(zavuch|head[\s_-]*teacher|o[‘'`ʻ’]?quv[\s_-]*ishlari[\s_-]*bo[‘'`ʻ’]?yicha[\s_-]*o[‘'`ʻ’]?rinbosar)$/i, 'O‘quv ishlari bo‘yicha o‘rinbosar'],
  [/^(mexanik|mechanic)$/i, 'Mexanik'],
  [/^moderator$/i, 'Moderator'],
  [/^(buxgalter|accountant|hisobchi)$/i, 'Buxgalter'],
  [/^(registrator|registrar|qabulxona|qabul[\s_-]*bo[‘'`ʻ’]?limi)$/i, 'Qabul bo‘limi'],
  [/^(direktor|director)$/i, 'Direktor'],
  [/^(marketolog|marketing)$/i, 'Marketolog'],
];

export function normalizePosition(value: string | null | undefined): string {
  const raw = (value ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  for (const [re, canonical] of POSITION_ALIASES) {
    if (re.test(raw)) return canonical;
  }
  return formatLabel(raw);
}

const CYRILLIC_LOOKALIKE: Record<string, string> = {
  А: 'A', В: 'B', С: 'C', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', Т: 'T', Х: 'X',
  а: 'a', в: 'b', с: 'c', е: 'e', к: 'k', м: 'm', о: 'o', р: 'p', т: 't', х: 'x',
};

/**
 * Sinf nomini bir xil ko‘rinishga keltiradi (faqat ko‘rsatish uchun):
 * "29– E 2026" -> "29 E 2026", "28–Bc" -> "28 BC", "32 B-Amaliy" -> "32 B Amaliy",
 * "26 Вс Гурух" -> "26 BC sinf".
 */
export function formatGroupName(value: string | null | undefined): string {
  if (!value) return '';
  let s = value.trim();
  // Kirillcha toifa harflari (Вс, Е ...) lotinga
  // JS dagi \b kirill harflarini "so'z" deb bilmaydi — shuning uchun \p{L} bilan chegaralaymiz.
  s = s.replace(/(?<!\p{L})[АВСЕКМНОРТХавсекмнортх]{1,3}(?!\p{L})/gu, (m) => m.split('').map((ch) => CYRILLIC_LOOKALIKE[ch] ?? ch).join('').toUpperCase());
  s = s.replace(/гурух|группа/gi, 'sinf');
  // Tire va ortiqcha probellar
  s = s.replace(/\s*[–—-]\s*/g, ' ').replace(/\s+/g, ' ');
  // Raqam va toifa yopishgan: "28Bc" -> "28 BC"
  s = s.replace(/^(\d+)([A-Za-z]{1,2})\b/, '$1 $2');
  return s
    .split(' ')
    .map((w) => (/^[A-Za-z]{1,3}\d{0,2}$/.test(w) ? w.toUpperCase() : /^sinf$/i.test(w) ? 'sinf' : formatLabel(w)))
    .join(' ');
}

const VEHICLE_WORD_FIXES: Record<string, string> = {
  shevrolet: 'Chevrolet', shevralet: 'Chevrolet', chevrolet: 'Chevrolet', chevralet: 'Chevrolet',
  laseti: 'Lacetti', lacetti: 'Lacetti', lasetti: 'Lacetti',
  cobalt: 'Cobalt', kobalt: 'Cobalt',
  nexia: 'Nexia', neksiya: 'Nexia', nehsiya: 'Nexia', nexsiya: 'Nexia',
  damas: 'Damas', spark: 'Spark', onix: 'Onix', oniks: 'Onix', matiz: 'Matiz', gentra: 'Gentra',
  isuzu: 'Isuzu', faw: 'FAW', gaz: 'GAZ', kamaz: 'KAMAZ', man: 'MAN',
};

/** Mashina markasi/modelini bir xil yozilishga keltiradi: "SHEVROLET ONIX" -> "Chevrolet Onix". */
export function formatVehicleName(brand?: string | null, model?: string | null): string {
  const words = `${brand ?? ''} ${model ?? ''}`.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const w of words) {
    const fixed = VEHICLE_WORD_FIXES[w.toLowerCase()] ?? (/^[A-Z0-9]{1,3}$/.test(w) ? w : formatLabel(w));
    if (out[out.length - 1]?.toLowerCase() !== fixed.toLowerCase()) out.push(fixed);
  }
  return out.join(' ');
}

/** Ro'yxatlar uchun yagona tartib: familiya, keyin ism (alifbo). */
export function byPersonName(
  a: { lastName?: string | null; firstName?: string | null },
  b: { lastName?: string | null; firstName?: string | null },
): number {
  return (a.lastName ?? '').localeCompare(b.lastName ?? '', 'uz') || (a.firstName ?? '').localeCompare(b.firstName ?? '', 'uz');
}
