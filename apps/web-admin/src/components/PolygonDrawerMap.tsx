'use client';
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { fitHazoraspDistrict, HAZORASP_CENTER } from '@/lib/map-region';
import { syncMapBasemap } from '@/lib/map-leaflet';

export interface PolygonDrawerMapProps {
    polygon: Array<{ lat: number; lng: number }>;
    onChange: (polygon: Array<{ lat: number; lng: number }>) => void;
    height?: number;
}

export default function PolygonDrawerMap({ polygon, onChange, height = 420 }: PolygonDrawerMapProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const basemapRef = useRef<L.Layer[]>([]);
    const layerRef = useRef<L.LayerGroup | null>(null);
    const polygonRef = useRef(polygon);
    const onChangeRef = useRef(onChange);
    polygonRef.current = polygon;
    onChangeRef.current = onChange;

    const redraw = () => {
        const group = layerRef.current;
        const map = mapRef.current;
        if (!group || !map)
            return;
        group.clearLayers();
        const pts = polygonRef.current;
        for (const p of pts) {
            L.circleMarker([p.lat, p.lng], {
                radius: 6,
                color: '#0f766e',
                fillColor: '#14b8a6',
                fillOpacity: 0.95,
                weight: 2,
            }).addTo(group);
        }
        if (pts.length >= 2) {
            L.polyline(pts.map((p) => [p.lat, p.lng] as [number, number]), {
                color: '#0f766e',
                weight: 2,
                dashArray: pts.length < 3 ? '6 4' : undefined,
            }).addTo(group);
        }
        if (pts.length >= 3) {
            L.polygon(pts.map((p) => [p.lat, p.lng] as [number, number]), {
                color: '#0f766e',
                weight: 2,
                fillColor: '#14b8a6',
                fillOpacity: 0.2,
            }).addTo(group);
        }
    };

    useEffect(() => {
        if (!containerRef.current || mapRef.current)
            return;
        const map = L.map(containerRef.current, { zoomControl: true });
        basemapRef.current = syncMapBasemap(map, basemapRef.current, 'standard', 'light');
        if (polygon.length >= 1) {
            const bounds = L.latLngBounds(polygon.map((p) => [p.lat, p.lng] as [number, number]));
            map.fitBounds(bounds.pad(0.25));
        }
        else {
            fitHazoraspDistrict(map, [24, 24], 13);
            map.setView([HAZORASP_CENTER.lat, HAZORASP_CENTER.lng], 14);
        }
        layerRef.current = L.layerGroup().addTo(map);
        mapRef.current = map;
        map.on('click', (e: L.LeafletMouseEvent) => {
            const next = [...polygonRef.current, { lat: e.latlng.lat, lng: e.latlng.lng }];
            onChangeRef.current(next);
        });
        redraw();
        return () => {
            map.remove();
            mapRef.current = null;
            layerRef.current = null;
        };
    }, []);

    useEffect(() => {
        redraw();
    }, [polygon]);

    const undo = () => {
        if (!polygon.length)
            return;
        onChange(polygon.slice(0, -1));
    };

    const clear = () => onChange([]);

    return (
        <div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={undo} disabled={polygon.length === 0}>
                    Ortga
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={clear} disabled={polygon.length === 0}>
                    Tozalash
                </button>
                <span style={{ fontSize: 12, color: '#64748b', alignSelf: 'center' }}>
                    {polygon.length} ta nuqta{polygon.length >= 3 ? ' · yopiq poligon' : ''}
                </span>
            </div>
            <div
                ref={containerRef}
                style={{ height, width: '100%', borderRadius: 12, overflow: 'hidden', border: '1px solid #e2e8f0' }}
            />
        </div>
    );
}
