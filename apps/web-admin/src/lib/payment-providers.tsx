import type { CSSProperties } from 'react';
import { OFFICIAL_LOGOS } from './provider-logos';

/**
 * To'lov provayderlarining yagona ko'rinishi (nom + brend rangi).
 * Ranglar rasmiy logotiplardan olingan:
 *   Click  — click.uz/click/images/logo.svg  (#0065FF)
 *   Paynet — paynet.uz sayt logotipi          (#1EB863)
 * Qolgan provayderlar neytral ko'rinishda qoladi.
 */
export type ProviderBrand = {
  label: string;
  /** Asosiy brend rangi (matn / to'liq fon) */
  color: string;
  /** Och fon (jadval ichidagi belgi uchun) */
  soft: string;
  /** Logo o'rnidagi so'z belgisi (wordmark) */
  wordmark: string;
};

const NEUTRAL = { color: 'var(--text-2)', soft: 'var(--surface-3)' };

export const PROVIDER_BRANDS: Record<string, ProviderBrand> = {
  CLICK: { label: 'Click', color: 'color-mix(in srgb, #0065FF var(--ink-k), #fff)', soft: 'color-mix(in srgb, #0065FF 14%, var(--surface))', wordmark: 'click' },
  PAYNET: { label: 'Paynet', color: '#1EB863', soft: 'color-mix(in srgb, #1EB863 14%, var(--surface))', wordmark: 'paynet' },
  PAYME: { label: 'Payme', ...NEUTRAL, wordmark: 'payme' },
  UZUM: { label: 'Uzum', ...NEUTRAL, wordmark: 'uzum' },
  UZUM_NASIYA: { label: 'Uzum Nasiya', ...NEUTRAL, wordmark: 'uzum nasiya' },
  APELSIN: { label: 'Apelsin', ...NEUTRAL, wordmark: 'apelsin' },
  CASH: { label: 'Naqd', ...NEUTRAL, wordmark: 'naqd' },
  CARD: { label: 'Karta', ...NEUTRAL, wordmark: 'karta' },
};

export function providerBrand(provider: string | null | undefined): ProviderBrand {
  const key = String(provider || '').toUpperCase();
  return PROVIDER_BRANDS[key] ?? { label: provider || '—', ...NEUTRAL, wordmark: String(provider || '—').toLowerCase() };
}

export function providerLabel(provider: string | null | undefined): string {
  return providerBrand(provider).label;
}

/** Jadval va ro'yxatlar uchun kichik rangli belgi */
export function ProviderBadge({ provider, style }: { provider: string | null | undefined; style?: CSSProperties }) {
  const b = providerBrand(provider);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '2px 10px',
        borderRadius: 999,
        background: b.soft,
        color: b.color,
        fontWeight: 600,
        fontSize: 12,
        lineHeight: '20px',
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      <span style={{ width: 8, height: 8, borderRadius: 999, background: b.color, flex: '0 0 auto' }} />
      {b.label}
    </span>
  );
}

/**
 * Provayder logotipi. Click va Paynet uchun rasmiy logotip (provider-logos.ts),
 * qolganlari uchun nom. `inverted` — rangli tugma ustida: logotip to'liq oq rangda.
 */
export function ProviderLogo({
  provider,
  height = 36,
  inverted = false,
  style,
}: {
  provider: string;
  height?: number;
  inverted?: boolean;
  style?: CSSProperties;
}) {
  const b = providerBrand(provider);
  const logo = OFFICIAL_LOGOS[String(provider || '').toUpperCase()];
  if (logo) {
    const [, , vw, vh] = logo.viewBox.split(' ').map(Number);
    return (
      <svg
        role="img"
        aria-label={b.label}
        height={height}
        width={Math.round((height * vw) / vh)}
        viewBox={logo.viewBox}
        style={{ display: 'block', flex: '0 0 auto', ...style }}
      >
        {logo.paths.map((p, i) => (
          <path
            key={i}
            d={p.d}
            fill={inverted ? '#fff' : p.mark ? logo.markColor : logo.textColor}
            fillRule={p.evenOdd ? 'evenodd' : undefined}
            clipRule={p.evenOdd ? 'evenodd' : undefined}
          />
        ))}
      </svg>
    );
  }
  return (
    <span
      aria-label={b.label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        height,
        color: inverted ? '#fff' : b.color,
        fontWeight: 800,
        fontSize: Math.round(height * 0.62),
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        lineHeight: 1,
        ...style,
      }}
    >
      {b.label}
    </span>
  );
}
