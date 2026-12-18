'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useParams } from 'next/navigation';
import { PROVIDER_BRANDS, ProviderLogo } from '@/lib/payment-providers';

type StudentPayInfo = {
  fullName: string;
  debt: number;
  totalFee: number;
  paidAmount: number;
  canPay: boolean;
  clickEnabled: boolean;
  paynetEnabled: boolean;
  paynetClientId: string | null;
  paynetAppUrl?: string | null;
  organization: { name: string; primaryColor?: string | null };
};

function apiBase() {
  const env = process.env.NEXT_PUBLIC_API_URL || process.env.API_INTERNAL_URL;
  if (env) return env.replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/v1`;
  }
  return 'http://127.0.0.1:3001/api/v1';
}

function formatSom(n: number) {
  return `${Math.round(n).toLocaleString('ru-RU')} so‘m`;
}

function providerButton(color: string, disabled: boolean): CSSProperties {
  return {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 64,
    border: 0,
    borderRadius: 12,
    padding: '10px 12px',
    background: color,
    color: '#fff',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.45 : 1,
  };
}
const providerButtonHint: CSSProperties = { fontSize: 12, fontWeight: 600, opacity: 0.9 };
const paynetIdBox: CSSProperties = {
  fontFamily: 'ui-monospace, Menlo, monospace',
  fontSize: 20,
  fontWeight: 700,
  letterSpacing: 1,
  background: 'var(--surface)',
  borderRadius: 10,
  padding: '12px 14px',
  textAlign: 'center',
  color: 'var(--text)',
};

export default function StudentPublicPayPage() {
  const params = useParams();
  const token = String(params?.token || '');
  const [info, setInfo] = useState<StudentPayInfo | null>(null);
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [showPaynet, setShowPaynet] = useState(false);
  const [paynetCopied, setPaynetCopied] = useState(false);

  const copyPaynetId = useCallback(async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setPaynetCopied(true);
    } catch {
      setPaynetCopied(false);
    }
  }, []);

  // app.paynet.uz havolasi: m — merchant, c — лицевой счёт (o'quvchi raqami), a — summa (so'm)
  const paynetLink = useMemo(() => {
    if (!info?.paynetAppUrl) return null;
    try {
      const u = new URL(info.paynetAppUrl);
      const client = (info.paynetClientId || '').replace(/\D/g, '');
      if (client) u.searchParams.set('c', client);
      const n = Math.round(Number(amount));
      if (Number.isFinite(n) && n > 0) u.searchParams.set('a', String(n));
      else u.searchParams.delete('a');
      return u.toString();
    } catch {
      return info.paynetAppUrl;
    }
  }, [info, amount]);

  const openPaynet = useCallback(() => {
    if (!info?.paynetClientId) return;
    setShowPaynet(true);
    void copyPaynetId(info.paynetClientId);
    if (paynetLink) {
      // app.paynet.uz telefonda Paynet ilovasini ochadi (o'rnatilmagan bo'lsa — do'konga yuboradi)
      window.location.href = paynetLink;
    }
  }, [info, paynetLink, copyPaynetId]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${apiBase()}/public/pay/student/${encodeURIComponent(token)}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(res.status === 404 ? 'O‘quvchi topilmadi' : 'Yuklanmadi');
      const data = (await res.json()) as StudentPayInfo;
      setInfo(data);
      setAmount(data.debt > 0 ? String(Math.round(data.debt)) : '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Xato');
      setInfo(null);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function pay() {
    if (!token || !info) return;
    setPaying(true);
    setError('');
    try {
      const body: { amount?: number } = {};
      const n = Number(amount);
      if (Number.isFinite(n) && n > 0) body.amount = Math.round(n);
      const res = await fetch(`${apiBase()}/public/pay/student/${encodeURIComponent(token)}/click`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || data?.error || 'To‘lov boshlanmadi');
      if (!data.paymentUrl) throw new Error('Click havolasi yo‘q');
      window.location.href = data.paymentUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Xato');
      setPaying(false);
    }
  }

  return (
    <main
      style={{
        minHeight: '100vh',
        margin: 0,
        fontFamily: 'system-ui, -apple-system, sans-serif',
        background: 'linear-gradient(165deg, var(--success-soft) 0%, var(--surface-2) 45%, var(--surface-4) 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 480,
          background: 'var(--surface)',
          borderRadius: 16,
          padding: '28px 24px',
          boxShadow: '0 12px 40px rgba(15, 23, 42, 0.08)',
        }}
      >
        {loading ? (
          <p style={{ margin: 0, color: 'var(--text-muted)', textAlign: 'center' }}>Yuklanmoqda…</p>
        ) : error && !info ? (
          <p style={{ margin: 0, color: 'var(--danger-text)', textAlign: 'center' }}>{error}</p>
        ) : info ? (
          <>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 6 }}>{info.organization.name}</div>
            <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: 'var(--text)' }}>{info.fullName}</h1>
            <p style={{ margin: '0 0 20px', color: 'var(--text-2)', fontSize: 14 }}>Kurs to‘lovi / qarzdorlik</p>

            <div style={{ display: 'grid', gap: 10, marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                <span style={{ color: 'var(--text-muted)' }}>Kurs narxi</span>
                <strong>{formatSom(info.totalFee)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                <span style={{ color: 'var(--text-muted)' }}>To‘langan</span>
                <strong>{formatSom(info.paidAmount)}</strong>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 18,
                  paddingTop: 10,
                  borderTop: '1px dashed var(--border-strong)',
                }}
              >
                <span style={{ color: 'var(--text)' }}>Qarz</span>
                <strong style={{ color: info.debt > 0 ? '#b45309' : '#15803d' }}>{formatSom(info.debt)}</strong>
              </div>
            </div>

            {info.debt > 0 ? (
              <>
                <label style={{ display: 'block', fontSize: 13, color: 'var(--text-2)', marginBottom: 6 }}>
                  To‘lov summasi (so‘m)
                </label>
                <input
                  type="number"
                  min={1}
                  max={Math.round(info.debt)}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border-strong)',
                    fontSize: 16,
                    marginBottom: 14,
                  }}
                />
                {error ? <p style={{ color: 'var(--danger-text)', fontSize: 13, margin: '0 0 12px' }}>{error}</p> : null}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => void pay()}
                    disabled={paying || !info.canPay}
                    title={info.clickEnabled ? 'Click orqali to‘lash' : 'Click hozircha sozlanmagan'}
                    style={providerButton(PROVIDER_BRANDS.CLICK.color, paying || !info.canPay)}
                  >
                    <ProviderLogo provider="CLICK" height={26} inverted />
                    {!info.clickEnabled || paying ? (
                      <span style={providerButtonHint}>{!info.clickEnabled ? 'sozlanmagan' : 'ochilmoqda…'}</span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    onClick={openPaynet}
                    disabled={!info.paynetEnabled || !info.paynetClientId}
                    title={info.paynetEnabled ? 'Paynet orqali to‘lash' : 'Paynet hozircha sozlanmagan'}
                    style={providerButton(PROVIDER_BRANDS.PAYNET.color, !info.paynetEnabled || !info.paynetClientId)}
                  >
                    <ProviderLogo provider="PAYNET" height={26} inverted />
                    {!info.paynetEnabled ? <span style={providerButtonHint}>sozlanmagan</span> : null}
                  </button>
                </div>

                {showPaynet && info.paynetEnabled && info.paynetClientId ? (
                  <div
                    style={{
                      marginTop: 14,
                      border: `1px solid ${PROVIDER_BRANDS.PAYNET.color}`,
                      background: PROVIDER_BRANDS.PAYNET.soft,
                      borderRadius: 12,
                      padding: 14,
                    }}
                  >
                    <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--text-2)' }}>
                      Paynet terminali yoki ilovasida quyidagi raqamni kiriting:
                    </p>
                    <div style={paynetIdBox}>{info.paynetClientId}</div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => void copyPaynetId(info.paynetClientId!)}
                        style={{
                          border: `1px solid ${PROVIDER_BRANDS.PAYNET.color}`,
                          background: 'var(--surface)',
                          color: PROVIDER_BRANDS.PAYNET.color,
                          borderRadius: 8,
                          padding: '8px 12px',
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {paynetCopied ? 'Nusxalandi ✓' : 'Raqamni nusxalash'}
                      </button>
                      {paynetLink ? (
                        <a
                          href={paynetLink}
                          style={{
                            background: PROVIDER_BRANDS.PAYNET.color,
                            color: '#fff',
                            borderRadius: 8,
                            padding: '8px 12px',
                            fontSize: 13,
                            fontWeight: 600,
                            textDecoration: 'none',
                          }}
                        >
                          Paynet ilovasini ochish
                        </a>
                      ) : null}
                    </div>
                    <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                      To‘lov summasini Paynet’da o‘zingiz kiritasiz.
                    </p>
                  </div>
                ) : null}
              </>
            ) : (
              <p style={{ margin: 0, color: 'var(--success-text)', fontSize: 15, textAlign: 'center' }}>Qarz yo‘q — rahmat!</p>
            )}
          </>
        ) : null}
      </div>
    </main>
  );
}
