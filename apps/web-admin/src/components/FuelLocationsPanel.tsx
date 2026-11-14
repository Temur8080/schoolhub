'use client';
import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { api, getUser } from '@/lib/api';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { RowActions } from '@/components/ui/RowActions';
import { ToolbarAddButton } from '@/components/ui/ToolbarIcons';
import { canMutateFleet, type Permission } from '@/lib/permissions';
import { localToday } from '@/lib/csv';
import { formatTime as uzFormatTime, formatPlate } from '@/lib/format';
const LocationPickerMap = dynamic(() => import('@/components/LocationPickerMap'), { ssr: false });

interface FuelLocation {
    id: string;
    name: string;
    address?: string | null;
    lat: number;
    lng: number;
    radiusMeters: number;
    isActive: boolean;
    todayVisitCount?: number;
    todayDate?: string;
}

interface FuelVisitVehicle {
    vehicle: {
        id: string;
        plateNumber: string;
        brand: string | null;
        model: string | null;
    };
    visitCount: number;
    lastEnteredAt: string;
    entries: Array<{
        id: string;
        enteredAt: string;
        instructor: { id: string; firstName: string; lastName: string } | null;
    }>;
}

interface FuelVisitsResponse {
    date: string;
    location: { id: string; name: string; address?: string | null; radiusMeters: number };
    totalVisits: number;
    uniqueVehicles: number;
    vehicles: FuelVisitVehicle[];
}

const emptyForm = {
    name: '',
    address: '',
    lat: 41.3173,
    lng: 61.0656,
    radiusMeters: 100,
};

function formatTime(iso: string) {
    try {
        return uzFormatTime(iso);
    } catch {
        return iso;
    }
}

