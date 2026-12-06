'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatPhone } from '@/lib/format';
import { Modal } from '@/components/ui/Modal';
import { PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';

type Relation = 'MOTHER' | 'FATHER' | 'GUARDIAN' | 'OTHER';
type GuardianRow = {
    id: string;
    relation: Relation;
    isPrimary: boolean;
    guardian: { id: string; firstName: string; lastName: string; phone: string; login: string | null; isActive: boolean; lastLoginAt: string | null };
    credentials: { login: string; password: string } | null;
};

export const RELATION_LABELS: Record<Relation, string> = {
    MOTHER: 'Ona',
    FATHER: 'Ota',
    GUARDIAN: 'Vasiy',
    OTHER: 'Boshqa',
};

/** O‘quvchi kartasidagi «Ota-onalar» bo‘limi: ro‘yxat, qo‘shish, o‘chirish, kirish ma’lumotlari. */
export function StudentGuardians({ orgId, studentId, canMutate }: { orgId: string; studentId: string; canMutate: boolean }) {
    const base = `/organizations/${orgId}/students/${studentId}/guardians`;
    const [rows, setRows] = useState<GuardianRow[] | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [adding, setAdding] = useState(false);
    const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', relation: 'MOTHER' as Relation });
    const [creds, setCreds] = useState<{ name: string; login: string; password: string; fresh: boolean } | null>(null);

    const load = useCallback(async () => {
        try {
            setRows(await api<GuardianRow[]>(base));
            setError('');
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Yuklanmadi');
        }
    }, [base]);

    useEffect(() => { void load(); }, [load]);

    async function run(key: string, fn: () => Promise<void>) {
        setBusy(key);
        setError('');
        try {
            await fn();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        } finally {
            setBusy(null);
        }
    }

    function submit() {
        const phone = phonePayload(form.phone);
        if (!form.firstName.trim() || !form.lastName.trim() || !phone) {
            setError('Ism, familiya va telefonni to‘ldiring');
            return;
        }
        void run('add', async () => {
            const row = await api<GuardianRow>(base, {
                method: 'POST',
                body: JSON.stringify({ firstName: form.firstName.trim(), lastName: form.lastName.trim(), phone, relation: form.relation }),
            });
            setAdding(false);
            setForm({ firstName: '', lastName: '', phone: '', relation: 'MOTHER' });
            if (row.credentials)
                setCreds({ name: `${row.guardian.lastName} ${row.guardian.firstName}`, ...row.credentials, fresh: true });
            await load();
        });
    }

    function remove(row: GuardianRow) {
        if (!confirm(`${row.guardian.lastName} ${row.guardian.firstName} o‘quvchidan ajratilsinmi?`)) return;
        void run(row.id, async () => {
            await api(`${base}/${row.id}`, { method: 'DELETE' });
            await load();
        });
    }

    function makePrimary(row: GuardianRow) {
        void run(row.id, async () => {
            await api(`${base}/${row.id}`, { method: 'PATCH', body: JSON.stringify({ isPrimary: true }) });
            await load();
        });
    }

    function resetPassword(row: GuardianRow) {
        if (!confirm('Yangi parol yaratilsinmi? Eski parol ishlamay qoladi.')) return;
        void run(row.id, async () => {
            const res = await api<{ login: string; password: string }>(`${base}/${row.id}/reset-password`, { method: 'POST' });
            setCreds({ name: `${row.guardian.lastName} ${row.guardian.firstName}`, ...res, fresh: true });
            await load();
        });
    }

    return (
        <section className="sc-card">
            <h2 className="sc-card__title">
                Ota-onalar
                {canMutate && (
                    <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: 'auto', float: 'right' }} onClick={() => setAdding(true)}>
                        + Qo‘shish
                    </button>
                )}
            </h2>
            {error && <div className="alert alert-error">{error}</div>}
            {!rows && !error && <p className="cell-muted">Yuklanmoqda…</p>}
            {rows && !rows.length && <p className="cell-muted">Ota-ona biriktirilmagan</p>}
            {rows && rows.length > 0 && (
                <div className="sc-people">
                    {rows.map((r) => (
                        <div key={r.id} className="sc-person" style={{ alignItems: 'flex-start' }}>
                            <span className="sc-person__avatar">{(r.guardian.firstName[0] ?? '') + (r.guardian.lastName[0] ?? '')}</span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div className="cell-primary">
                                    {r.guardian.lastName} {r.guardian.firstName}
                                    {r.isPrimary && <span className="badge badge-green" style={{ marginLeft: 6 }}>Asosiy</span>}
                                    {!r.guardian.isActive && <span className="badge badge-gray" style={{ marginLeft: 6 }}>Nofaol</span>}
                                </div>
                                <div className="cell-muted">
                                    {RELATION_LABELS[r.relation]} · {formatPhone(r.guardian.phone)}
                                    {r.guardian.lastLoginAt ? '' : ' · ilovaga kirmagan'}
                                </div>
                                {canMutate && (
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                                        {r.credentials && (
                                            <button type="button" className="sc-edit" onClick={() => setCreds({ name: `${r.guardian.lastName} ${r.guardian.firstName}`, ...r.credentials!, fresh: false })}>
                                                Login/parol
                                            </button>
                                        )}
                                        <button type="button" className="sc-edit" disabled={busy === r.id} onClick={() => resetPassword(r)}>Yangi parol</button>
                                        {!r.isPrimary && (
                                            <button type="button" className="sc-edit" disabled={busy === r.id} onClick={() => makePrimary(r)}>Asosiy qilish</button>
                                        )}
                                        <button type="button" className="sc-edit" disabled={busy === r.id} onClick={() => remove(r)}>Ajratish</button>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {adding && (
                <Modal
                    title="Ota-ona qo‘shish"
                    subtitle="Telefon bo‘yicha hisob topiladi yoki yangisi yaratiladi"
                    onClose={() => setAdding(false)}
                    footer={(
                        <>
                            <button type="button" className="btn btn-secondary" onClick={() => setAdding(false)}>Bekor qilish</button>
                            <button type="button" className="btn btn-primary" disabled={busy === 'add'} onClick={submit}>
                                {busy === 'add' ? '…' : 'Qo‘shish'}
                            </button>
                        </>
                    )}
                >
                    <div className="sc-creds">
                        <label className="field-label">Familiya</label>
                        <input className="input" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
                        <label className="field-label">Ism</label>
                        <input className="input" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
                        <label className="field-label">Telefon</label>
                        <PhoneInput className="input" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} />
                        <label className="field-label">Kim bo‘ladi</label>
                        <select className="input" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value as Relation })}>
                            {(Object.keys(RELATION_LABELS) as Relation[]).map((k) => <option key={k} value={k}>{RELATION_LABELS[k]}</option>)}
                        </select>
                        {error && <div className="alert alert-error">{error}</div>}
                    </div>
                </Modal>
            )}

            {creds && (
                <Modal
                    title="Ota-ona ilova ma’lumotlari"
                    subtitle={creds.name}
                    onClose={() => setCreds(null)}
                    footer={<button type="button" className="btn btn-primary" onClick={() => setCreds(null)}>Tushunarli</button>}
                >
                    <div className="sc-creds">
                        <label className="field-label">Login</label>
                        <code className="input">{creds.login}</code>
                        <label className="field-label">Parol</label>
                        <code className="input">{creds.password}</code>
                        <p className="cell-muted">
                            {creds.fresh ? 'Ma’lumotni ota-onaga yetkazing. ' : ''}
                            Ota-ona shu login bilan mobil ilovaga kirib, farzandining davomati, baholari va to‘lovlarini ko‘radi.
                        </p>
                    </div>
                </Modal>
            )}
        </section>
    );
}
