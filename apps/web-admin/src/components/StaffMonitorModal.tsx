'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { formatDateTime, formatTime, formatPlate } from '@/lib/format';
import { CloseIcon } from '@/components/ui/Modal';
interface StaffRef {
    id: string;
    firstName: string;
    lastName: string;
    role?: string;
}
interface MonitorSettings {
    enabled: boolean;
    inVehicleSpeedKmh: number;
    speedLimitKmh: number;
    trackDuringWorkHoursOnly: boolean;
    notifyOnSpeeding: boolean;
    notifyOnFuelVisit: boolean;
    notifyOnOffRoute: boolean;
}
interface DailyMonitor {
    staff: {
        id: string;
        firstName: string;
        lastName: string;
        role: string;
        phone?: string;
        vehicles: Array<{
            id: string;
            plateNumber: string;
            brand?: string;
            model?: string;
        }>;
    };
    settings: MonitorSettings;
    date: string;
    workSchedule: Array<{
        startTime: string;
        endTime: string;
        locationName?: string | null;
    }>;
    summary: {
        distanceKm: number;
        inVehicleDistanceKm: number;
        maxSpeedKmh: number;
        avgSpeedKmh: number | null;
        inVehicleMinutes: number;
        inVehicleNow: boolean;
        lastSpeedKmh: number | null;
        fuelVisitCount: number;
        speedingCount: number;
        offRouteCount: number;
        pointCount: number;
        routes: string[];
        mode: string;
        thresholdKmh: number;
    };
    live: {
        lat: number;
        lng: number;
        updatedAt: string;
        fresh: boolean;
    } | null;
    events: Array<{
        id: string;
        type: string;
        message: string;
        at: string;
        vehicle?: {
            plateNumber: string;
        } | null;
        fuelLocation?: {
            name: string;
        } | null;
    }>;
}
function Kpi({ label, value, hint, color, }: {
    label: string;
    value: string | number;
    hint?: string;
    color?: string;
}) {
    return (<div className="card card-pad" style={{ borderTop: color ? `3px solid ${color}` : undefined }}>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: color ?? 'inherit' }}>{value}</div>
      {hint && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{hint}</div>}
    </div>);
}
interface FleetHistoryEvent {
    id: string;
    eventType: string;
    message: string;
    createdAt: string;
    lat?: number | null;
    lng?: number | null;
    vehicle?: {
        plateNumber: string;
        brand?: string | null;
        model?: string | null;
    } | null;
    fuelLocation?: {
        name: string;
    } | null;
}
const EVENT_TYPE_LABEL: Record<string, string> = {
    OFF_ROUTE: 'Marshrutdan chiqish',
    FUEL_VISIT: 'Yoqilg‘i',
    SPEEDING: 'Tezlik oshishi',
    IN_VEHICLE: 'Avtomobilda',
};
export default function StaffMonitorModal({ staff, onClose, }: {
    staff: StaffRef;
    onClose: () => void;
}) {
    const orgId = getUser()?.organizationId;
    const [tab, setTab] = useState<'day' | 'history' | 'settings'>('day');
    const [date, setDate] = useState(() => {
        const n = new Date();
        return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
    });
    const [data, setData] = useState<DailyMonitor | null>(null);
    const [settings, setSettings] = useState<MonitorSettings | null>(null);
    const [history, setHistory] = useState<FleetHistoryEvent[]>([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [loading, setLoading] = useState(true);
    const loadDay = useCallback(() => {
        if (!orgId)
            return;
        setLoading(true);
        setError('');
        api<DailyMonitor>(`/organizations/${orgId}/telematics/staff/${staff.id}/daily-monitor?date=${encodeURIComponent(date)}`)
            .then((d) => {
            setData(d);
            setSettings(d.settings);
        })
            .catch((e) => setError(e instanceof Error ? e.message : 'Yuklash xatosi'))
            .finally(() => setLoading(false));
    }, [orgId, staff.id, date]);
    const loadHistory = useCallback(() => {
        if (!orgId)
            return;
        setHistoryLoading(true);
        setError('');
        const to = new Date();
        const from = new Date();
        from.setDate(from.getDate() - 30);
        const fromStr = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
        const toStr = `${to.getFullYear()}-${String(to.getMonth() + 1).padStart(2, '0')}-${String(to.getDate()).padStart(2, '0')}`;
        api<{
            events: FleetHistoryEvent[];
        }>(`/organizations/${orgId}/telematics/staff/${staff.id}/fleet-events?from=${fromStr}&to=${toStr}`)
            .then((r) => setHistory(r.events ?? []))
            .catch((e) => setError(e instanceof Error ? e.message : 'Tarix yuklanmadi'))
            .finally(() => setHistoryLoading(false));
    }, [orgId, staff.id]);
    useEffect(() => {
        if (tab !== 'day')
            return;
        loadDay();
        const t = setInterval(loadDay, 8000);
        return () => clearInterval(t);
    }, [loadDay, tab]);
    useEffect(() => {
        if (tab === 'history')
            loadHistory();
    }, [tab, loadHistory]);
    const saveSettings = async () => {
        if (!orgId || !settings)
            return;
        setSaving(true);
        setError('');
        try {
            const updated = await api<MonitorSettings>(`/organizations/${orgId}/telematics/staff/${staff.id}/monitoring-settings`, { method: 'PATCH', body: JSON.stringify(settings) });
            setSettings(updated);
            setTab('day');
            loadDay();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlash xatosi');
        }
        finally {
            setSaving(false);
        }
    };
    const s = data?.summary;
    const modeLabel = s?.mode === 'vehicle' || s?.inVehicleNow
        ? `Avtomobilda (≥ ${s?.thresholdKmh ?? 10} km/soat)`
        : 'Piyoda / kutish';
    return (<div className="modal-overlay" onClick={onClose}>
      <div className="modal-panel modal-panel-lg" style={{ maxHeight: '92vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              Kuzatish · {staff.firstName} {staff.lastName}
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              Kunlik km, max tezlik, marshrut, yoqilg‘i · sozlamalar shaxsiy
            </p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Yopish" title="Yopish (Esc)"><CloseIcon /></button>
        </div>

        <div style={{ display: 'flex', gap: 8, padding: '0 20px 12px', flexWrap: 'wrap' }}>
          <button type="button" className={`btn ${tab === 'day' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('day')}>
            Kunlik kuzatuv
          </button>
          <button type="button" className={`btn ${tab === 'history' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('history')}>
            GPS tarixi
          </button>
          <button type="button" className={`btn ${tab === 'settings' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('settings')}>
            Sozlamalar
          </button>
          {tab === 'day' && (<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 160, marginLeft: 'auto' }}/>)}
        </div>

        {error && <div className="alert-error" style={{ margin: '0 20px 12px' }}>{error}</div>}

        <div className="modal-body" style={{ padding: '0 20px 20px' }}>
          {tab === 'day' && (<>
              {loading && !data ? (<div style={{ padding: 24, color: 'var(--text-muted)' }}>Yuklanmoqda...</div>) : (<>
                  <div style={{
                    display: 'flex',
                    gap: 10,
                    alignItems: 'center',
                    marginBottom: 14,
                    flexWrap: 'wrap',
                }}>
                    <span style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: s?.inVehicleNow ? '#DBEAFE' : '#F1F5F9',
                    color: s?.inVehicleNow ? '#1D4ED8' : '#64748b',
                }}>
                      {modeLabel}
                    </span>
                    {data?.live?.fresh && (<span style={{ fontSize: 12, color: '#16A34A', fontWeight: 600 }}>
                        ● Jonli GPS
                      </span>)}
                    {data?.staff.vehicles?.length ? (<span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Mashina:{' '}
                        {data.staff.vehicles.map((v) => v.plateNumber).join(', ')}
                      </span>) : (<span style={{ fontSize: 12, color: '#DC2626' }}>
                        Mashina biriktirilmagan — telefon GPS yig‘iladi
                      </span>)}
                  </div>

                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                    gap: 10,
                    marginBottom: 16,
                }}>
                    <Kpi label="Bosib o‘tilgan" value={`${s?.distanceKm ?? 0} km`} color="#2563EB"/>
                    <Kpi label="Avtomobilda" value={`${s?.inVehicleDistanceKm ?? 0} km`} hint={`${s?.inVehicleMinutes ?? 0} daqiqa`} color="#7C3AED"/>
                    <Kpi label="Max tezlik" value={`${s?.maxSpeedKmh ?? 0}`} hint="km/soat" color="#DC2626"/>
                    <Kpi label="O‘rtacha" value={s?.avgSpeedKmh != null ? `${s.avgSpeedKmh}` : '—'} hint="km/soat" color="#F59E0B"/>
                    <Kpi label="Yoqilg‘i" value={s?.fuelVisitCount ?? 0} color="#16A34A"/>
                    <Kpi label="Tezlik oshishi" value={s?.speedingCount ?? 0} color="#EA580C"/>
                    <Kpi label="Marshrutdan chiqish" value={s?.offRouteCount ?? 0} color="#BE123C"/>
                  </div>

                  <div className="card card-pad" style={{ marginBottom: 12 }}>
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>Marshrutlar</div>
                    {s?.routes?.length ? (<div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {s.routes.map((r) => (<span key={r} style={{
                            fontSize: 12,
                            fontWeight: 600,
                            padding: '4px 10px',
                            borderRadius: 8,
                            background: '#FEF3C7',
                            color: '#92400E',
                        }}>
                            {r}
                          </span>))}
                      </div>) : (<div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                        Bugun marshrut qayd etilmagan
                      </div>)}
                  </div>

                  {!!data?.workSchedule?.length && (<div className="card card-pad" style={{ marginBottom: 12 }}>
                      <div style={{ fontWeight: 700, marginBottom: 6 }}>Bugungi ish grafigi</div>
                      {data.workSchedule.map((w, i) => (<div key={i} style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                          {w.startTime} – {w.endTime}
                          {w.locationName ? ` · ${w.locationName}` : ''}
                        </div>))}
                    </div>)}

                  <div className="card card-pad">
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>
                      Voqealar ({data?.events.length ?? 0})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflow: 'auto' }}>
                      {(data?.events ?? []).map((e) => (<div key={e.id} style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        fontSize: 13,
                    }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <strong>{e.type}</strong>
                            <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                              {formatTime(e.at)}
                            </span>
                          </div>
                          <div>{e.message}</div>
                          {(e.vehicle || e.fuelLocation) && (<div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                              {formatPlate(e.vehicle?.plateNumber)}
                              {e.fuelLocation ? ` · ${e.fuelLocation.name}` : ''}
                            </div>)}
                        </div>))}
                      {!data?.events?.length && (<div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Voqea yo‘q</div>)}
                    </div>
                  </div>
                </>)}
            </>)}

          {tab === 'history' && (<div className="card card-pad">
              <div style={{ fontWeight: 700, marginBottom: 8 }}>
                GPS voqealar (oxirgi 30 kun) · {history.length} ta
              </div>
              {historyLoading ? (<div style={{ padding: 16, color: 'var(--text-muted)' }}>Yuklanmoqda...</div>) : (<div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflow: 'auto' }}>
                  {history.map((e) => (<div key={e.id} style={{
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        fontSize: 13,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <strong>{EVENT_TYPE_LABEL[e.eventType] ?? e.eventType}</strong>
                        <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                          {formatDateTime(e.createdAt)}
                        </span>
                      </div>
                      <div style={{ marginTop: 4 }}>{e.message}</div>
                      {(e.vehicle || e.fuelLocation) && (<div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                          {formatPlate(e.vehicle?.plateNumber)}
                          {e.fuelLocation ? ` · ${e.fuelLocation.name}` : ''}
                        </div>)}
                    </div>))}
                  {!history.length && (<div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                      GPS voqea tarixi yo‘q
                    </div>)}
                </div>)}
            </div>)}

          {tab === 'settings' && settings && (<div className="card card-pad" style={{ display: 'grid', gap: 14 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input type="checkbox" checked={settings.enabled} onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}/>
                <span>
                  <strong>Kuzatuv yoqilgan</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    O‘chirilsa bu xodim uchun km/tezlik yig‘ilmaydi
                  </div>
                </span>
              </label>

              <div>
                <label className="field-label">Avtomobilda deb baholash (km/soat)</label>
                <input className="input" type="number" min={1} step={1} value={settings.inVehicleSpeedKmh} onChange={(e) => setSettings({ ...settings, inVehicleSpeedKmh: Number(e.target.value) || 10 })}/>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                  Shu tezlikdan yuqori → avtomobilda harakatlangan deb hisoblanadi (standart: 10)
                </div>
              </div>

              <div>
                <label className="field-label">Tezlik limiti (km/soat)</label>
                <input className="input" type="number" min={10} step={5} value={settings.speedLimitKmh} onChange={(e) => setSettings({ ...settings, speedLimitKmh: Number(e.target.value) || 80 })}/>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input type="checkbox" checked={settings.trackDuringWorkHoursOnly} onChange={(e) => setSettings({ ...settings, trackDuringWorkHoursOnly: e.target.checked })}/>
                <span>
                  Faqat ish grafigi ichida yig‘ish
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Ish jadvalidagi soatlar tashqarisida statistika yozilmaydi
                  </div>
                </span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input type="checkbox" checked={settings.notifyOnSpeeding} onChange={(e) => setSettings({ ...settings, notifyOnSpeeding: e.target.checked })}/>
                Tezlik oshganda ogohlantirish
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input type="checkbox" checked={settings.notifyOnFuelVisit} onChange={(e) => setSettings({ ...settings, notifyOnFuelVisit: e.target.checked })}/>
                Yoqilg‘i shahobchasiga kirganda qayd
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input type="checkbox" checked={settings.notifyOnOffRoute} onChange={(e) => setSettings({ ...settings, notifyOnOffRoute: e.target.checked })}/>
                Marshrutdan chiqishda ogohlantirish
              </label>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setTab('day')}>
                  Bekor
                </button>
                <button type="button" className="btn btn-primary" onClick={saveSettings} disabled={saving}>
                  {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </div>)}
        </div>
      </div>
    </div>);
}
