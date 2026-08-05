export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371000;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type LatLngPoint = { lat: number; lng: number };

export function normalizePolygonRing(ring: LatLngPoint[]): LatLngPoint[] {
    if (ring.length < 3)
        return ring;
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first.lat === last.lat && first.lng === last.lng)
        return ring;
    return [...ring, { lat: first.lat, lng: first.lng }];
}

export function polygonBBox(ring: LatLngPoint[]): {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
} | null {
    if (!ring.length)
        return null;
    let minLat = ring[0].lat;
    let maxLat = ring[0].lat;
    let minLng = ring[0].lng;
    let maxLng = ring[0].lng;
    for (const p of ring) {
        if (p.lat < minLat)
            minLat = p.lat;
        if (p.lat > maxLat)
            maxLat = p.lat;
        if (p.lng < minLng)
            minLng = p.lng;
        if (p.lng > maxLng)
            maxLng = p.lng;
    }
    return { minLat, maxLat, minLng, maxLng };
}

export function pointInPolygon(lat: number, lng: number, ring: LatLngPoint[]): boolean {
    if (ring.length < 3)
        return false;
    const bbox = polygonBBox(ring);
    if (bbox && (lat < bbox.minLat || lat > bbox.maxLat || lng < bbox.minLng || lng > bbox.maxLng))
        return false;
    const closed = normalizePolygonRing(ring);
    let inside = false;
    for (let i = 0, j = closed.length - 1; i < closed.length; j = i++) {
        const yi = closed[i].lat;
        const xi = closed[i].lng;
        const yj = closed[j].lat;
        const xj = closed[j].lng;
        const intersect = yi > lat !== yj > lat &&
            lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
        if (intersect)
            inside = !inside;
    }
    return inside;
}
export function polygonCentroid(ring: LatLngPoint[]): LatLngPoint | null {
    if (!ring.length)
        return null;
    const pts = ring.length > 1 &&
        ring[0].lat === ring[ring.length - 1].lat &&
        ring[0].lng === ring[ring.length - 1].lng
        ? ring.slice(0, -1)
        : ring;
    if (!pts.length)
        return null;
    let area = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        const cross = pts[i].lng * pts[j].lat - pts[j].lng * pts[i].lat;
        area += cross;
        cx += (pts[i].lng + pts[j].lng) * cross;
        cy += (pts[i].lat + pts[j].lat) * cross;
    }
    area *= 0.5;
    if (Math.abs(area) < 1e-12) {
        const sum = pts.reduce((acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }), { lat: 0, lng: 0 });
        return { lat: sum.lat / pts.length, lng: sum.lng / pts.length };
    }
    return { lat: cy / (6 * area), lng: cx / (6 * area) };
}
export function parseTimeToMinutes(time: string): number {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + (m || 0);
}
export function nowMinutesLocal(): number {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
}
export function todayDayOfWeek(): number {
    return new Date().getDay();
}
export function formatTimeLocal(d: Date): string {
    const h = d.getHours().toString().padStart(2, '0');
    const m = d.getMinutes().toString().padStart(2, '0');
    return `${h}:${m}`;
}
