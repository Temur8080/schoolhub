'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
interface VehicleEvent {
    id: string;
    eventType: 'OFF_ROUTE' | 'FUEL_VISIT';
    message: string;
    lat: number | null;
    lng: number | null;
    createdAt: string;
    user?: {
        firstName: string;
        lastName: string;
    } | null;
    fuelLocation?: {
        name: string;
    } | null;
}
interface HistoryData {
    vehicle: {
        plateNumber: string;
        brand?: string | null;
        model?: string | null;
        assignedInstructor?: {
            firstName: string;
            lastName: string;
        } | null;
        defaultRoute?: {
            name: string;
        } | null;
    };
    events: VehicleEvent[];
    total: number;
}
interface VehicleHistoryModalProps {
    orgId: string;
    vehicleId: string;
    plateNumber: string;
    onClose: () => void;
}
function eventLabel(type: string) {
    if (type === 'OFF_ROUTE')
        return 'Marshrutdan chiqish';
    if (type === 'FUEL_VISIT')
        return 'Yoqilg\'i quyish';
    return type;
}
function eventColor(type: string) {
    if (type === 'OFF_ROUTE')
        return '#DC2626';
    if (type === 'FUEL_VISIT')
        return '#2563EB';
    return '#64748b';
}
function defaultFromDate() {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
}
function defaultToDate() {
    return new Date().toISOString().slice(0, 10);
}
export default function VehicleHistoryModal({ orgId, vehicleId, plateNumber, onClose, }: VehicleHistoryModalProps) {
    const [from, setFrom] = useState(defaultFromDate());
    const [to, setTo] = useState(defaultToDate());
    const [eventType, setEventType] = useState('');
    const [data, setData] = useState<HistoryData | null>(null);
    const [daily, setDaily] = useState<{
        distanceKm: number;
        pointCount: number;
        avgSpeedKmh: number | null;
        maxSpeedKmh: number | null;
        trackingSource: string | null;
    } | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape')
                onClose();
        };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [onClose]);
    useEffect(() => {
        setLoading(true);
        setError('');
        const params = new URLSearchParams({ from, to });
        if (eventType)
            params.set('eventType', eventType);
        const today = new Date().toISOString().slice(0, 10);
        Promise.all([
            api<HistoryData>(`/organizations/${orgId}/telematics/vehicles/${vehicleId}/history?${params}`),
            api<{
                distanceKm: number;
                pointCount: number;
                avgSpeedKmh: number | null;
                maxSpeedKmh: number | null;
                trackingSource: string | null;
            }>(`/organizations/${orgId}/telematics/vehicles/${vehicleId}/daily-stats?date=${today}`).catch(() => null),
        ])
            .then(([history, stats]) => {
            setData(history);
            setDaily(stats);
        })
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
    }, [orgId, vehicleId, from, to, eventType]);
    return (<div className="modal-overlay" onClick={onClose} role="presentation">
      <div className="modal-panel attendance-history-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
            Mashina tarixi — {plateNumber}
          </h2>
          <button type="button" className="btn btn-secondary" onClick={onClose}>✕</button>
        </div>

        <div className="attendance-history-modal__filters" style={{ flexWrap: 'wrap', gap: 8 }}>
          <label style={{ fontSize: 13 }}>
            Dan
            <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ marginLeft: 6 }}/>
          </label>
          <label style={{ fontSize: 13 }}>
            Gacha
            <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ marginLeft: 6 }}/>
          </label>
          <select className="select" value={eventType} onChange={(e) => setEventType(e.target.value)}>
            <option value="">Barcha voqealar</option>
            <option value="OFF_ROUTE">Marshrutdan chiqish</option>
            <option value="FUEL_VISIT">Yoqilg&apos;i quyish</option>
          </select>
        </div>

        {data?.vehicle && (<div style={{ fontSize: 13, color: '#64748b', marginBottom: 8 }}>
            Hodim: {data.vehicle.assignedInstructor
                ? `${data.vehicle.assignedInstructor.firstName} ${data.vehicle.assignedInstructor.lastName}`
                : '—'}
            {' · '}
            Marshrut: {data.vehicle.defaultRoute?.name ?? '—'}
          </div>)}

        <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--text-muted)' }}>
          Kunlik km, max tezlik, marshrut va yoqilg‘i — mashina kuzatuvi
        </p>

        {daily && (<div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 8,
                marginBottom: 12,
                padding: 12,
                borderRadius: 10,
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
            }}>
            <div>
              <div style={{ fontSize: 11, color: '#64748b' }}>Bugun bosib o‘tgan</div>
              <div style={{ fontWeight: 800, fontSize: 18 }}>{daily.distanceKm} km</div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: '#64748b' }}>Max tezlik</div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                {daily.maxSpeedKmh != null ? `${daily.maxSpeedKmh} km/s` : '—'}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: '#64748b' }}>O‘rtacha tezlik</div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                {daily.avgSpeedKmh != null ? `${daily.avgSpeedKmh} km/s` : '—'}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: '#64748b' }}>Yoqilg‘i / manba</div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                {(data?.events.filter((e) => e.eventType === 'FUEL_VISIT').length ?? 0)} ta
                {daily.trackingSource === 'phone'
                ? ' · Telefon GPS'
                : daily.trackingSource
                    ? ' · GPS qurilma'
                    : ''}
              </div>
            </div>
          </div>)}

        <div className="attendance-history-modal__summary">
          Jami: <strong>{data?.total ?? 0}</strong> ta voqea
        </div>

        <div className="attendance-history-modal__body">
          {error && <div className="alert alert-error">{error}</div>}
          {loading ? (<p className="cell-muted">Yuklanmoqda...</p>) : !data?.events.length ? (<p className="cell-muted">Tanlangan davrda voqealar yo&apos;q</p>) : (<div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data.events.map((ev) => (<div key={ev.id} className="card card-pad" style={{ borderLeft: `4px solid ${eventColor(ev.eventType)}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: 13, color: eventColor(ev.eventType) }}>
                      {eventLabel(ev.eventType)}
                    </span>
                    <span style={{ fontSize: 12, color: '#64748b' }}>
                      {new Date(ev.createdAt).toLocaleString('uz-UZ')}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, marginTop: 4 }}>{ev.message}</div>
                  {ev.user && (<div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                      Hodim: {ev.user.firstName} {ev.user.lastName}
                    </div>)}
                </div>))}
            </div>)}
        </div>

        <div className="attendance-history-modal__footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>Yopish</button>
        </div>
      </div>
    </div>);
}
