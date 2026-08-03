import { distanceMeters } from './geo.util';
export interface LatLng {
    lat: number;
    lng: number;
}
export interface RouteProgressResult {
    progressPct: number;
    distanceAlongM: number;
    totalLengthM: number;
    remainingM: number;
    onRoute: boolean;
    deviationM: number;
    closestSegmentIndex: number;
    completedPoints: LatLng[];
    remainingPoints: LatLng[];
}
function lerp(a: LatLng, b: LatLng, t: number): LatLng {
    return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}
function projectOnSegment(p: LatLng, a: LatLng, b: LatLng): {
    t: number;
    distM: number;
} {
    const dx = b.lng - a.lng;
    const dy = b.lat - a.lat;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) {
        return { t: 0, distM: distanceMeters(p.lat, p.lng, a.lat, a.lng) };
    }
    let t = ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const proj = lerp(a, b, t);
    return { t, distM: distanceMeters(p.lat, p.lng, proj.lat, proj.lng) };
}
function polylineLengthM(points: LatLng[]): number {
    let total = 0;
    for (let i = 1; i < points.length; i++) {
        total += distanceMeters(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
    }
    return total;
}
export function computeRouteProgress(waypoints: LatLng[], current: LatLng, maxDeviationM = 200): RouteProgressResult {
    if (waypoints.length < 2) {
        return {
            progressPct: 0,
            distanceAlongM: 0,
            totalLengthM: 0,
            remainingM: 0,
            onRoute: false,
            deviationM: 0,
            closestSegmentIndex: 0,
            completedPoints: waypoints.slice(0, 1),
            remainingPoints: waypoints,
        };
    }
    let bestDist = Infinity;
    let bestSeg = 0;
    let bestT = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
        const { t, distM } = projectOnSegment(current, waypoints[i], waypoints[i + 1]);
        if (distM < bestDist) {
            bestDist = distM;
            bestSeg = i;
            bestT = t;
        }
    }
    const snapPoint = lerp(waypoints[bestSeg], waypoints[bestSeg + 1], bestT);
    let along = 0;
    for (let i = 0; i < bestSeg; i++) {
        along += distanceMeters(waypoints[i].lat, waypoints[i].lng, waypoints[i + 1].lat, waypoints[i + 1].lng);
    }
    along += distanceMeters(waypoints[bestSeg].lat, waypoints[bestSeg].lng, snapPoint.lat, snapPoint.lng);
    const total = polylineLengthM(waypoints);
    const progressPct = total > 0 ? Math.min(100, Math.round((along / total) * 100)) : 0;
    const completedPoints = [...waypoints.slice(0, bestSeg + 1), snapPoint];
    const remainingPoints = [snapPoint, ...waypoints.slice(bestSeg + 1)];
    return {
        progressPct,
        distanceAlongM: Math.round(along),
        totalLengthM: Math.round(total),
        remainingM: Math.max(0, Math.round(total - along)),
        onRoute: bestDist <= maxDeviationM,
        deviationM: Math.round(bestDist),
        closestSegmentIndex: bestSeg,
        completedPoints,
        remainingPoints,
    };
}
