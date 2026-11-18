export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371000;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDegrees(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRad = (d: number) => (d * Math.PI) / 180;
    const toDeg = (r: number) => (r * 180) / Math.PI;
    const dLng = toRad(lng2 - lng1);
    const y = Math.sin(dLng) * Math.cos(toRad(lat2));
    const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
        Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function lerpHeading(prev: number, next: number, t = 0.4): number {
    const a = ((prev % 360) + 360) % 360;
    const b = ((next % 360) + 360) % 360;
    let delta = b - a;
    if (delta > 180)
        delta -= 360;
    if (delta < -180)
        delta += 360;
    return (a + delta * t + 360) % 360;
}

export function isImplausibleGpsJump(params: {
    fromLat: number;
    fromLng: number;
    toLat: number;
    toLng: number;
    dtSec: number;
    accuracyMeters?: number | null;
    maxSpeedMps?: number;
}): boolean {
    if (params.accuracyMeters != null && params.accuracyMeters > 85)
        return true;
    const dist = distanceMeters(params.fromLat, params.fromLng, params.toLat, params.toLng);
    const dt = Math.max(params.dtSec, 0.4);
    const maxSpeed = params.maxSpeedMps ?? 42;
    if (dist / dt > maxSpeed)
        return true;
    if (dist > 700 && dt < 10)
        return true;
    return false;
}

export function cleanGpsTrail<T extends { lat: number; lng: number }>(points: T[]): T[] {
    if (points.length < 3)
        return points;
    const out: T[] = [points[0]];
    for (let i = 1; i < points.length; i++) {
        const prev = out[out.length - 1];
        const cur = points[i];
        const dist = distanceMeters(prev.lat, prev.lng, cur.lat, cur.lng);
        if (dist < 4)
            continue;
        if (dist > 900)
            continue;
        if (out.length >= 2) {
            const a = out[out.length - 2];
            const ab = distanceMeters(a.lat, a.lng, prev.lat, prev.lng);
            const ac = distanceMeters(a.lat, a.lng, cur.lat, cur.lng);
            if (ab > 8 && ac + 12 < ab)
                out.pop();
        }
        out.push(cur);
    }
    return out;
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

/** O‘zbekiston vaqti — DST yo‘q, doim UTC+5. */
export const APP_TIME_ZONE = 'Asia/Tashkent';
const APP_UTC_OFFSET_MS = 5 * 60 * 60 * 1000;

function pad2(n: number): string {
    return n.toString().padStart(2, '0');
}

export type TashkentParts = {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
    /** JS getDay(): 0=Yakshanba … 6=Shanba */
    dayOfWeek: number;
};

export function tashkentParts(d: Date = new Date()): TashkentParts {
    const shifted = new Date(d.getTime() + APP_UTC_OFFSET_MS);
    return {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate(),
        hour: shifted.getUTCHours(),
        minute: shifted.getUTCMinutes(),
        second: shifted.getUTCSeconds(),
        dayOfWeek: shifted.getUTCDay(),
    };
}

/** Berilgan Toshkent kalendar kunining UTC oralig‘i. */
export function tashkentDayBounds(d: Date = new Date()): {
    start: Date;
    end: Date;
    dayOfWeek: number;
} {
    const p = tashkentParts(d);
    const start = new Date(Date.UTC(p.year, p.month - 1, p.day, 0, 0, 0, 0) - APP_UTC_OFFSET_MS);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
    return { start, end, dayOfWeek: p.dayOfWeek };
}

export function nowMinutesLocal(): number {
    const p = tashkentParts();
    return p.hour * 60 + p.minute;
}
export function todayDayOfWeek(): number {
    return tashkentParts().dayOfWeek;
}
export function formatTimeLocal(d: Date): string {
    const p = tashkentParts(d);
    return `${pad2(p.hour)}:${pad2(p.minute)}`;
}
export function formatDateLocal(d: Date): string {
    const p = tashkentParts(d);
    return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

export function tashkentDateTime(
    year: number,
    month: number,
    day: number,
    hour = 0,
    minute = 0,
    second = 0,
): Date {
    return new Date(
        `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}+05:00`,
    );
}

/** Amaliy mashg‘ulot qo‘shish oxirgi vaqti (HH:mm). Bo‘sh qiymat = cheklov yo‘q. */
export const PRACTICAL_DEADLINE_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Toshkent vaqti bo‘yicha hozir `deadline` (HH:mm) ga yetdimi yoki o‘tdimi.
 * Aynan chegara daqiqasining o‘zida (14:00) ham yopiq hisoblanadi.
 */
export function isPracticalCreateClosed(
    deadline: string | null | undefined,
    now: Date = new Date(),
): boolean {
    if (!deadline || !PRACTICAL_DEADLINE_RE.test(deadline)) return false;
    const p = tashkentParts(now);
    return p.hour * 60 + p.minute >= parseTimeToMinutes(deadline);
}

export function practicalCreateClosedMessage(deadline: string): string {
    return `${deadline} dan keyin amaliy mashg‘ulot qo‘shish mumkin emas`;
}
