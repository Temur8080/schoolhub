import L from 'leaflet';
const MARKER_CLASS = 'map-marker-icon';

type MarkerLook = {
    selected?: boolean;
    dimmed?: boolean;
};

/** Ofis / ish joyi — Yo‘nalish va Xarita bo‘limlarida bir xil */
export function officeMapIcon(label = 'Ofis') {
    const safe = label.replace(/[<>&"]/g, '');
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div style="display:flex;flex-direction:column;align-items:center">
      <div style="background:#1d4ed8;color:#fff;font-size:10px;font-weight:800;padding:4px 8px;border-radius:999px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.25)">${safe}</div>
      <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #1d4ed8;margin-top:-1px"></div>
    </div>`,
        iconSize: [64, 34],
        iconAnchor: [32, 34],
    });
}

function lookClass(opts?: MarkerLook) {
    const parts = [] as string[];
    if (opts?.selected) parts.push('is-selected');
    if (opts?.dimmed) parts.push('is-dimmed');
    return parts.length ? ` ${parts.join(' ')}` : '';
}

function personSvg(color: string, size = 22) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" aria-hidden="true">
    <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
  </svg>`;
}
function carSvg(color: string, size = 24) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" aria-hidden="true">
    <path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/>
  </svg>`;
}
export function staffMapIcon(name: string, roleLabel: string, approximate = false, look?: MarkerLook) {
    const short = name.trim().split(/\s+/)[0] ?? name;
    const opacity = approximate && !look?.selected ? 0.75 : 1;
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-staff-marker${lookClass(look)}" style="opacity:${opacity}">
      <div class="map-staff-marker__pin">${personSvg('#7C3AED', 26)}</div>
      <div class="map-staff-marker__meta">
        <span class="map-staff-marker__label">${short}</span>
        <span class="map-staff-marker__role">${roleLabel}</span>
      </div>
    </div>`,
        iconSize: [120, 58],
        iconAnchor: [60, 29],
    });
}
export function studentMapIcon(name: string, subtitle: string, approximate = false, inLesson = false, look?: MarkerLook) {
    const short = name.trim().split(/\s+/)[0] ?? name;
    const opacity = approximate && !look?.selected ? 0.7 : 1;
    const color = approximate ? '#94a3b8' : inLesson ? '#0D9488' : '#0891B2';
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-student-marker${lookClass(look)}" style="opacity:${opacity}">
      <div class="map-student-marker__pin" style="border-color:${color}">${personSvg(color, 24)}</div>
      <div class="map-student-marker__meta">
        <span class="map-student-marker__label" style="color:${color}">${short}</span>
        <span class="map-student-marker__role" style="color:${color}">${subtitle}</span>
      </div>
    </div>`,
        iconSize: [120, 58],
        iconAnchor: [60, 29],
    });
}
export function vehicleMapIcon(heading = 0, plate: string, offline = false, speedKmh: number | null = null, look?: MarkerLook) {
    const color = offline ? '#94a3b8' : '#16A34A';
    const moving = !offline && speedKmh != null && speedKmh >= 1;
    const speedText = offline || speedKmh == null
        ? '—'
        : `${Math.round(speedKmh)} km/soat`;
    const speedClass = moving ? 'is-moving' : offline ? 'is-offline' : 'is-idle';
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-vehicle-marker${lookClass(look)}" style="opacity:${offline && !look?.selected ? 0.7 : 1}">
      <div class="map-vehicle-marker__pin" style="transform:rotate(${heading}deg)">${carSvg(color, 28)}</div>
      <div class="map-vehicle-marker__meta">
        <span class="map-vehicle-marker__label" style="color:${color}">${plate}</span>
        <span class="map-vehicle-marker__speed ${speedClass}">${speedText}</span>
      </div>
    </div>`,
        iconSize: [130, 58],
        iconAnchor: [65, 29],
    });
}
export function speedToKmh(speedMs: number | null | undefined): number | null {
    if (speedMs == null || Number.isNaN(speedMs) || speedMs < 0)
        return null;
    return Math.round(speedMs * 3.6);
}
export function locationPinIcon(label = 'Joy') {
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-location-pin">
      <div class="map-location-pin__label">${label}</div>
      <div class="map-location-pin__dot"></div>
    </div>`,
        iconSize: [56, 56],
        iconAnchor: [28, 50],
    });
}
export function myLocationIcon() {
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-location-pin">
      <div class="map-location-pin__label map-location-pin__label--me">Siz</div>
      <div class="map-location-pin__dot map-location-pin__dot--me"></div>
    </div>`,
        iconSize: [48, 48],
        iconAnchor: [24, 44],
    });
}
export function fuelMapIcon(name: string, look?: MarkerLook) {
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-fuel-marker${lookClass(look)}">
      <div class="map-fuel-marker__icon">⛽</div>
      <div class="map-fuel-marker__label">${name}</div>
    </div>`,
        iconSize: [72, 52],
        iconAnchor: [36, 26],
    });
}
export function offsetStaffLatLng(lat: number, lng: number, vehicles: Array<{
    lat: number;
    lng: number;
}>, index = 0): [
    number,
    number
] {
    const overlap = vehicles.some((v) => Math.abs(v.lat - lat) < 0.00004 && Math.abs(v.lng - lng) < 0.00004);
    if (!overlap)
        return [lat, lng];
    const angle = (index * 72 * Math.PI) / 180;
    return [lat + Math.cos(angle) * 0.00018, lng + Math.sin(angle) * 0.00018];
}
