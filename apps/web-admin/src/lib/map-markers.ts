import L from 'leaflet';
const MARKER_CLASS = 'map-marker-icon';

type MarkerLook = {
    selected?: boolean;
    dimmed?: boolean;
};

function escapeHtml(value: string) {
    return value.replace(/[<>&"]/g, (ch) => {
        if (ch === '<') return '&lt;';
        if (ch === '>') return '&gt;';
        if (ch === '&') return '&amp;';
        return '&quot;';
    });
}

function photoOrSvg(photoUrl: string | undefined, fallback: string, size: number) {
    if (!photoUrl)
        return fallback;
    const src = escapeHtml(photoUrl);
    return `<img class="map-marker-photo" src="${src}" alt="" width="${size}" height="${size}" onerror="this.style.display='none';var n=this.nextElementSibling;if(n)n.style.display='grid'"/>${fallback.replace('<svg', '<svg class="map-marker-fallback" style="display:none"')}`;
}

function buildingSvg(color: string, size = 18) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" aria-hidden="true">
    <path d="M12 7V3H2v18h20V7H12zM6 19H4v-2h2v2zm0-4H4v-2h2v2zm0-4H4V9h2v2zm0-4H4V5h2v2zm4 12H8v-2h2v2zm0-4H8v-2h2v2zm0-4H8V9h2v2zm0-4H8V5h2v2zm10 12h-8v-2h2v-2h-2v-2h2v-2h-2V9h8v10zm-2-8h-2v2h2v-2zm0 4h-2v2h2v-2z"/>
  </svg>`;
}

/** Ofis / ish joyi — xaritada faqat icon; nom tooltipda */
export function officeMapIcon(_label = 'Ofis') {
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-office-marker">
      <div class="map-office-marker__pin">${buildingSvg('#fff', 18)}</div>
      <div class="map-office-marker__pointer"></div>
    </div>`,
        iconSize: [36, 44],
        iconAnchor: [18, 42],
    });
}

function clipLabel(value: string, max = 8) {
    const t = value.trim();
    if (t.length <= max)
        return t;
    return `${t.slice(0, Math.max(1, max - 1))}…`;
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
export function staffMapIcon(name: string, _roleLabel: string, approximate = false, look?: MarkerLook, photoUrl?: string) {
    const short = escapeHtml(clipLabel(name.trim().split(/\s+/)[0] ?? name, 8));
    const opacity = approximate && !look?.selected ? 0.75 : 1;
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-staff-marker${lookClass(look)}" style="opacity:${opacity}">
      <div class="map-staff-marker__pin">${photoOrSvg(photoUrl, personSvg('#7C3AED', 26), 36)}</div>
      <div class="map-staff-marker__meta">
        <span class="map-staff-marker__label">${short}</span>
      </div>
    </div>`,
        iconSize: [72, 54],
        iconAnchor: [36, 27],
    });
}
export function studentMapIcon(name: string, _subtitle: string, approximate = false, inLesson = false, look?: MarkerLook, photoUrl?: string) {
    const short = escapeHtml(clipLabel(name.trim().split(/\s+/)[0] ?? name, 8));
    const opacity = approximate && !look?.selected ? 0.7 : 1;
    const color = approximate ? '#94a3b8' : inLesson ? '#0D9488' : '#0891B2';
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-student-marker${lookClass(look)}" style="opacity:${opacity}">
      <div class="map-student-marker__pin" style="border-color:${color}">${photoOrSvg(photoUrl, personSvg(color, 24), 32)}</div>
      <div class="map-student-marker__meta">
        <span class="map-student-marker__label" style="color:${color}">${short}</span>
      </div>
    </div>`,
        iconSize: [72, 52],
        iconAnchor: [36, 26],
    });
}
export function vehicleMapIcon(heading = 0, plate: string, offline = false, speedKmh: number | null = null, look?: MarkerLook) {
    const color = offline ? '#94a3b8' : '#16A34A';
    const moving = !offline && speedKmh != null && speedKmh >= 1;
    const speedText = !offline && speedKmh != null
        ? `${Math.round(speedKmh)} km`
        : '';
    const speedClass = moving ? 'is-moving' : offline ? 'is-offline' : 'is-idle';
    const plateSafe = escapeHtml(clipLabel(plate, 9));
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-vehicle-marker${lookClass(look)}" style="opacity:${offline && !look?.selected ? 0.7 : 1}">
      <div class="map-vehicle-marker__pin" style="transform:rotate(${heading}deg)">${carSvg(color, 24)}</div>
      <div class="map-vehicle-marker__meta">
        <span class="map-vehicle-marker__label" style="color:${color}">${plateSafe}</span>
        ${speedText ? `<span class="map-vehicle-marker__speed ${speedClass}">${speedText}</span>` : ''}
      </div>
    </div>`,
        iconSize: [72, 56],
        iconAnchor: [36, 28],
    });
}
export function clusterMapIcon(count: number, kind: 'staff' | 'student' | 'vehicle' | 'mixed') {
    const color = kind === 'vehicle' ? '#16A34A' : kind === 'student' ? '#0891B2' : kind === 'staff' ? '#7C3AED' : '#0f172a';
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-cluster-marker" style="background:${color}">${count}</div>`,
        iconSize: [40, 40],
        iconAnchor: [20, 20],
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
    const safe = escapeHtml(clipLabel(name, 8));
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-fuel-marker${lookClass(look)}">
      <div class="map-fuel-marker__icon">⛽</div>
      <div class="map-fuel-marker__label">${safe}</div>
    </div>`,
        iconSize: [56, 52],
        iconAnchor: [28, 26],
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
