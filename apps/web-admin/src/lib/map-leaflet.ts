import L from 'leaflet';
import { getMapTileLayers, type MapLayerKind, type MapTheme } from './map-tiles';
export function syncMapBasemap(map: L.Map, stored: L.Layer[], kind: MapLayerKind, theme: MapTheme): L.Layer[] {
    for (const layer of stored) {
        map.removeLayer(layer);
    }
    const next: L.Layer[] = [];
    for (const spec of getMapTileLayers(kind, theme)) {
        if (!spec.url)
            continue;
        const options: L.TileLayerOptions = {
            maxZoom: spec.maxZoom ?? 19,
        };
        if (spec.attribution)
            options.attribution = spec.attribution;
        if (spec.subdomains)
            options.subdomains = spec.subdomains;
        const tile = L.tileLayer(spec.url, options);
        tile.addTo(map);
        next.push(tile);
    }
    return next;
}
