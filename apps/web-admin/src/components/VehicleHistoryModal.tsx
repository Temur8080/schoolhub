'use client';
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '@/lib/api';
import { HAZORASP_CENTER } from '@/lib/map-region';
import { syncMapBasemap } from '@/lib/map-leaflet';
import { ROUTE_LINE } from '@/lib/route-map';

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

function eventColor(type: string) {
    if (type === 'OFF_ROUTE') return '#DC2626';
    if (type === 'FUEL_VISIT') return '#2563EB';
    if (type === 'SPEEDING') return '#D97706';
    if (type === 'IN_VEHICLE') return '#059669';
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

function TrailMap({ trail }: { trail: DailyStats['trail'] }) {
    const elRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<L.Map | null>(null);
    const layersRef = useRef<L.Layer[]>([]);
    const lineRef = useRef<L.Polyline | null>(null);

    useEffect(() => {
        if (!elRef.current || mapRef.current) return;
        const map = L.map(elRef.current, { zoomControl: true, attributionControl: false });
        layersRef.current = syncMapBasemap(map, [], 'detailed', 'light');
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

    return (
        <div
            ref={elRef}
            style={{
                height: 220,
                borderRadius: 12,
                overflow: 'hidden',
                border: '1px solid var(--border)',
                marginBottom: 12,
                background: '#e2e8f0',
            }}
        />
    );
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
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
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

    return (
        <div className="modal-overlay" onClick={onClose} role="presentation">
            <div
                className="modal-panel attendance-history-modal"
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                style={{ maxWidth: 720 }}
            >
                <div className="modal-header">
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                        Mashina tarixi — {plateNumber}
                    </h2>
                    <button type="button" className="btn btn-secondary" onClick={onClose}>
                        ✕
                    </button>
                </div>

                <div className="attendance-history-modal__filters" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <label style={{ fontSize: 13 }}>
                        Dan
                        <input
                            className="input"
                            type="date"
                            value={from}
                            onChange={(e) => setFrom(e.target.value)}
                            style={{ marginLeft: 6 }}
                        />
                    </label>
                    <label style={{ fontSize: 13 }}>
                        Gacha
                        <input
                            className="input"
                            type="date"
                            value={to}
                            onChange={(e) => setTo(e.target.value)}
                            style={{ marginLeft: 6 }}
                        />
                    </label>
                    <label style={{ fontSize: 13 }}>
                        Kunlik iz
                        <input
                            className="input"
                            type="date"
                            value={day}
                            onChange={(e) => setDay(e.target.value)}
                            style={{ marginLeft: 6 }}
                        />
                    </label>
                    <select
                        className="select"
                        value={eventType}
                        onChange={(e) => setEventType(e.target.value)}
                    >
                        <option value="">Barcha voqealar</option>
                        <option value="OFF_ROUTE">Marshrutdan chiqish</option>
                        <option value="FUEL_VISIT">Yoqilg&apos;i quyish</option>
                        <option value="SPEEDING">Tezlik oshishi</option>
                        <option value="IN_VEHICLE">Avtomobilda</option>
                    </select>
                </div>

                {data?.vehicle && (
                    <div style={{ fontSize: 13, color: '#64748b', marginBottom: 8 }}>
                        Hodim:{' '}
                        {data.vehicle.assignedInstructor
                            ? `${data.vehicle.assignedInstructor.firstName} ${data.vehicle.assignedInstructor.lastName}`
                            : '—'}
                        {' · '}
                        Marshrut: {data.vehicle.defaultRoute?.name ?? '—'}
                    </div>
                )}

                {daily && (
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                            gap: 8,
                            marginBottom: 12,
                            padding: 12,
                            borderRadius: 10,
                            background: '#f0fdf4',
                            border: '1px solid #bbf7d0',
                        }}
                    >
                        <div>
                            <div style={{ fontSize: 11, color: '#64748b' }}>
                                {daily.date} · bosib o‘tgan
                            </div>
                            <div style={{ fontWeight: 800, fontSize: 18 }}>{daily.distanceKm} km</div>
                        </div>
                        <div>
                            <div style={{ fontSize: 11, color: '#64748b' }}>Max tezlik</div>
                            <div style={{ fontWeight: 700, fontSize: 16 }}>
                                {daily.maxSpeedKmh != null ? `${daily.maxSpeedKmh} km/s` : '—'}
                            </div>
                        </div>
                        <div>
                            <div style={{ fontSize: 11, color: '#64748b' }}>O‘rtacha / nuqta</div>
                            <div style={{ fontWeight: 700, fontSize: 16 }}>
                                {daily.avgSpeedKmh != null ? `${daily.avgSpeedKmh}` : '—'}
                                <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                                    {' '}
                                    · {daily.pointCount}
                                </span>
                            </div>
                        </div>
                        <div>
                            <div style={{ fontSize: 11, color: '#64748b' }}>Davr hodisalari</div>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>
                                T{speedingInRange} · M{offRouteInRange} · Y{fuelInRange}
                                {daily.trackingSource === 'phone'
                                    ? ' · Tel'
                                    : daily.trackingSource
                                      ? ' · GPS'
                                      : ''}
                            </div>
                        </div>
                    </div>
                )}

                {daily && daily.trail.length >= 2 ? (
                    <TrailMap trail={daily.trail} />
                ) : (
                    <p className="cell-muted" style={{ marginBottom: 12 }}>
                        Tanlangan kunda marshrut izi yo‘q
                    </p>
                )}

                <div className="attendance-history-modal__summary">
                    Jami: <strong>{data?.total ?? 0}</strong> ta voqea
                </div>

                <div className="attendance-history-modal__body">
                    {error && <div className="alert alert-error">{error}</div>}
                    {loading ? (
                        <p className="cell-muted">Yuklanmoqda...</p>
                    ) : !data?.events.length ? (
                        <p className="cell-muted">Tanlangan davrda voqealar yo&apos;q</p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {data.events.map((ev) => (
                                <div
                                    key={ev.id}
                                    className="card card-pad"
                                    style={{ borderLeft: `4px solid ${eventColor(ev.eventType)}` }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                        <span
                                            style={{
                                                fontWeight: 700,
                                                fontSize: 13,
                                                color: eventColor(ev.eventType),
                                            }}
                                        >
                                            {eventLabel(ev.eventType)}
                                        </span>
                                        <span style={{ fontSize: 12, color: '#64748b' }}>
                                            {new Date(ev.createdAt).toLocaleString('uz-UZ')}
                                        </span>
                                    </div>
                                    <div style={{ fontSize: 13, marginTop: 4 }}>{ev.message}</div>
                                    {ev.user && (
                                        <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                                            Hodim: {ev.user.firstName} {ev.user.lastName}
                                        </div>
                                    )}
                                    {ev.fuelLocation?.name && (
                                        <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                                            {ev.fuelLocation.name}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="attendance-history-modal__footer">
                    <button type="button" className="btn btn-primary" onClick={onClose}>
                        Yopish
                    </button>
                </div>
            </div>
        </div>
    );
}
