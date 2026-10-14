'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, getUser } from '@/lib/api';
import { fitHazoraspDistrict } from '@/lib/map-region';
import { syncMapBasemap } from '@/lib/map-leaflet';
import { officeMapIcon } from '@/lib/map-markers';
import { Modal } from '@/components/ui/Modal';
import { RowActions } from '@/components/ui/RowActions';
import {
    ROUTE_LINE,
    drawRoadRoute,
    formatDistanceKm,
    pathLengthMeters,
    resolveRoadGeometryWithDistance,
    type MapPoint,
} from '@/lib/route-map';

interface PracticeArea {
    id: string;
    name: string;
    isActive?: boolean;
    polygon: Array<{ lat: number; lng: number }>;
}

interface OfficeLocation {
    locationName: string;
    locationLat: number;
    locationLng: number;
    radiusMeters: number;
}

interface ApproachOption {
    key: string;
    routeId?: string;
    label: string;
    distanceM: number | null;
    durationSec: number | null;
    waypoints: MapPoint[];
    geometry?: MapPoint[];
    source: 'existing' | 'osrm' | 'via' | 'manual';
}

interface SavedRoute {
    id: string;
    name: string;
    description?: string | null;
    practiceAreaId?: string | null;
    waypoints: MapPoint[];
    isActive?: boolean;
}

const CUSTOM_KEY = 'manual-custom';

function formatDuration(sec: number | null) {
    if (sec == null || sec <= 0)
        return '';
    const m = Math.round(sec / 60);
    if (m < 60)
        return `${m} daq`;
    const h = Math.floor(m / 60);
    return `${h} soat ${m % 60} daq`;
}

function polygonCentroid(ring: Array<{ lat: number; lng: number }>): MapPoint | null {
    if (!ring.length)
        return null;
    let lat = 0;
    let lng = 0;
    for (const p of ring) {
        lat += p.lat;
        lng += p.lng;
    }
    return { lat: lat / ring.length, lng: lng / ring.length };
}

