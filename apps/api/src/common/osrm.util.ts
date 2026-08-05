export interface MapPoint {
    lat: number;
    lng: number;
}
const OSRM_BASE = process.env.OSRM_URL?.replace(/\/$/, '') ?? 'https://router.project-osrm.org';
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
export async function fetchDrivingRoute(anchors: MapPoint[]): Promise<MapPoint[]> {
    const routes = await fetchDrivingRouteAlternatives(anchors, 1);
    return routes[0]?.geometry ?? anchors;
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
    const res = await fetch(url);
    if (!res.ok)
        throw new Error('Marshrut serveri javob bermadi');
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
