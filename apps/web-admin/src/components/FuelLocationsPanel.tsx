'use client';
import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { api, getUser } from '@/lib/api';
import { FormRow, FormSection, Modal } from '@/components/ui/Modal';
import { RowActions } from '@/components/ui/RowActions';
import { Panel, SearchInput, StatRow, Toolbar } from '@/components/ui/PageHeader';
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
    const [fuelQuery, setFuelQuery] = useState('');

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
    const fq = fuelQuery.trim().toLowerCase();
    const shownLocations = locations.filter((l) => !fq || [l.name, l.address].filter(Boolean).join(' ').toLowerCase().includes(fq));
    const todayTotal = locations.reduce((sum, l) => sum + (l.todayVisitCount ?? 0), 0);
    const visitedToday = locations.filter((l) => (l.todayVisitCount ?? 0) > 0).length;
    const avgRadius = locations.length ? Math.round(locations.reduce((sum, l) => sum + l.radiusMeters, 0) / locations.length) : 0;
    return (<div className="fuel2">
      <StatRow stats={[
        { label: 'Yoqilg‘i joylari', value: loading ? <span className="skeleton">0</span> : locations.length, hint: locations.length ? `o‘rtacha radius ${avgRadius} m` : undefined, tone: 'primary' },
        { label: 'Bugungi kirishlar', value: loading ? <span className="skeleton">0</span> : todayTotal, hint: 'avtomatik qayd etildi', tone: 'success' },
        { label: 'Bugun faol joylar', value: loading ? <span className="skeleton">0</span> : visitedToday, hint: `${Math.max(0, locations.length - visitedToday)} tasiga kirilmagan`, tone: 'warning' },
      ]}/>

      {error && !showForm && (<div className="alert alert-error">{error}</div>)}

      <Panel
        className="fuel2-panel"
        title="Yoqilg‘i quyish joylari"
        sub="Avtobus belgilangan joyga kirganda avtomatik qayd etiladi. Kartaga bosing — kunlik kirishlar."
        flush
      >
        <Toolbar end={canMutate ? (<button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14"/></svg>
            <span>Joy qo‘shish</span>
          </button>) : undefined}>
          <SearchInput value={fuelQuery} onChange={setFuelQuery} placeholder="Nomi yoki manzil…"/>
        </Toolbar>
        {!locations.length ? (<div className="fuel2-empty">
            <div className="fuel2-empty__title">{loading ? 'Yuklanmoqda…' : 'Hali yoqilg‘i quyish joylari belgilanmagan'}</div>
            {!loading && <p>Joy qo‘shing — xaritada nuqta va radius belgilanadi, avtobus kirishi avtomatik hisoblanadi.</p>}
            {!loading && canMutate && (<button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><span>Joy qo‘shish</span></button>)}
          </div>) : !shownLocations.length ? (<div className="fuel2-empty">Qidiruvga mos joy topilmadi</div>) : (<div className="fuel2-grid">
          {shownLocations.map((loc, i) => {
            const count = loc.todayVisitCount ?? 0;
            return (
              <div
                key={loc.id}
                className={`fuel2-card${count > 0 ? ' is-active' : ''}`}
                onClick={() => openVisits(loc)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ')
                        openVisits(loc);
                }}
                role="button"
                tabIndex={0}
              >
                <div className="fuel2-card__head">
                  <span className="fuel2-card__icon" aria-hidden>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M7 8h4"/><path d="M14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V9l-3-3"/></svg>
                  </span>
                  <div className="fuel2-card__titles">
                    <div className="fuel2-card__name"><span className="list-no">{i + 1}</span>{loc.name}</div>
                    <div className="fuel2-card__addr">{loc.address || 'Manzil ko‘rsatilmagan'}</div>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <RowActions
                      onEdit={canMutate ? () => openEdit(loc) : undefined}
                      onDelete={canMutate ? () => remove(loc.id) : undefined}
                      confirmMessage="Joyni o‘chirishni tasdiqlaysizmi?"
                    />
                  </div>
                </div>
                <div className="fuel2-card__foot">
                  <span className={`chip${count > 0 ? ' chip--success' : ''}`}>Bugun: {count} kirish</span>
                  <span className="fuel2-card__coords">{loc.lat.toFixed(5)}, {loc.lng.toFixed(5)} · {loc.radiusMeters} m</span>
                </div>
              </div>
            );
          })}
        </div>)}
      </Panel>

      {visitsLoc && (
        <Modal
          title={visitsLoc.name}
          subtitle="Qaysi avtobus necha marta va qachon kirgani"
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
                <span style={{ fontSize: 12, fontWeight: 700, padding: '6px 10px', borderRadius: 8, background: 'var(--primary-soft)', color: 'var(--primary-strong)' }}>
                  {visits.uniqueVehicles} ta avtobus
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '6px 10px', borderRadius: 8, background: 'var(--success-soft)', color: 'var(--success-text)' }}>
                  {visits.totalVisits} ta kirish
                </span>
              </div>
            )}
          </div>

          {visitsError && <div className="alert alert-error" style={{ marginBottom: 12 }}>{visitsError}</div>}

          {visitsLoading && !visits ? (
            <p className="cell-muted">Yuklanmoqda...</p>
          ) : !visits?.vehicles.length ? (
            <div className="card card-pad cell-muted">Bu kunda hali hech qaysi avtobus kirmagan</div>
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
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                          Oxirgi kirish: {formatTime(row.lastEnteredAt)}
                        </div>
                      </div>
                      <span style={{
                        fontSize: 13,
                        fontWeight: 800,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: 'var(--warning-soft)',
                        color: 'var(--warning-text)',
                        whiteSpace: 'nowrap',
                      }}>
                        {row.visitCount} marta
                      </span>
                    </button>
                    {open && (
                      <div style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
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
                                borderBottom: '1px solid var(--border)',
                              }}
                            >
                              <span style={{ fontWeight: 600 }}><span className="list-no">{ei + 1}</span>{formatTime(entry.enteredAt)}</span>
                              <span style={{ color: 'var(--text-muted)' }}>{instructor || 'Haydovchi nomaʼlum'}</span>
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
