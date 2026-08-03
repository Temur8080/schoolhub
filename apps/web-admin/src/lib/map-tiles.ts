export type MapLayerKind = 'standard' | 'detailed' | 'satellite';
export type MapTheme = 'light' | 'dark';
export interface TileLayerSpec {
    url: string;
    attribution: string;
    maxZoom?: number;
    subdomains?: string;
}
const USE_YANDEX = process.env.NEXT_PUBLIC_MAP_TILES === 'yandex';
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
                url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
                attribution: '© Esri',
                maxZoom: 19,
            },
            {
                url: 'https://basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png',
                attribution: '© CARTO',
                maxZoom: 20,
            },
        ];
    }
    const isDark = theme === 'dark';
    if (kind === 'detailed') {
        if (isDark) {
            return [
                {
                    url: 'https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
                    attribution: '© CARTO © OpenStreetMap',
                    maxZoom: 20,
                },
                {
                    url: 'https://basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png',
                    attribution: '© CARTO',
                    maxZoom: 20,
                },
            ];
        }
        return [{
                url: 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
                attribution: '© CARTO © OpenStreetMap',
                maxZoom: 20,
            }];
    }
    if (isDark) {
        return [{
                url: 'https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
                attribution: '© CARTO © OpenStreetMap',
                maxZoom: 20,
            }];
    }
    return [{
            url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
            attribution: '© OpenStreetMap',
            maxZoom: 19,
        }];
}
export const MAP_LAYER_LABELS: Record<MapLayerKind, string> = {
    standard: 'Xarita',
    detailed: 'Batafsil',
    satellite: 'Sun\'iy yo\'ldosh',
};
export function nextMapLayer(kind: MapLayerKind): MapLayerKind {
    if (kind === 'standard')
        return 'detailed';
    if (kind === 'detailed')
        return 'satellite';
    return 'standard';
}
