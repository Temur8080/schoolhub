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
    if (points.length < 2) return 0;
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
    if (distanceM <= 0) return '0 km';
    const km = distanceM / 1000;
    if (km < 0.1) return `${distanceM} m`;
    return `${km.toFixed(2)} km`;
}

export async function resolveRoadGeometry(waypoints: MapPoint[], cacheKey?: string): Promise<MapPoint[]> {
    const result = await resolveRoadGeometryWithDistance(waypoints, cacheKey);
    return result.geometry;
}

export async function resolveRoadGeometryWithDistance(
    waypoints: MapPoint[],
    cacheKey?: string,
): Promise<RoadGeometryResult> {
    if (waypoints.length < 2) {
        return { geometry: waypoints, distanceM: 0 };
    }
    if (cacheKey && geometryCache.has(cacheKey)) return geometryCache.get(cacheKey)!;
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
                if (cacheKey) geometryCache.set(cacheKey, result);
                return result;
            }
        }
    } catch {
    }
    return { geometry: waypoints, distanceM: pathLengthMeters(waypoints) };
}

export function drawRoadRoute(
    group: L.LayerGroup,
    points: MapPoint[],
    options?: {
        color?: string;
        weight?: number;
        dashArray?: string;
        opacity?: number;
    },
) {
    if (points.length < 2) return;
    L.polyline(
        points.map((p) => [p.lat, p.lng] as [number, number]),
        {
            color: options?.color ?? ROUTE_LINE.active,
            weight: options?.weight ?? 3,
            opacity: options?.opacity ?? 0.95,
            lineJoin: 'round',
            lineCap: 'round',
            dashArray: options?.dashArray,
        },
    ).addTo(group);
}
