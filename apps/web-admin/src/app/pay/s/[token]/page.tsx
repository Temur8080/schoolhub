'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { useParams } from 'next/navigation';

type StudentPayInfo = {
  fullName: string;
  debt: number;
  totalFee: number;
  paidAmount: number;
  canPay: boolean;
  clickEnabled: boolean;
  paynetEnabled: boolean;
  paynetClientId: string | null;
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
  return `${Math.round(n).toLocaleString('uz-UZ')} so‘m`;
}

const methodCard: CSSProperties = {
  border: '1px solid #e2e8f0',
  borderRadius: 14,
  padding: 18,
  display: 'flex',
  flexDirection: 'column',
};
const methodTitle: CSSProperties = { fontSize: 16, fontWeight: 700, color: '#0f172a', marginBottom: 12 };
const methodHint: CSSProperties = { margin: 0, color: '#64748b', fontSize: 14 };
const paynetIdBox: CSSProperties = {
  fontFamily: 'ui-monospace, Menlo, monospace',
  fontSize: 20,
  fontWeight: 700,
  letterSpacing: 1,
  background: '#f1f5f9',
  borderRadius: 10,
  padding: '12px 14px',
  textAlign: 'center',
  color: '#0f172a',
};

export default function StudentPublicPayPage() {
  const params = useParams();
  const token = String(params?.token || '');
  const [info, setInfo] = useState<StudentPayInfo | null>(null);
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');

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

  const accent = info?.organization.primaryColor || '#0f766e';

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
          maxWidth: 900,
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
            <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: '#0f172a' }}>{info.fullName}</h1>
            <p style={{ margin: '0 0 20px', color: '#475569', fontSize: 14 }}>Kurs to‘lovi / qarzdorlik</p>

            <div style={{ display: 'grid', gap: 10, marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                <span style={{ color: '#64748b' }}>Kurs narxi</span>
                <strong>{formatSom(info.totalFee)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                <span style={{ color: '#64748b' }}>To‘langan</span>
                <strong>{formatSom(info.paidAmount)}</strong>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 18,
                  paddingTop: 10,
                  borderTop: '1px dashed #cbd5e1',
                }}
              >
                <span style={{ color: '#0f172a' }}>Qarz</span>
                <strong style={{ color: info.debt > 0 ? '#b45309' : '#15803d' }}>{formatSom(info.debt)}</strong>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
              <div style={methodCard}>
                <div style={methodTitle}>Click</div>
                {info.canPay ? (
                  <>
                    <label style={{ display: 'block', fontSize: 13, color: '#475569', marginBottom: 6 }}>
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
                        border: '1px solid #cbd5e1',
                        fontSize: 16,
                        marginBottom: 14,
                      }}
                    />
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
                        background: accent,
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
                  <p style={methodHint}>
                    {!info.clickEnabled
                      ? 'Click hozircha sozlanmagan. Maktabga murojaat qiling.'
                      : 'Qarz yo‘q — rahmat!'}
                  </p>
                )}
              </div>

              <div style={methodCard}>
                <div style={methodTitle}>Paynet</div>
                {info.paynetEnabled && info.paynetClientId && info.debt > 0 ? (
                  <>
                    <p style={{ margin: '0 0 10px', fontSize: 14, color: '#334155' }}>
                      Paynet terminali yoki ilovasida quyidagi raqamni kiriting:
                    </p>
                    <div style={paynetIdBox}>{info.paynetClientId}</div>
                    <p style={{ margin: '10px 0 0', fontSize: 12, color: '#64748b' }}>
                      To‘lov summasini Paynet’da o‘zingiz kiritasiz.
                    </p>
                  </>
                ) : (
                  <p style={methodHint}>
                    {!info.paynetEnabled
                      ? 'Paynet hozircha sozlanmagan. Maktabga murojaat qiling.'
                      : 'Qarz yo‘q — rahmat!'}
                  </p>
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </main>
  );
}
