'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { formatPersonName } from '@/lib/format-text';
import { localToday } from '@/lib/csv';
import { ProviderBadge } from '@/lib/payment-providers';

type PaymentRow = {
  id: string;
  amount: number;
  provider: string;
  status: string;
  description?: string | null;
  paidAt?: string | null;
  createdAt: string;
};

type StudentFinance = {
  student: {
    id: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
    group?: { id: string; name: string } | null;
    totalFee: number;
    paidAmount: number;
    debt: number;
    payToken?: string;
    payUrl?: string;
    qrDataUrl?: string;
  };
  payments: PaymentRow[];
};

const PROVIDERS = [
  { value: 'CASH', label: 'Naqd' },
  { value: 'CARD', label: 'Karta' },
] as const;

const PROVIDER_LABELS: Record<string, string> = {
  CASH: 'Naqd',
  CARD: 'Karta',
  PAYME: 'Payme',
  CLICK: 'Click',
  UZUM: 'Uzum',
  UZUM_NASIYA: 'Uzum Nasiya',
  APELSIN: 'Apelsin',
  PAYNET: 'Paynet',
};

const STATUS_LABELS: Record<string, string> = {
  COMPLETED: 'To‘langan',
  PENDING: 'Kutilmoqda',
  FAILED: 'Muvaffaqiyatsiz',
  CANCELLED: 'Bekor',
  REFUNDED: 'Qaytarilgan',
};

function formatSom(n: number) {
  return `${Math.round(n).toLocaleString('uz-UZ')} so‘m`;
}

