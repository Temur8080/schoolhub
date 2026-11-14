'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { PROVIDER_BRANDS } from '@/lib/payment-providers';

type WalkInPayInfo = {
  customerName: string;
  receiptNumber: string;
  category: string;
  amount: number;
  status: string;
  paidAt: string | null;
  canPay: boolean;
  clickEnabled: boolean;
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

export default function WalkInPublicPayPage() {
  const params = useParams();
  const token = String(params?.token || '');
  const [info, setInfo] = useState<WalkInPayInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${apiBase()}/public/pay/walk-in/${encodeURIComponent(token)}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(res.status === 404 ? 'Chek topilmadi' : 'Yuklanmadi');
      const data = (await res.json()) as WalkInPayInfo;
      setInfo(data);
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
    if (!token) return;
    setPaying(true);
    setError('');
    try {
      const res = await fetch(`${apiBase()}/public/pay/walk-in/${encodeURIComponent(token)}/click`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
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
        background: 'linear-gradient(165deg, #ecfdf5 0%, #f8fafc 45%, #e2e8f0 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: '#fff',
          borderRadius: 16,
          padding: '28px 24px',
          boxShadow: '0 12px 40px rgba(15, 23, 42, 0.08)',
        }}
      >
        {loading ? (
          <p style={{ margin: 0, color: '#64748b', textAlign: 'center' }}>Yuklanmoqda…</p>
        ) : error && !info ? (
          <p style={{ margin: 0, color: '#b91c1c', textAlign: 'center' }}>{error}</p>
        ) : info ? (
          <>
            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 6 }}>{info.organization.name}</div>
            <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: '#0f172a' }}>
              {info.customerName}
            </h1>
            <p style={{ margin: '0 0 20px', color: '#475569', fontSize: 14 }}>
              Tashqi amaliy · chek {info.receiptNumber} · toifa {info.category}
            </p>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 20,
                marginBottom: 20,
                paddingBottom: 12,
                borderBottom: '1px dashed #cbd5e1',
              }}
            >
              <span>Summa</span>
              <strong>{formatSom(info.amount)}</strong>
            </div>

            {info.canPay ? (
              <>
                {error ? <p style={{ color: '#b91c1c', fontSize: 13, margin: '0 0 12px' }}>{error}</p> : null}
                <button
                  type="button"
                  onClick={() => void pay()}
                  disabled={paying}
                  style={{
                    width: '100%',
                    border: 0,
                    borderRadius: 10,
                    padding: '14px 16px',
                    background: PROVIDER_BRANDS.CLICK.color,
                    color: '#fff',
                    fontSize: 16,
                    fontWeight: 600,
                    cursor: paying ? 'wait' : 'pointer',
                    opacity: paying ? 0.75 : 1,
                  }}
                >
                  {paying ? 'Click ochilmoqda…' : 'Click orqali to‘lash'}
                </button>
              </>
            ) : (
              <p style={{ margin: 0, color: '#15803d', fontSize: 15, textAlign: 'center' }}>
                {info.status === 'PAID' || info.paidAt
                  ? 'To‘lov qabul qilindi. Rahmat!'
                  : !info.clickEnabled
                    ? 'Click sozlanmagan. Maktabga murojaat qiling.'
                    : 'Bu chek bo‘yicha onlayn to‘lov mavjud emas.'}
              </p>
            )}
          </>
        ) : null}
      </div>
    </main>
  );
}
