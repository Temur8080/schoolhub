'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { PageBody, PageShell } from '@/components/ui/DataTable';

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
                    phone: form.phone.trim(),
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
        return <p className="cell-muted">Yuklanmoqda...</p>;
    }

    return (
        <PageShell>
            <PageBody>
                {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
                {ok && <div className="alert alert-success" style={{ marginBottom: 12 }}>{ok}</div>}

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
                        <p className="payroll-field-hint">To‘lov callback manzili uchun (o‘zgartirilmaydi)</p>
                    </div>
                    <div>
                        <label className="field-label" htmlFor="org-phone">Telefon</label>
                        <input
                            id="org-phone"
                            className="input"
                            value={form.phone}
                            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                            placeholder="+998901234567"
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
            </PageBody>
        </PageShell>
    );
}