function vehicleLabel(v: FuelVisitVehicle['vehicle']) {
    const model = [v.brand, v.model].filter(Boolean).join(' ');
    return model ? `${formatPlate(v.plateNumber)} · ${model}` : formatPlate(v.plateNumber);
}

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

    const [visitsLoc, setVisitsLoc] = useState<FuelLocation | null>(null);
    const [visitsDate, setVisitsDate] = useState(localToday);
    const [visits, setVisits] = useState<FuelVisitsResponse | null>(null);
    const [visitsLoading, setVisitsLoading] = useState(false);
    const [visitsError, setVisitsError] = useState('');
    const [expandedVehicleId, setExpandedVehicleId] = useState<string | null>(null);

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

    const loadVisits = useCallback((locationId: string, date: string) => {
        if (!orgId)
            return;
        setVisitsLoading(true);
        setVisitsError('');
        const q = date ? `?date=${encodeURIComponent(date)}` : '';
        api<FuelVisitsResponse>(`/organizations/${orgId}/telematics/fuel-locations/${locationId}/visits${q}`)
            .then((data) => {
                setVisits(data);
                setExpandedVehicleId(null);
            })
            .catch((e) => setVisitsError(e instanceof Error ? e.message : 'Xatolik'))
            .finally(() => setVisitsLoading(false));
    }, [orgId]);

    useEffect(() => {
        if (!visitsLoc)
            return;
        loadVisits(visitsLoc.id, visitsDate);
    }, [visitsLoc, visitsDate, loadVisits]);

    useEffect(() => {
        if (!showForm && !visitsLoc)
            return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || saving)
                return;
            if (showForm) {
                setShowForm(false);
                setEditingId(null);
            }
            else if (visitsLoc) {
                setVisitsLoc(null);
                setVisits(null);
            }
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [showForm, visitsLoc, saving]);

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
    const openVisits = (loc: FuelLocation) => {
        setVisitsDate(loc.todayDate || localToday());
        setVisits(null);
        setVisitsError('');
        setVisitsLoc(loc);
    };
    const closeForm = () => {
        if (saving)
            return;
        setShowForm(false);
        setEditingId(null);
    };
    const closeVisits = () => {
        setVisitsLoc(null);
        setVisits(null);
        setVisitsError('');
        setExpandedVehicleId(null);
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
            Mashina belgilangan joyga kirganda avtomatik qayd etiladi. Joyga bosing — kunlik kirishlar.
          </p>
        </div>
        {canMutate && <ToolbarAddButton label="Joy qo‘shish" onClick={openCreate} />}
      </div>

      {error && !showForm && (<div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>)}

      {!locations.length ? (<div className="card card-pad cell-muted">Hali yoqilg&apos;i quyish joylari belgilanmagan</div>) : (<div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {locations.map((loc, i) => {
            const count = loc.todayVisitCount ?? 0;
            return (
              <div
                key={loc.id}
                className="card card-pad"
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, cursor: 'pointer' }}
                onClick={() => openVisits(loc)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ')
                        openVisits(loc);
                }}
                role="button"
                tabIndex={0}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ fontWeight: 700 }}><span className="list-no">{i + 1}</span>{loc.name}</div>
                    <span style={{
                      fontSize: 12,
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 999,
                      background: count > 0 ? '#DCFCE7' : '#F1F5F9',
                      color: count > 0 ? '#166534' : '#64748b',
                    }}>
                      Bugun: {count} kirish
                    </span>
                  </div>
                  {loc.address && <div style={{ fontSize: 13, color: '#64748b' }}>{loc.address}</div>}
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                    {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)} · radius {loc.radiusMeters} m
                  </div>
                </div>
                <div onClick={(e) => e.stopPropagation()}>
                  <RowActions
                    onEdit={canMutate ? () => openEdit(loc) : undefined}
                    onDelete={canMutate ? () => remove(loc.id) : undefined}
                    confirmMessage="Joyni o‘chirishni tasdiqlaysizmi?"
                  />
                </div>
              </div>
            );
          })}
        </div>)}

      {visitsLoc && (
        <Modal
          title={visitsLoc.name}
          subtitle="Qaysi mashina necha marta va qachon kirgani"
          onClose={closeVisits}
          size="lg"
          footer={(
            <button type="button" className="btn btn-secondary" onClick={closeVisits}>Yopish</button>
          )}
        >
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
            <label className="field-label" style={{ margin: 0 }}>Sana</label>
            <input
              className="input"
              type="date"
              value={visitsDate}
              onChange={(e) => setVisitsDate(e.target.value)}
              style={{ width: 170 }}
            />
            {visits && (
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '6px 10px', borderRadius: 8, background: '#EFF6FF', color: '#1D4ED8' }}>
                  {visits.uniqueVehicles} ta mashina
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '6px 10px', borderRadius: 8, background: '#F0FDF4', color: '#166534' }}>
                  {visits.totalVisits} ta kirish
                </span>
              </div>
            )}
          </div>

          {visitsError && <div className="alert alert-error" style={{ marginBottom: 12 }}>{visitsError}</div>}

          {visitsLoading && !visits ? (
            <p className="cell-muted">Yuklanmoqda...</p>
          ) : !visits?.vehicles.length ? (
            <div className="card card-pad cell-muted">Bu kunda hali hech qaysi mashina kirmagan</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {visits.vehicles.map((row, i) => {
                const open = expandedVehicleId === row.vehicle.id;
                return (
                  <div key={row.vehicle.id} className="card card-pad" style={{ padding: 12 }}>
                    <button
                      type="button"
                      onClick={() => setExpandedVehicleId(open ? null : row.vehicle.id)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        background: 'transparent',
                        border: 0,
                        padding: 0,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700 }}><span className="list-no">{i + 1}</span>{vehicleLabel(row.vehicle)}</div>
                        <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                          Oxirgi kirish: {formatTime(row.lastEnteredAt)}
                        </div>
                      </div>
                      <span style={{
                        fontSize: 13,
                        fontWeight: 800,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: '#FEF3C7',
                        color: '#92400E',
                        whiteSpace: 'nowrap',
                      }}>
                        {row.visitCount} marta
                      </span>
                    </button>
                    {open && (
                      <div style={{ marginTop: 10, borderTop: '1px solid #E2E8F0', paddingTop: 10 }}>
                        {row.entries.map((entry, ei) => {
                          const instructor = entry.instructor
                            ? `${entry.instructor.firstName} ${entry.instructor.lastName}`.trim()
                            : null;
                          return (
                            <div
                              key={entry.id}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                gap: 8,
                                fontSize: 13,
                                padding: '6px 0',
                                borderBottom: '1px solid #F1F5F9',
                              }}
                            >
                              <span style={{ fontWeight: 600 }}><span className="list-no">{ei + 1}</span>{formatTime(entry.enteredAt)}</span>
                              <span style={{ color: '#64748b' }}>{instructor || 'Instructor nomaʼlum'}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Modal>
      )}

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
