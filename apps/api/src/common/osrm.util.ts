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
    if (anchors.length < 2)
        return anchors;
    const coords = anchors.map((p) => `${p.lng},${p.lat}`).join(';');
    const url = `${OSRM_BASE}/route/v1/driving/${coords}` +
        '?overview=full&geometries=geojson&steps=false&alternatives=false';
    const res = await fetch(url);
    if (!res.ok)
        throw new Error('Marshrut serveri javob bermadi');
    const data = (await res.json()) as {
        code?: string;
        routes?: Array<{
            geometry?: {
                coordinates?: [
                    number,
                    number
                ][];
            };
        }>;
    };
    if (data.code !== 'Ok' || !data.routes?.[0]?.geometry?.coordinates?.length) {
        throw new Error('Bu nuqtalar orasida yo‘l topilmadi');
    }
    const road = data.routes[0].geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
    return simplifyRoute(road);
}
