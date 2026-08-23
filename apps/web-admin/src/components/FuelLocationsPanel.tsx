'use client';
import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { api, getUser } from '@/lib/api';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { RowActions } from '@/components/ui/RowActions';
import { ToolbarAddButton } from '@/components/ui/ToolbarIcons';
import { canMutateFleet, type Permission } from '@/lib/permissions';
const LocationPickerMap = dynamic(() => import('@/components/LocationPickerMap'), { ssr: false });
interface FuelLocation {
    id: string;
    name: string;
    address?: string | null;
    lat: number;
    lng: number;
    radiusMeters: number;
    isActive: boolean;
}
const emptyForm = {
    name: '',
    address: '',
    lat: 41.3173,
    lng: 61.0656,
    radiusMeters: 100,
};
export default function FuelLocationsPanel({ branchId = '' }: {
    branchId?: string;
}) {
    const user = getUser();
    const orgId = user?.organizationId;
    const canMutate = canMutateFleet(user?.role, user?.permissions as Permission[] | undefined);
    const [locations, setLocations] = useState<FuelLocation[]>([]);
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
        api<FuelLocation[]>(`/organizations/${orgId}/telematics/fuel-locations${q}`)
            .then(setLocations)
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
    const openEdit = (loc: FuelLocation) => {
        setEditingId(loc.id);
        setForm({
            name: loc.name,
            address: loc.address ?? '',
            lat: loc.lat,
            lng: loc.lng,
            radiusMeters: loc.radiusMeters,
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
        setSaving(true);
        setError('');
        try {
            const body = {
                name: form.name.trim(),
                address: form.address.trim() || undefined,
                lat: form.lat,
                lng: form.lng,
                radiusMeters: form.radiusMeters,
                ...(branchId ? { branchId } : {}),
            };
            if (editingId) {
                await api(`/organizations/${orgId}/telematics/fuel-locations/${editingId}`, {
                    method: 'PATCH',
                    body: JSON.stringify(body),
                });
            }
            else {
                await api(`/organizations/${orgId}/telematics/fuel-locations`, {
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
        if (!orgId)
            return;
        await api(`/organizations/${orgId}/telematics/fuel-locations/${id}`, { method: 'DELETE' });
        load();
    };
    if (loading)
        return <p className="cell-muted">Yuklanmoqda...</p>;
    return (<div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Yoqilg&apos;i quyish joylari</h3>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            Mashina belgilangan joyga kirganda avtomatik qayd etiladi
          </p>
        </div>
        {canMutate && <ToolbarAddButton label="Joy qo‘shish" onClick={openCreate} />}
      </div>

      {error && !showForm && (<div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>)}

      {!locations.length ? (<div className="card card-pad cell-muted">Hali yoqilg&apos;i quyish joylari belgilanmagan</div>) : (<div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {locations.map((loc) => (<div key={loc.id} className="card card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <div style={{ fontWeight: 700 }}>{loc.name}</div>
                {loc.address && <div style={{ fontSize: 13, color: '#64748b' }}>{loc.address}</div>}
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                  {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)} · radius {loc.radiusMeters} m
                </div>
              </div>
              <RowActions
                onEdit={canMutate ? () => openEdit(loc) : undefined}
                onDelete={canMutate ? () => remove(loc.id) : undefined}
                confirmMessage="Joyni o‘chirishni tasdiqlaysizmi?"
              />
            </div>))}
        </div>)}

      {showForm && (
        <Modal
          title={editingId ? 'Joyni tahrirlash' : "Yangi yoqilg'i joyi"}
          subtitle="Nom va xaritada nuqta tanlang."
          onClose={closeForm}
          size="xl"
          footer={(
            <>
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={closeForm}>Bekor</button>
              <button type="button" className="btn btn-primary" disabled={saving || !form.name.trim()} onClick={() => void save()}>
                {saving ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </>
          )}
        >
          {error && <div className="alert alert-error">{error}</div>}
          <FormSection title="Asosiy">
            <FormRow>
              <div>
                <label className="field-label">Nomi</label>
                <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Masalan: Lukoil, Hazorasp" disabled={saving} autoFocus/>
              </div>
              <div>
                <label className="field-label">Manzil (ixtiyoriy)</label>
                <input className="input" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} disabled={saving}/>
              </div>
            </FormRow>
            <div>
              <label className="field-label">Radius (metr)</label>
              <input className="input" type="number" min={20} value={form.radiusMeters} onChange={(e) => setForm((f) => ({ ...f, radiusMeters: Number(e.target.value) }))} disabled={saving}/>
            </div>
          </FormSection>
          <FormSection title="Xarita">
            <LocationPickerMap lat={form.lat} lng={form.lng} radiusMeters={form.radiusMeters} onChange={(lat, lng) => setForm((f) => ({ ...f, lat, lng }))} onPlaceSelect={(name) => setForm((f) => ({ ...f, name: f.name || name }))} showSearch height={420}/>
          </FormSection>
        </Modal>
      )}
    </div>);
}
