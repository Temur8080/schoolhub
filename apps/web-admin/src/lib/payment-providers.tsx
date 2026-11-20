import type { CSSProperties, ReactElement } from 'react';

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

/** Doira shaklidagi brend belgisi (logo ikonkasi). `inverted` — rangli fon ustida oq doira. */
export function ProviderMark({
  provider,
  size = 24,
  inverted = false,
}: {
  provider: string;
  size?: number;
  inverted?: boolean;
}) {
  const key = String(provider || '').toUpperCase();
  const b = providerBrand(provider);
  const bg = inverted ? '#fff' : b.color;
  const fg = inverted ? b.color : '#fff';
  let inner: ReactElement;
  if (key === 'CLICK') {
    // Click: doira ichida halqa
    inner = <circle cx="12" cy="12" r="5.5" fill="none" stroke={fg} strokeWidth="3.2" />;
  } else if (key === 'PAYNET') {
    // Paynet: doira ichida to'liq nuqta (paynet wordmark'idagi nuqta kabi)
    inner = <circle cx="12" cy="12" r="5.5" fill={fg} />;
  } else {
    inner = (
      <text x="12" y="16.2" textAnchor="middle" fontSize="12" fontWeight="800" fill={fg} fontFamily="system-ui, sans-serif">
        {b.label.charAt(0).toUpperCase()}
      </text>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: '0 0 auto', display: 'block' }}>
      <circle cx="12" cy="12" r="12" fill={bg} />
      {inner}
    </svg>
  );
}

/** Logo: brend belgisi + bosh harf bilan yozilgan nom (masalan, ● Click). */
export function ProviderLogo({
  provider,
  height = 36,
  inverted = false,
  style,
}: {
  provider: string;
  height?: number;
  /** Rangli tugma ustida: oq belgi va oq matn */
  inverted?: boolean;
  style?: CSSProperties;
}) {
  const b = providerBrand(provider);
  return (
    <span
      aria-label={b.label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: Math.round(height * 0.3),
        height,
        color: inverted ? '#fff' : b.color,
        fontWeight: 800,
        fontSize: Math.round(height * 0.62),
        letterSpacing: 0.2,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        lineHeight: 1,
        ...style,
      }}
    >
      <ProviderMark provider={provider} size={Math.round(height * 0.85)} inverted={inverted} />
      {b.label}
    </span>
  );
}
