'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, getUser, getToken, getApiUrl } from '@/lib/api';
import { fitMapToPoints, HAZORASP_CENTER } from '@/lib/map-region';
import { staffMapIcon, studentMapIcon, vehicleMapIcon, offsetStaffLatLng, fuelMapIcon, speedToKmh } from '@/lib/map-markers';
import { ROUTE_LINE, resolveRoadGeometry } from '@/lib/route-map';
import { type MapLayerKind, type MapTheme } from '@/lib/map-tiles';
import { syncMapBasemap } from '@/lib/map-leaflet';
import MapLayerToolbar from '@/components/MapLayerToolbar';
export interface GpsVehicle {
    deviceId: string | null;
    vehicleId: string;
    plateNumber: string;
    brand?: string;
    model?: string;
    lat: number;
    lng: number;
    hasGps: boolean;
    isApproximate?: boolean;
    trackingSource?: string | null;
    speed?: number | null;
    heading?: number | null;
    lastSeenAt?: string | null;
    instructor?: {
        id: string;
        firstName: string;
        lastName: string;
        phone?: string | null;
    } | null;
    route?: {
        id: string;
        name: string;
        waypoints: Array<{
            lat: number;
            lng: number;
        }>;
        geofenceRadius: number;
    } | null;
    trail?: Array<{
        lat: number;
        lng: number;
    }>;
}
export interface GpsStaff {
    staffId: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
    role: string;
    roleLabel: string;
    lat: number;
    lng: number;
    hasLiveGps: boolean;
    isApproximate?: boolean;
    source?: string | null;
    vehicleId?: string | null;
    vehiclePlate?: string | null;
}
export interface GpsStudent {
    studentId: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
    status?: string;
    group?: {
        id: string;
        name: string;
    } | null;
    lat: number;
    lng: number;
    hasLiveGps: boolean;
    isApproximate?: boolean;
    source?: string | null;
    inLesson?: boolean;
    lesson?: {
        startAt: string;
        endAt: string;
        instructor?: {
            id: string;
            firstName: string;
            lastName: string;
        } | null;
    } | null;
}
export interface GpsFuelLocation {
    id: string;
    name: string;
    address?: string | null;
    lat: number;
    lng: number;
    radiusMeters: number;
}
export interface GpsPracticeArea {
    id: string;
    name: string;
    polygon: Array<{
        lat: number;
        lng: number;
    }>;
    isActive?: boolean;
}
type MapSelectionKind = 'vehicle' | 'staff' | 'student' | 'fuel';
type MapSelection = {
    kind: MapSelectionKind;
    id: string;
} | null;
const GROUP_ALL = '*';
const SELECTION_MS = 5000;
interface GpsFleetMapProps {
    height?: number | string;
    branchId?: string;
    vehicleIds?: string[] | null;
    compact?: boolean;
    showStaff?: boolean;
    showStudents?: boolean;
    showFuel?: boolean;
    showRoutes?: boolean;
    studentsOnly?: boolean;
    className?: string;
}
interface GpsRoute {
    id: string;
    name: string;
    waypoints: Array<{
        lat: number;
        lng: number;
    }>;
}
export default function GpsFleetMap({ height = 'calc(var(--shell-h, 100dvh) - 240px)', branchId = '', vehicleIds = null, compact = false, showStaff = true, showStudents = true, showFuel = true, showRoutes = true, studentsOnly = false, className, }: GpsFleetMapProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const basemapRef = useRef<L.Layer[]>([]);
    const trailsLayerRef = useRef<L.LayerGroup | null>(null);
    const routesLayerRef = useRef<L.LayerGroup | null>(null);
    const fuelLayerRef = useRef<L.LayerGroup | null>(null);
    const practiceLayerRef = useRef<L.LayerGroup | null>(null);
    const vehicleMarkersRef = useRef<Map<string, L.Marker>>(new Map());
    const staffMarkersRef = useRef<Map<string, L.Marker>>(new Map());
    const studentMarkersRef = useRef<Map<string, L.Marker>>(new Map());
    const [vehicles, setVehicles] = useState<GpsVehicle[]>([]);
    const [staff, setStaff] = useState<GpsStaff[]>([]);
    const [students, setStudents] = useState<GpsStudent[]>([]);
    const [fuelLocations, setFuelLocations] = useState<GpsFuelLocation[]>([]);
    const [practiceAreas, setPracticeAreas] = useState<GpsPracticeArea[]>([]);
    const [selected, setSelected] = useState<MapSelection>(null);
    const [live, setLive] = useState(true);
    const [lastUpdate, setLastUpdate] = useState('');
    const [mapLayer, setMapLayer] = useState<MapLayerKind>('detailed');
    const mapTheme: MapTheme = 'light';
    const selectedRef = useRef<MapSelection>(null);
    const focusSelectionRef = useRef<(kind: MapSelectionKind, id: string, lat: number, lng: number) => void>(() => { });
    const focusGroupRef = useRef<(kind: MapSelectionKind) => void>(() => { });
    const clearSelectionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const initialFitDoneRef = useRef(false);
    const vehiclesRef = useRef<GpsVehicle[]>([]);
    const staffRef = useRef<GpsStaff[]>([]);
    const studentsRef = useRef<GpsStudent[]>([]);
    const fuelLocationsRef = useRef<GpsFuelLocation[]>([]);
    const practiceAreasRef = useRef<GpsPracticeArea[]>([]);
    vehiclesRef.current = vehicles;
    staffRef.current = staff;
    studentsRef.current = students;
    fuelLocationsRef.current = fuelLocations;
    practiceAreasRef.current = practiceAreas;
    const filterVehicles = useCallback((list: GpsVehicle[]) => {
        if (!vehicleIds || vehicleIds.length === 0)
            return list;
        const allow = new Set(vehicleIds);
        return list.filter((v) => allow.has(v.vehicleId));
    }, [vehicleIds]);
    const filterStaff = useCallback((list: GpsStaff[], vehicleList: GpsVehicle[]) => {
        if (!showStaff || studentsOnly)
            return [];
        if (!vehicleIds || vehicleIds.length === 0)
            return list;
        const allow = new Set(vehicleIds);
        const plates = new Set(vehicleList.map((v) => v.plateNumber));
        return list.filter((s) => (s.vehicleId != null && allow.has(s.vehicleId)) ||
            (s.vehiclePlate != null && plates.has(s.vehiclePlate)));
    }, [showStaff, vehicleIds, studentsOnly]);
    const filterStudents = useCallback((list: GpsStudent[]) => {
        if (!showStudents)
            return [];
        return list;
    }, [showStudents]);
    const onlineCount = vehicles.filter((v) => v.hasGps).length;
    const studentsLiveCount = students.filter((s) => s.hasLiveGps && !s.isApproximate).length;
    const mapHeight = typeof height === 'number' ? height : height;
    selectedRef.current = selected;
    const armSelectionClear = () => {
        if (clearSelectionTimerRef.current) {
            clearTimeout(clearSelectionTimerRef.current);
        }
        clearSelectionTimerRef.current = setTimeout(() => {
            setSelected(null);
            clearSelectionTimerRef.current = null;
        }, SELECTION_MS);
    };
    focusSelectionRef.current = (kind, id, lat, lng) => {
        setSelected({ kind, id });
        mapRef.current?.setView([lat, lng], 16, { animate: true });
        armSelectionClear();
    };
    focusGroupRef.current = (kind) => {
        setSelected({ kind, id: GROUP_ALL });
        const map = mapRef.current;
        if (map) {
            const pts: L.LatLngExpression[] =
                kind === 'vehicle'
                    ? vehiclesRef.current.map((v) => [v.lat, v.lng])
                    : kind === 'staff'
                        ? staffRef.current.map((s) => [s.lat, s.lng])
                        : kind === 'student'
                            ? studentsRef.current.map((s) => [s.lat, s.lng])
                            : fuelLocationsRef.current.map((f) => [f.lat, f.lng]);
            if (pts.length === 1) {
                map.setView(pts[0], 16, { animate: true });
            }
            else if (pts.length > 1) {
                fitMapToPoints(map, pts, { maxZoom: 16, singleZoom: 15, padding: [56, 56] });
            }
        }
        armSelectionClear();
    };
    useEffect(() => () => {
        if (clearSelectionTimerRef.current) {
            clearTimeout(clearSelectionTimerRef.current);
        }
    }, []);
    const markerLook = (kind: MapSelectionKind, id: string) => {
        const sel = selectedRef.current;
        if (!sel)
            return { selected: false, dimmed: false };
        if (sel.id === GROUP_ALL) {
            const inGroup = sel.kind === kind;
            return { selected: inGroup, dimmed: !inGroup };
        }
        const isSelected = sel.kind === kind && sel.id === id;
        return {
            selected: isSelected,
            dimmed: !isSelected,
        };
    };
    const drawFuelLocations = useCallback((locations: GpsFuelLocation[]) => {
        const group = fuelLayerRef.current;
        if (!group)
            return;
        group.clearLayers();
        for (const loc of locations) {
            const look = markerLook('fuel', loc.id);
            L.circle([loc.lat, loc.lng], {
                radius: loc.radiusMeters,
                color: look.selected ? '#d97706' : '#f59e0b',
                fillColor: '#f59e0b',
                fillOpacity: look.dimmed ? 0.03 : look.selected ? 0.16 : 0.08,
                weight: look.selected ? 2.5 : 1.5,
                opacity: look.dimmed ? 0.25 : look.selected ? 0.9 : 0.55,
            }).addTo(group);
            const marker = L.marker([loc.lat, loc.lng], {
                icon: fuelMapIcon(loc.name, look),
                zIndexOffset: look.selected ? 6000 : 500,
            })
                .bindTooltip(`${loc.name}${loc.address ? `<br/>${loc.address}` : ''}`)
                .addTo(group);
            marker.on('click', () => focusSelectionRef.current('fuel', loc.id, loc.lat, loc.lng));
        }
    }, []);
    const drawPracticeAreas = useCallback((areas: GpsPracticeArea[]) => {
        const group = practiceLayerRef.current;
        if (!group)
            return;
        group.clearLayers();
        for (const area of areas) {
            const ring = area.polygon ?? [];
            if (ring.length < 3)
                continue;
            const latlngs = ring.map((p) => [p.lat, p.lng] as [number, number]);
            L.polygon(latlngs, {
                color: '#0f766e',
                weight: 2,
                fillColor: '#14b8a6',
                fillOpacity: 0.14,
                opacity: 0.75,
            })
                .bindTooltip(area.name)
                .addTo(group);
        }
    }, []);
    const drawRoutes = useCallback(async (routeList: GpsRoute[]) => {
        const group = routesLayerRef.current;
        if (!group)
            return;
        group.clearLayers();
        for (const r of routeList) {
            if (r.waypoints.length < 2)
                continue;
            const road = await resolveRoadGeometry(r.waypoints, r.id);
            if (road.length < 2)
                continue;
            L.polyline(road.map((p) => [p.lat, p.lng] as [
                number,
                number
            ]), { color: '#94a3b8', weight: 10, opacity: 0.35 }).addTo(group);
            L.polyline(road.map((p) => [p.lat, p.lng] as [
                number,
                number
            ]), { color: ROUTE_LINE.active, weight: 5, opacity: 0.9 }).addTo(group);
        }
    }, []);
    const updateMapMarkers = useCallback((vehicleList: GpsVehicle[], staffList: GpsStaff[], studentList: GpsStudent[]) => {
        const map = mapRef.current;
        const trails = trailsLayerRef.current;
        if (!map || !trails)
            return;
        trails.clearLayers();
        for (const v of vehicleList) {
            if (v.trail && v.trail.length > 1 && v.hasGps) {
                L.polyline(v.trail.map((p) => [p.lat, p.lng] as [
                    number,
                    number
                ]), { color: '#16A34A', weight: 3, opacity: 0.65 }).addTo(trails);
            }
            const pos: L.LatLngExpression = [v.lat, v.lng];
            const existing = vehicleMarkersRef.current.get(v.vehicleId);
            const look = markerLook('vehicle', v.vehicleId);
            const icon = vehicleMapIcon(v.heading ?? 0, v.plateNumber, !v.hasGps, speedToKmh(v.speed), look);
            const z = look.selected ? 7000 : 1000;
            if (existing) {
                existing.setLatLng(pos);
                existing.setIcon(icon);
                existing.setZIndexOffset(z);
                existing.off('click');
                existing.on('click', () => focusSelectionRef.current('vehicle', v.vehicleId, v.lat, v.lng));
            }
            else {
                const m = L.marker(pos, { icon, zIndexOffset: z }).addTo(map);
                m.on('click', () => focusSelectionRef.current('vehicle', v.vehicleId, v.lat, v.lng));
                vehicleMarkersRef.current.set(v.vehicleId, m);
            }
        }
        const vehicleIdSet = new Set(vehicleList.map((v) => v.vehicleId));
        for (const [id, marker] of vehicleMarkersRef.current) {
            if (!vehicleIdSet.has(id)) {
                marker.remove();
                vehicleMarkersRef.current.delete(id);
            }
        }
        for (const [idx, s] of staffList.entries()) {
            const [lat, lng] = offsetStaffLatLng(s.lat, s.lng, vehicleList, idx);
            const pos: L.LatLngExpression = [lat, lng];
            const label = `${s.firstName} ${s.lastName}`;
            const existing = staffMarkersRef.current.get(s.staffId);
            const look = markerLook('staff', s.staffId);
            const icon = staffMapIcon(s.firstName, s.roleLabel, s.isApproximate, look);
            const z = look.selected ? 7100 : 2000;
            if (existing) {
                existing.setLatLng(pos);
                existing.setIcon(icon);
                existing.setZIndexOffset(z);
                existing.off('click');
                existing.on('click', () => focusSelectionRef.current('staff', s.staffId, s.lat, s.lng));
            }
            else {
                const m = L.marker(pos, { icon, zIndexOffset: z })
                    .bindTooltip(`${label} · ${s.roleLabel}${s.vehiclePlate ? ` · ${s.vehiclePlate}` : ''}`)
                    .addTo(map);
                m.on('click', () => focusSelectionRef.current('staff', s.staffId, s.lat, s.lng));
                staffMarkersRef.current.set(s.staffId, m);
            }
        }
        const staffIds = new Set(staffList.map((s) => s.staffId));
        for (const [id, marker] of staffMarkersRef.current) {
            if (!staffIds.has(id)) {
                marker.remove();
                staffMarkersRef.current.delete(id);
            }
        }
        for (const [idx, s] of studentList.entries()) {
            const [lat, lng] = offsetStaffLatLng(s.lat, s.lng, vehicleList, idx + staffList.length);
            const pos: L.LatLngExpression = [lat, lng];
            const label = `${s.firstName} ${s.lastName}`;
            const subtitle = s.inLesson
                ? 'Darsda'
                : s.group?.name
                    ? s.group.name
                    : 'O‘quvchi';
            const existing = studentMarkersRef.current.get(s.studentId);
            const look = markerLook('student', s.studentId);
            const icon = studentMapIcon(s.firstName, subtitle, s.isApproximate, s.inLesson, look);
            const z = look.selected ? 7200 : 2500;
            if (existing) {
                existing.setLatLng(pos);
                existing.setIcon(icon);
                existing.setZIndexOffset(z);
                existing.setTooltipContent(`${label} · ${subtitle}${s.hasLiveGps && !s.isApproximate ? ' · GPS' : ''}`);
                existing.off('click');
                existing.on('click', () => focusSelectionRef.current('student', s.studentId, s.lat, s.lng));
            }
            else {
                const m = L.marker(pos, { icon, zIndexOffset: z })
                    .bindTooltip(`${label} · ${subtitle}${s.hasLiveGps && !s.isApproximate ? ' · GPS' : ''}`)
                    .addTo(map);
                m.on('click', () => focusSelectionRef.current('student', s.studentId, s.lat, s.lng));
                studentMarkersRef.current.set(s.studentId, m);
            }
        }
        const studentIds = new Set(studentList.map((s) => s.studentId));
        for (const [id, marker] of studentMarkersRef.current) {
            if (!studentIds.has(id)) {
                marker.remove();
                studentMarkersRef.current.delete(id);
            }
        }
        const gpsVehiclePts = vehicleList
            .filter((v) => v.hasGps)
            .map((v) => [v.lat, v.lng] as L.LatLngExpression);
        const liveStaffPts = staffList
            .filter((s) => s.hasLiveGps && !s.isApproximate)
            .map((s) => [s.lat, s.lng] as L.LatLngExpression);
        const liveStudentPts = studentList
            .filter((s) => s.hasLiveGps && !s.isApproximate)
            .map((s) => [s.lat, s.lng] as L.LatLngExpression);
        const closePts = [...gpsVehiclePts, ...liveStaffPts, ...liveStudentPts];
        const fallbackPts: L.LatLngExpression[] = [
            ...vehicleList.map((v) => [v.lat, v.lng] as L.LatLngExpression),
            ...staffList.filter((s) => !s.isApproximate).map((s) => [s.lat, s.lng] as L.LatLngExpression),
            ...studentList.map((s) => [s.lat, s.lng] as L.LatLngExpression),
        ];
        const fitPts = closePts.length > 0 ? closePts : fallbackPts;
        if (!initialFitDoneRef.current) {
            if (fitPts.length > 0) {
                fitMapToPoints(map, fitPts, { maxZoom: 17, singleZoom: 16, padding: [64, 64] });
            }
            else {
                map.setView([HAZORASP_CENTER.lat, HAZORASP_CENTER.lng], 14, { animate: false });
            }
            initialFitDoneRef.current = true;
        }
    }, []);
    useEffect(() => {
        if (!mapRef.current)
            return;
        updateMapMarkers(vehiclesRef.current, staffRef.current, studentsRef.current);
        drawFuelLocations(fuelLocationsRef.current);
        drawPracticeAreas(practiceAreasRef.current);
    }, [selected, updateMapMarkers, drawFuelLocations, drawPracticeAreas]);
    useEffect(() => {
        if (!containerRef.current || mapRef.current)
            return;
        const map = L.map(containerRef.current, { zoomControl: false });
        basemapRef.current = syncMapBasemap(map, basemapRef.current, 'detailed', 'light');
        map.setView([HAZORASP_CENTER.lat, HAZORASP_CENTER.lng], 14, { animate: false });
        trailsLayerRef.current = L.layerGroup().addTo(map);
        routesLayerRef.current = L.layerGroup().addTo(map);
        fuelLayerRef.current = L.layerGroup().addTo(map);
        practiceLayerRef.current = L.layerGroup().addTo(map);
        mapRef.current = map;
        return () => {
            map.remove();
            mapRef.current = null;
            vehicleMarkersRef.current.clear();
            staffMarkersRef.current.clear();
            studentMarkersRef.current.clear();
        };
    }, []);
    useEffect(() => {
        const map = mapRef.current;
        if (!map)
            return;
        basemapRef.current = syncMapBasemap(map, basemapRef.current, mapLayer, mapTheme);
    }, [mapLayer, mapTheme]);
    useEffect(() => {
        initialFitDoneRef.current = false;
    }, [branchId, vehicleIds?.join(',')]);
    useEffect(() => {
        if (!live)
            return;
        const user = getUser();
        if (!user?.organizationId)
            return;
        const orgId = user.organizationId;
        const loadFull = () => {
            const q = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
            api<{
                vehicles: GpsVehicle[];
                staff: GpsStaff[];
                students?: GpsStudent[];
                routes?: GpsRoute[];
                fuelLocations?: GpsFuelLocation[];
                practiceAreas?: GpsPracticeArea[];
                center?: {
                    lat: number;
                    lng: number;
                };
                updatedAt: string;
            }>(`/organizations/${orgId}/telematics/live${q}`)
                .then((data) => {
                const nextVehicles = studentsOnly ? [] : filterVehicles(data.vehicles);
                const nextStaff = studentsOnly ? [] : filterStaff(data.staff ?? [], nextVehicles);
                const nextStudents = filterStudents(data.students ?? []);
                setVehicles(nextVehicles);
                setStaff(nextStaff);
                setStudents(nextStudents);
                setFuelLocations(showFuel && !studentsOnly ? (data.fuelLocations ?? []) : []);
                setPracticeAreas(!studentsOnly ? (data.practiceAreas ?? []) : []);
                setLastUpdate(data.updatedAt);
                updateMapMarkers(nextVehicles, nextStaff, nextStudents);
                if (showFuel && !studentsOnly)
                    drawFuelLocations(data.fuelLocations ?? []);
                else
                    fuelLayerRef.current?.clearLayers();
                if (!studentsOnly)
                    drawPracticeAreas(data.practiceAreas ?? []);
                else
                    practiceLayerRef.current?.clearLayers();
                if (showRoutes && !studentsOnly)
                    void drawRoutes(data.routes ?? []);
                else
                    routesLayerRef.current?.clearLayers();
                if (mapRef.current && nextVehicles.length === 0 && nextStaff.length === 0 && nextStudents.length === 0) {
                    mapRef.current.setView([HAZORASP_CENTER.lat, HAZORASP_CENTER.lng], 14, { animate: false });
                }
            })
                .catch(console.error);
        };
        loadFull();
        const reconcile = window.setInterval(loadFull, 20000);
        const token = getToken();
        let source: EventSource | null = null;
        if (token) {
            const params = new URLSearchParams({ token });
            if (branchId)
                params.set('branchId', branchId);
            source = new EventSource(`${getApiUrl()}/organizations/${orgId}/telematics/live/stream?${params}`);
            source.onmessage = (event) => {
                try {
                    const payload = JSON.parse(event.data) as {
                        type?: string;
                        vehicleId?: string | null;
                        staffId?: string | null;
                        plateNumber?: string | null;
                        lat: number;
                        lng: number;
                        speed?: number | null;
                        speedKmh?: number | null;
                        heading?: number | null;
                        lastSeenAt?: string;
                        trackingSource?: string | null;
                        inVehicle?: boolean;
                    };
                    if (payload.type === 'ping')
                        return;
                    setLastUpdate(payload.lastSeenAt ?? new Date().toISOString());
                    if (payload.vehicleId) {
                        if (studentsOnly)
                            return;
                        if (vehicleIds && vehicleIds.length > 0 && !vehicleIds.includes(payload.vehicleId)) {
                            return;
                        }
                        const speedMs = payload.speed != null
                            ? payload.speed
                            : payload.speedKmh != null
                                ? payload.speedKmh / 3.6
                                : null;
                        setVehicles((prev) => {
                            const idx = prev.findIndex((v) => v.vehicleId === payload.vehicleId);
                            let next: GpsVehicle[];
                            if (idx >= 0) {
                                next = prev.map((v) => v.vehicleId === payload.vehicleId
                                    ? {
                                        ...v,
                                        lat: payload.lat,
                                        lng: payload.lng,
                                        hasGps: true,
                                        isApproximate: false,
                                        speed: speedMs ?? v.speed,
                                        heading: payload.heading ?? v.heading,
                                        lastSeenAt: payload.lastSeenAt ?? v.lastSeenAt,
                                        trackingSource: payload.trackingSource ?? v.trackingSource,
                                        trail: [
                                            ...(v.trail ?? []).slice(-38),
                                            { lat: payload.lat, lng: payload.lng },
                                        ],
                                    }
                                    : v);
                            }
                            else if (payload.plateNumber) {
                                next = [
                                    ...prev,
                                    {
                                        deviceId: null,
                                        vehicleId: payload.vehicleId!,
                                        plateNumber: payload.plateNumber,
                                        lat: payload.lat,
                                        lng: payload.lng,
                                        hasGps: true,
                                        speed: speedMs,
                                        heading: payload.heading ?? null,
                                        lastSeenAt: payload.lastSeenAt ?? null,
                                        trackingSource: payload.trackingSource ?? null,
                                        trail: [{ lat: payload.lat, lng: payload.lng }],
                                    },
                                ];
                            }
                            else {
                                return prev;
                            }
                            updateMapMarkers(next, staffRef.current, studentsRef.current);
                            return next;
                        });
                    }
                    if (payload.staffId && showStaff && !studentsOnly) {
                        setStaff((prev) => {
                            const next = prev.map((s) => s.staffId === payload.staffId
                                ? {
                                    ...s,
                                    lat: payload.lat,
                                    lng: payload.lng,
                                    hasLiveGps: true,
                                    isApproximate: false,
                                    source: payload.trackingSource === 'phone' || payload.trackingSource === 'mobile'
                                        ? 'mobile'
                                        : s.source,
                                }
                                : s);
                            updateMapMarkers(vehiclesRef.current, next, studentsRef.current);
                            return next;
                        });
                    }
                }
                catch {
                    loadFull();
                }
            };
            source.onerror = () => {
            };
        }
        return () => {
            window.clearInterval(reconcile);
            source?.close();
        };
    }, [
        live,
        updateMapMarkers,
        drawRoutes,
        drawFuelLocations,
        drawPracticeAreas,
        branchId,
        filterVehicles,
        filterStaff,
        filterStudents,
        showFuel,
        showRoutes,
        showStaff,
        showStudents,
        studentsOnly,
        vehicleIds,
    ]);
    const handleZoom = (delta: number) => {
        const map = mapRef.current;
        if (!map)
            return;
        map.setZoom(map.getZoom() + delta);
    };
    const handleLocate = () => {
        const map = mapRef.current;
        if (!map)
            return;
        const gpsPts = [
            ...vehicles.filter((v) => v.hasGps).map((v) => [v.lat, v.lng] as L.LatLngExpression),
            ...staff
                .filter((s) => s.hasLiveGps && !s.isApproximate)
                .map((s) => [s.lat, s.lng] as L.LatLngExpression),
            ...students
                .filter((s) => s.hasLiveGps && !s.isApproximate)
                .map((s) => [s.lat, s.lng] as L.LatLngExpression),
        ];
        const pts = gpsPts.length > 0
            ? gpsPts
            : [
                ...vehicles.map((v) => [v.lat, v.lng] as L.LatLngExpression),
                ...staff.filter((s) => !s.isApproximate).map((s) => [s.lat, s.lng] as L.LatLngExpression),
                ...students.map((s) => [s.lat, s.lng] as L.LatLngExpression),
                ...fuelLocations.map((f) => [f.lat, f.lng] as L.LatLngExpression),
            ];
        if (pts.length)
            fitMapToPoints(map, pts, { maxZoom: 17, singleZoom: 16, padding: [64, 64] });
        else
            map.setView([HAZORASP_CENTER.lat, HAZORASP_CENTER.lng], 14, { animate: false });
    };
    return (<>
      {!compact && (<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: live ? '#16A34A' : '#94a3b8',
            boxShadow: live ? '0 0 8px #16A34A' : 'none',
        }}/>
            <span style={{ fontSize: 14, fontWeight: 600 }}>
              GPS kuzatuv {live ? '· jonli' : '· pauza'}
            </span>
            {lastUpdate && (<span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                · {new Date(lastUpdate).toLocaleTimeString('uz-UZ')}
                {!studentsOnly ? ` · ${onlineCount}/${vehicles.length} mashina` : ''}
                {showStaff && !studentsOnly ? ` · ${staff.length} hodim` : ''}
                {showStudents ? ` · ${studentsLiveCount}/${students.length} o‘quvchi` : ''}
                {showFuel && !studentsOnly ? ` · ${fuelLocations.length} yoqilg'i` : ''}
              </span>)}
          </div>
        </div>)}

      <div className={className} style={{
            display: 'grid',
            gridTemplateColumns: compact ? '1fr' : '1fr 260px',
            gap: compact ? 10 : 16,
            marginBottom: compact ? 0 : 24,
            height: compact ? '100%' : undefined,
            minHeight: 0,
            alignItems: 'start',
        }}>
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0 }}>
          {compact && (<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: live ? '#16A34A' : '#94a3b8',
                boxShadow: live ? '0 0 8px #16A34A' : 'none',
            }}/>
                <span style={{ fontSize: 14, fontWeight: 600, color: '#e2e8f0' }}>
                  GPS kuzatuv {live ? '· jonli' : '· pauza'}
                </span>
                {lastUpdate && (<span style={{ fontSize: 12, color: '#94a3b8' }}>
                    · {new Date(lastUpdate).toLocaleTimeString('uz-UZ')}
                  </span>)}
              </div>
            </div>)}

          <div className="fleet-map-shell" style={{ flex: compact ? 1 : undefined, minHeight: 0 }}>
            <div ref={containerRef} className="fleet-map-shell__canvas" style={{ height: compact ? '100%' : mapHeight }}/>
            <MapLayerToolbar layer={mapLayer} onLayerChange={setMapLayer} onZoomIn={() => handleZoom(1)} onZoomOut={() => handleZoom(-1)} onLocate={handleLocate} live={live} onToggleLive={() => setLive((v) => !v)}/>
          </div>

          {!compact && (<div className="fleet-map-legend">
              {!studentsOnly && <span className="fleet-map-legend__chip">🚗 Mashina (GPS)</span>}
              {!studentsOnly && <span className="fleet-map-legend__chip">📱 Telefon GPS</span>}
              {!studentsOnly && showStaff && <span className="fleet-map-legend__chip">👤 Hodim</span>}
              {showStudents && <span className="fleet-map-legend__chip">🎓 O‘quvchi</span>}
              {!studentsOnly && showFuel && <span className="fleet-map-legend__chip">⛽ Yoqilg&apos;i</span>}
              {!studentsOnly && showRoutes && (<span className="fleet-map-legend__chip" style={{ color: ROUTE_LINE.active }}>━━ Marshrut</span>)}
              {!studentsOnly && (<span className="fleet-map-legend__chip" style={{ color: '#16A34A' }}>━━ Harakat izi</span>)}
            </div>)}
        </div>

        {!compact && (<div className="card card-pad" style={{ maxHeight: mapHeight, minHeight: 520, overflow: 'auto' }}>
          {!studentsOnly && (<>
          <button
            type="button"
            className={`fleet-map-section-title${selected?.kind === 'vehicle' && selected.id === GROUP_ALL ? ' is-active' : ''}`}
            onClick={() => focusGroupRef.current('vehicle')}
          >
            Mashinalar ({vehicles.length})
            <span className="fleet-map-section-title__meta">· {onlineCount} GPS</span>
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
            {vehicles.map((v) => {
                const kmh = speedToKmh(v.speed);
                const active = selected?.kind === 'vehicle' && (selected.id === GROUP_ALL || selected.id === v.vehicleId);
                return (<button key={v.vehicleId} type="button" className={`fleet-map-list-item${active ? ' is-selected' : ''}`} onClick={() => focusSelectionRef.current('vehicle', v.vehicleId, v.lat, v.lng)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13 }}>{v.plateNumber}</strong>
                  <span style={{
                        fontSize: 9,
                        fontWeight: 700,
                        padding: '2px 5px',
                        borderRadius: 4,
                        background: !v.hasGps
                            ? '#F1F5F9'
                            : v.trackingSource === 'phone'
                                ? '#DBEAFE'
                                : '#DCFCE7',
                        color: !v.hasGps
                            ? '#94a3b8'
                            : v.trackingSource === 'phone'
                                ? '#2563EB'
                                : '#16A34A',
                    }}>
                    {!v.hasGps ? 'OFF' : v.trackingSource === 'phone' ? 'TEL' : 'GPS'}
                  </span>
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: kmh != null && kmh >= 1 ? '#b45309' : 'var(--text-muted)', marginTop: 2 }}>
                  {v.hasGps ? (kmh != null ? `${kmh} km/soat` : '0 km/soat') : 'GPS yo‘q'}
                </div>
                {v.instructor && (<div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {v.instructor.firstName} {v.instructor.lastName}
                  </div>)}
              </button>);
            })}
          </div>
            </>)}

          {showFuel && !studentsOnly && fuelLocations.length > 0 && (<>
              <button
                type="button"
                className={`fleet-map-section-title${selected?.kind === 'fuel' && selected.id === GROUP_ALL ? ' is-active' : ''}`}
                onClick={() => focusGroupRef.current('fuel')}
              >
                Yoqilg&apos;i ({fuelLocations.length})
              </button>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                {fuelLocations.map((f) => {
                    const active = selected?.kind === 'fuel' && (selected.id === GROUP_ALL || selected.id === f.id);
                    return (<button key={f.id} type="button" className={`fleet-map-list-item fleet-map-list-item--fuel${active ? ' is-selected' : ''}`} onClick={() => focusSelectionRef.current('fuel', f.id, f.lat, f.lng)}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>⛽ {f.name}</div>
                    {f.address && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{f.address}</div>}
                  </button>);
                })}
              </div>
            </>)}

          {showStaff && !studentsOnly && (<>
          <button
            type="button"
            className={`fleet-map-section-title${selected?.kind === 'staff' && selected.id === GROUP_ALL ? ' is-active' : ''}`}
            onClick={() => focusGroupRef.current('staff')}
          >
            Hodimlar ({staff.length})
            <span className="fleet-map-section-title__meta fleet-map-section-title__meta--live">
              · {staff.filter((s) => s.source === 'mobile' && s.hasLiveGps).length} jonli
            </span>
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
            {staff.map((s) => {
                    const liveLabel = s.source === 'mobile' && s.hasLiveGps
                        ? 'Mobil GPS · jonli'
                        : s.source === 'vehicle'
                            ? `Mashina GPS${s.vehiclePlate ? ` · ${s.vehiclePlate}` : ''}`
                            : s.source === 'attendance'
                                ? 'Bugungi kirish GPS'
                                : 'Taxminiy (ofis)';
                    const liveColor = s.source === 'mobile' && s.hasLiveGps
                        ? '#16A34A'
                        : s.isApproximate
                            ? '#94a3b8'
                            : '#2563eb';
                    const active = selected?.kind === 'staff' && (selected.id === GROUP_ALL || selected.id === s.staffId);
                    return (<button key={s.staffId} type="button" className={`fleet-map-list-item fleet-map-list-item--muted${active ? ' is-selected' : ''}`} onClick={() => focusSelectionRef.current('staff', s.staffId, s.lat, s.lng)}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>
                    {s.firstName} {s.lastName}
                  </div>
                  <div style={{ fontSize: 11, color: '#7C3AED' }}>{s.roleLabel}</div>
                  <div style={{ fontSize: 11, color: liveColor, marginTop: 2 }}>{liveLabel}</div>
                </button>);
                })}
          </div>
            </>)}

          {showStudents && (<>
          <button
            type="button"
            className={`fleet-map-section-title${selected?.kind === 'student' && selected.id === GROUP_ALL ? ' is-active' : ''}`}
            onClick={() => focusGroupRef.current('student')}
          >
            O‘quvchilar ({students.length})
            <span className="fleet-map-section-title__meta fleet-map-section-title__meta--student">
              · {studentsLiveCount} jonli GPS
            </span>
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {students.length === 0 && (<div style={{ fontSize: 12, color: 'var(--text-muted)' }}>O‘quvchilar topilmadi</div>)}
            {students.map((s) => {
                    const liveLabel = s.hasLiveGps && !s.isApproximate
                        ? (s.inLesson ? 'Darsda · GPS jonli' : 'Mobil GPS · jonli')
                        : 'GPS yo‘q (taxminiy)';
                    const liveColor = s.hasLiveGps && !s.isApproximate
                        ? '#0D9488'
                        : '#94a3b8';
                    const active = selected?.kind === 'student' && (selected.id === GROUP_ALL || selected.id === s.studentId);
                    return (<button key={s.studentId} type="button" className={`fleet-map-list-item${s.inLesson ? ' fleet-map-list-item--lesson' : ' fleet-map-list-item--muted'}${active ? ' is-selected' : ''}`} onClick={() => focusSelectionRef.current('student', s.studentId, s.lat, s.lng)}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>
                    {s.firstName} {s.lastName}
                  </div>
                  <div style={{ fontSize: 11, color: '#0E7490' }}>
                    {s.group?.name ?? 'Guruhsiz'}
                    {s.inLesson ? ' · darsda' : ''}
                  </div>
                  <div style={{ fontSize: 11, color: liveColor, marginTop: 2 }}>{liveLabel}</div>
                </button>);
                })}
          </div>
            </>)}
        </div>)}
      </div>
    </>);
}
