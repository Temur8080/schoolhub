'use client';
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '@/lib/api';
import { HAZORASP_CENTER } from '@/lib/map-region';
import { syncMapBasemap } from '@/lib/map-leaflet';
import { ROUTE_LINE } from '@/lib/route-map';
import { FormSection, Modal } from '@/components/ui/Modal';

interface VehicleEvent {
  id: string;
  eventType: 'OFF_ROUTE' | 'FUEL_VISIT' | 'SPEEDING' | 'IN_VEHICLE' | string;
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

interface DailyStats {
  distanceKm: number;
  pointCount: number;
  avgSpeedKmh: number | null;
  maxSpeedKmh: number | null;
  trackingSource: string | null;
  date: string;
  trail: Array<{ lat: number; lng: number; recordedAt?: string; speed?: number | null }>;
}

interface VehicleHistoryModalProps {
  orgId: string;
  vehicleId: string;
  plateNumber: string;
  onClose: () => void;
}

function eventLabel(type: string) {
  if (type === 'OFF_ROUTE') return 'Marshrutdan chiqish';
  if (type === 'FUEL_VISIT') return "Yoqilg'i quyish";
  if (type === 'SPEEDING') return 'Tezlik oshishi';
  if (type === 'IN_VEHICLE') return 'Avtomobilda';
  return type;
}

function eventTone(type: string) {
  if (type === 'OFF_ROUTE') return 'danger';
  if (type === 'FUEL_VISIT') return 'info';
  if (type === 'SPEEDING') return 'warn';
  if (type === 'IN_VEHICLE') return 'ok';
  return 'muted';
}

function defaultFromDate() {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

function defaultToDate() {
  return new Date().toISOString().slice(0, 10);
}

function formatWhen(iso: string) {
  try {
    return new Date(iso).toLocaleString('uz-UZ', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function TrailMap({ trail }: { trail: DailyStats['trail'] }) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.Layer[]>([]);
  const lineRef = useRef<L.Polyline | null>(null);

  useEffect(() => {
    if (!elRef.current || mapRef.current) return;
    const map = L.map(elRef.current, { zoomControl: true, attributionControl: false });
    layersRef.current = syncMapBasemap(map, [], 'standard', 'light');
    map.setView([HAZORASP_CENTER.lat, HAZORASP_CENTER.lng], 13);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = [];
      lineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (lineRef.current) {
      map.removeLayer(lineRef.current);
      lineRef.current = null;
    }
    if (trail.length < 2) return;
    const latlngs = trail.map((p) => [p.lat, p.lng] as [number, number]);
    const line = L.polyline(latlngs, {
      color: ROUTE_LINE.active,
      weight: 4,
      opacity: 0.9,
    }).addTo(map);
    lineRef.current = line;
    map.fitBounds(line.getBounds(), { padding: [24, 24], maxZoom: 16 });
  }, [trail]);

  return <div ref={elRef} className="vh-map" />;
}

export default function VehicleHistoryModal({
  orgId,
  vehicleId,
  plateNumber,
  onClose,
}: VehicleHistoryModalProps) {
  const [from, setFrom] = useState(defaultFromDate());
  const [to, setTo] = useState(defaultToDate());
  const [day, setDay] = useState(defaultToDate());
  const [eventType, setEventType] = useState('');
  const [data, setData] = useState<HistoryData | null>(null);
  const [daily, setDaily] = useState<DailyStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ from, to });
    if (eventType) params.set('eventType', eventType);
    Promise.all([
      api<HistoryData>(
        `/organizations/${orgId}/telematics/vehicles/${vehicleId}/history?${params}`,
      ),
      api<DailyStats>(
        `/organizations/${orgId}/telematics/vehicles/${vehicleId}/daily-stats?date=${day}`,
      ).catch(() => null),
    ])
      .then(([history, stats]) => {
        setData(history);
        setDaily(stats);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [orgId, vehicleId, from, to, eventType, day]);

  const fuelInRange = data?.events.filter((e) => e.eventType === 'FUEL_VISIT').length ?? 0;
  const speedingInRange = data?.events.filter((e) => e.eventType === 'SPEEDING').length ?? 0;
  const offRouteInRange = data?.events.filter((e) => e.eventType === 'OFF_ROUTE').length ?? 0;
  const vehicleMeta = data?.vehicle;
  const carLabel = [vehicleMeta?.brand, vehicleMeta?.model].filter(Boolean).join(' ');
  const instructor = vehicleMeta?.assignedInstructor
    ? `${vehicleMeta.assignedInstructor.firstName} ${vehicleMeta.assignedInstructor.lastName}`
    : '—';
  const routeName = vehicleMeta?.defaultRoute?.name ?? '—';

  return (
    <Modal
      title={`Mashina tarixi — ${plateNumber}`}
      subtitle={[carLabel || null, `Hodim: ${instructor}`, `Marshrut: ${routeName}`]
        .filter(Boolean)
        .join(' · ')}
      onClose={onClose}
      size="lg"
      footer={(
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Yopish
        </button>
      )}
    >
      <div className="vh-toolbar">
        <label className="vh-field">
          <span>Dan</span>
          <input className="input students-filter-select" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="vh-field">
          <span>Gacha</span>
          <input className="input students-filter-select" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="vh-field">
          <span>Kunlik iz</span>
          <input className="input students-filter-select" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <label className="vh-field vh-field--grow">
          <span>Voqea</span>
          <select className="select students-filter-select" value={eventType} onChange={(e) => setEventType(e.target.value)}>
            <option value="">Barcha voqealar</option>
            <option value="OFF_ROUTE">Marshrutdan chiqish</option>
            <option value="FUEL_VISIT">Yoqilg&apos;i quyish</option>
            <option value="SPEEDING">Tezlik oshishi</option>
            <option value="IN_VEHICLE">Avtomobilda</option>
          </select>
        </label>
      </div>

      <div className="page-head__stats vh-stats">
        <div className="page-head__stat">
          <strong>{daily ? `${daily.distanceKm}` : '—'}</strong>
          <span>Kunlik km{daily ? ` · ${daily.date}` : ''}</span>
        </div>
        <div className="page-head__stat">
          <strong>{daily?.maxSpeedKmh != null ? daily.maxSpeedKmh : '—'}</strong>
          <span>Max tezlik (km/s)</span>
        </div>
        <div className="page-head__stat">
          <strong>{daily?.avgSpeedKmh != null ? daily.avgSpeedKmh : '—'}</strong>
          <span>O‘rtacha · {daily?.pointCount ?? 0} nuqta</span>
        </div>
        <div className="page-head__stat">
          <strong>{data?.total ?? 0}</strong>
          <span>
            Voqealar · T{speedingInRange} · M{offRouteInRange} · Y{fuelInRange}
            {daily?.trackingSource === 'phone' ? ' · Tel' : daily?.trackingSource ? ' · GPS' : ''}
          </span>
        </div>
      </div>

      <FormSection title="Kunlik marshrut izi">
        {daily && daily.trail.length >= 2 ? (
          <TrailMap trail={daily.trail} />
        ) : (
          <p className="form-modal__hint" style={{ margin: 0 }}>
            Tanlangan kunda marshrut izi yo‘q
          </p>
        )}
      </FormSection>

      <FormSection title="Voqealar" hint={`${data?.total ?? 0} ta yozuv`}>
        {error && <div className="alert alert-error">{error}</div>}
        {loading ? (
          <p className="form-modal__hint" style={{ margin: 0 }}>Yuklanmoqda...</p>
        ) : !data?.events.length ? (
          <p className="form-modal__hint" style={{ margin: 0 }}>Tanlangan davrda voqealar yo&apos;q</p>
        ) : (
          <div className="vh-events">
            {data.events.map((ev) => (
              <article key={ev.id} className={`vh-event vh-event--${eventTone(ev.eventType)}`}>
                <div className="vh-event__top">
                  <span className="vh-event__type">{eventLabel(ev.eventType)}</span>
                  <time className="vh-event__time" dateTime={ev.createdAt}>
                    {formatWhen(ev.createdAt)}
                  </time>
                </div>
                <p className="vh-event__msg">{ev.message}</p>
                {(ev.user || ev.fuelLocation?.name) && (
                  <div className="vh-event__meta">
                    {ev.user ? `${ev.user.firstName} ${ev.user.lastName}` : null}
                    {ev.user && ev.fuelLocation?.name ? ' · ' : null}
                    {ev.fuelLocation?.name ?? null}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </FormSection>
    </Modal>
  );
}
