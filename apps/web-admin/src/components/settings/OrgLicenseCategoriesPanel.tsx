'use client';

import { useEffect, useState } from 'react';
import { PageBody, PageShell } from '@/components/ui/DataTable';
import {
    addLicenseCategory,
    DEFAULT_LICENSE_CATEGORIES,
    ensureLicenseCategoriesLoaded,
    getLicenseCategoriesSnapshot,
    subscribeLicenseCategories,
} from '@/lib/license-categories';

export function OrgLicenseCategoriesPanel({ orgId }: { orgId: string }) {
    const [categories, setCategories] = useState<string[]>(getLicenseCategoriesSnapshot());
    const [newCategory, setNewCategory] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [ok, setOk] = useState('');

    useEffect(() => {
        void ensureLicenseCategoriesLoaded(orgId).finally(() => setLoading(false));
        return subscribeLicenseCategories(() => setCategories(getLicenseCategoriesSnapshot()));
    }, [orgId]);

    useEffect(() => {
        if (!ok) return;
        const t = window.setTimeout(() => setOk(''), 3500);
        return () => window.clearTimeout(t);
    }, [ok]);

    async function add(e: React.FormEvent) {
        e.preventDefault();
        const value = newCategory.trim();
        if (!value) return;
        setSaving(true);
        setError('');
        setOk('');
        try {
            await addLicenseCategory(orgId, value);
            setNewCategory('');
            setOk(`«${value.toUpperCase()}» qo‘shildi`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik');
        } finally {
            setSaving(false);
        }
    }

    const custom = categories.filter((c) => !DEFAULT_LICENSE_CATEGORIES.includes(c));

    return (
        <PageShell>
            <PageBody>
                <p className="cell-muted" style={{ marginBottom: 16 }}>
                    O‘quvchilar va mashinalar uchun haydovchilik toifalari. Standart toifalar o‘chirib bo‘lmaydi.
                </p>

                {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
                {ok && <div className="alert alert-success" style={{ marginBottom: 12 }}>{ok}</div>}

                {loading ? (
                    <p className="cell-muted">Yuklanmoqda...</p>
                ) : (
                    <>
                        <div className="settings-chip-list">
                            {categories.map((c) => (
                                <span key={c} className="settings-chip">{c}</span>
                            ))}
                        </div>

                        {custom.length > 0 && (
                            <p className="payroll-field-hint" style={{ marginTop: 12 }}>
                                Qo‘shimcha toifalar: {custom.join(', ')}
                            </p>
                        )}

                        <form onSubmit={add} className="settings-inline-form" style={{ marginTop: 20 }}>
                            <div style={{ flex: 1 }}>
                                <label className="field-label" htmlFor="new-category">Yangi toifa</label>
                                <input
                                    id="new-category"
                                    className="input"
                                    value={newCategory}
                                    onChange={(e) => setNewCategory(e.target.value.toUpperCase())}
                                    placeholder="Masalan: BC"
                                />
                            </div>
                            <button type="submit" className="btn btn-primary" disabled={saving || !newCategory.trim()}>
                                {saving ? '...' : 'Qo‘shish'}
                            </button>
                        </form>
                    </>
                )}
            </PageBody>
        </PageShell>
    );
}
