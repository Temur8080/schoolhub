import { ServiceUnavailableException } from '@nestjs/common';
import { distanceMeters } from './geo.util';

export interface MapPoint {
    lat: number;
    lng: number;
}

export interface NearestRoad {
    point: MapPoint;
    distanceM: number;
}

const OSRM_BASE = process.env.OSRM_URL?.replace(/\/$/, '') ?? 'https://router.project-osrm.org';
const OSRM_TIMEOUT_MS = 4500;
const ON_ROAD_MAX_M = 100;
const MATCH_RADIUS_M = 150;

function simplifyRoute(points: MapPoint[], maxPoints = 180): MapPoint[] {
    if (points.length <= maxPoints)
        return points;
    const step = Math.ceil(points.length / maxPoints);
    const result: MapPoint[] = [];
    for (let i = 0; i < points.length; i += step)
        result.push(points[i]);
    const last = points[points.length - 1];
    const tail = result[result.length - 1];
    if (!tail || tail.lat !== last.lat || tail.lng !== last.lng) {
        result.push(last);
    }
    return result;
}

function dedupeRoad(points: MapPoint[]): MapPoint[] {
    const out: MapPoint[] = [];
    for (const p of points) {
        const last = out[out.length - 1];
        if (last && Math.abs(last.lat - p.lat) < 1e-6 && Math.abs(last.lng - p.lng) < 1e-6)
            continue;
        out.push(p);
    }
    return out;
}

async function osrmFetch(url: string): Promise<Response | null> {
    try {
        return await fetch(url, { signal: AbortSignal.timeout(OSRM_TIMEOUT_MS) });
    }
    catch {
        return null;
    }
}

export async function fetchDrivingRoute(anchors: MapPoint[]): Promise<MapPoint[]> {
    const routes = await fetchDrivingRouteAlternatives(anchors, 1);
    const geometry = routes[0]?.geometry;
    if (!geometry || geometry.length < 2)
        throw new Error('Bu nuqtalar orasida yo‘l topilmadi');
    return geometry;
}

export async function fetchDrivingRouteAlternatives(
    anchors: MapPoint[],
    maxAlternatives = 3,
): Promise<Array<{ geometry: MapPoint[]; distanceM: number; durationSec: number }>> {
    if (anchors.length < 2)
        return [{ geometry: anchors, distanceM: 0, durationSec: 0 }];
    const coords = anchors.map((p) => `${p.lng},${p.lat}`).join(';');
    const url = `${OSRM_BASE}/route/v1/driving/${coords}` +
        `?overview=full&geometries=geojson&steps=false&alternatives=${Math.max(0, maxAlternatives - 1)}`;
    const res = await osrmFetch(url);
    if (!res?.ok)
        throw new ServiceUnavailableException('Marshrut serveri hozir javob bermayapti, birozdan keyin qayta urinib ko‘ring');
    const data = (await res.json()) as {
        code?: string;
        routes?: Array<{
            distance?: number;
            duration?: number;
            geometry?: {
                coordinates?: [number, number][];
            };
        }>;
    };
    if (data.code !== 'Ok' || !data.routes?.length) {
        throw new Error('Bu nuqtalar orasida yo‘l topilmadi');
    }
    return data.routes.slice(0, maxAlternatives).map((route) => {
        const road = (route.geometry?.coordinates ?? []).map(([lng, lat]) => ({ lat, lng }));
        return {
            geometry: simplifyRoute(road),
            distanceM: Math.round(route.distance ?? 0),
            durationSec: Math.round(route.duration ?? 0),
        };
    });
}

export async function snapToNearestRoad(point: MapPoint): Promise<NearestRoad | null> {
    const url = `${OSRM_BASE}/nearest/v1/driving/${point.lng},${point.lat}?number=1`;
    const res = await osrmFetch(url);
    if (!res?.ok)
        return null;
    const data = (await res.json()) as {
        code?: string;
        waypoints?: Array<{
            distance?: number;
            location?: [number, number];
        }>;
    };
    const wp = data.waypoints?.[0];
    if (data.code !== 'Ok' || !wp?.location)
        return null;
    const distanceM = wp.distance ?? distanceMeters(point.lat, point.lng, wp.location[1], wp.location[0]);
    return {
        point: { lat: wp.location[1], lng: wp.location[0] },
        distanceM,
    };
}

export async function isOnDrivingRoad(point: MapPoint, maxDistanceM = ON_ROAD_MAX_M): Promise<{
    status: 'on' | 'off' | 'unknown';
    onRoad: boolean;
    distanceM: number;
    snapped?: MapPoint;
}> {
    const nearest = await snapToNearestRoad(point);
    if (!nearest) {
        return { status: 'unknown', onRoad: false, distanceM: 0 };
    }
    const onRoad = nearest.distanceM <= maxDistanceM;
    return {
        status: onRoad ? 'on' : 'off',
        onRoad,
        distanceM: Math.round(nearest.distanceM),
        snapped: nearest.point,
    };
}