function formatWhen(iso?: string | null) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('uz-UZ', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function StudentPaymentModal({
  orgId,
  studentId,
  studentName,
  onClose,
  onChanged,
}: {
  orgId: string;
  studentId: string;
  studentName?: string;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [data, setData] = useState<StudentFinance | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [amount, setAmount] = useState('');
  const [provider, setProvider] = useState<'CASH' | 'CARD'>('CASH');
  const [paidAt, setPaidAt] = useState(localToday());
  const [description, setDescription] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api<StudentFinance>(
        `/organizations/${orgId}/payments/student/${studentId}`,
      );
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yuklanmadi');
    } finally {
      setLoading(false);
    }
  }, [orgId, studentId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!ok) return;
    const t = window.setTimeout(() => setOk(''), 4000);
    return () => window.clearTimeout(t);
  }, [ok]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Summani kiriting');
      return;
    }
    setSaving(true);
    setError('');
    setOk('');
    try {
      await api(`/organizations/${orgId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          amount: value,
          provider,
          paidAt: paidAt || undefined,
          description: description.trim() || undefined,
        }),
      });
      setAmount('');
      setDescription('');
      setPaidAt(localToday());
      setOk('To‘lov qo‘shildi');
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlanmadi');
    } finally {
      setSaving(false);
    }
  }

  const name =
    studentName ||
    (data
      ? formatPersonName(`${data.student.firstName} ${data.student.lastName}`)
      : 'O‘quvchi');

  return (
    <Modal
      title="To‘lov"
      subtitle={name}
      onClose={onClose}
      size="lg"
      footer={
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Yopish
        </button>
      }
    >
      {error ? <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div> : null}
      {ok ? <div className="alert alert-success" style={{ marginBottom: 12 }}>{ok}</div> : null}

      {loading && !data ? (
        <p className="cell-muted">Yuklanmoqda...</p>
      ) : data ? (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: 10,
              marginBottom: 16,
            }}
          >
            <div className="card card-pad" style={{ padding: 12 }}>
              <div className="cell-muted" style={{ fontSize: 12 }}>Kurs narxi</div>
              <div style={{ fontWeight: 800 }}>{formatSom(data.student.totalFee)}</div>
            </div>
            <div className="card card-pad" style={{ padding: 12 }}>
              <div className="cell-muted" style={{ fontSize: 12 }}>To‘langan</div>
              <div style={{ fontWeight: 800, color: '#166534' }}>{formatSom(data.student.paidAmount)}</div>
            </div>
            <div className="card card-pad" style={{ padding: 12 }}>
              <div className="cell-muted" style={{ fontSize: 12 }}>Qarz</div>
              <div style={{ fontWeight: 800, color: data.student.debt > 0 ? '#b91c1c' : '#166534' }}>
                {formatSom(data.student.debt)}
              </div>
            </div>
          </div>

          {data.student.payUrl && data.student.qrDataUrl ? (
            <FormSection title="Click QR (o‘quvchi)">
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                <img
                  src={data.student.qrDataUrl}
                  alt="To‘lov QR"
                  width={140}
                  height={140}
                  style={{ imageRendering: 'pixelated', borderRadius: 8, border: '1px solid #e2e8f0' }}
                />
                <div style={{ flex: 1, minWidth: 180 }}>
                  <p className="cell-muted" style={{ margin: '0 0 8px', fontSize: 13 }}>
                    Kamerada skanerlanganda ism, qarz va Click to‘lov ochiladi.
                  </p>
                  <code style={{ fontSize: 11, wordBreak: 'break-all', display: 'block', marginBottom: 8 }}>
                    {data.student.payUrl}
                  </code>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(data.student.payUrl!);
                        setOk('Havola nusxalandi');
                      } catch {
                        setError('Nusxalanmadi');
                      }
                    }}
                  >
                    Havolani nusxalash
                  </button>
                </div>
              </div>
            </FormSection>
          ) : null}

          <FormSection title="Yangi to‘lov qo‘shish">
            <form onSubmit={submit}>
              <FormRow>
                <div>
                  <label className="field-label" htmlFor="pay-amount">Summa (so‘m)</label>
                  <MoneyInput
                    id="pay-amount"
                    value={amount}
                    onChange={setAmount}
                    placeholder="Masalan: 500 000"
                    required
                    disabled={saving}
                    autoFocus
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="pay-date">To‘langan sana</label>
                  <input
                    id="pay-date"
                    className="input"
                    type="date"
                    value={paidAt}
                    onChange={(e) => setPaidAt(e.target.value)}
                    disabled={saving}
                  />
                </div>
              </FormRow>
              <FormRow>
                <div>
                  <label className="field-label" htmlFor="pay-provider">Usul</label>
                  <select
                    id="pay-provider"
                    className="select"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as 'CASH' | 'CARD')}
                    disabled={saving}
                  >
                    {PROVIDERS.map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label" htmlFor="pay-desc">Izoh (ixtiyoriy)</label>
                  <input
                    id="pay-desc"
                    className="input"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Masalan: 1-to‘lov"
                    disabled={saving}
                  />
                </div>
              </FormRow>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                {data.student.debt > 0 ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={saving}
                    onClick={() => setAmount(String(Math.round(data.student.debt)))}
                  >
                    Qarzni to‘liq
                  </button>
                ) : null}
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saqlanmoqda...' : 'To‘lovni qo‘shish'}
                </button>
              </div>
            </form>
          </FormSection>

          <FormSection title="To‘lovlar tarixi">
            {!data.payments.length ? (
              <p className="cell-muted">Hali to‘lov yozuvi yo‘q</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 320, overflow: 'auto' }}>
                {data.payments.map((p) => (
                  <div
                    key={p.id}
                    className="card card-pad"
                    style={{
                      padding: '10px 12px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 12,
                      alignItems: 'flex-start',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800 }}>{formatSom(p.amount)}</div>
                      <div className="cell-muted" style={{ fontSize: 12, marginTop: 2 }}>
                        <ProviderBadge provider={p.provider} style={{ fontSize: 11, lineHeight: '18px', padding: '0 8px' }} />
                        {' · '}
                        {STATUS_LABELS[p.status] ?? p.status}
                        {p.description ? ` · ${p.description}` : ''}
                      </div>
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', color: '#64748b' }}>
                      {formatWhen(p.paidAt ?? p.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </FormSection>
        </>
      ) : null}
    </Modal>
  );
}
