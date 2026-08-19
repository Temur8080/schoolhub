import L from 'leaflet';
import { api, getUser } from './api';
export interface MapPoint {
    lat: number;
    lng: number;
}
export interface RoadGeometryResult {
    geometry: MapPoint[];
    distanceM: number;
}
export const ROUTE_LINE = {
    active: '#2563EB',
    dark: '#1F2937',
    remaining: '#CBD5E1',
    done: '#16A34A',
    warn: '#F59E0B',
} as const;
const geometryCache = new Map<string, RoadGeometryResult>();
export function pathLengthMeters(points: MapPoint[]): number {
    if (points.length < 2)
        return 0;
    let total = 0;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const dx = (b.lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180);
        const dy = (b.lat - a.lat) * 110540;
        total += Math.sqrt(dx * dx + dy * dy);
    }
    return Math.round(total);
}
export function formatDistanceKm(distanceM: number): string {
    if (distanceM <= 0)
        return '0 km';
    const km = distanceM / 1000;
    if (km < 0.1)
        return `${distanceM} m`;
    return `${km.toFixed(2)} km`;
}
function midpointOfPath(points: MapPoint[]): MapPoint {
    if (points.length === 1)
        return points[0];
    const total = pathLengthMeters(points);
    if (total <= 0)
        return points[Math.floor(points.length / 2)];
    const target = total / 2;
    let walked = 0;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const dx = (b.lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180);
        const dy = (b.lat - a.lat) * 110540;
        const step = Math.sqrt(dx * dx + dy * dy);
        if (walked + step >= target) {
            const t = step > 0 ? (target - walked) / step : 0;
            return {
                lat: a.lat + (b.lat - a.lat) * t,
                lng: a.lng + (b.lng - a.lng) * t,
            };
        }
        walked += step;
    }
    return points[points.length - 1];
}
export function drawRouteDistanceLabel(group: L.LayerGroup, points: MapPoint[], distanceM?: number) {
    if (points.length < 2)
        return;
    const meters = distanceM ?? pathLengthMeters(points);
    const label = formatDistanceKm(meters);
    const mid = midpointOfPath(points);
    const icon = L.divIcon({
        className: 'route-km-label',
        html: `<div class="route-km-badge">${label}</div>`,
        iconSize: [140, 36],
        iconAnchor: [70, 18],
    });
    L.marker([mid.lat, mid.lng], { icon, interactive: false, zIndexOffset: 1500 })
        .bindTooltip(`A → B: ${label}`, { permanent: false, direction: 'top', offset: [0, -14] })
        .addTo(group);
}
export async function resolveRoadGeometry(waypoints: MapPoint[], cacheKey?: string): Promise<MapPoint[]> {
    const result = await resolveRoadGeometryWithDistance(waypoints, cacheKey);
    return result.geometry;
}
export async function resolveRoadGeometryWithDistance(waypoints: MapPoint[], cacheKey?: string): Promise<RoadGeometryResult> {
    if (waypoints.length < 2) {
        return { geometry: waypoints, distanceM: 0 };
    }
    if (cacheKey && geometryCache.has(cacheKey))
        return geometryCache.get(cacheKey)!;
    // Zich geometriya (saqlangan trek) — qayta OSRM qilmasdan ko‘rsatamiz
    if (waypoints.length > 12) {
        return { geometry: waypoints, distanceM: pathLengthMeters(waypoints) };
    }
    const orgId = getUser()?.organizationId;
    try {
        if (orgId) {
            const data = await api<{
                geometry: MapPoint[];
                distanceM?: number;
            }>(`/organizations/${orgId}/telematics/route-geometry`, {
                method: 'POST',
                body: JSON.stringify({ waypoints }),
            });
            if (data.geometry?.length >= 2) {
                const result: RoadGeometryResult = {
                    geometry: data.geometry,
                    distanceM: data.distanceM ?? pathLengthMeters(data.geometry),
                };
                if (cacheKey)
                    geometryCache.set(cacheKey, result);
                return result;
            }
        }
    }
    catch {
    }
    return { geometry: waypoints, distanceM: pathLengthMeters(waypoints) };
}
function abMarkerIcon(label: 'A' | 'B', variant: 'start' | 'end') {
    const color = ROUTE_LINE.active;
    if (variant === 'start') {
        return L.divIcon({
            className: '',
            html: `<div style="width:28px;height:28px;border-radius:50%;background:${color};color:#fff;font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.3)">${label}</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
        });
    }
    return L.divIcon({
        className: '',
        html: `<div style="width:28px;height:28px;border-radius:50%;background:#fff;color:${color};font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center;border:4px solid ${color};box-shadow:0 2px 8px rgba(0,0,0,.3)">${label}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
    });
}
export function drawRoadRoute(group: L.LayerGroup, points: MapPoint[], options?: {
    color?: string;
    weight?: number;
    dashArray?: string;
    opacity?: number;
}) {
    if (points.length < 2)
        return;
    L.polyline(points.map((p) => [p.lat, p.lng] as [
        number,
        number
    ]), {
        color: options?.color ?? ROUTE_LINE.active,
        weight: options?.weight ?? 3,
        opacity: options?.opacity ?? 0.95,
        lineJoin: 'round',
        lineCap: 'round',
        dashArray: options?.dashArray,
    }).addTo(group);
}
export function drawAbMarkers(group: L.LayerGroup, points: MapPoint[]) {
    if (points.length < 2)
        return;
    const start = points[0];
    const end = points[points.length - 1];
    L.marker([start.lat, start.lng], { icon: abMarkerIcon('A', 'start'), zIndexOffset: 2000 })
        .bindTooltip('A — Boshlanish', { permanent: true, direction: 'top', offset: [0, -10] })
        .addTo(group);
    L.marker([end.lat, end.lng], { icon: abMarkerIcon('B', 'end'), zIndexOffset: 2000 })
        .bindTooltip('B — Tugash', { permanent: true, direction: 'top', offset: [0, -10] })
        .addTo(group);
}
export function boundsFromPoints(points: MapPoint[]): L.LatLngBounds | null {
    if (points.length === 0)
        return null;
    return L.latLngBounds(points.map((p) => [p.lat, p.lng] as [
        number,
        number
    ]));
}
