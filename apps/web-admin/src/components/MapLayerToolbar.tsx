'use client';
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
export default function MapLayerToolbar({ layer, onLayerChange, onZoomIn, onZoomOut, onLocate, live, onToggleLive, }: MapLayerToolbarProps) {
    return (<div className="fleet-map-toolbar">
      {onToggleLive != null && (<>
          <button type="button" className={`fleet-map-toolbar__btn${live ? ' is-live' : ''}`} title={live ? 'Kuzatuvni to\'xtatish' : 'Kuzatuvni yoqish'} onClick={onToggleLive}>
            {live ? '⏸' : '▶'}
          </button>
          <span className="fleet-map-toolbar__sep"/>
        </>)}
      <button type="button" className="fleet-map-toolbar__btn" title="Qatlamni almashtirish" onClick={() => onLayerChange(nextMapLayer(layer))}>
        🗺
      </button>
      <span className="fleet-map-toolbar__hint">{MAP_LAYER_LABELS[layer]}</span>
      <span className="fleet-map-toolbar__sep"/>
      <button type="button" className="fleet-map-toolbar__btn" title="Kattalashtirish" onClick={onZoomIn}>+</button>
      <button type="button" className="fleet-map-toolbar__btn" title="Kichiklashtirish" onClick={onZoomOut}>−</button>
      {onLocate && (<>
          <span className="fleet-map-toolbar__sep"/>
          <button type="button" className="fleet-map-toolbar__btn" title="Markazga" onClick={onLocate}>◎</button>
        </>)}
    </div>);
}
