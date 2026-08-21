'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { fitHazoraspDistrict, HAZORASP_CENTER } from '@/lib/map-region';
import { locationPinIcon } from '@/lib/map-markers';
import { type MapLayerKind } from '@/lib/map-tiles';
import { syncMapBasemap } from '@/lib/map-leaflet';
import { HAZORASP_BOUNDS } from '@avtomaktab/shared';
const DEFAULT_LAT = HAZORASP_CENTER.lat;
const DEFAULT_LNG = HAZORASP_CENTER.lng;
interface GeocodeResult {
    lat: number;
    lng: number;
    label: string;
}
export interface LocationPickerMapProps {
    lat: number;
    lng: number;
    radiusMeters: number;
    onChange: (lat: number, lng: number) => void;
    onPlaceSelect?: (name: string) => void;
    height?: number;
    showSearch?: boolean;
}
async function geocodeSearch(query: string): Promise<GeocodeResult[]> {
    const q = query.trim();
    if (q.length < 2)
        return [];
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', q);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '6');
    url.searchParams.set('countrycodes', 'uz');
    url.searchParams.set('viewbox', `${HAZORASP_BOUNDS.west},${HAZORASP_BOUNDS.north},${HAZORASP_BOUNDS.east},${HAZORASP_BOUNDS.south}`);
    url.searchParams.set('bounded', '1');
    const res = await fetch(url.toString(), {
        headers: { 'Accept-Language': 'uz,ru,en' },
    });
    if (!res.ok)
        return [];
    const data = (await res.json()) as Array<{
        lat: string;
        lon: string;
        display_name: string;
    }>;
    return data.map((item) => ({
        lat: Number(item.lat),
        lng: Number(item.lon),
        label: item.display_name,
    }));
}
export default function LocationPickerMap({ lat, lng, radiusMeters, onChange, onPlaceSelect, height = 640, showSearch = false, }: LocationPickerMapProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const basemapRef = useRef<L.Layer[]>([]);
    const markerRef = useRef<L.Marker | null>(null);
    const circleRef = useRef<L.Circle | null>(null);
    const onChangeRef = useRef(onChange);
    const onPlaceSelectRef = useRef(onPlaceSelect);
    onChangeRef.current = onChange;
    onPlaceSelectRef.current = onPlaceSelect;
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState('');
    const [locating, setLocating] = useState(false);
    const latValid = Number.isFinite(lat) && lat !== 0;
    const lngValid = Number.isFinite(lng) && lng !== 0;
    const centerLat = latValid ? lat : DEFAULT_LAT;
    const centerLng = lngValid ? lng : DEFAULT_LNG;
    const applyPosition = useCallback((position: L.LatLng) => {
        markerRef.current?.setLatLng(position);
        circleRef.current?.setLatLng(position);
        onChangeRef.current(position.lat, position.lng);
        mapRef.current?.panTo(position, { animate: true });
    }, []);
    useEffect(() => {
        if (!containerRef.current || mapRef.current)
            return;
        const map = L.map(containerRef.current, { zoomControl: true });
        basemapRef.current = syncMapBasemap(map, basemapRef.current, 'detailed' as MapLayerKind, 'light');
        if (latValid && lngValid) {
            map.setView([centerLat, centerLng], 15);
        }
        else {
            fitHazoraspDistrict(map, [24, 24], 13);
        }
        mapRef.current = map;
        const marker = L.marker([centerLat, centerLng], { draggable: true, icon: locationPinIcon('Ofis') }).addTo(map);
        markerRef.current = marker;
        const circle = L.circle([centerLat, centerLng], {
            radius: radiusMeters,
            color: '#2563EB',
            fillColor: '#2563EB',
            fillOpacity: 0.15,
            weight: 2,
        }).addTo(map);
        circleRef.current = circle;
        map.on('click', (e: L.LeafletMouseEvent) => applyPosition(e.latlng));
        marker.on('dragend', () => {
            const pos = marker.getLatLng();
            circle.setLatLng(pos);
            onChangeRef.current(pos.lat, pos.lng);
        });
        return () => {
            map.remove();
            mapRef.current = null;
            markerRef.current = null;
            circleRef.current = null;
        };
    }, [applyPosition, centerLat, centerLng, latValid, lngValid]);
    useEffect(() => {
        if (!markerRef.current || !circleRef.current || !mapRef.current)
            return;
        if (!latValid || !lngValid)
            return;
        const pos = L.latLng(lat, lng);
        markerRef.current.setLatLng(pos);
        circleRef.current.setLatLng(pos);
        mapRef.current.panTo(pos, { animate: true });
    }, [lat, lng, latValid, lngValid]);
    useEffect(() => {
        circleRef.current?.setRadius(radiusMeters);
    }, [radiusMeters]);
    useEffect(() => {
        const map = mapRef.current;
        if (!map)
            return;
        const t = window.setTimeout(() => map.invalidateSize(), 50);
        return () => window.clearTimeout(t);
    }, [height]);
    async function runSearch(e?: React.FormEvent) {
        e?.preventDefault();
        if (!searchQuery.trim())
            return;
        setSearching(true);
        setSearchError('');
        try {
            const results = await geocodeSearch(searchQuery);
            setSearchResults(results);
            if (!results.length)
                setSearchError('Manzil topilmadi');
        }
        catch {
            setSearchError('Qidiruvda xatolik');
        }
        finally {
            setSearching(false);
        }
    }
    function pickResult(result: GeocodeResult) {
        applyPosition(L.latLng(result.lat, result.lng));
        onPlaceSelectRef.current?.(result.label.split(',')[0]?.trim() ?? result.label);
        setSearchResults([]);
        setSearchQuery(result.label.split(',')[0] ?? '');
    }
    function useMyLocation() {
        if (!navigator.geolocation || locating)
            return;
        setLocating(true);
        setSearchError('');
        navigator.geolocation.getCurrentPosition((pos) => {
            const { latitude, longitude } = pos.coords;
            applyPosition(L.latLng(latitude, longitude));
            mapRef.current?.setView([latitude, longitude], 16);
            setLocating(false);
        }, () => {
            setSearchError('Joylashuv olinmadi');
            setLocating(false);
        }, { enableHighAccuracy: true, timeout: 10000 });
    }
    return (<div>
      {showSearch && (<div className="location-search" style={{ marginBottom: 10 }}>
          <form className="location-search__form" onSubmit={runSearch}>
            <input className="input location-search__input" placeholder="Manzil yoki joy qidirish..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}/>
            <button type="submit" className="btn btn-primary btn-sm" disabled={searching}>
              {searching ? '...' : 'Qidirish'}
            </button>
          </form>
          {searchError && <p className="location-search__error">{searchError}</p>}
          {searchResults.length > 0 && (<ul className="location-search__results">
              {searchResults.map((r) => (<li key={`${r.lat}-${r.lng}-${r.label}`}>
                  <button type="button" onClick={() => pickResult(r)}>
                    {r.label}
                  </button>
                </li>))}
            </ul>)}
        </div>)}

      <div className="location-map-frame" style={{ height }}>
        <div ref={containerRef} className="location-map-canvas" style={{ height: '100%', width: '100%' }}/>
        <button type="button" className="location-map-locate" onClick={useMyLocation} disabled={locating} title="Mening joylashuvim" aria-label="Mening joylashuvim">
          {locating ? (<span className="location-map-locate__spinner" aria-hidden/>) : (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" stroke="currentColor" strokeWidth="1.8"/>
              <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
              <circle cx="12" cy="12" r="1.6" fill="currentColor"/>
            </svg>)}
        </button>
      </div>

      {latValid && lngValid && (<p className="location-map-coords">
          {lat.toFixed(5)}, {lng.toFixed(5)}
        </p>)}
    </div>);
}
