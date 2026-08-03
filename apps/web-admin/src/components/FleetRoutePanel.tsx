'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, getUser } from '@/lib/api';
import { fitHazoraspDistrict } from '@/lib/map-region';
import { type MapLayerKind } from '@/lib/map-tiles';
import { syncMapBasemap } from '@/lib/map-leaflet';
import { myLocationIcon } from '@/lib/map-markers';
import { RowActions } from '@/components/ui/RowActions';
import { ROUTE_LINE, resolveRoadGeometryWithDistance, drawRoadRoute, drawAbMarkers, drawRouteDistanceLabel, pathLengthMeters, formatDistanceKm, type MapPoint, } from '@/lib/route-map';
type PanelMode = 'live' | 'edit';
interface Waypoint {
    lat: number;
    lng: number;
}
interface RouteItem {
    id: string;
    name: string;
    description?: string;
    geofenceRadius: number;
    waypoints: Waypoint[];
}
interface ProgressVehicle {
    vehicleId: string;
    plateNumber: string;
    route: {
        id: string;
        name: string;
        waypoints: Array<{
            lat: number;
            lng: number;
        }>;
    };
    instructor?: {
        firstName: string;
        lastName: string;
        phone?: string | null;
    } | null;
    hasGps: boolean;
    lat: number | null;
    lng: number | null;
    progress: {
        progressPct: number;
        onRoute: boolean;
        distanceAlongM: number;
        totalLengthM: number;
        remainingM: number;
        deviationM: number;
    } | null;
}
interface ProgressResponse {
    summary: {
        totalWithRoute: number;
        activeGps: number;
        onRoute: number;
        avgProgressPct: number;
    };
    vehicles: ProgressVehicle[];
}
function Kpi({ label, value, color }: {
    label: string;
    value: string | number;
    color: string;
}) {
    return (<div className="card card-pad" style={{ borderTop: `3px solid ${color}` }}>
      <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color }}>{value}</div>
    </div>);
}
function anchorIcon(label: string, color: string) {
    return L.divIcon({
        className: 'map-marker-icon',
        html: `<div style="display:flex;flex-direction:column;align-items:center">
      <div style="background:${color};color:#fff;font-size:11px;font-weight:800;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.25)">${label}</div>
      <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid ${color};margin-top:-1px"></div>
    </div>`,
        iconSize: [28, 36],
        iconAnchor: [14, 34],
    });
}
export default function FleetRoutePanel({ branchId = '' }: {
    branchId?: string;
}) {
    const orgId = getUser()?.organizationId;
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const basemapRef = useRef<L.Layer[]>([]);
    const layersRef = useRef<L.LayerGroup | null>(null);
    const userLayerRef = useRef<L.LayerGroup | null>(null);
    const userMarkerRef = useRef<L.Marker | null>(null);
    const modeRef = useRef<PanelMode>('live');
    const draftRef = useRef<Waypoint[]>([]);
    const onDraftClickRef = useRef<(lat: number, lng: number) => void>(() => { });
    const autoFitKeyRef = useRef('');
    const userMovedMapRef = useRef(false);
    const programmaticMoveRef = useRef(false);
    const [mode, setMode] = useState<PanelMode>('live');
    const [progress, setProgress] = useState<ProgressResponse | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [drawing, setDrawing] = useState(false);
    const [routing, setRouting] = useState(false);
    const [routes, setRoutes] = useState<RouteItem[]>([]);
    const [name, setName] = useState('');
    const [geofenceRadius, setGeofenceRadius] = useState(500);
    const [waypoints, setWaypoints] = useState<Waypoint[]>([]);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [assigningId, setAssigningId] = useState<string | null>(null);
    const [previewRouteId, setPreviewRouteId] = useState<string | null>(null);
    const [draftDistanceM, setDraftDistanceM] = useState(0);
    modeRef.current = mode;
    draftRef.current = waypoints;
    const loadProgress = useCallback(() => {
        if (!orgId || modeRef.current !== 'live')
            return;
        const q = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
        api<ProgressResponse>(`/organizations/${orgId}/telematics/routes-progress${q}`)
            .then((p) => {
            setProgress(p);
            setSelectedId((prev) => prev ?? p.vehicles[0]?.vehicleId ?? null);
        })
            .catch((e) => setError(e.message));
    }, [orgId, branchId]);
    const loadRoutes = useCallback(() => {
        if (!orgId)
            return;
        api<RouteItem[]>(`/organizations/${orgId}/telematics/routes`)
            .then(setRoutes)
            .catch((e) => setError(e.message));
    }, [orgId]);
    const fitToPoints = useCallback((points: L.LatLngExpression[], maxZoom = 15) => {
        const map = mapRef.current;
        if (!map || points.length === 0)
            return;
        programmaticMoveRef.current = true;
        if (points.length === 1) {
            map.setView(points[0] as L.LatLngExpression, Math.min(Math.max(map.getZoom(), 14), maxZoom));
        }
        else {
            const bounds = L.latLngBounds(points);
            map.fitBounds(bounds, { padding: [48, 48], maxZoom, animate: false });
        }
        window.setTimeout(() => {
            programmaticMoveRef.current = false;
        }, 120);
    }, []);
    const shouldAutoFit = useCallback((key: string) => {
        if (autoFitKeyRef.current === key)
            return false;
        autoFitKeyRef.current = key;
        userMovedMapRef.current = false;
        return true;
    }, []);
    const resetDraft = useCallback(() => {
        setName('');
        setGeofenceRadius(500);
        setWaypoints([]);
        setDraftDistanceM(0);
        setEditingId(null);
        setPreviewRouteId(null);
    }, []);
    const enterEdit = useCallback((route?: RouteItem) => {
        setMode('edit');
        setError('');
        setSuccess('');
        setPreviewRouteId(null);
        autoFitKeyRef.current = '';
        if (route) {
            setEditingId(route.id);
            setName(route.name);
            setGeofenceRadius(route.geofenceRadius);
            setWaypoints(route.waypoints);
            setDraftDistanceM(pathLengthMeters(route.waypoints));
        }
        else {
            resetDraft();
        }
    }, [resetDraft]);
    const enterLive = useCallback(() => {
        setMode('live');
        setRouting(false);
        setPreviewRouteId(null);
        autoFitKeyRef.current = '';
        loadProgress();
    }, [loadProgress]);
    const drawLive = useCallback(async (items: ProgressVehicle[], focusId: string | null, fit: boolean) => {
        const group = layersRef.current;
        const map = mapRef.current;
        if (!group || !map)
            return;
        setDrawing(true);
        group.clearLayers();
        const toDraw = focusId ? items.filter((v) => v.vehicleId === focusId) : items;
        const allBounds: L.LatLngExpression[] = [];
        for (const v of toDraw) {
            const wps = v.route.waypoints;
            if (wps.length < 2)
                continue;
            const { geometry: road, distanceM } = await resolveRoadGeometryWithDistance(wps, v.route.id);
            drawRoadRoute(group, road, { color: ROUTE_LINE.dark, weight: 8, opacity: 0.35 });
            drawRoadRoute(group, road, { color: ROUTE_LINE.active, weight: 6 });
            drawAbMarkers(group, road);
            drawRouteDistanceLabel(group, road, distanceM);
            if (v.progress && v.progress.progressPct > 0) {
                const doneLen = Math.max(2, Math.ceil((road.length * v.progress.progressPct) / 100));
                drawRoadRoute(group, road.slice(0, doneLen), {
                    color: v.progress.onRoute ? ROUTE_LINE.done : ROUTE_LINE.warn,
                    weight: 7,
                });
            }
            if (v.lat != null && v.lng != null) {
                L.circleMarker([v.lat, v.lng], {
                    radius: 10,
                    color: '#fff',
                    fillColor: v.progress?.onRoute ? ROUTE_LINE.done : ROUTE_LINE.warn,
                    fillOpacity: 1,
                    weight: 3,
                })
                    .bindTooltip(`${v.plateNumber} · ${v.progress?.progressPct ?? 0}% · A→B ${formatDistanceKm(distanceM)}`)
                    .addTo(group);
                allBounds.push([v.lat, v.lng]);
            }
            road.forEach((p) => allBounds.push([p.lat, p.lng]));
        }
        if (fit) {
            if (allBounds.length > 0) {
                fitToPoints(allBounds, 15);
            }
            else {
                fitHazoraspDistrict(map);
            }
        }
        setDrawing(false);
    }, [fitToPoints]);
    const drawDraft = useCallback(async (wps: Waypoint[], fit = false) => {
        const group = layersRef.current;
        const map = mapRef.current;
        if (!group || !map)
            return;
        group.clearLayers();
        if (wps.length === 0) {
            setDraftDistanceM(0);
            return;
        }
        const start = wps[0];
        L.marker([start.lat, start.lng], { icon: anchorIcon('A', '#F9A800'), zIndexOffset: 500 })
            .bindPopup('A — boshlanish')
            .addTo(group);
        if (wps.length === 1) {
            setDraftDistanceM(0);
            if (fit)
                fitToPoints([[start.lat, start.lng]], 16);
            return;
        }
        const end = wps[wps.length - 1];
        const distanceM = pathLengthMeters(wps as MapPoint[]);
        setDraftDistanceM(distanceM);
        if (start.lat !== end.lat || start.lng !== end.lng) {
            L.marker([end.lat, end.lng], { icon: anchorIcon('B', '#1F2937'), zIndexOffset: 500 })
                .bindPopup(`B — tugash · ${formatDistanceKm(distanceM)}`)
                .addTo(group);
        }
        drawRoadRoute(group, wps as MapPoint[], {
            color: ROUTE_LINE.active,
            weight: 6,
        });
        drawRouteDistanceLabel(group, wps as MapPoint[], distanceM);
        if (fit) {
            fitToPoints(wps.map((p) => [p.lat, p.lng] as L.LatLngExpression), 15);
        }
    }, [fitToPoints]);
    const drawPreviewRoute = useCallback(async (route: RouteItem, fit: boolean) => {
        const group = layersRef.current;
        const map = mapRef.current;
        if (!group || !map || route.waypoints.length < 2)
            return;
        setDrawing(true);
        group.clearLayers();
        const { geometry: road, distanceM } = await resolveRoadGeometryWithDistance(route.waypoints, route.id);
        drawRoadRoute(group, road, { color: ROUTE_LINE.dark, weight: 8, opacity: 0.35 });
        drawRoadRoute(group, road, { color: ROUTE_LINE.active, weight: 6 });
        drawAbMarkers(group, road);
        drawRouteDistanceLabel(group, road, distanceM);
        if (fit) {
            fitToPoints(road.map((p) => [p.lat, p.lng] as L.LatLngExpression), 15);
        }
        setDrawing(false);
    }, [fitToPoints]);
    const handleEditClick = useCallback(async (lat: number, lng: number) => {
        const current = draftRef.current;
        setError('');
        if (current.length >= 2) {
            setWaypoints([{ lat, lng }]);
            setDraftDistanceM(0);
            return;
        }
        if (current.length === 0) {
            setWaypoints([{ lat, lng }]);
            setDraftDistanceM(0);
            return;
        }
        const a = current[0];
        const b = { lat, lng };
        setRouting(true);
        try {
            const { geometry: road, distanceM } = await resolveRoadGeometryWithDistance([a, b]);
            setWaypoints(road);
            setDraftDistanceM(distanceM);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Yo‘l chizib bo‘lmadi');
            setWaypoints([a, b]);
            setDraftDistanceM(pathLengthMeters([a, b]));
        }
        finally {
            setRouting(false);
        }
    }, []);
    onDraftClickRef.current = (lat, lng) => {
        void handleEditClick(lat, lng);
    };
    useEffect(() => {
        if (!containerRef.current || mapRef.current)
            return;
        const map = L.map(containerRef.current, { zoomControl: true });
        basemapRef.current = syncMapBasemap(map, basemapRef.current, 'detailed' as MapLayerKind, 'light');
        fitHazoraspDistrict(map);
        layersRef.current = L.layerGroup().addTo(map);
        userLayerRef.current = L.layerGroup().addTo(map);
        mapRef.current = map;
        map.on('click', (e: L.LeafletMouseEvent) => {
            if (modeRef.current !== 'edit')
                return;
            onDraftClickRef.current(e.latlng.lat, e.latlng.lng);
        });
        const markUserMoved = () => {
            if (!programmaticMoveRef.current)
                userMovedMapRef.current = true;
        };
        map.on('zoomstart', markUserMoved);
        map.on('dragstart', markUserMoved);
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition((pos) => {
                const userLayer = userLayerRef.current;
                if (!userLayer)
                    return;
                const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
                userMarkerRef.current = L.marker(ll, { icon: myLocationIcon(), zIndexOffset: 1000 })
                    .bindPopup('Mening joylashuvim')
                    .addTo(userLayer);
            }, () => { }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
        }
        return () => {
            map.remove();
            mapRef.current = null;
            userMarkerRef.current = null;
        };
    }, []);
    useEffect(() => {
        const map = mapRef.current;
        if (!map)
            return;
        const t = window.setTimeout(() => map.invalidateSize(), 80);
        return () => window.clearTimeout(t);
    }, [mode]);
    useEffect(() => {
        loadRoutes();
    }, [loadRoutes]);
    useEffect(() => {
        if (mode !== 'live')
            return;
        loadProgress();
        const t = setInterval(loadProgress, 8000);
        return () => clearInterval(t);
    }, [mode, loadProgress]);
    useEffect(() => {
        if (mode !== 'live' || !progress)
            return;
        if (previewRouteId)
            return;
        const key = `live:${selectedId ?? 'none'}`;
        const fit = shouldAutoFit(key);
        void drawLive(progress.vehicles, selectedId, fit);
    }, [mode, progress, selectedId, previewRouteId, drawLive, shouldAutoFit]);
    useEffect(() => {
        if (mode !== 'edit')
            return;
        const end = waypoints[waypoints.length - 1];
        const key = waypoints.length === 0
            ? 'edit:empty'
            : waypoints.length === 1
                ? `edit:a:${waypoints[0].lat.toFixed(5)},${waypoints[0].lng.toFixed(5)}`
                : `edit:ab:${waypoints[0].lat.toFixed(5)},${waypoints[0].lng.toFixed(5)}:${end.lat.toFixed(5)},${end.lng.toFixed(5)}:${waypoints.length}`;
        const fit = shouldAutoFit(key);
        void drawDraft(waypoints, fit);
    }, [mode, waypoints, drawDraft, shouldAutoFit]);
    useEffect(() => {
        if (!previewRouteId || mode !== 'live')
            return;
        const route = routes.find((r) => r.id === previewRouteId);
        if (!route)
            return;
        const fit = shouldAutoFit(`preview:${previewRouteId}`);
        void drawPreviewRoute(route, fit);
    }, [previewRouteId, mode, routes, drawPreviewRoute, shouldAutoFit]);
    const saveRoute = async () => {
        if (!orgId || waypoints.length < 2 || !name.trim()) {
            setError('Nom va A/B nuqtalar kerak (xaritada belgilang)');
            return;
        }
        setSaving(true);
        setError('');
        setSuccess('');
        try {
            const body = { name: name.trim(), waypoints, geofenceRadius };
            if (editingId) {
                await api(`/organizations/${orgId}/telematics/routes/${editingId}`, {
                    method: 'PATCH',
                    body: JSON.stringify(body),
                });
                setSuccess('Marshrut yangilandi');
            }
            else {
                await api(`/organizations/${orgId}/telematics/routes`, {
                    method: 'POST',
                    body: JSON.stringify(body),
                });
                setSuccess('Marshrut saqlandi');
            }
            resetDraft();
            loadRoutes();
            enterLive();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    };
    const deleteRoute = async (routeId: string) => {
        if (!orgId)
            return;
        if (!confirm('Marshrutni o‘chirilsinmi?'))
            return;
        await api(`/organizations/${orgId}/telematics/routes/${routeId}`, { method: 'DELETE' });
        if (editingId === routeId)
            resetDraft();
        if (previewRouteId === routeId)
            setPreviewRouteId(null);
        loadRoutes();
        if (mode === 'live')
            loadProgress();
    };
    const assignToAllVehicles = async (route: RouteItem) => {
        if (!orgId)
            return;
        const ok = confirm(`"${route.name}" marshrutini barcha faol mashinalarga biriktirishni tasdiqlaysizmi?`);
        if (!ok)
            return;
        setAssigningId(route.id);
        setError('');
        setSuccess('');
        try {
            const res = await api<{
                updatedCount: number;
                routeName: string;
            }>(`/organizations/${orgId}/telematics/routes/${route.id}/assign-all`, { method: 'POST' });
            setSuccess(`“${res.routeName}” ${res.updatedCount} ta mashinaga biriktirildi`);
            loadProgress();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Biriktirishda xatolik');
        }
        finally {
            setAssigningId(null);
        }
    };
    const useMyLocation = () => {
        if (!navigator.geolocation)
            return;
        navigator.geolocation.getCurrentPosition((pos) => {
            const map = mapRef.current;
            const userLayer = userLayerRef.current;
            if (!map || !userLayer)
                return;
            const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
            if (userMarkerRef.current) {
                userMarkerRef.current.setLatLng(ll);
            }
            else {
                userMarkerRef.current = L.marker(ll, { icon: myLocationIcon(), zIndexOffset: 1000 })
                    .bindPopup('Mening joylashuvim')
                    .addTo(userLayer);
            }
            map.setView(ll, Math.max(map.getZoom(), 15));
        }, () => setError('Joylashuvni aniqlab bo‘lmadi'), { enableHighAccuracy: true, timeout: 10000 });
    };
    const selected = progress?.vehicles.find((v) => v.vehicleId === selectedId);
    const summary = progress?.summary;
    const stepHint = waypoints.length === 0
        ? '1-qadam: xaritada A (boshlanish) nuqtasini bosing'
        : waypoints.length === 1
            ? '2-qadam: B (tugash) nuqtasini bosing — yo‘l va km avtomatik chiqadi'
            : `Marshrut tayyor · A → B: ${formatDistanceKm(draftDistanceM)}. Qayta belgilash: xaritani bosing`;
    return (<div>
      {error && <div className="alert-error">{error}</div>}
      {success && (<div className="card card-pad" style={{ marginBottom: 16, borderLeft: '4px solid #16A34A', color: '#166534' }}>
          {success}
        </div>)}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
        <Kpi label="Marshrutli" value={summary?.totalWithRoute ?? '—'} color="#2563EB"/>
        <Kpi label="GPS faol" value={summary?.activeGps ?? '—'} color="#16A34A"/>
        <Kpi label="Marshrutda" value={summary?.onRoute ?? '—'} color="#7C3AED"/>
        <Kpi label="O'rtacha %" value={summary ? `${summary.avgProgressPct}%` : '—'} color={ROUTE_LINE.active}/>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className={`btn ${mode === 'live' ? 'btn-primary' : 'btn-secondary'}`} onClick={enterLive}>
          Jonli progress
        </button>
        <button type="button" className={`btn ${mode === 'edit' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => enterEdit()}>
          {editingId ? 'Tahrirlash' : 'Marshrut belgilash'}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={useMyLocation}>
          ◎ Mening joylashuvim
        </button>
        {(drawing || routing) && (<span style={{ fontSize: 13, color: '#2563eb', fontWeight: 600 }}>
            {routing ? 'Yo‘l hisoblanmoqda...' : 'Chizilmoqda...'}
          </span>)}
      </div>

      {mode === 'edit' && (<div className="card card-pad" style={{ marginBottom: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: 12, marginBottom: 10 }}>
            <input className="input" placeholder="Marshrut nomi" value={name} onChange={(e) => setName(e.target.value)}/>
            <input className="input" type="number" min={50} step={50} placeholder="Radius (m)" value={geofenceRadius} onChange={(e) => setGeofenceRadius(Number(e.target.value))}/>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 12px' }}>{stepHint}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={() => {
                setWaypoints([]);
                setDraftDistanceM(0);
            }}>
              A / B qayta
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => {
                resetDraft();
                enterLive();
            }}>
              Bekor
            </button>
            <button type="button" className="btn btn-primary" onClick={saveRoute} disabled={saving || routing}>
              {saving ? 'Saqlanmoqda...' : editingId ? 'Yangilash' : 'Saqlash'}
            </button>
          </div>
        </div>)}

      <div style={{ display: 'grid', gridTemplateColumns: mode === 'live' ? '1fr 260px' : '1fr', gap: 16, marginBottom: 24 }}>
        <div>
          <div className="section-title" style={{ marginTop: 0 }}>
            {mode === 'live' ? 'Marshrut xaritasi' : 'A → B belgilash'}
          </div>
          <div style={{ position: 'relative' }}>
            <div ref={containerRef} className="location-map-canvas" style={{
            height: 560,
            borderRadius: 12,
            border: '1px solid #e2e8f0',
            overflow: 'hidden',
            cursor: mode === 'edit' ? 'crosshair' : undefined,
        }}/>
            {routing && (<div style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                background: 'rgba(255,255,255,0.72)',
                borderRadius: 12,
                fontSize: 14,
                fontWeight: 600,
                color: '#2563eb',
                pointerEvents: 'none',
            }}>
                Yo‘l chizilmoqda...
              </div>)}
          </div>
          <div style={{ display: 'flex', gap: 16, marginTop: 8, fontSize: 12, color: '#64748b', flexWrap: 'wrap' }}>
            <span style={{ color: ROUTE_LINE.active }}>━━</span> Yo&apos;l (OSRM)
            <span className="ab-dot ab-a">A</span> Boshlanish
            <span className="ab-dot ab-b">B</span> Tugash
            <span className="route-km-badge" style={{ minWidth: 'auto', padding: '2px 8px', fontSize: 11 }}>
              km
            </span>{' '}
            A→B masofa
            {mode === 'live' && (<>
                <span style={{ color: ROUTE_LINE.done }}>━━</span> Bosilgan
              </>)}
          </div>
        </div>

        {mode === 'live' && (<div>
            <div className="section-title" style={{ marginTop: 0 }}>Mashinalar</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 560, overflow: 'auto' }}>
              {(progress?.vehicles ?? []).map((v) => (<button key={v.vehicleId} type="button" onClick={() => {
                    setPreviewRouteId(null);
                    setSelectedId(v.vehicleId);
                }} className="card card-pad" style={{
                    textAlign: 'left',
                    cursor: 'pointer',
                    border: selectedId === v.vehicleId && !previewRouteId ? `2px solid ${ROUTE_LINE.active}` : undefined,
                }}>
                  <strong>{v.plateNumber}</strong>
                  <div style={{ fontSize: 12, color: '#64748b' }}>{v.route.name}</div>
                  {v.progress && (<div style={{ fontSize: 13, fontWeight: 700, color: ROUTE_LINE.active, marginTop: 4 }}>
                      {v.progress.progressPct}%
                    </div>)}
                </button>))}
              {!progress?.vehicles.length && (<div style={{ fontSize: 13, color: '#64748b' }}>
                  Marshrut biriktirilgan mashina yo‘q. Pastdan marshrut yarating.
                </div>)}
            </div>

            {selected?.progress && !previewRouteId && (<div className="card card-pad" style={{ marginTop: 12 }}>
                <div style={{ fontSize: 28, fontWeight: 800, color: ROUTE_LINE.active }}>
                  {selected.progress.progressPct}%
                </div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                  {(selected.progress.distanceAlongM / 1000).toFixed(1)} /{' '}
                  {(selected.progress.totalLengthM / 1000).toFixed(1)} km
                  {' · '}
                  Qolgan: {(selected.progress.remainingM / 1000).toFixed(1)} km
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                  <span style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '4px 8px',
                    borderRadius: 6,
                    background: selected.progress.onRoute ? '#DCFCE7' : '#FEE2E2',
                    color: selected.progress.onRoute ? '#16A34A' : '#DC2626',
                }}>
                    {selected.progress.onRoute ? 'Marshrutda' : 'Chiqib ketgan'}
                  </span>
                  {selected.progress.deviationM > 0 && (<span style={{ fontSize: 11, color: '#64748b' }}>±{selected.progress.deviationM} m</span>)}
                </div>
                {selected.instructor && (<div style={{ fontSize: 12, color: '#64748b', marginTop: 8 }}>
                    {selected.instructor.firstName} {selected.instructor.lastName}
                  </div>)}
              </div>)}
          </div>)}
      </div>

      <div className="section-title">Saqlangan marshrutlar ({routes.length})</div>
      <div style={{ display: 'grid', gap: 12 }}>
        {routes.map((r) => (<div key={r.id} className="card card-pad" style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
                border: previewRouteId === r.id || editingId === r.id
                    ? `2px solid ${ROUTE_LINE.active}`
                    : undefined,
            }}>
            <button type="button" onClick={() => {
                if (mode === 'edit') {
                    enterEdit(r);
                    return;
                }
                setSelectedId(null);
                setPreviewRouteId(r.id);
            }} style={{
                background: 'none',
                border: 'none',
                padding: 0,
                textAlign: 'left',
                cursor: 'pointer',
                flex: 1,
                minWidth: 160,
            }}>
              <div style={{ fontWeight: 600 }}>{r.name}</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                A → B: {formatDistanceKm(pathLengthMeters(r.waypoints))} · {r.geofenceRadius}m radius ·
                xaritada ko‘rish
              </div>
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '6px 12px' }} disabled={assigningId === r.id} onClick={() => assignToAllVehicles(r)}>
                {assigningId === r.id ? 'Biriktirilmoqda...' : 'Barcha mashinalarga'}
              </button>
              <RowActions onEdit={() => enterEdit(r)} onDelete={() => deleteRoute(r.id)}/>
            </div>
          </div>))}
        {!routes.length && (<div style={{ fontSize: 13, color: '#64748b' }}>
            Hali marshrut yo‘q. «Marshrut belgilash» tugmasi orqali A va B nuqtalarni xaritada bosing.
          </div>)}
      </div>
    </div>);
}
