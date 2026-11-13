import type { CSSProperties } from 'react';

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

const NEUTRAL = { color: '#475569', soft: '#f1f5f9' };

export const PROVIDER_BRANDS: Record<string, ProviderBrand> = {
  CLICK: { label: 'Click', color: '#0065FF', soft: '#e6f0ff', wordmark: 'click' },
  PAYNET: { label: 'Paynet', color: '#1EB863', soft: '#e8f8ef', wordmark: 'paynet' },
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

/** Logo o'rnidagi belgi: brend rangidagi fon, oq so'z belgisi */
export function ProviderLogo({
  provider,
  height = 36,
  style,
}: {
  provider: string;
  height?: number;
  style?: CSSProperties;
}) {
  const b = providerBrand(provider);
  return (
    <span
      aria-label={b.label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        height,
        padding: `0 ${Math.round(height * 0.5)}px`,
        borderRadius: Math.round(height * 0.3),
        background: b.color,
        color: '#fff',
        fontWeight: 800,
        fontSize: Math.round(height * 0.5),
        letterSpacing: 0.3,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        ...style,
      }}
    >
      {b.wordmark}
    </span>
  );
}