function viaHandleIcon() {
    return L.divIcon({
        className: 'map-marker-icon',
        html: `<div style="width:16px;height:16px;border-radius:50%;background:#fff;border:3px solid ${ROUTE_LINE.active};box-shadow:0 2px 6px rgba(0,0,0,.35);cursor:grab"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
    });
}

function midpoint(a: MapPoint, b: MapPoint): MapPoint {
    return { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
}

/** Sparse control points: start + optional vias + end (max ~8) */
function toControlPoints(approach: ApproachOption, start: MapPoint, end: MapPoint): MapPoint[] {
    const raw = approach.waypoints?.length >= 2
        ? approach.waypoints
        : (approach.geometry?.length ? [approach.geometry[0], approach.geometry[approach.geometry.length - 1]] : [start, end]);
    const first = raw[0] ?? start;
    const last = raw[raw.length - 1] ?? end;
    const mids = raw.slice(1, -1);
    if (mids.length) {
        const step = Math.max(1, Math.ceil(mids.length / 4));
        const vias: MapPoint[] = [];
        for (let i = 0; i < mids.length && vias.length < 4; i += step)
            vias.push(mids[i]);
        return [first, ...vias, last];
    }
    // Bitta o‘rta tutqich — yo‘lni surish osonroq
    return [first, midpoint(first, last), last];
}

export default function FleetRoutePanel({ branchId = '' }: { branchId?: string }) {
    const user = getUser();
    const orgId = user?.organizationId;
    const mapRef = useRef<L.Map | null>(null);
    const mapElRef = useRef<HTMLDivElement | null>(null);
    const baseLayersRef = useRef<L.Layer[]>([]);
    const areasLayerRef = useRef<L.LayerGroup | null>(null);
    const officeLayerRef = useRef<L.LayerGroup | null>(null);
    const routeLayerRef = useRef<L.LayerGroup | null>(null);
    const handlesLayerRef = useRef<L.LayerGroup | null>(null);
    const controlPointsRef = useRef<MapPoint[]>([]);
    const routeRequestRef = useRef(0);
    const addingViaRef = useRef(false);
    const skipFitRef = useRef(false);
    const recalculateRouteRef = useRef<(points: MapPoint[], markDirty: boolean, fit: boolean) => Promise<void>>(async () => {});

    const [areas, setAreas] = useState<PracticeArea[]>([]);
    const [office, setOffice] = useState<OfficeLocation | null>(null);
    const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>([]);
    const [selectedAreaId, setSelectedAreaId] = useState('');
    const [approaches, setApproaches] = useState<ApproachOption[]>([]);
    const [selectedApproachKey, setSelectedApproachKey] = useState('');
    const [controlPoints, setControlPoints] = useState<MapPoint[]>([]);
    const [routeGeometry, setRouteGeometry] = useState<MapPoint[]>([]);
    const [routeDistanceM, setRouteDistanceM] = useState<number | null>(null);
    const [dirty, setDirty] = useState(false);
    const [addingVia, setAddingVia] = useState(false);
    const [routing, setRouting] = useState(false);
    const [loading, setLoading] = useState(true);
    const [approachesLoading, setApproachesLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState('');
    const [savedModalOpen, setSavedModalOpen] = useState(false);
    const [error, setError] = useState('');
    const [ok, setOk] = useState('');

    controlPointsRef.current = controlPoints;
    addingViaRef.current = addingVia;

    const selectedArea = useMemo(
        () => areas.find((a) => a.id === selectedAreaId) ?? null,
        [areas, selectedAreaId],
    );
    const selectedApproach = useMemo(
        () => approaches.find((a) => a.key === selectedApproachKey) ?? null,
        [approaches, selectedApproachKey],
    );
    const areaRoutes = useMemo(
        () => savedRoutes.filter((r) => (
            selectedAreaId
                ? r.practiceAreaId === selectedAreaId
                : !!r.practiceAreaId
        )),
        [savedRoutes, selectedAreaId],
    );

    const modalRoutes = useMemo(() => {
        if (selectedAreaId)
            return savedRoutes.filter((r) => r.practiceAreaId === selectedAreaId);
        return savedRoutes.filter((r) => !!r.practiceAreaId);
    }, [savedRoutes, selectedAreaId]);

    const officePoint = useMemo((): MapPoint | null => {
        if (!office)
            return null;
        return { lat: office.locationLat, lng: office.locationLng };
    }, [office]);

    const areaEnd = useMemo((): MapPoint | null => {
        if (!selectedArea?.polygon?.length)
            return null;
        return polygonCentroid(selectedArea.polygon);
    }, [selectedArea]);

    const drawOffice = useCallback((loc: OfficeLocation | null) => {
        const group = officeLayerRef.current;
        if (!group)
            return;
        group.clearLayers();
        if (!loc)
            return;
        L.marker([loc.locationLat, loc.locationLng], { icon: officeMapIcon(loc.locationName || 'Ofis') })
            .bindTooltip(loc.locationName || 'Ofis')
            .addTo(group);
        L.circle([loc.locationLat, loc.locationLng], {
            radius: Math.max(loc.radiusMeters || 10, 20),
            color: '#2563eb',
            weight: 1,
            fillColor: '#3b82f6',
            fillOpacity: 0.12,
        }).addTo(group);
    }, []);

    const drawAreas = useCallback((list: PracticeArea[], activeId: string) => {
        const group = areasLayerRef.current;
        if (!group)
            return;
        group.clearLayers();
        for (const area of list) {
            if (!area.polygon || area.polygon.length < 3)
                continue;
            const active = area.id === activeId;
            L.polygon(area.polygon.map((p) => [p.lat, p.lng] as [number, number]), {
                color: active ? '#0f766e' : '#64748b',
                weight: active ? 3 : 2,
                fillColor: active ? '#14b8a6' : '#94a3b8',
                fillOpacity: active ? 0.28 : 0.12,
                opacity: active ? 0.95 : 0.65,
            })
                .bindTooltip(area.name)
                .on('click', () => setSelectedAreaId(area.id))
                .addTo(group);
        }
    }, []);

    const redrawRouteLine = useCallback((geometry: MapPoint[], fit: boolean) => {
        const group = routeLayerRef.current;
        const map = mapRef.current;
        if (!group)
            return;
        group.clearLayers();
        if (geometry.length < 2)
            return;
        drawRoadRoute(group, geometry, { color: ROUTE_LINE.active, weight: 3 });
        const start = geometry[0];
        const end = geometry[geometry.length - 1];
        L.circleMarker([start.lat, start.lng], {
            radius: 7,
            color: '#fff',
            weight: 2,
            fillColor: '#1d4ed8',
            fillOpacity: 1,
            interactive: false,
        }).bindTooltip('Ofis').addTo(group);
        L.circleMarker([end.lat, end.lng], {
            radius: 7,
            color: '#fff',
            weight: 2,
            fillColor: '#0f766e',
            fillOpacity: 1,
            interactive: false,
        }).bindTooltip('Poligon').addTo(group);
        if (fit && map) {
            const bounds = L.latLngBounds(geometry.map((p) => [p.lat, p.lng] as [number, number]));
            if (bounds.isValid())
                map.fitBounds(bounds.pad(0.18));
        }
    }, []);

    const applyRouteResult = useCallback((points: MapPoint[], geometry: MapPoint[], distanceM: number, markDirty: boolean) => {
        setControlPoints(points);
        setRouteGeometry(geometry);
        setRouteDistanceM(distanceM);
        if (markDirty)
            setDirty(true);
        redrawRouteLine(geometry, !skipFitRef.current);
        skipFitRef.current = false;
    }, [redrawRouteLine]);

    const recalculateRoute = useCallback(async (
        points: MapPoint[],
        markDirty: boolean,
        fit: boolean,
        approachKey?: string,
    ) => {
        if (points.length < 2)
            return;
        const targetKey = approachKey ?? selectedApproachKey;
        const req = ++routeRequestRef.current;
        setRouting(true);
        try {
            const result = await resolveRoadGeometryWithDistance(points);
            if (req !== routeRequestRef.current)
                return;
            skipFitRef.current = !fit;
            applyRouteResult(points, result.geometry, result.distanceM, markDirty);
            if (targetKey) {
                setApproaches((prev) => prev.map((a) => (
                    a.key === targetKey
                        ? {
                            ...a,
                            waypoints: points,
                            geometry: result.geometry,
                            distanceM: result.distanceM,
                            durationSec: null,
                            ...(markDirty
                                ? {
                                    routeId: undefined,
                                    source: 'manual' as const,
                                    label: a.key === CUSTOM_KEY ? 'Qo‘lda tuzatilgan' : `${a.label.replace(/ \(tuzatilgan\)$/, '')} (tuzatilgan)`,
                                }
                                : {}),
                        }
                        : a
                )));
            }
        }
        catch {
            if (req !== routeRequestRef.current)
                return;
            skipFitRef.current = !fit;
            applyRouteResult(points, points, pathLengthMeters(points), markDirty);
        }
        finally {
            if (req === routeRequestRef.current)
                setRouting(false);
        }
    }, [applyRouteResult, selectedApproachKey]);

    recalculateRouteRef.current = recalculateRoute;

    const drawHandles = useCallback((points: MapPoint[]) => {
        const group = handlesLayerRef.current;
        if (!group)
            return;
        group.clearLayers();
        if (points.length < 2)
            return;

        // Via / o‘rta tutqichlar (bosh va oxir — ofis/poligon, odatda qotiriladi)
        for (let i = 1; i < points.length - 1; i++) {
            const idx = i;
            const p = points[i];
            const marker = L.marker([p.lat, p.lng], {
                icon: viaHandleIcon(),
                draggable: true,
                zIndexOffset: 6000,
            })
                .bindTooltip('Surib yo‘nalishni o‘zgartiring', { direction: 'top' })
                .addTo(group);

            marker.on('drag', () => {
                const ll = marker.getLatLng();
                const next = controlPointsRef.current.map((pt, j) => (
                    j === idx ? { lat: ll.lat, lng: ll.lng } : pt
                ));
                controlPointsRef.current = next;
                // Drag paytida to‘g‘ri chiziq (tez feedback)
                redrawRouteLine(next, false);
            });

            marker.on('dragend', () => {
                const ll = marker.getLatLng();
                const next = controlPointsRef.current.map((pt, j) => (
                    j === idx ? { lat: ll.lat, lng: ll.lng } : pt
                ));
                void recalculateRoute(next, true, false);
            });

            marker.on('contextmenu', (e) => {
                L.DomEvent.preventDefault(e as unknown as Event);
                if (controlPointsRef.current.length <= 3)
                    return;
                const next = controlPointsRef.current.filter((_, j) => j !== idx);
                void recalculateRoute(next, true, false);
            });
        }
    }, [recalculateRoute, redrawRouteLine]);

    const fitAll = useCallback((loc: OfficeLocation | null, list: PracticeArea[]) => {
        const map = mapRef.current;
        if (!map)
            return;
        const bounds = L.latLngBounds([]);
        let has = false;
        if (loc) {
            bounds.extend([loc.locationLat, loc.locationLng]);
            has = true;
        }
        for (const area of list) {
            for (const p of area.polygon ?? []) {
                bounds.extend([p.lat, p.lng]);
                has = true;
            }
        }
        if (has && bounds.isValid())
            map.fitBounds(bounds.pad(0.2));
        else
            fitHazoraspDistrict(map);
    }, []);

    function loadBase() {
        if (!orgId)
            return;
        setLoading(true);
        setError('');
        const q = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
        Promise.all([
            api<PracticeArea[]>(`/organizations/${orgId}/telematics/practice-areas${q}`)
                .then((items) => items.filter((a) => a.isActive !== false))
                .catch(() => [] as PracticeArea[]),
            api<OfficeLocation | null>(`/organizations/${orgId}/staff-work-schedules/office-location`)
                .catch(() => null),
            api<SavedRoute[]>(`/organizations/${orgId}/telematics/routes`)
                .then((items) => items)
                .catch(() => [] as SavedRoute[]),
        ])
            .then(([areaList, officeLoc, routes]) => {
                setAreas(areaList);
                setOffice(officeLoc);
                setSavedRoutes(routes);
                drawAreas(areaList, selectedAreaId);
                drawOffice(officeLoc);
                fitAll(officeLoc, areaList);
            })
            .catch((e) => setError(e instanceof Error ? e.message : 'Yuklash xatosi'))
            .finally(() => setLoading(false));
    }

    async function loadApproaches(areaId: string) {
        if (!orgId || !areaId) {
            setApproaches([]);
            setSelectedApproachKey('');
            setControlPoints([]);
            setRouteGeometry([]);
            routeLayerRef.current?.clearLayers();
            handlesLayerRef.current?.clearLayers();
            return;
        }
        setApproachesLoading(true);
        setError('');
        setOk('');
        setDirty(false);
        setAddingVia(false);
        try {
            const params = new URLSearchParams();
            if (office) {
                params.set('startLat', String(office.locationLat));
                params.set('startLng', String(office.locationLng));
            }
            const q = params.toString() ? `?${params}` : '';
            const res = await api<{
                approaches: ApproachOption[];
                start?: { point: MapPoint; source: string };
                destination?: MapPoint;
            }>(`/organizations/${orgId}/telematics/practice-areas/${areaId}/approaches${q}`);

            let start = office
                ? { lat: office.locationLat, lng: office.locationLng }
                : res.start?.point;
            const area = areas.find((a) => a.id === areaId);
            const end = res.destination ?? (area ? polygonCentroid(area.polygon) : null);

            if (!office && res.start?.point) {
                drawOffice({
                    locationName: res.start.source === 'office' ? 'Ofis' : 'Boshlanish',
                    locationLat: res.start.point.lat,
                    locationLng: res.start.point.lng,
                    radiusMeters: 25,
                });
                start = res.start.point;
            }

            const list = [...(res.approaches ?? [])];
            if (start && end) {
                list.push({
                    key: CUSTOM_KEY,
                    label: 'Qo‘lda tuzatish',
                    distanceM: null,
                    durationSec: null,
                    waypoints: [start, midpoint(start, end), end],
                    geometry: [start, end],
                    source: 'manual',
                });
            }
            setApproaches(list);
            const first = list.find((a) => a.key !== CUSTOM_KEY) ?? list[0];
            setSelectedApproachKey(first?.key ?? '');
            if (first && start && end) {
                const pts = first.key === CUSTOM_KEY
                    ? [start, midpoint(start, end), end]
                    : toControlPoints(first, start, end);
                pts[0] = start;
                pts[pts.length - 1] = end;
                await recalculateRoute(pts, false, true, first.key);
            }
        }
        catch (e) {
            setApproaches([]);
            setSelectedApproachKey('');
            setError(e instanceof Error ? e.message : 'Yo‘nalishlar yuklanmadi');
        }
        finally {
            setApproachesLoading(false);
        }
    }

    async function selectApproach(key: string) {
        setSelectedApproachKey(key);
        setDirty(false);
        setOk('');
        const approach = approaches.find((a) => a.key === key);
        if (!approach || !officePoint || !areaEnd)
            return;
        const start = officePoint;
        const end = areaEnd;
        const pts = key === CUSTOM_KEY
            ? (controlPoints.length >= 2
                ? [start, ...controlPoints.slice(1, -1), end]
                : [start, midpoint(start, end), end])
            : toControlPoints(approach, start, end);
        // Keep start/end locked to office/polygon
        pts[0] = start;
        pts[pts.length - 1] = end;
        await recalculateRoute(pts, key === CUSTOM_KEY, true, key);
    }

    function startManualRoute() {
        if (!officePoint || !areaEnd) {
            setError('Ofis va poligon kerak');
            return;
        }
        const pts = [officePoint, midpoint(officePoint, areaEnd), areaEnd];
        if (!approaches.some((a) => a.key === CUSTOM_KEY)) {
            setApproaches((prev) => [
                ...prev,
                {
                    key: CUSTOM_KEY,
                    label: 'Qo‘lda tuzatish',
                    distanceM: null,
                    durationSec: null,
                    waypoints: pts,
                    geometry: pts,
                    source: 'manual',
                },
            ]);
        }
        setSelectedApproachKey(CUSTOM_KEY);
        setDirty(true);
        void recalculateRoute(pts, true, true, CUSTOM_KEY);
    }

    async function saveSelectedApproach() {
        if (!orgId || !selectedArea || controlPoints.length < 2)
            return;
        setSaving(true);
        setError('');
        setOk('');
        try {
            if (selectedApproach?.routeId && !dirty) {
                setOk(`Yo‘nalish allaqachon saqlangan: ${selectedApproach.label}`);
                return;
            }
            const path = routeGeometry.length >= 2 ? routeGeometry : controlPoints;
            const label = dirty || selectedApproach?.source === 'manual'
                ? (selectedApproach?.label === 'Qo‘lda tuzatish' ? 'Qo‘lda yo‘nalish' : (selectedApproach?.label ?? 'Qo‘lda yo‘nalish'))
                : (selectedApproach?.label ?? 'Yo‘nalish');
            const created = await api<SavedRoute>(`/organizations/${orgId}/telematics/practice-areas/approaches`, {
                method: 'POST',
                body: JSON.stringify({
                    practiceAreaId: selectedArea.id,
                    label,
                    waypoints: path,
                }),
            });
            setSavedRoutes((prev) => [created, ...prev]);
            setApproaches((prev) => prev.map((a) => (
                a.key === selectedApproachKey
                    ? { ...a, routeId: created.id, label: created.name, source: 'existing' }
                    : a
            )));
            setDirty(false);
            setOk(`Saqlandi: ${created.name}`);
            setSavedModalOpen(true);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Saqlash xatosi');
        }
        finally {
            setSaving(false);
        }
    }

    async function previewSavedRoute(route: SavedRoute) {
        const wps = route.waypoints ?? [];
        if (wps.length < 2) {
            setError('Yo‘nalishda nuqtalar yo‘q');
            return;
        }
        setSavedModalOpen(false);
        setDirty(false);
        setOk('');
        const start = officePoint ?? wps[0];
        const end = areaEnd ?? wps[wps.length - 1];
        const pts = (wps.length <= 12
            ? [...wps]
            : toControlPoints(
                { key: `route:${route.id}`, label: route.name, distanceM: null, durationSec: null, waypoints: wps, source: 'existing' },
                start,
                end,
            ));
        pts[0] = start;
        pts[pts.length - 1] = end;
        // Temporary select as custom preview
        setApproaches((prev) => {
            const exists = prev.some((a) => a.key === `route:${route.id}`);
            if (exists)
                return prev.map((a) => (a.key === `route:${route.id}`
                    ? { ...a, routeId: route.id, waypoints: pts, geometry: wps, label: route.name, source: 'existing' }
                    : a));
            return [
                {
                    key: `route:${route.id}`,
                    routeId: route.id,
                    label: route.name,
                    distanceM: pathLengthMeters(wps),
                    durationSec: null,
                    waypoints: pts,
                    geometry: wps,
                    source: 'existing' as const,
                },
                ...prev,
            ];
        });
        setSelectedApproachKey(`route:${route.id}`);
        await recalculateRoute(pts, false, true, `route:${route.id}`);
    }

    async function deleteSavedRoute(routeId: string) {
        if (!orgId)
            return;
        setDeletingId(routeId);
        setError('');
        try {
            await api(`/organizations/${orgId}/telematics/routes/${routeId}`, { method: 'DELETE' });
            setSavedRoutes((prev) => prev.filter((r) => r.id !== routeId));
            setApproaches((prev) => prev.map((a) => (
                a.routeId === routeId ? { ...a, routeId: undefined } : a
            )).filter((a) => a.key !== `route:${routeId}`));
            setOk('Yo‘nalish o‘chirildi');
            if (selectedApproach?.routeId === routeId)
                setDirty(true);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'O‘chirilmadi');
        }
        finally {
            setDeletingId('');
        }
    }

    useEffect(() => {
        if (!mapElRef.current || mapRef.current)
            return;
        const map = L.map(mapElRef.current, { zoomControl: true, attributionControl: false });
        mapRef.current = map;
        baseLayersRef.current = syncMapBasemap(map, [], 'standard', 'light');
        areasLayerRef.current = L.layerGroup().addTo(map);
        officeLayerRef.current = L.layerGroup().addTo(map);
        routeLayerRef.current = L.layerGroup().addTo(map);
        handlesLayerRef.current = L.layerGroup().addTo(map);
        fitHazoraspDistrict(map);

        map.on('click', (e: L.LeafletMouseEvent) => {
            if (!addingViaRef.current)
                return;
            const pts = [...controlPointsRef.current];
            if (pts.length < 2)
                return;
            pts.splice(pts.length - 1, 0, { lat: e.latlng.lat, lng: e.latlng.lng });
            if (pts.length > 10) {
                setError('Maksimal 8 ta oraliq nuqta');
                setAddingVia(false);
                return;
            }
            setAddingVia(false);
            void recalculateRouteRef.current(pts, true, false);
        });

        return () => {
            map.remove();
            mapRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        loadBase();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orgId, branchId]);

    useEffect(() => {
        drawAreas(areas, selectedAreaId);
    }, [areas, selectedAreaId, drawAreas]);

    useEffect(() => {
        drawOffice(office);
    }, [office, drawOffice]);

    useEffect(() => {
        if (selectedAreaId)
            void loadApproaches(selectedAreaId);
        else {
            setApproaches([]);
            setSelectedApproachKey('');
            setControlPoints([]);
            setRouteGeometry([]);
            routeLayerRef.current?.clearLayers();
            handlesLayerRef.current?.clearLayers();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedAreaId, office?.locationLat, office?.locationLng]);

    useEffect(() => {
        drawHandles(controlPoints);
    }, [controlPoints, drawHandles]);

    useEffect(() => {
        const el = mapElRef.current;
        if (!el)
            return;
        el.style.cursor = addingVia ? 'crosshair' : '';
    }, [addingVia]);

    return (
        <div className="approach-panel">
            <div className="approach-panel__side">
                <div className="approach-panel__head">
                    <h2 className="approach-panel__title">Yo‘nalish</h2>
                </div>

                {error && <div className="alert alert-error">{error}</div>}
                {ok && <div className="alert alert-success">{ok}</div>}

                <div className="approach-panel__block">
                    <label className="field-label" htmlFor="approach-area">Poligon</label>
                    <select
                        id="approach-area"
                        className="select"
                        value={selectedAreaId}
                        onChange={(e) => setSelectedAreaId(e.target.value)}
                        disabled={loading}
                    >
                        <option value="">Xaritadan yoki ro‘yxatdan tanlang</option>
                        {areas.map((area) => (
                            <option key={area.id} value={area.id}>{area.name}</option>
                        ))}
                    </select>
                    {!areas.length && !loading && (
                        <div className="cell-muted" style={{ marginTop: 6 }}>
                            Avval Avtopark → Poligonlar bo‘limida maydon yarating
                        </div>
                    )}
                </div>

                <div className="approach-panel__block">
                    <div className="field-label">Yo‘nalishlar</div>
                    {approachesLoading && <div className="cell-muted">Yuklanmoqda...</div>}
                    {!approachesLoading && !selectedAreaId && (
                        <div className="cell-muted">Poligon tanlang</div>
                    )}
                    {!approachesLoading && selectedAreaId && !approaches.length && (
                        <div className="cell-muted">Avto variant yo‘q — qo‘lda chizing</div>
                    )}
                    <div className="approach-list">
                        {approaches.map((approach, i) => {
                            const active = approach.key === selectedApproachKey;
                            const dist = approach.key === selectedApproachKey && routeDistanceM != null
                                ? routeDistanceM
                                : approach.distanceM;
                            return (
                                <button
                                    key={approach.key}
                                    type="button"
                                    className={`approach-item${active ? ' is-active' : ''}`}
                                    onClick={() => void selectApproach(approach.key)}
                                >
                                    <span className="approach-item__title"><span className="list-no">{i + 1}</span>{approach.label}</span>
                                    <span className="approach-item__meta">
                                        {dist != null ? formatDistanceKm(dist) : '—'}
                                        {approach.durationSec != null ? ` · ${formatDuration(approach.durationSec)}` : ''}
                                        {approach.routeId && !dirty ? ' · saqlangan' : ''}
                                        {active && dirty ? ' · o‘zgartirilgan' : ''}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {selectedAreaId && (
                    <div className="approach-panel__block">
                        <div className="approach-panel__actions" style={{ marginTop: 0 }}>
                            <button
                                type="button"
                                className={`btn btn-secondary${addingVia ? ' is-active' : ''}`}
                                disabled={!controlPoints.length}
                                onClick={() => setAddingVia((v) => !v)}
                                title={addingVia ? 'Xaritani bosing...' : 'Nuqta qo‘shish'}
                                aria-label={addingVia ? 'Xaritani bosing...' : 'Nuqta qo‘shish'}
                                style={{ width: 44, height: 44, padding: 0, borderRadius: 12, fontSize: 22 }}
                            >
                                {addingVia ? '…' : '+'}
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={!officePoint || !areaEnd}
                                onClick={startManualRoute}
                            >
                                Qo‘lda chizish
                            </button>
                        </div>
                    </div>
                )}

                {selectedAreaId && (
                    <div className="approach-panel__block">
                        <div className="field-label">Saqlangan yo‘nalishlar</div>
                        <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ width: '100%' }}
                            onClick={() => setSavedModalOpen(true)}
                        >
                            Qo‘shilganlar ({areaRoutes.length})
                        </button>
                    </div>
                )}

                <div className="approach-panel__actions">
                    <button
                        type="button"
                        className="btn btn-primary"
                        disabled={controlPoints.length < 2 || saving || approachesLoading || routing}
                        onClick={() => void saveSelectedApproach()}
                    >
                        {saving
                            ? 'Saqlanmoqda...'
                            : selectedApproach?.routeId && !dirty
                                ? 'Tanlangan (saqlangan)'
                                : 'Yo‘nalishni saqlash'}
                    </button>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                            loadBase();
                            if (selectedAreaId)
                                void loadApproaches(selectedAreaId);
                        }}
                    >
                        Yangilash
                    </button>
                </div>
            </div>

            <div className="approach-panel__map-wrap">
                <div ref={mapElRef} className="approach-panel__map" />
                <div className="approach-panel__legend">
                    <span><i style={{ background: '#1d4ed8' }} /> Ofis</span>
                    <span><i style={{ background: '#14b8a6' }} /> Poligon</span>
                    <span><i style={{ background: ROUTE_LINE.active }} /> Yo‘nalish</span>
                    <span><i style={{ background: '#fff', boxShadow: `inset 0 0 0 3px ${ROUTE_LINE.active}` }} /> Tutqich</span>
                </div>
            </div>

            {savedModalOpen && (
                <Modal
                    title={selectedArea ? `Saqlangan — ${selectedArea.name}` : 'Saqlangan yo‘nalishlar'}
                    onClose={() => setSavedModalOpen(false)}
                    maxWidth={520}
                >
                    {error && <div className="alert alert-error">{error}</div>}
                    {ok && <div className="alert alert-success">{ok}</div>}
                    {!modalRoutes.length ? (
                        <div className="cell-muted">Hali saqlangan yo‘nalish yo‘q</div>
                    ) : (
                        <div className="approach-saved-modal">
                            {modalRoutes.map((route) => {
                                const areaName = areas.find((a) => a.id === route.practiceAreaId)?.name;
                                const dist = route.waypoints?.length
                                    ? pathLengthMeters(route.waypoints)
                                    : 0;
                                return (
                                    <div key={route.id} className="approach-saved-modal__row">
                                        <button
                                            type="button"
                                            className="approach-saved-modal__main"
                                            onClick={() => void previewSavedRoute(route)}
                                            title="Xaritada ko‘rish"
                                        >
                                            <span className="approach-saved-modal__title">{route.name}</span>
                                            <span className="approach-saved-modal__meta">
                                                {areaName ? `${areaName} · ` : ''}
                                                {dist > 0 ? formatDistanceKm(dist) : '—'}
                                                {route.waypoints?.length ? ` · ${route.waypoints.length} nuqta` : ''}
                                            </span>
                                        </button>
                                        <RowActions
                                            showEdit={false}
                                            onDelete={() => deleteSavedRoute(route.id)}
                                            confirmMessage={`«${route.name}» yo‘nalishini o‘chirasizmi?`}
                                            deleteTitle={deletingId === route.id ? 'O‘chirilmoqda...' : "O'chirish"}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </Modal>
            )}
        </div>
    );
}
