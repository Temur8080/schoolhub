'use client';
import type { ReactNode } from 'react';
import { MAP_LAYER_LABELS, nextMapLayer, type MapLayerKind } from '@/lib/map-tiles';
interface MapLayerToolbarProps {
    layer: MapLayerKind;
    onLayerChange: (layer: MapLayerKind) => void;
    onZoomIn: () => void;
    onZoomOut: () => void;
    onLocate?: () => void;
    live?: boolean;
    onToggleLive?: () => void;
}

/** Bir xil chiziqli SVG ikonkalar — emoji o‘rniga, har qanday OS’da bir xil ko‘rinadi. */
function Icon({ children }: { children: ReactNode }) {
    return (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>);
}

export default function MapLayerToolbar({ layer, onLayerChange, onZoomIn, onZoomOut, onLocate, live, onToggleLive, }: MapLayerToolbarProps) {
    const next = nextMapLayer(layer);
    const liveLabel = live ? 'Kuzatuvni to‘xtatish' : 'Kuzatuvni yoqish';
    return (<div className="fleet-map-toolbar" role="toolbar" aria-label="Xarita boshqaruvi">
      {onToggleLive != null && (<>
          <button type="button" className={`fleet-map-toolbar__btn${live ? ' is-live' : ''}`} title={liveLabel} aria-label={liveLabel} aria-pressed={!!live} onClick={onToggleLive}>
            {live
                ? (<Icon><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></Icon>)
                : (<Icon><path d="M7 5l12 7-12 7z"/></Icon>)}
          </button>
          <span className="fleet-map-toolbar__sep" aria-hidden/>
        </>)}
      <button type="button" className="fleet-map-toolbar__btn" title={`Qatlam: ${MAP_LAYER_LABELS[next]}`} aria-label={`Xarita qatlami: ${MAP_LAYER_LABELS[layer]}. ${MAP_LAYER_LABELS[next]} ga almashtirish`} onClick={() => onLayerChange(next)}>
        <Icon><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/></Icon>
      </button>
      <span className="fleet-map-toolbar__hint" aria-hidden>{MAP_LAYER_LABELS[layer]}</span>
      <span className="fleet-map-toolbar__sep" aria-hidden/>
      <button type="button" className="fleet-map-toolbar__btn" title="Kattalashtirish" aria-label="Kattalashtirish" onClick={onZoomIn}>
        <Icon><path d="M12 5v14M5 12h14"/></Icon>
      </button>
      <button type="button" className="fleet-map-toolbar__btn" title="Kichiklashtirish" aria-label="Kichiklashtirish" onClick={onZoomOut}>
        <Icon><path d="M5 12h14"/></Icon>
      </button>
      {onLocate && (<>
          <span className="fleet-map-toolbar__sep" aria-hidden/>
          <button type="button" className="fleet-map-toolbar__btn" title="Hammasini ko‘rsatish" aria-label="Hammasini ko‘rsatish" onClick={onLocate}>
            <Icon><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/></Icon>
          </button>
        </>)}
    </div>);
}
