import L from 'leaflet';
import { HAZORASP_BOUNDS, HAZORASP_CENTER } from '@avtomaktab/shared';
export { HAZORASP_CENTER };
export function hazaraspBounds(): L.LatLngBounds {
    return L.latLngBounds([HAZORASP_BOUNDS.south, HAZORASP_BOUNDS.west], [HAZORASP_BOUNDS.north, HAZORASP_BOUNDS.east]);
}
export function fitHazoraspDistrict(map: L.Map, padding: L.PointExpression | [
    number,
    number
] = [32, 32], maxZoom = 12) {
    map.fitBounds(hazaraspBounds(), { padding, maxZoom });
}
export function fitMapToPoints(map: L.Map, points: L.LatLngExpression[], options?: {
    padding?: L.PointExpression | [
        number,
        number
    ];
    maxZoom?: number;
    singleZoom?: number;
}) {
    if (!points.length)
        return false;
    const padding = options?.padding ?? [56, 56];
    const maxZoom = options?.maxZoom ?? 17;
    const singleZoom = options?.singleZoom ?? 16;
    if (points.length === 1) {
        map.setView(points[0], singleZoom, { animate: false });
        return true;
    }
    const bounds = L.latLngBounds(points);
    if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
        map.setView(bounds.getCenter(), singleZoom, { animate: false });
        return true;
    }
    map.fitBounds(bounds, { padding, maxZoom, animate: false });
    return true;
}