export async function matchGpsTrace(points: MapPoint[]): Promise<MapPoint[] | null> {
    if (points.length < 2)
        return null;
    const sliced = points.length > 80 ? points.slice(-80) : points;
    const coords = sliced.map((p) => `${p.lng},${p.lat}`).join(';');
    const radiuses = sliced.map(() => MATCH_RADIUS_M).join(';');
    const url = `${OSRM_BASE}/match/v1/driving/${coords}` +
        `?overview=full&geometries=geojson&radiuses=${radiuses}&gaps=ignore&tidy=true`;
    const res = await osrmFetch(url);
    if (!res?.ok)
        return null;
    const data = (await res.json()) as {
        code?: string;
        matchings?: Array<{
            geometry?: { coordinates?: [number, number][] };
        }>;
    };
    if (data.code !== 'Ok' || !data.matchings?.length)
        return null;
    const road: MapPoint[] = [];
    for (const matching of data.matchings) {
        for (const [lng, lat] of matching.geometry?.coordinates ?? []) {
            road.push({ lat, lng });
        }
    }
    const unique = dedupeRoad(road);
    return unique.length >= 2 ? simplifyRoute(unique, 220) : null;
}

function subsampleAnchors(points: MapPoint[], maxAnchors = 10): MapPoint[] {
    if (points.length <= maxAnchors)
        return points;
    const out: MapPoint[] = [points[0]];
    const inner = points.length - 2;
    const step = Math.max(1, Math.ceil(inner / (maxAnchors - 2)));
    for (let i = step; i < points.length - 1; i += step)
        out.push(points[i]);
    out.push(points[points.length - 1]);
    return out;
}

async function routeAlongRoads(points: MapPoint[]): Promise<MapPoint[] | null> {
    if (points.length < 2)
        return null;
    const anchors = subsampleAnchors(points, 10).filter((p, i, arr) => {
        if (i === 0)
            return true;
        return distanceMeters(arr[i - 1].lat, arr[i - 1].lng, p.lat, p.lng) >= 18;
    });
    if (anchors.length < 2)
        return null;
    try {
        const geometry = await fetchDrivingRoute(anchors);
        return geometry.length >= 2 ? geometry : null;
    }
    catch {
        return null;
    }
}

async function snapAnchorsThenRoute(points: MapPoint[]): Promise<MapPoint[] | null> {
    const anchors = subsampleAnchors(points, 10);
    const snapped: MapPoint[] = [];
    for (const a of anchors) {
        const near = await snapToNearestRoad(a);
        snapped.push(near && near.distanceM <= MATCH_RADIUS_M ? near.point : a);
    }
    return routeAlongRoads(snapped);
}

async function snapChunkToRoads(points: MapPoint[]): Promise<MapPoint[]> {
    if (points.length < 2)
        return [];
    const matched = await matchGpsTrace(points);
    if (matched && matched.length >= 2)
        return matched;
    const routed = await routeAlongRoads(points);
    if (routed && routed.length >= 2)
        return routed;
    const viaNearest = await snapAnchorsThenRoute(points);
    if (viaNearest && viaNearest.length >= 2)
        return viaNearest;
    return [];
}

/** GPS izini avtomobil yo‘liga yopishtiradi (binolar ustidan to‘g‘ri chiziq emas). */
export async function snapTrailToRoads(points: MapPoint[]): Promise<MapPoint[]> {
    if (points.length < 2)
        return [];
    if (points.length <= 80)
        return snapChunkToRoads(points);
    const out: MapPoint[] = [];
    const chunkSize = 40;
    for (let i = 0; i < points.length; i += chunkSize - 1) {
        const chunk = points.slice(i, i + chunkSize);
        if (chunk.length < 2)
            break;
        const snapped = await snapChunkToRoads(chunk);
        if (snapped.length < 2)
            continue;
        if (out.length === 0)
            out.push(...snapped);
        else
            out.push(...snapped.slice(1));
    }
    return simplifyRoute(dedupeRoad(out), 280);
}

export async function snapSegmentToRoad(from: MapPoint, to: MapPoint): Promise<MapPoint[]> {
    const dist = distanceMeters(from.lat, from.lng, to.lat, to.lng);
    if (dist < 12)
        return [from];
    try {
        const geometry = await fetchDrivingRoute([from, to]);
        return geometry.length >= 2 ? geometry : [];
    }
    catch {
        return [];
    }
}
