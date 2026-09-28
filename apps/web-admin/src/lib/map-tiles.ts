export type MapLayerKind = 'standard' | 'satellite';
export type MapTheme = 'light' | 'dark';
export interface TileLayerSpec {
    url: string;
    attribution: string;
    maxZoom?: number;
    subdomains?: string;
}
const USE_YANDEX = process.env.NEXT_PUBLIC_MAP_TILES === 'yandex';
const ESRI_DARK_BASE = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const ESRI_DARK_LABELS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
const ESRI_SATELLITE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_PLACES = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
export function getMapTileLayers(kind: MapLayerKind, theme: MapTheme = 'light'): TileLayerSpec[] {
    if (USE_YANDEX) {
        const dark = theme === 'dark' ? '&theme=dark' : '';
        return [{
                url: `https://core-renderer-tiles.maps.yandex.net/tiles?l=map&x={x}&y={y}&z={z}&scale=1&lang=ru_UZ${dark}`,
                attribution: '© Yandex',
                maxZoom: 19,
            }];
    }
    if (kind === 'satellite') {
        return [
            {
                url: ESRI_SATELLITE,
                attribution: '© Esri',
                maxZoom: 19,
            },
            {
                url: ESRI_PLACES,
                attribution: '© Esri',
                maxZoom: 19,
            },
        ];
    }
    const isDark = theme === 'dark';
    if (isDark) {
        return [
            {
                url: ESRI_DARK_BASE,
                attribution: '© Esri',
                maxZoom: 16,
            },
            {
                url: ESRI_DARK_LABELS,
                attribution: '© Esri',
                maxZoom: 16,
            },
        ];
    }
    return [{
            url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
            attribution: '© OpenStreetMap',
            maxZoom: 19,
        }];
}
export const MAP_LAYER_LABELS: Record<MapLayerKind, string> = {
    standard: 'Xarita',
    satellite: 'Sun\'iy yo\'ldosh',
};
export function nextMapLayer(kind: MapLayerKind): MapLayerKind {
    return kind === 'standard' ? 'satellite' : 'standard';
}
