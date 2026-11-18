'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { SettingsAlert, SettingsCard, SettingsPanel } from '@/components/settings/SettingsCard';

const DEFAULT_DEADLINE = '14:00';

export function OrgLessonRulesPanel({ orgId }: { orgId: string }) {
  const [enabled, setEnabled] = useState(true);
  const [time, setTime] = useState(DEFAULT_DEADLINE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api<{ practicalCreateDeadline: string | null }>(
        `/organizations/${orgId}/settings`,
      );
      const value = data.practicalCreateDeadline;
      setEnabled(Boolean(value));
      setTime(value || DEFAULT_DEADLINE);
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

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (enabled && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setError('Vaqtni to‘g‘ri kiriting (masalan 14:00)');
      return;
    }
    setSaving(true);
    setError('');
    setOk('');
    try {
      await api(`/organizations/${orgId}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({ practicalCreateDeadline: enabled ? time : '' }),
      });
      setOk(
        enabled
          ? `Saqlandi: amaliy mashg‘ulotni ${time} gacha qo‘shish mumkin`
          : 'Saqlandi: amaliy mashg‘ulot qo‘shishda vaqt cheklovi yo‘q',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="settings-loading">Yuklanmoqda...</p>;
  }

  return (
    <SettingsPanel>
      {error ? <SettingsAlert type="error">{error}</SettingsAlert> : null}
      {ok ? <SettingsAlert type="success">{ok}</SettingsAlert> : null}

      <SettingsCard
        title="Amaliy mashg‘ulot qo‘shish vaqti"
        description="Barcha xodimlar uchun (panel va mobil ilova): belgilangan vaqtdan keyin yangi amaliy mashg‘ulot qo‘shib bo‘lmaydi"
      >
        <form onSubmit={save} className="settings-form-grid">
          <div className="settings-form-grid__full">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              <span>Vaqt chegarasi yoqilgan</span>
            </label>
          </div>
          <div>
            <label className="field-label" htmlFor="practical-deadline">Oxirgi vaqt (Toshkent)</label>
            <input
              id="practical-deadline"
              className="input"
              type="time"
              required={enabled}
              disabled={!enabled}
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
            <p className="settings-field-hint">
              {enabled
                ? `${time || DEFAULT_DEADLINE} dan keyin «+ Amaliy dars» bosilganda «qo‘shish mumkin emas» bildirishnomasi chiqadi`
                : 'Cheklov o‘chiq — amaliy mashg‘ulotni istalgan vaqtda qo‘shish mumkin'}
            </p>
          </div>
          <div className="settings-form-grid__actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </SettingsCard>
    </SettingsPanel>
  );
}
