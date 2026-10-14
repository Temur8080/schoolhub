'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { SettingsAlert, SettingsCard, SettingsPanel } from '@/components/settings/SettingsCard';
import { PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';

type OrgProfile = {
  name: string;
  slug: string;
  phone: string;
  address: string;
  email: string;
  licenseNo: string;
  inn: string;
};

export function OrgProfilePanel({ orgId }: { orgId: string }) {
  const [profile, setProfile] = useState<OrgProfile | null>(null);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    address: '',
    email: '',
    licenseNo: '',
    inn: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api<{ profile: OrgProfile }>(`/organizations/${orgId}/settings`);
      setProfile(data.profile);
      setForm({
        name: data.profile.name,
        phone: data.profile.phone,
        address: data.profile.address,
        email: data.profile.email,
        licenseNo: data.profile.licenseNo,
        inn: data.profile.inn,
      });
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
    setSaving(true);
    setError('');
    setOk('');
    try {
      const res = await api<{ profile: OrgProfile }>(`/organizations/${orgId}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.name.trim(),
          phone: phonePayload(form.phone),
          address: form.address.trim(),
          email: form.email.trim(),
          licenseNo: form.licenseNo.trim(),
          inn: form.inn.trim(),
        }),
      });
      setProfile(res.profile);
      setOk('Tashkilot ma’lumotlari saqlandi');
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
        title="Asosiy ma’lumotlar"
        description="Tashkilot nomi, aloqa va litsenziya rekvizitlari"
      >
        <form onSubmit={save} className="settings-form-grid">
          <div>
            <label className="field-label" htmlFor="org-name">Tashkilot nomi</label>
            <input
              id="org-name"
              className="input"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="org-slug">Slug</label>
            <input id="org-slug" className="input" value={profile?.slug ?? ''} readOnly disabled />
            <p className="settings-field-hint">To‘lov callback manzili uchun (o‘zgartirilmaydi)</p>
          </div>
          <div>
            <label className="field-label" htmlFor="org-phone">Telefon</label>
            <PhoneInput
              id="org-phone"
              value={form.phone}
              onChange={(phone) => setForm((f) => ({ ...f, phone }))}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="org-email">Email</label>
            <input
              id="org-email"
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </div>
          <div className="settings-form-grid__full">
            <label className="field-label" htmlFor="org-address">Manzil</label>
            <input
              id="org-address"
              className="input"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="org-license">Litsenziya raqami</label>
            <input
              id="org-license"
              className="input"
              value={form.licenseNo}
              onChange={(e) => setForm((f) => ({ ...f, licenseNo: e.target.value }))}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="org-inn">INN</label>
            <input
              id="org-inn"
              className="input"
              value={form.inn}
              onChange={(e) => setForm((f) => ({ ...f, inn: e.target.value }))}
            />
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
