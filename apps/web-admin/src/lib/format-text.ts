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
