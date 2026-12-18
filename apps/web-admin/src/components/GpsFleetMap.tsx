'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, getUser, getToken, getApiUrl } from '@/lib/api';
import { fitMapToPoints, HAZORASP_CENTER } from '@/lib/map-region';
import { staffMapIcon, studentMapIcon, vehicleMapIcon, vehicleState, fuelMapIcon, officeMapIcon, speedToKmh, clusterMapIcon } from '@/lib/map-markers';
import { mapPinScale, spiderfyPoints } from '@/lib/map-layout';
import { ROUTE_LINE, resolveRoadGeometry } from '@/lib/route-map';
import { type MapLayerKind, type MapTheme } from '@/lib/map-tiles';
import { syncMapBasemap } from '@/lib/map-leaflet';
import MapLayerToolbar from '@/components/MapLayerToolbar';
import { formatTime, formatPlate } from '@/lib/format';
import { formatGroupName, formatPersonDisplay } from '@/lib/format-text';
interface GpsOfficeLocation {
    locationName: string;
    locationLat: number;
    locationLng: number;
    radiusMeters: number;
}
export interface GpsVehicle {
    deviceId: string | null;
    vehicleId: string;
    plateNumber: string;
    brand?: string;
    model?: string;
    lat: number | null;
    lng: number | null;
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
    lat: number | null;
    lng: number | null;
    hasLiveGps: boolean;
    isApproximate?: boolean;
    source?: string | null;
    vehicleId?: string | null;
    vehiclePlate?: string | null;
    hasPhoto?: boolean;
    photoUrl?: string | null;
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
    lat: number | null;
    lng: number | null;
    hasLiveGps: boolean;
    isApproximate?: boolean;
    source?: string | null;
    inLesson?: boolean;
    hasPhoto?: boolean;
    photoUrl?: string | null;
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

/* ── Mashina harakati: silliq siljish va burilish ─────────────────────────── */
type CarMotion = {
    /** “Ochilgan” burchak (360 dan oshishi mumkin) — CSS eng qisqa yo‘ldan aylansin. */
    angle: number | null;
    raf: number | null;
    target: L.LatLng | null;
    lastAt: number;
    /** Haqiqiy yangilanishlar orasidagi o‘rtacha vaqt (ms). */
    interval: number;
    /** Joriy siljish qachon tugaydi (performance.now). */
    endsAt: number;
};
const prefersReducedMotion = () => typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
function unwrapAngle(prev: number | null, next: number) {
    if (prev == null)
        return next;
    const delta = ((((next - prev) % 360) + 540) % 360) - 180;
    return prev + delta;
}
function bearingDeg(a: L.LatLng, b: L.LatLng) {
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLng = toRad(b.lng - a.lng);
    const y = Math.sin(dLng) * Math.cos(toRad(b.lat));
    const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(dLng);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
/**
 * Belgini yangi nuqtaga sakratmasdan surish. Davomiylik — yangilanishlar
 * orasidagi vaqtga yaqin, shunda mashina to‘xtab-yurmasdan uzluksiz harakatlanadi.
 */
function glideMarker(marker: L.Marker, motion: CarMotion, to: L.LatLngExpression) {
    const target = L.latLng(to);
    if (motion.target && motion.target.equals(target, 1e-7))
        return;
    const from = marker.getLatLng();
    motion.target = target;
    if (motion.raf != null)
        cancelAnimationFrame(motion.raf);
    motion.raf = null;
    const now = performance.now();
    const gap = motion.lastAt ? now - motion.lastAt : 0;
    const dist = from.distanceTo(target);
    if (prefersReducedMotion() || dist < 0.5 || dist > 600 || !marker.getElement()) {
        motion.lastAt = now;
        marker.setLatLng(target);
        return;
    }
    let duration: number;
    if (gap >= 700) {
        // Haqiqiy yangi nuqta: intervalni o‘rtachalab, keyingi nuqtagacha uzluksiz suramiz.
        motion.interval = motion.interval ? motion.interval * 0.6 + gap * 0.4 : gap;
        motion.lastAt = now;
        duration = Math.min(Math.max(motion.interval * 0.95, 400), 2500);
    }
    else {
        // Tez kelgan tuzatish (masalan, yo‘lga “yopishtirilgan” nuqta): sur’atni
        // buzmasdan, joriy siljishning qolgan vaqtida yangi nishonga buramiz.
        duration = Math.max(motion.endsAt - now, 300);
    }
    motion.endsAt = now + duration;
    const t0 = now;
    const step = (t: number) => {
        const k = Math.min(1, (t - t0) / duration);
        marker.setLatLng([from.lat + (target.lat - from.lat) * k, from.lng + (target.lng - from.lng) * k]);
        motion.raf = k < 1 ? requestAnimationFrame(step) : null;
    };
    motion.raf = requestAnimationFrame(step);
}
/** Faqat ichki `.map-car__rot` aylanadi — CSS transition silliq buradi. */
function applyCarHeading(marker: L.Marker, motion: CarMotion, heading: number | null) {
    if (heading == null || !Number.isFinite(heading))
        return;
    motion.angle = unwrapAngle(motion.angle, heading);
    const el = marker.getElement()?.querySelector<HTMLElement>('.map-car__rot');
    if (el)
        el.style.transform = `rotate(${motion.angle}deg)`;
}
/** Holat va tezlik yorlig‘ini belgini qayta qurmasdan yangilash. */
function syncCarDom(marker: L.Marker, state: string, speedText: string) {
    const root = marker.getElement()?.querySelector<HTMLElement>('.map-car');
    if (!root)
        return;
    root.classList.remove('is-moving', 'is-idle', 'is-offline');
    root.classList.add(`is-${state}`);
    const b = root.querySelector('.map-car__label b');
    if (b && b.textContent !== speedText)
        b.textContent = speedText;
}
interface GpsFleetMapProps {
    height?: number | string;
    branchId?: string;
    vehicleIds?: string[] | null;
    compact?: boolean;
    fill?: boolean;
    showStaff?: boolean;
    showStudents?: boolean;
    showFuel?: boolean;
    showRoutes?: boolean;
    studentsOnly?: boolean;
    className?: string;
    /** Ixtiyoriy: sahifa sarlavhasidagi KPI uchun jamlanma. Berilsa, xarita ustidagi holat qatori yashiriladi. */
    onSummary?: (summary: FleetMapSummary) => void;
}
export interface FleetMapSummary {
    live: boolean;
    anySignal: boolean;
    lastUpdate: string;
    vehicles: number;
    vehiclesOnline: number;
    vehiclesMoving: number;
    vehiclesNoGps: number;
    staff: number;
    staffLive: number;
    students: number;
    studentsLive: number;
    fuel: number;
}
interface GpsRoute {
    id: string;
    name: string;
    waypoints: Array<{
        lat: number;
        lng: number;
    }>;
}
export default function GpsFleetMap({ height = 'calc(var(--shell-h, 100dvh) - 240px)', branchId = '', vehicleIds = null, compact = false, fill = false, showStaff = true, showStudents = true, showFuel = true, showRoutes = true, studentsOnly = false, className, onSummary, }: GpsFleetMapProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const basemapRef = useRef<L.Layer[]>([]);
    const trailsLayerRef = useRef<L.LayerGroup | null>(null);
    const routesLayerRef = useRef<L.LayerGroup | null>(null);
    const fuelLayerRef = useRef<L.LayerGroup | null>(null);
    const practiceLayerRef = useRef<L.LayerGroup | null>(null);
    const officeLayerRef = useRef<L.LayerGroup | null>(null);
    const vehicleMarkersRef = useRef<Map<string, L.Marker>>(new Map());
    const staffMarkersRef = useRef<Map<string, L.Marker>>(new Map());
    const studentMarkersRef = useRef<Map<string, L.Marker>>(new Map());
    const vehicleTrailsRef = useRef<Map<string, L.Polyline>>(new Map());
    const carMotionRef = useRef<Map<string, CarMotion>>(new Map());
    const clusterLayerRef = useRef<L.LayerGroup | null>(null);
    const zoomRef = useRef(14);
    const [vehicles, setVehicles] = useState<GpsVehicle[]>([]);
    const [staff, setStaff] = useState<GpsStaff[]>([]);
    const [students, setStudents] = useState<GpsStudent[]>([]);
    const [fuelLocations, setFuelLocations] = useState<GpsFuelLocation[]>([]);
    const [practiceAreas, setPracticeAreas] = useState<GpsPracticeArea[]>([]);
    const [office, setOffice] = useState<GpsOfficeLocation | null>(null);
    const [selected, setSelected] = useState<MapSelection>(null);
    const [live, setLive] = useState(true);
    const [lastUpdate, setLastUpdate] = useState('');
    const [mapLayer, setMapLayer] = useState<MapLayerKind>('standard');
    const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [reloadKey, setReloadKey] = useState(0);
    const [query, setQuery] = useState('');
    const mapTheme: MapTheme = 'light';
    const selectedRef = useRef<MapSelection>(null);
    const focusSelectionRef = useRef<(kind: MapSelectionKind, id: string, lat: number | null | undefined, lng: number | null | undefined) => void>(() => { });
    const focusGroupRef = useRef<(kind: MapSelectionKind) => void>(() => { });
    const initialFitDoneRef = useRef(false);
    const vehiclesRef = useRef<GpsVehicle[]>([]);
    const staffRef = useRef<GpsStaff[]>([]);
    const studentsRef = useRef<GpsStudent[]>([]);
    const fuelLocationsRef = useRef<GpsFuelLocation[]>([]);
    const practiceAreasRef = useRef<GpsPracticeArea[]>([]);
    const officeRef = useRef<GpsOfficeLocation | null>(null);
    vehiclesRef.current = vehicles;
    staffRef.current = staff;
    studentsRef.current = students;
    fuelLocationsRef.current = fuelLocations;
    practiceAreasRef.current = practiceAreas;
    officeRef.current = office;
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
    const onlineCount = vehicles.filter((v) => v.hasGps && !v.isApproximate).length;
    const studentsLiveCount = students.filter((s) => s.hasLiveGps && !s.isApproximate).length;
    // Hech bo‘lmasa bitta qurilmadan signal kelyaptimi — "jonli" yashil nuqtasi faqat shunda.
    const staffLiveCount = staff.filter((s) => s.hasLiveGps && !s.isApproximate).length;
    const anySignal = onlineCount > 0 || studentsLiveCount > 0 || staffLiveCount > 0;
    const mapHeight = fill || compact ? '100%' : height;
    const vehiclesMoving = vehicles.filter((v) => v.hasGps && (speedToKmh(v.speed) ?? 0) >= 1).length;
    const vehiclesNoGps = vehicles.filter((v) => !v.hasGps).length;
    const onSummaryRef = useRef(onSummary);
    onSummaryRef.current = onSummary;
    useEffect(() => {
        onSummaryRef.current?.({
            live,
            anySignal,
            lastUpdate,
            vehicles: vehicles.length,
            vehiclesOnline: onlineCount,
            vehiclesMoving,
            vehiclesNoGps,
            staff: staff.length,
            staffLive: staffLiveCount,
            students: students.length,
            studentsLive: studentsLiveCount,
            fuel: fuelLocations.length,
        });
    }, [live, anySignal, lastUpdate, vehicles.length, onlineCount, vehiclesMoving, vehiclesNoGps, staff.length, staffLiveCount, students.length, studentsLiveCount, fuelLocations.length]);
    selectedRef.current = selected;
    // Tanlov foydalanuvchi o‘zi bekor qilmaguncha saqlanadi (xarita bo‘sh joyi yoki Esc).
    focusSelectionRef.current = (kind, id, lat, lng) => {
        const cur = selectedRef.current;
        if (cur && cur.kind === kind && cur.id === id) {
            setSelected(null);
            return;
        }
        setSelected({ kind, id });
        if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
            mapRef.current?.setView([lat, lng], 16, { animate: true });
        }
    };
    focusGroupRef.current = (kind) => {
        setSelected({ kind, id: GROUP_ALL });
        const map = mapRef.current;
        if (map) {
            const raw =
                kind === 'vehicle'
                    ? vehiclesRef.current.filter((v) => v.hasGps && !v.isApproximate && v.lat != null && v.lng != null)
                    : kind === 'staff'
                        ? staffRef.current.filter((s) => s.hasLiveGps && !s.isApproximate && s.lat != null && s.lng != null)
                        : kind === 'student'
                            ? studentsRef.current.filter((s) => s.hasLiveGps && !s.isApproximate && s.lat != null && s.lng != null)
                            : fuelLocationsRef.current;
            const pts: L.LatLngExpression[] = kind === 'fuel'
                ? fuelLocationsRef.current.map((f) => [f.lat, f.lng])
                : raw.map((p) => [(p as { lat: number }).lat, (p as { lng: number }).lng]);
            if (pts.length === 1) {
                map.setView(pts[0], 16, { animate: true });
            }
            else if (pts.length > 1) {
                fitMapToPoints(map, pts, { maxZoom: 16, singleZoom: 15, padding: [56, 56] });
            }
        }
    };
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape')
                setSelected(null);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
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
            const poly = L.polygon(latlngs, {
                color: 'var(--success-text)',
                weight: 3,
                fillColor: '#14b8a6',
                fillOpacity: 0.22,
                opacity: 0.9,
            })
                .bindTooltip(area.name)
                .addTo(group);
            poly.on('click', () => {
                mapRef.current?.fitBounds(poly.getBounds().pad(0.25), { maxZoom: 16, animate: true });
            });
        }
    }, []);
    const drawOffice = useCallback((loc: GpsOfficeLocation | null) => {
        const group = officeLayerRef.current;
        if (!group)
            return;
        group.clearLayers();
        if (!loc || studentsOnly)
            return;
        L.marker([loc.locationLat, loc.locationLng], {
            icon: officeMapIcon(loc.locationName || 'Ofis'),
            zIndexOffset: 5500,
        })
            .bindTooltip(loc.locationName || 'Ofis')
            .on('click', () => {
                mapRef.current?.setView([loc.locationLat, loc.locationLng], 16, { animate: true });
            })
            .addTo(group);
        L.circle([loc.locationLat, loc.locationLng], {
            radius: Math.max(loc.radiusMeters || 10, 20),
            color: 'var(--primary)',
            weight: 1,
            fillColor: '#3b82f6',
            fillOpacity: 0.12,
        }).addTo(group);
    }, [studentsOnly]);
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
            ]), { color: 'var(--text-faint)', weight: 5, opacity: 0.28 }).addTo(group);
            L.polyline(road.map((p) => [p.lat, p.lng] as [
                number,
                number
            ]), {
                color: ROUTE_LINE.active,
                weight: 3,
                opacity: 0.95,
                lineJoin: 'round',
                lineCap: 'round',
            })
                .bindTooltip(r.name)
                .addTo(group);
        }
    }, []);
    const avatarSrc = (path?: string | null) => {
        if (!path)
            return undefined;
        const token = getToken();
        if (!token)
            return undefined;
        return `${getApiUrl()}${path}?token=${encodeURIComponent(token)}`;
    };
    const applyPinScale = (map: L.Map) => {
        const zoom = map.getZoom();
        zoomRef.current = zoom;
        map.getContainer().style.setProperty('--map-pin-scale', String(mapPinScale(zoom)));
    };
    const updateMapMarkers = useCallback((vehicleList: GpsVehicle[], staffList: GpsStaff[], studentList: GpsStudent[]) => {
        const map = mapRef.current;
        const trails = trailsLayerRef.current;
        if (!map || !trails)
            return;
        applyPinScale(map);
        const zoom = map.getZoom();
        const liveVehicles = studentsOnly
            ? []
            : vehicleList.filter((v): v is GpsVehicle & {
                lat: number;
                lng: number;
            } => !!v.hasGps && !v.isApproximate && v.lat != null && v.lng != null);
        // Jonli mashinada o‘tirgan xodim alohida belgi bo‘lib mashina ustiga
        // tushmasin — u mashina izohida ko‘rsatiladi.
        const insideCar = (s: GpsStaff & { lat: number; lng: number }) => liveVehicles.some((v) => ((s.vehicleId != null && s.vehicleId === v.vehicleId) ||
            (s.vehiclePlate != null && s.vehiclePlate === v.plateNumber)) &&
            L.latLng(s.lat, s.lng).distanceTo([v.lat, v.lng]) < 60);
        const liveStaff = studentsOnly
            ? []
            : staffList.filter((s): s is GpsStaff & {
                lat: number;
                lng: number;
            } => !!s.hasLiveGps && !s.isApproximate && s.lat != null && s.lng != null)
                .filter((s) => !insideCar(s));
        const liveStudents = studentList.filter((s): s is GpsStudent & {
            lat: number;
            lng: number;
        } => !!s.hasLiveGps && !s.isApproximate && s.lat != null && s.lng != null);
        type LaidItem = {
            key: string;
            kind: MapSelectionKind;
            lat: number;
            lng: number;
            vehicle?: GpsVehicle;
            staff?: GpsStaff;
            student?: GpsStudent;
        };
        const raw: LaidItem[] = [
            ...liveVehicles.map((v) => ({ key: `v:${v.vehicleId}`, kind: 'vehicle' as const, lat: v.lat, lng: v.lng, vehicle: v })),
            ...liveStaff.map((s) => ({ key: `s:${s.staffId}`, kind: 'staff' as const, lat: s.lat, lng: s.lng, staff: s })),
            ...liveStudents.map((s) => ({ key: `u:${s.studentId}`, kind: 'student' as const, lat: s.lat, lng: s.lng, student: s })),
        ];
        const laid = spiderfyPoints(raw, zoom);
        const clusterGroup = clusterLayerRef.current;
        clusterGroup?.clearLayers();
        const shownVehicles = new Set<string>();
        const shownStaff = new Set<string>();
        const shownStudents = new Set<string>();
        const setIconIfChanged = (marker: L.Marker, icon: L.DivIcon, iconKey: string) => {
            if ((marker as L.Marker & { _iconKey?: string })._iconKey === iconKey)
                return;
            marker.setIcon(icon);
            (marker as L.Marker & { _iconKey?: string })._iconKey = iconKey;
        };
        for (const item of laid) {
            if (item.clustered && item.clusterCount && clusterGroup) {
        const clusterKind = item.kind === 'vehicle' || item.kind === 'staff' || item.kind === 'student'
            ? item.kind
            : 'mixed';
        L.marker([item.lat, item.lng], {
            icon: clusterMapIcon(item.clusterCount, clusterKind),
                    zIndexOffset: 8000,
                })
                    .on('click', () => map.setView([item.lat, item.lng], Math.min(zoom + 2, 17), { animate: true }))
                    .addTo(clusterGroup);
                continue;
            }
            if (item.kind === 'vehicle' && item.vehicle) {
                const v = item.vehicle;
                shownVehicles.add(v.vehicleId);
                const look = markerLook('vehicle', v.vehicleId);
                const kmh = speedToKmh(v.speed);
                const state = vehicleState(!v.hasGps, kmh);
                const speedText = state === 'moving' && kmh != null ? `${kmh} km/soat` : '';
                // Yo‘nalish/tezlik iconKey’ga kirmaydi: ular DOM orqali silliq yangilanadi.
                const iconKey = `${v.plateNumber}|${v.hasGps}|${look.selected}|${look.dimmed}`;
                let motion = carMotionRef.current.get(v.vehicleId);
                if (!motion) {
                    motion = { angle: null, raf: null, target: null, lastAt: 0, interval: 0, endsAt: 0 };
                    carMotionRef.current.set(v.vehicleId, motion);
                }
                const existing = vehicleMarkersRef.current.get(v.vehicleId);
                const target = L.latLng(item.lat, item.lng);
                // Server yo‘nalish bermasa — oxirgi siljishdan hisoblaymiz (≥ 8 m).
                let heading = v.heading ?? null;
                if (heading == null && existing) {
                    const prev = motion.target ?? existing.getLatLng();
                    if (prev.distanceTo(target) >= 8)
                        heading = bearingDeg(prev, target);
                }
                const z = look.selected ? 7000 : 1000;
                if (existing) {
                    const prevKey = (existing as L.Marker & { _iconKey?: string })._iconKey;
                    if (prevKey !== iconKey) {
                        existing.setIcon(vehicleMapIcon(motion.angle ?? heading, formatPlate(v.plateNumber), !v.hasGps, kmh, look));
                        (existing as L.Marker & { _iconKey?: string })._iconKey = iconKey;
                    }
                    applyCarHeading(existing, motion, heading);
                    syncCarDom(existing, state, speedText);
                    glideMarker(existing, motion, target);
                    existing.setZIndexOffset(z);
                }
                else {
                    motion.angle = heading;
                    motion.target = target;
                    motion.lastAt = performance.now();
                    const m = L.marker(target, { icon: vehicleMapIcon(heading, formatPlate(v.plateNumber), !v.hasGps, kmh, look), zIndexOffset: z, alt: formatPlate(v.plateNumber) })
                        .bindTooltip(() => {
                            const cur = vehiclesRef.current.find((x) => x.vehicleId === v.vehicleId) ?? v;
                            const who = cur.instructor ? ` · ${cur.instructor.firstName} ${cur.instructor.lastName}` : '';
                            const sp = speedToKmh(cur.speed);
                            return `${formatPlate(cur.plateNumber)}${who}${sp != null && sp >= 3 ? ` · ${sp} km/soat` : ''}`;
                        }, { direction: 'top', offset: [0, -24] })
                        .addTo(map);
                    (m as L.Marker & { _iconKey?: string })._iconKey = iconKey;
                    m.on('click', () => {
                        const at = m.getLatLng();
                        focusSelectionRef.current('vehicle', v.vehicleId, at.lat, at.lng);
                    });
                    vehicleMarkersRef.current.set(v.vehicleId, m);
                }
                continue;
            }
            if (item.kind === 'staff' && item.staff) {
                const s = item.staff;
                shownStaff.add(s.staffId);
                const look = markerLook('staff', s.staffId);
                const photo = avatarSrc(s.photoUrl);
                const iconKey = `${s.firstName}|${s.roleLabel}|${s.isApproximate}|${look.selected}|${look.dimmed}|${photo ?? ''}`;
                const icon = staffMapIcon(s.firstName, s.roleLabel, s.isApproximate, look, photo);
                const existing = staffMarkersRef.current.get(s.staffId);
                const z = look.selected ? 7100 : 2000;
                if (existing) {
                    existing.setLatLng([item.lat, item.lng]);
                    setIconIfChanged(existing, icon, iconKey);
                    existing.setZIndexOffset(z);
                }
                else {
                    const m = L.marker([item.lat, item.lng], { icon, zIndexOffset: z })
                        .bindTooltip(`${s.firstName} ${s.lastName} · ${s.roleLabel}${s.vehiclePlate ? ` · ${s.vehiclePlate}` : ''}`)
                        .addTo(map);
                    (m as L.Marker & { _iconKey?: string })._iconKey = iconKey;
                    m.on('click', () => focusSelectionRef.current('staff', s.staffId, s.lat, s.lng));
                    staffMarkersRef.current.set(s.staffId, m);
                }
                continue;
            }
            if (item.kind === 'student' && item.student) {
                const s = item.student;
                shownStudents.add(s.studentId);
                const subtitle = s.inLesson ? 'Darsda' : s.group?.name ? s.group.name : 'O‘quvchi';
                const look = markerLook('student', s.studentId);
                const photo = avatarSrc(s.photoUrl);
                const iconKey = `${s.firstName}|${subtitle}|${s.isApproximate}|${s.inLesson}|${look.selected}|${look.dimmed}|${photo ?? ''}`;
                const icon = studentMapIcon(s.firstName, subtitle, s.isApproximate, s.inLesson, look, photo);
                const existing = studentMarkersRef.current.get(s.studentId);
                const z = look.selected ? 7200 : 2500;
                if (existing) {
                    existing.setLatLng([item.lat, item.lng]);
                    setIconIfChanged(existing, icon, iconKey);
                    existing.setZIndexOffset(z);
                }
                else {
                    const m = L.marker([item.lat, item.lng], { icon, zIndexOffset: z })
                        .bindTooltip(`${s.firstName} ${s.lastName} · ${subtitle}`)
                        .addTo(map);
                    (m as L.Marker & { _iconKey?: string })._iconKey = iconKey;
                    m.on('click', () => focusSelectionRef.current('student', s.studentId, s.lat, s.lng));
                    studentMarkersRef.current.set(s.studentId, m);
                }
            }
        }
        for (const [id, marker] of vehicleMarkersRef.current) {
            if (!shownVehicles.has(id)) {
                marker.remove();
                vehicleMarkersRef.current.delete(id);
                const motion = carMotionRef.current.get(id);
                if (motion?.raf != null)
                    cancelAnimationFrame(motion.raf);
                carMotionRef.current.delete(id);
            }
        }
        for (const [id, marker] of staffMarkersRef.current) {
            if (!shownStaff.has(id)) {
                marker.remove();
                staffMarkersRef.current.delete(id);
            }
        }
        for (const [id, marker] of studentMarkersRef.current) {
            if (!shownStudents.has(id)) {
                marker.remove();
                studentMarkersRef.current.delete(id);
            }
        }
        const shownTrail = new Set<string>();
        for (const v of liveVehicles) {
            if (!v.trail || v.trail.length < 2)
                continue;
            shownTrail.add(v.vehicleId);
            const latlngs = v.trail.map((p) => [p.lat, p.lng] as [number, number]);
            const existing = vehicleTrailsRef.current.get(v.vehicleId);
            if (existing) {
                existing.setLatLngs(latlngs);
            }
            else {
                const line = L.polyline(latlngs, {
                    color: 'var(--success-text)',
                    weight: 4,
                    opacity: 0.85,
                    lineJoin: 'round',
                    lineCap: 'round',
                }).addTo(trails);
                vehicleTrailsRef.current.set(v.vehicleId, line);
            }
        }
        for (const [id, line] of vehicleTrailsRef.current) {
            if (!shownTrail.has(id)) {
                line.remove();
                vehicleTrailsRef.current.delete(id);
            }
        }
        const gpsVehiclePts = liveVehicles.map((v) => [v.lat, v.lng] as L.LatLngExpression);
        const liveStaffPts = liveStaff.map((s) => [s.lat, s.lng] as L.LatLngExpression);
        const liveStudentPts = liveStudents.map((s) => [s.lat, s.lng] as L.LatLngExpression);
        const closePts = [...gpsVehiclePts, ...liveStaffPts, ...liveStudentPts];
        const fallbackPts: L.LatLngExpression[] = [
            ...vehicleList
                .filter((v) => v.hasGps && !v.isApproximate && v.lat != null && v.lng != null)
                .map((v) => [v.lat!, v.lng!] as L.LatLngExpression),
            ...staffList
                .filter((s) => s.hasLiveGps && !s.isApproximate && s.lat != null && s.lng != null)
                .map((s) => [s.lat!, s.lng!] as L.LatLngExpression),
            ...studentList
                .filter((s) => s.hasLiveGps && !s.isApproximate && s.lat != null && s.lng != null)
                .map((s) => [s.lat!, s.lng!] as L.LatLngExpression),
        ];
        const fitPts = closePts.length > 0 ? closePts : fallbackPts;
        if (!initialFitDoneRef.current) {
            const anchorPts: L.LatLngExpression[] = [...fitPts];
            const officeLoc = officeRef.current;
            if (officeLoc && !studentsOnly) {
                anchorPts.push([officeLoc.locationLat, officeLoc.locationLng]);
            }
            if (!studentsOnly) {
                for (const area of practiceAreasRef.current) {
                    for (const p of area.polygon ?? []) {
                        anchorPts.push([p.lat, p.lng]);
                    }
                }
            }
            if (anchorPts.length > 0) {
                fitMapToPoints(map, anchorPts, { maxZoom: 16, singleZoom: 15, padding: [64, 64] });
            }
            else {
                map.setView([HAZORASP_CENTER.lat, HAZORASP_CENTER.lng], 14, { animate: false });
            }
            initialFitDoneRef.current = true;
        }
    }, [studentsOnly]);
    useEffect(() => {
        if (!mapRef.current)
            return;
        updateMapMarkers(vehiclesRef.current, staffRef.current, studentsRef.current);
        drawFuelLocations(fuelLocationsRef.current);
        drawPracticeAreas(practiceAreasRef.current);
        drawOffice(officeRef.current);
    }, [selected, updateMapMarkers, drawFuelLocations, drawPracticeAreas, drawOffice]);
    useEffect(() => {
        if (!containerRef.current || mapRef.current)
            return;
        const map = L.map(containerRef.current, { zoomControl: false, attributionControl: true });
        map.attributionControl.setPrefix(false);
        map.on('click', () => setSelected(null));
        basemapRef.current = syncMapBasemap(map, basemapRef.current, 'standard', 'light');
        map.setView([HAZORASP_CENTER.lat, HAZORASP_CENTER.lng], 14, { animate: false });
        trailsLayerRef.current = L.layerGroup().addTo(map);
        routesLayerRef.current = L.layerGroup().addTo(map);
        fuelLayerRef.current = L.layerGroup().addTo(map);
        practiceLayerRef.current = L.layerGroup().addTo(map);
        officeLayerRef.current = L.layerGroup().addTo(map);
        clusterLayerRef.current = L.layerGroup().addTo(map);
        mapRef.current = map;
        applyPinScale(map);
        const onZoom = () => {
            applyPinScale(map);
            window.clearTimeout((map as L.Map & { _zoomTimer?: number })._zoomTimer);
            (map as L.Map & { _zoomTimer?: number })._zoomTimer = window.setTimeout(() => {
                updateMapMarkers(vehiclesRef.current, staffRef.current, studentsRef.current);
            }, 80);
        };
        map.on('zoomend', onZoom);
        let disposed = false;
        const fixSize = () => {
            if (!disposed)
                map.invalidateSize({ animate: false });
        };
        let raf2 = 0;
        const raf1 = requestAnimationFrame(() => {
            fixSize();
            raf2 = requestAnimationFrame(fixSize);
        });
        const t1 = window.setTimeout(fixSize, 50);
        const t2 = window.setTimeout(fixSize, 250);
        return () => {
            disposed = true;
            cancelAnimationFrame(raf1);
            cancelAnimationFrame(raf2);
            window.clearTimeout(t1);
            window.clearTimeout(t2);
            map.off('zoomend', onZoom);
            map.remove();
            mapRef.current = null;
            vehicleMarkersRef.current.clear();
            staffMarkersRef.current.clear();
            studentMarkersRef.current.clear();
            vehicleTrailsRef.current.clear();
            for (const motion of carMotionRef.current.values()) {
                if (motion.raf != null)
                    cancelAnimationFrame(motion.raf);
            }
            carMotionRef.current.clear();
        };
    }, []);
    useEffect(() => {
        const el = containerRef.current;
        if (!el)
            return;
        const ro = new ResizeObserver(() => {
            mapRef.current?.invalidateSize({ animate: false });
        });
        ro.observe(el);
        const parent = el.parentElement;
        if (parent)
            ro.observe(parent);
        return () => ro.disconnect();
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
        const loadFull = (initial = false) => {
            if (initial)
                setLoadState('loading');
            const q = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
            Promise.all([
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
                }>(`/organizations/${orgId}/telematics/live${q}`),
                studentsOnly
                    ? Promise.resolve(null as GpsOfficeLocation | null)
                    : api<GpsOfficeLocation | null>(`/organizations/${orgId}/staff-work-schedules/office-location`)
                        .catch(() => null),
            ])
                .then(([data, officeLoc]) => {
                const nextVehicles = studentsOnly ? [] : filterVehicles(data.vehicles);
                const nextStaff = studentsOnly ? [] : filterStaff(data.staff ?? [], nextVehicles);
                const nextStudents = filterStudents(data.students ?? []);
                setVehicles(nextVehicles);
                setStaff(nextStaff);
                setStudents(nextStudents);
                setFuelLocations(showFuel && !studentsOnly ? (data.fuelLocations ?? []) : []);
                setPracticeAreas(!studentsOnly ? (data.practiceAreas ?? []) : []);
                setOffice(officeLoc);
                setLastUpdate(data.updatedAt);
                setLoadState('ready');
                updateMapMarkers(nextVehicles, nextStaff, nextStudents);
                if (showFuel && !studentsOnly)
                    drawFuelLocations(data.fuelLocations ?? []);
                else
                    fuelLayerRef.current?.clearLayers();
                if (!studentsOnly)
                    drawPracticeAreas(data.practiceAreas ?? []);
                else
                    practiceLayerRef.current?.clearLayers();
                drawOffice(officeLoc);
                if (showRoutes && !studentsOnly)
                    void drawRoutes(data.routes ?? []);
                else
                    routesLayerRef.current?.clearLayers();
                if (mapRef.current && nextVehicles.length === 0 && nextStaff.length === 0 && nextStudents.length === 0) {
                    const anchors: L.LatLngExpression[] = [];
                    if (officeLoc)
                        anchors.push([officeLoc.locationLat, officeLoc.locationLng]);
                    for (const area of data.practiceAreas ?? []) {
                        for (const p of area.polygon ?? [])
                            anchors.push([p.lat, p.lng]);
                    }
                    if (anchors.length > 0)
                        fitMapToPoints(mapRef.current, anchors, { maxZoom: 15, singleZoom: 14, padding: [64, 64] });
                    else
                        mapRef.current.setView([HAZORASP_CENTER.lat, HAZORASP_CENTER.lng], 14, { animate: false });
                }
            })
                .catch((err) => {
                console.error(err);
                // Fon sinxronlashdagi xato mavjud ma’lumotni yashirmasin.
                setLoadState((prev) => (prev === 'ready' ? prev : 'error'));
            });
        };
        loadFull(true);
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
                            // Ref’ni darhol yangilaymiz: shu tikda kelgan xodim hodisasi
                            // eski (render bo‘lmagan) pozitsiyani qayta chizmasin.
                            vehiclesRef.current = next;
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
                            staffRef.current = next;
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
        drawOffice,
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
        reloadKey,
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
        const pts: L.LatLngExpression[] = gpsPts.length > 0
            ? gpsPts
            : [
                ...vehicles.map((v) => [v.lat, v.lng] as L.LatLngExpression),
                ...staff.filter((s) => !s.isApproximate).map((s) => [s.lat, s.lng] as L.LatLngExpression),
                ...students.map((s) => [s.lat, s.lng] as L.LatLngExpression),
                ...fuelLocations.map((f) => [f.lat, f.lng] as L.LatLngExpression),
            ];
        if (office)
            pts.push([office.locationLat, office.locationLng]);
        for (const area of practiceAreas) {
            for (const p of area.polygon ?? [])
                pts.push([p.lat, p.lng]);
        }
        if (pts.length)
            fitMapToPoints(map, pts, { maxZoom: 16, singleZoom: 15, padding: [64, 64] });
        else
            map.setView([HAZORASP_CENTER.lat, HAZORASP_CENTER.lng], 14, { animate: false });
    };
    const shellFill = fill || compact;
    const q = query.trim().toLowerCase();
    const has = (...parts: Array<string | null | undefined>) => !q || parts.filter(Boolean).join(' ').toLowerCase().includes(q);
    const shownVehicleList = vehicles.filter((v) => has(v.plateNumber, formatPlate(v.plateNumber), v.brand, v.model, v.instructor?.firstName, v.instructor?.lastName));
    const shownStaffList = staff.filter((s) => has(s.firstName, s.lastName, s.roleLabel, s.phone, s.vehiclePlate));
    const shownStudentList = students.filter((s) => has(s.firstName, s.lastName, s.phone, s.group?.name));
    const shownFuelList = fuelLocations.filter((f) => has(f.name, f.address));
    const nothingFound = !!q && shownVehicleList.length + shownStaffList.length + shownStudentList.length + shownFuelList.length === 0;
    return (<div className={shellFill ? 'fleet-map-fill' : undefined}>
      {!compact && !onSummary && (<div className="fleet-map-status">
          <span className="fleet-map-status__dot" style={{ background: live && anySignal ? 'var(--success)' : live ? 'var(--warning)' : 'var(--text-faint)', boxShadow: live && anySignal ? '0 0 8px var(--success)' : 'none' }}/>
          <span className="fleet-map-status__title">
            GPS kuzatuv {!live ? '· pauza' : anySignal ? '· jonli' : '· signal yo‘q'}
          </span>
          {lastUpdate && (<span className="fleet-map-status__meta">
              · {formatTime(lastUpdate)}
              {!studentsOnly ? ` · ${onlineCount}/${vehicles.length} avtobus` : ''}
              {showStaff && !studentsOnly ? ` · ${staffLiveCount}/${staff.length} xodim` : ''}
              {showStudents ? ` · ${studentsLiveCount}/${students.length} o‘quvchi` : ''}
              {showFuel && !studentsOnly ? ` · ${fuelLocations.length} yoqilg'i` : ''}
            </span>)}
        </div>)}

      <div className={['fleet-map-grid', fill && 'fleet-map-grid--fill', compact && 'fleet-map-grid--compact', className].filter(Boolean).join(' ')}>
        <div className="fleet-map-main">
          {compact && (<div className="fleet-map-status fleet-map-status--compact">
              <span className="fleet-map-status__dot" style={{ background: live && anySignal ? 'var(--success)' : live ? 'var(--warning)' : 'var(--text-faint)', boxShadow: live && anySignal ? '0 0 8px var(--success)' : 'none' }}/>
              <span className="fleet-map-status__title fleet-map-status__title--light">
                GPS kuzatuv {!live ? '· pauza' : anySignal ? '· jonli' : '· signal yo‘q'}
              </span>
              {lastUpdate && (<span className="fleet-map-status__meta fleet-map-status__meta--light">
                  · {formatTime(lastUpdate)}
                </span>)}
            </div>)}

          <div className="fleet-map-shell">
            <div ref={containerRef} className="fleet-map-shell__canvas" style={shellFill ? undefined : { height: mapHeight }}/>
            {loadState !== 'ready' && (<div className="fleet-map-state" role={loadState === 'error' ? 'alert' : 'status'}>
                {loadState === 'loading' ? (<span>Xarita ma’lumotlari yuklanmoqda…</span>) : (<>
                    <span>Xarita ma’lumotlarini yuklab bo‘lmadi. Internetni tekshirib, qayta urinib ko‘ring.</span>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setReloadKey((k) => k + 1)}>Qayta urinish</button>
                  </>)}
              </div>)}
            <MapLayerToolbar layer={mapLayer} onLayerChange={setMapLayer} onZoomIn={() => handleZoom(1)} onZoomOut={() => handleZoom(-1)} onLocate={handleLocate} live={live} onToggleLive={() => setLive((v) => !v)}/>
            {!compact && (<div className="fleet-map-legend fleet-map-legend--overlay fleet-map-legend--pill" aria-label="Xarita belgilari">
              {!studentsOnly && office && (
                <span className="fleet-map-legend__chip"><i className="fleet-map-legend__dot" style={{ background: 'var(--primary-hover)' }} /> Ofis</span>
              )}
              {!studentsOnly && <span className="fleet-map-legend__chip"><i className="fleet-map-legend__dot" style={{ background: 'var(--success-text)' }} /> Avtobus</span>}
              {!studentsOnly && showStaff && <span className="fleet-map-legend__chip"><i className="fleet-map-legend__dot" style={{ background: '#7C3AED' }} /> Xodim</span>}
              {showStudents && <span className="fleet-map-legend__chip"><i className="fleet-map-legend__dot" style={{ background: '#0891B2' }} /> O‘quvchi</span>}
              {!studentsOnly && showFuel && <span className="fleet-map-legend__chip"><i className="fleet-map-legend__dot" style={{ background: 'var(--warning)' }} /> Yoqilg&apos;i</span>}
              {!studentsOnly && showRoutes && (
                <span className="fleet-map-legend__chip">
                  <i className="fleet-map-legend__line" style={{ background: ROUTE_LINE.active }} /> Yo‘nalish
                </span>
              )}
            </div>)}
          </div>
        </div>

        {!compact && (<div className={`fleet-map-side${onSummary ? ' fleet-map-side--glass' : ' card card-pad'}`} style={fill ? undefined : { maxHeight: mapHeight, minHeight: 520 }}>
          <div className="fleet-map-search">
            <input type="search" className="input fleet-map-search__input" placeholder="Avtobus, xodim yoki o‘quvchi" aria-label="Xaritadan qidirish" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}/>
          </div>
          {nothingFound && (<div className="fleet-map-empty">Hech narsa topilmadi</div>)}
          {!studentsOnly && office && !q && (<>
            <div className="fleet-map-section-title fleet-map-section-title--static">Ofis</div>
            <button
              type="button"
              className="fleet-map-list-item"
              onClick={() => mapRef.current?.setView([office.locationLat, office.locationLng], 16, { animate: true })}
            >
              <div style={{ fontWeight: 600, fontSize: 13 }}>{office.locationName || 'Ofis'}</div>
              <div className="fleet-map-list-item__meta">
                Davomat radiusi · {Math.max(office.radiusMeters || 10, 20)} m
              </div>
            </button>
          </>)}

          {!studentsOnly && (!q || shownVehicleList.length > 0) && (<>
          <button
            type="button"
            className={`fleet-map-section-title${selected?.kind === 'vehicle' && selected.id === GROUP_ALL ? ' is-active' : ''}`}
            onClick={() => focusGroupRef.current('vehicle')}
          >
            Avtobuslar ({vehicles.length})
            <span className="fleet-map-section-title__meta">· {onlineCount} GPS</span>
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
            {vehicles.length === 0 && (<div className="fleet-map-empty">Avtobuslar yo‘q</div>)}
            {shownVehicleList.map((v, i) => {
                const kmh = speedToKmh(v.speed);
                const active = selected?.kind === 'vehicle' && (selected.id === GROUP_ALL || selected.id === v.vehicleId);
                return (<button key={v.vehicleId} type="button" aria-pressed={active} className={`fleet-map-list-item${active ? ' is-selected' : ''}`} onClick={() => focusSelectionRef.current('vehicle', v.vehicleId, v.lat, v.lng)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13 }}><span className="list-no">{i + 1}</span>{formatPlate(v.plateNumber)}</strong>
                  <span className={`fleet-map-badge fleet-map-badge--${!v.hasGps ? 'off' : v.trackingSource === 'phone' ? 'phone' : 'gps'}`}>
                    {!v.hasGps ? 'OFF' : v.trackingSource === 'phone' ? 'TEL' : 'GPS'}
                  </span>
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: kmh != null && kmh >= 1 ? 'var(--warning-text)' : 'var(--text-muted)', marginTop: 2 }}>
                  {v.hasGps ? (kmh != null ? `${kmh} km/soat` : '0 km/soat') : 'GPS yo‘q'}
                </div>
                {v.instructor && (<div className="fleet-map-list-item__meta">
                    {v.instructor.firstName} {v.instructor.lastName}
                  </div>)}
              </button>);
            })}
          </div>
            </>)}

          {showFuel && !studentsOnly && shownFuelList.length > 0 && (<>
              <button
                type="button"
                className={`fleet-map-section-title${selected?.kind === 'fuel' && selected.id === GROUP_ALL ? ' is-active' : ''}`}
                onClick={() => focusGroupRef.current('fuel')}
              >
                Yoqilg&apos;i ({fuelLocations.length})
              </button>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                {shownFuelList.map((f, i) => {
                    const active = selected?.kind === 'fuel' && (selected.id === GROUP_ALL || selected.id === f.id);
                    return (<button key={f.id} type="button" aria-pressed={active} className={`fleet-map-list-item fleet-map-list-item--fuel${active ? ' is-selected' : ''}`} onClick={() => focusSelectionRef.current('fuel', f.id, f.lat, f.lng)}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}><span className="list-no">{i + 1}</span>{f.name}</div>
                    {f.address && <div className="fleet-map-list-item__meta">{f.address}</div>}
                  </button>);
                })}
              </div>
            </>)}

          {showStaff && !studentsOnly && (!q || shownStaffList.length > 0) && (<>
          <button
            type="button"
            className={`fleet-map-section-title${selected?.kind === 'staff' && selected.id === GROUP_ALL ? ' is-active' : ''}`}
            onClick={() => focusGroupRef.current('staff')}
          >
            Xodimlar ({staff.length})
            <span className="fleet-map-section-title__meta fleet-map-section-title__meta--live">
              · {staff.filter((s) => s.source === 'mobile' && s.hasLiveGps).length} jonli
            </span>
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
            {shownStaffList.map((s, i) => {
                    const liveLabel = s.source === 'mobile' && s.hasLiveGps
                        ? 'Mobil GPS · jonli'
                        : s.source === 'vehicle' && s.hasLiveGps
                            ? `Avtobus GPS${s.vehiclePlate ? ` · ${s.vehiclePlate}` : ''}`
                            : 'GPS yo‘q';
                    const liveColor = s.hasLiveGps && !s.isApproximate
                        ? (s.source === 'mobile' ? 'var(--success-text)' : 'var(--primary-strong)')
                        : 'var(--text-muted)';
                    const active = selected?.kind === 'staff' && (selected.id === GROUP_ALL || selected.id === s.staffId);
                    return (<button key={s.staffId} type="button" aria-pressed={active} className={`fleet-map-list-item fleet-map-list-item--muted${active ? ' is-selected' : ''}`} onClick={() => focusSelectionRef.current('staff', s.staffId, s.lat, s.lng)}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>
                    <span className="list-no">{i + 1}</span>{formatPersonDisplay(s)}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                    <span style={{ fontSize: 12, color: 'color-mix(in srgb, #6D28D9 var(--ink-k), #fff)' }}>{s.roleLabel}</span>
                    <span style={{ fontSize: 12, color: liveColor }}>· {liveLabel}</span>
                  </div>
                </button>);
                })}
          </div>
            </>)}

          {showStudents && (!q || shownStudentList.length > 0) && (<>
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
            {students.length === 0 && (<div className="fleet-map-empty">O‘quvchilar topilmadi</div>)}
            {shownStudentList.map((s, i) => {
                    const liveLabel = s.hasLiveGps && !s.isApproximate
                        ? (s.inLesson ? 'Darsda · GPS jonli' : 'Mobil GPS · jonli')
                        : 'GPS yo‘q';
                    const liveColor = s.hasLiveGps && !s.isApproximate
                        ? 'var(--success-text)'
                        : 'var(--text-muted)';
                    const active = selected?.kind === 'student' && (selected.id === GROUP_ALL || selected.id === s.studentId);
                    return (<button key={s.studentId} type="button" aria-pressed={active} className={`fleet-map-list-item${s.inLesson ? ' fleet-map-list-item--lesson' : ' fleet-map-list-item--muted'}${active ? ' is-selected' : ''}`} onClick={() => focusSelectionRef.current('student', s.studentId, s.lat, s.lng)}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>
                    <span className="list-no">{i + 1}</span>{formatPersonDisplay(s)}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                    <span style={{ fontSize: 12, color: 'color-mix(in srgb, #0E7490 var(--ink-k), #fff)' }}>
                      {formatGroupName(s.group?.name) || 'Sinfsiz'}
                      {s.inLesson ? ' · darsda' : ''}
                    </span>
                    <span style={{ fontSize: 12, color: liveColor }}>· {liveLabel}</span>
                  </div>
                </button>);
                })}
          </div>
            </>)}
        </div>)}
      </div>
    </div>);
}
