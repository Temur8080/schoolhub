'use client';

import { useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext, type Branch } from '@/lib/branch-context';
import { DataTable } from '@/components/ui/DataTable';
import { RowActions } from '@/components/ui/RowActions';
import { StatusBadge } from '@/components/ui/PageHeader';
import { FormSection, Modal } from '@/components/ui/Modal';
import { PhoneInput, phonePayload } from '@/components/ui/FormattedInputs';
import { SettingsAlert, SettingsCard, SettingsPanel } from '@/components/settings/SettingsCard';
import { confirmDialog } from '@/components/ui/ConfirmDialog';

const emptyForm = { name: '', address: '', phone: '' };

export function OrgBranchesPanel() {
    const user = getUser();
    const orgId = user?.organizationId;
    const canEdit = user?.role === 'DIRECTOR';
    const { refreshBranches } = useBranchContext();
    const [branches, setBranches] = useState<Branch[]>([]);
    const [editing, setEditing] = useState<Branch | null>(null);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    function load() {
        if (!orgId) return;
        api<Branch[]>(`/organizations/${orgId}/branches?includeInactive=true`)
            .then(setBranches)
            .catch((e) => setError(e.message));
    }

    useEffect(() => { load(); }, [orgId]);

    useEffect(() => {
        if (!editing) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setEditing(null);
            }
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [editing]);

    function openEdit(b: Branch) {
        setEditing(b);
        setForm({
            name: b.name,
            address: b.address ?? '',
            phone: b.phone ?? '',
        });
        setError('');
    }

    async function saveEdit() {
        if (!orgId || !editing || !form.name.trim()) return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/branches/${editing.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    name: form.name.trim(),
                    address: form.address.trim() || undefined,
                    phone: phonePayload(form.phone) || undefined,
                }),
            });
            setEditing(null);
            load();
            await refreshBranches();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        } finally {
            setSaving(false);
        }
    }

    async function toggleActive(b: Branch) {
        if (!orgId || !canEdit) return;
        const next = !(b.isActive !== false);
        const label = next ? 'faollashtirish' : 'o‘chirish (nofaol)';
        if (!await confirmDialog(`«${b.name}» filialini ${label}?`)) return;
        setError('');
        try {
            await api(`/organizations/${orgId}/branches/${b.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ isActive: next }),
            });
            load();
            await refreshBranches();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
    }

    if (!orgId) {
        return <SettingsAlert type="error">Tashkilot topilmadi</SettingsAlert>;
    }

    return (
        <SettingsPanel>
            {error && !editing ? <SettingsAlert type="error">{error}</SettingsAlert> : null}

            <SettingsCard
                title="Filiallar"
                description="Yangi filial qo‘shish faqat Super Admin panelida (Tashkilotlar) amalga oshiriladi."
            >
                <DataTable footer={`${branches.length} ta filial`}>
                    <thead>
                        <tr>
                            <th className="col-no">№</th>
                            <th>Nomi</th>
                            <th>Manzil</th>
                            <th>Telefon</th>
                            <th>O&apos;quvchilar</th>
                            <th>Sinflar</th>
                            <th>Xodimlar</th>
                            <th>Holat</th>
                            {canEdit && <th className="col-actions">Amallar</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {branches.map((b, i) => {
                            const active = b.isActive !== false;
                            return (
                                <tr key={b.id}>
                                    <td className="col-no">{i + 1}</td>
                                    <td><span className="cell-primary">{b.name}</span></td>
                                    <td>{b.address || '—'}</td>
                                    <td>{b.phone || '—'}</td>
                                    <td>{b._count?.students ?? 0}</td>
                                    <td>{b._count?.groups ?? 0}</td>
                                    <td>{b._count?.users ?? 0}</td>
                                    <td><StatusBadge status={active ? 'ACTIVE' : 'INACTIVE'} /></td>
                                    {canEdit && (
                                        <td className="col-actions">
                                            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggleActive(b)}>
                                                    {active ? 'Nofaol' : 'Faollashtirish'}
                                                </button>
                                                <RowActions onEdit={() => openEdit(b)} />
                                            </div>
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                        {!branches.length && (
                            <tr><td colSpan={canEdit ? 9 : 8} className="empty empty--state">Filiallar yo&apos;q</td></tr>
                        )}
                    </tbody>
                </DataTable>
            </SettingsCard>

            {canEdit && editing && (
                <Modal
                    title="Filialni tahrirlash"
                    subtitle={editing.name}
                    onClose={() => setEditing(null)}
                    size="sm"
                    footer={(
                        <>
                        <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={saving}>Bekor</button>
                        <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={saving || !form.name.trim()}>
                            {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                        </button>
                        </>
                      )}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    <FormSection title="Asosiy">
                        <div>
                            <label className="field-label">Nomi</label>
                            <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                        </div>
                        <div>
                            <label className="field-label">Manzil</label>
                            <input className="input" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} />
                        </div>
                        <div>
                            <label className="field-label">Telefon</label>
                            <PhoneInput value={form.phone} onChange={(phone) => setForm((f) => ({ ...f, phone }))} />
                        </div>
                    </FormSection>
                </Modal>
            )}
        </SettingsPanel>
    );
}
