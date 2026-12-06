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
/**
 * Odam belgisi: oq hoshiyali avatar + pastga qaragan uchli pin.
 * Anchor — pin uchi (aniq joylashuv nuqtasi); ism uchning ostida ixcham yorliqda.
 */
function personPinHtml(kind: 'staff' | 'student', color: string, name: string, look: MarkerLook | undefined, photoUrl: string | undefined, opacity: number, badge?: string) {
    const short = escapeHtml(clipLabel(name.trim().split(/\s+/)[0] ?? name, 9));
    return `<div class="map-person-marker map-${kind}-marker${lookClass(look)}" style="--pin:${color};opacity:${opacity}">
      <div class="map-person-marker__pin">
        <div class="map-person-marker__avatar">${photoOrSvg(photoUrl, personSvg(color, 22), 34)}</div>
        ${badge ? `<span class="map-person-marker__badge">${escapeHtml(badge)}</span>` : ''}
      </div>
      <div class="map-person-marker__tip"></div>
      ${short ? `<span class="map-person-marker__label">${short}</span>` : ''}
    </div>`;
}
export function staffMapIcon(name: string, _roleLabel: string, approximate = false, look?: MarkerLook, photoUrl?: string) {
    const opacity = approximate && !look?.selected ? 0.75 : 1;
    return L.divIcon({
        className: MARKER_CLASS,
        html: personPinHtml('staff', approximate ? '#94a3b8' : '#7C3AED', name, look, photoUrl, opacity),
        iconSize: [72, 70],
        // Pin uchi: avatar (40) + uch (7) = 47px.
        iconAnchor: [36, 47],
    });
}
export function studentMapIcon(name: string, _subtitle: string, approximate = false, inLesson = false, look?: MarkerLook, photoUrl?: string) {
    const opacity = approximate && !look?.selected ? 0.7 : 1;
    const color = approximate ? '#94a3b8' : inLesson ? '#0D9488' : '#0891B2';
    return L.divIcon({
        className: MARKER_CLASS,
        html: personPinHtml('student', color, name, look, photoUrl, opacity),
        iconSize: [72, 70],
        iconAnchor: [36, 47],
    });
}

/** Tepadan ko‘rinadigan avtomobil (old tomoni yuqorida = shimol). */
function carTopSvg(body: string, shade: string) {
    return `<svg class="map-car__svg" width="22" height="38" viewBox="0 0 28 48" aria-hidden="true">
      <rect x="2.5" y="2" width="23" height="44" rx="9" fill="${body}" stroke="#fff" stroke-width="2.4"/>
      <rect x="6" y="3.6" width="4.2" height="2.2" rx="1.1" fill="#fef9c3"/>
      <rect x="17.8" y="3.6" width="4.2" height="2.2" rx="1.1" fill="#fef9c3"/>
      <path d="M6.6 14.5 Q14 10.5 21.4 14.5 L19.8 20.5 H8.2 Z" fill="#0f172a" opacity="0.82"/>
      <rect x="8" y="21.5" width="12" height="11" rx="2.6" fill="${shade}"/>
      <path d="M8.4 35 H19.6 L20.8 39.6 Q14 42 7.2 39.6 Z" fill="#0f172a" opacity="0.7"/>
    </svg>`;
}

export type VehicleMarkerState = 'moving' | 'idle' | 'offline';

export function vehicleState(offline: boolean, speedKmh: number | null): VehicleMarkerState {
    if (offline)
        return 'offline';
    return speedKmh != null && speedKmh >= 3 ? 'moving' : 'idle';
}

/**
 * Mashina belgisi. Faqat `.map-car__rot` aylanadi (yo‘nalish), yorliq esa
 * doim tik turadi. Burchakni keyin DOM orqali silliq o‘zgartirish mumkin —
 * belgini qayta qurmasdan (CSS transition ishlaydi).
 */
export function vehicleMapIcon(heading: number | null = 0, plate: string, offline = false, speedKmh: number | null = null, look?: MarkerLook) {
    const state = vehicleState(offline, speedKmh);
    const body = state === 'offline' ? '#94a3b8' : '#16A34A';
    const shade = state === 'offline' ? '#64748b' : '#15803d';
    const plateSafe = escapeHtml(clipLabel(plate, 12));
    const speedText = state === 'moving' && speedKmh != null ? `${Math.round(speedKmh)} km/soat` : '';
    const angle = heading ?? 0;
    return L.divIcon({
        className: MARKER_CLASS,
        html: `<div class="map-vehicle-marker map-car is-${state}${heading == null ? ' no-heading' : ''}${lookClass(look)}">
      <div class="map-car__stage">
        <div class="map-car__rot" style="transform:rotate(${angle}deg)">
          <span class="map-car__beam"></span>
          ${carTopSvg(body, shade)}
        </div>
      </div>
      <span class="map-car__label">${plateSafe}<b>${speedText}</b></span>
    </div>`,
        iconSize: [88, 76],
        // Mashina markazi = aniq joylashuv.
        iconAnchor: [44, 26],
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
