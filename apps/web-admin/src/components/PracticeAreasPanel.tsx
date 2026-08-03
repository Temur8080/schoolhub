'use client';
import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { api, getUser } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';

const PolygonDrawerMap = dynamic(() => import('@/components/PolygonDrawerMap'), { ssr: false });

interface PracticeArea {
    id: string;
    name: string;
    polygon: Array<{ lat: number; lng: number }>;
    isActive: boolean;
}

const emptyForm = {
    name: '',
    polygon: [] as Array<{ lat: number; lng: number }>,
};

export default function PracticeAreasPanel({ branchId = '' }: { branchId?: string }) {
    const orgId = getUser()?.organizationId;
    const [areas, setAreas] = useState<PracticeArea[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState(emptyForm);

    const load = useCallback(() => {
        if (!orgId)
            return;
        setLoading(true);
        const q = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
        api<PracticeArea[]>(`/organizations/${orgId}/telematics/practice-areas${q}`)
            .then(setAreas)
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
    }, [orgId, branchId]);

    useEffect(() => {
        load();
    }, [load]);

    useEffect(() => {
        if (!showForm)
            return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !saving) {
                setShowForm(false);
                setEditingId(null);
            }
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [showForm, saving]);

    const openCreate = () => {
        setEditingId(null);
        setForm(emptyForm);
        setError('');
        setShowForm(true);
    };

    const openEdit = (area: PracticeArea) => {
        setEditingId(area.id);
        setForm({
            name: area.name,
            polygon: area.polygon ?? [],
        });
        setError('');
        setShowForm(true);
    };

    const closeForm = () => {
        if (saving)
            return;
        setShowForm(false);
        setEditingId(null);
    };

    const save = async () => {
        if (!orgId || !form.name.trim())
            return;
        if (form.polygon.length < 3) {
            setError('Poligon kamida 3 ta nuqtadan iborat bo\'lishi kerak');
            return;
        }
        setSaving(true);
        setError('');
        try {
            const body = {
                name: form.name.trim(),
                polygon: form.polygon,
                ...(branchId ? { branchId } : {}),
            };
            if (editingId) {
                await api(`/organizations/${orgId}/telematics/practice-areas/${editingId}`, {
                    method: 'PATCH',
                    body: JSON.stringify(body),
                });
            }
            else {
                await api(`/organizations/${orgId}/telematics/practice-areas`, {
                    method: 'POST',
                    body: JSON.stringify(body),
                });
            }
            setShowForm(false);
            setEditingId(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    };

    const remove = async (id: string) => {
        if (!orgId || !confirm('Mashq poligonini o\'chirasizmi?'))
            return;
        await api(`/organizations/${orgId}/telematics/practice-areas/${id}`, { method: 'DELETE' });
        load();
    };

    if (loading)
        return <p className="cell-muted">Yuklanmoqda...</p>;

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Mashq poligonlari</h3>
                    <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
                        Amaliy darsda mashina poligonga kirganda vaqt va km avtomatik hisoblanadi
                    </p>
                </div>
                <button type="button" className="btn btn-primary" onClick={openCreate}>
                    + Poligon qo&apos;shish
                </button>
            </div>

            {error && !showForm && (
                <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>
            )}

            {!areas.length ? (
                <div className="card card-pad cell-muted">Hali mashq poligoni belgilanmagan</div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {areas.map((area) => (
                        <div
                            key={area.id}
                            className="card card-pad"
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}
                        >
                            <div>
                                <div style={{ fontWeight: 700 }}>{area.name}</div>
                                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                                    {area.polygon?.length ?? 0} ta nuqta
                                    {!area.isActive ? ' · nofaol' : ''}
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(area)}>
                                    Tahrir
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    style={{ color: '#DC2626' }}
                                    onClick={() => remove(area.id)}
                                >
                                    O&apos;chirish
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {showForm && (
                <Modal title={editingId ? 'Poligonni tahrirlash' : 'Yangi mashq poligoni'} onClose={closeForm} maxWidth={960}>
                    {error && <div className="alert alert-error">{error}</div>}
                    <div style={{ display: 'grid', gap: 12 }}>
                        <div>
                            <label className="field-label">Nomi</label>
                            <input
                                className="input"
                                value={form.name}
                                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                                placeholder="Masalan: Asosiy mashq maydoni"
                                disabled={saving}
                                autoFocus
                            />
                        </div>
                        <div>
                            <label className="field-label">Chegara (xaritada bosing)</label>
                            <p style={{ margin: '0 0 8px', fontSize: 12, color: '#64748b' }}>
                                Nuqtalarni bosing → «Yopish» → saqlang. Oxirgi nuqtani olib tashlash: «Ortga».
                            </p>
                            <PolygonDrawerMap
                                polygon={form.polygon}
                                onChange={(polygon) => setForm((f) => ({ ...f, polygon }))}
                                height={420}
                            />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                            <button type="button" className="btn btn-secondary" onClick={closeForm} disabled={saving}>
                                Bekor
                            </button>
                            <button type="button" className="btn btn-primary" onClick={save} disabled={saving || form.polygon.length < 3}>
                                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                            </button>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
