'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { SettingsAlert, SettingsCard, SettingsPanel } from '@/components/settings/SettingsCard';

type Academics = { mixedClassesEnabled: boolean };

const MODES: Array<{ value: boolean; title: string; text: string }> = [
  {
    value: false,
    title: 'Aralashmasdan o‘qiydi',
    text: 'Har o‘quvchi barcha fanlarni faqat o‘z sinfi bilan o‘qiydi (an’anaviy tartib).',
  },
  {
    value: true,
    title: 'Aralash o‘qiydi',
    text: 'O‘quvchi ayrim fanlarni boshqa sinf bilan o‘qiy oladi (masalan, 6-A o‘quvchisi matematikani 5-A bilan). Rasmiy sinfi, to‘lovi va sinf rahbari o‘zgarmaydi.',
  },
];

export function OrgAcademicsPanel({ orgId }: { orgId: string }) {
  const [saved, setSaved] = useState<Academics | null>(null);
  const [mixed, setMixed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api<{ academics: Academics }>(`/organizations/${orgId}/settings`);
      setSaved(data.academics);
      setMixed(data.academics.mixedClassesEnabled);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yuklash xatosi');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!ok) return;
    const t = window.setTimeout(() => setOk(''), 3500);
    return () => window.clearTimeout(t);
  }, [ok]);

  async function save() {
    setSaving(true);
    setError('');
    setOk('');
    try {
      const res = await api<{ academics: Academics }>(`/organizations/${orgId}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({ mixedClassesEnabled: mixed }),
      });
      setSaved(res.academics);
      setMixed(res.academics.mixedClassesEnabled);
      setOk('O‘quv jarayoni sozlamasi saqlandi');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="settings-loading">Yuklanmoqda...</p>;

  const dirty = saved !== null && saved.mixedClassesEnabled !== mixed;

  return (
    <SettingsPanel>
      {error ? <SettingsAlert type="error">{error}</SettingsAlert> : null}
      {ok ? <SettingsAlert type="success">{ok}</SettingsAlert> : null}

      <SettingsCard
        title="O‘quvchilar qanday o‘qiydi"
        description="Maktabingiz tartibiga mosini tanlang. Keyin istalgan vaqtda o‘zgartirish mumkin."
      >
        <div style={{ display: 'grid', gap: 12 }} role="radiogroup" aria-label="O‘qish tartibi">
          {MODES.map((m) => {
            const active = mixed === m.value;
            return (
              <label
                key={String(m.value)}
                style={{
                  display: 'flex',
                  gap: 12,
                  alignItems: 'flex-start',
                  padding: '14px 16px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  border: `1.5px solid ${active ? 'var(--primary, #2563EB)' : 'var(--border, #e5e7eb)'}`,
                  background: active ? 'var(--primary-soft, rgba(37,99,235,0.06))' : 'transparent',
                }}
              >
                <input
                  type="radio"
                  name="mixed-classes"
                  checked={active}
                  onChange={() => setMixed(m.value)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  <strong style={{ display: 'block', marginBottom: 2 }}>{m.title}</strong>
                  <span className="settings-field-hint" style={{ margin: 0 }}>{m.text}</span>
                </span>
              </label>
            );
          })}
        </div>
        {saved?.mixedClassesEnabled && !mixed ? (
          <p className="settings-field-hint" style={{ marginTop: 12 }}>
            O‘chirilsa, boshqa sinf bilan o‘qishga yozilgan o‘quvchilar yana faqat o‘z sinfi ro‘yxatida ko‘rinadi.
            Yozuvlar o‘chirilmaydi — qayta yoqilsa tiklanadi.
          </p>
        ) : null}
        <div className="settings-form-grid__actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn btn-primary" disabled={saving || !dirty} onClick={() => void save()}>
            {saving ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
        </div>
      </SettingsCard>
    </SettingsPanel>
  );
}
