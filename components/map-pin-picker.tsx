'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Loader2, MapPin, Search } from 'lucide-react';
import type { GeocodeAddress } from '@/lib/types';

const DEFAULT_CENTER: [number, number] = [12.9716, 77.5946]; // Bengaluru

type PinValue = { latitude: number; longitude: number } | null;

export function MapPinPicker({
  value,
  onChange,
  onResolved,
  height = 280,
}: {
  value: PinValue;
  onChange: (latitude: number, longitude: number) => void;
  onResolved?: (address: GeocodeAddress) => void;
  height?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const leafletRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const markerRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  const onResolvedRef = useRef(onResolved);
  onChangeRef.current = onChange;
  onResolvedRef.current = onResolved;

  const [ready, setReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<Array<{ label: string; latitude: number; longitude: number }>>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const reverseLookup = useCallback(async (lat: number, lng: number) => {
    setResolving(true);
    try {
      const response = await fetch(`/api/geo/reverse?lat=${lat}&lng=${lng}`);
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.ok && data.address) {
        onResolvedRef.current?.(data.address as GeocodeAddress);
        setNotice(typeof data.address.label === 'string' ? data.address.label : null);
      } else {
        setNotice(null);
      }
    } catch {
      setNotice(null);
    } finally {
      setResolving(false);
    }
  }, []);

  const placeMarker = useCallback((lat: number, lng: number, options: { pan?: boolean; reverse?: boolean } = {}) => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    if (!markerRef.current) {
      const icon = L.divIcon({
        className: '',
        iconSize: [30, 40],
        iconAnchor: [15, 38],
        html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:40px;filter:drop-shadow(0 4px 6px rgba(18,53,38,0.35));">
          <svg viewBox="0 0 24 34" width="30" height="40" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 22 12 22s12-13 12-22C24 5.4 18.6 0 12 0z" fill="#123526"/>
            <circle cx="12" cy="12" r="4.6" fill="#D3A94B"/>
          </svg>
        </div>`,
      });
      markerRef.current = L.marker([lat, lng], { icon, draggable: true, keyboard: false }).addTo(map);
      markerRef.current.on('dragend', () => {
        const position = markerRef.current?.getLatLng();
        if (!position) return;
        onChangeRef.current(position.lat, position.lng);
        void reverseLookup(position.lat, position.lng);
      });
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }
    if (options.pan) map.panTo([lat, lng], { animate: true });
    if (options.reverse) void reverseLookup(lat, lng);
  }, [reverseLookup]);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const L = (await import('leaflet')).default;
      if (cancelled || !containerRef.current || mapRef.current) return;
      leafletRef.current = L;
      const center: [number, number] = value ? [value.latitude, value.longitude] : DEFAULT_CENTER;
      const map = L.map(containerRef.current, { center, zoom: value ? 16 : 12, zoomControl: true, attributionControl: true });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);
      map.on('click', (event: { latlng: { lat: number; lng: number } }) => {
        const { lat, lng } = event.latlng;
        placeMarker(lat, lng, { reverse: true });
        onChangeRef.current(lat, lng);
      });
      mapRef.current = map;
      if (value) placeMarker(value.latitude, value.longitude);
      setReady(true);
    }
    void init();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the marker in sync if the parent changes the value (for example a GPS fix from outside).
  useEffect(() => {
    if (!ready || !value) return;
    const current = markerRef.current?.getLatLng();
    if (!current || Math.abs(current.lat - value.latitude) > 1e-7 || Math.abs(current.lng - value.longitude) > 1e-7) {
      placeMarker(value.latitude, value.longitude, { pan: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value?.latitude, value?.longitude, ready]);

  async function onSearch(event: React.FormEvent) {
    event.preventDefault();
    const query = searchQuery.trim();
    if (query.length < 3) {
      setNotice('Type at least 3 characters to search for an area or street.');
      return;
    }
    setSearching(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/geo/search?q=${encodeURIComponent(query)}`);
      const data = await response.json().catch(() => ({}));
      const found = Array.isArray(data.results) ? data.results : [];
      setResults(found);
      if (found.length === 0) setNotice('No places found. Try a landmark, street or area name.');
    } catch {
      setNotice('Search is unavailable right now. Tap the map to set your pin.');
    } finally {
      setSearching(false);
    }
  }

  function pickResult(result: { latitude: number; longitude: number }) {
    setResults([]);
    setNotice(null);
    placeMarker(result.latitude, result.longitude, { pan: true, reverse: true });
    onChange(result.latitude, result.longitude);
  }

  async function useMyLocation() {
    if (!('geolocation' in navigator)) {
      setNotice('This browser cannot share your location. Tap the map to place the pin.');
      return;
    }
    setLocating(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setLocating(false);
        placeMarker(latitude, longitude, { pan: true, reverse: true });
        onChange(latitude, longitude);
      },
      () => {
        setLocating(false);
        setNotice('Could not read your location. Allow location access or tap the map to place the pin.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <form onSubmit={onSearch} className="flex flex-1 items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/70" />
            <input
              className="input pl-10"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search area, street or landmark"
              aria-label="Search for your area or street"
            />
          </div>
          <button type="submit" className="btn-secondary !px-4" disabled={searching}>
            {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Search
          </button>
        </form>
        <button type="button" onClick={useMyLocation} className="btn-secondary !px-4" disabled={locating}>
          {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
          Use my location
        </button>
      </div>

      {results.length > 0 && (
        <ul className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
          {results.map((result, index) => (
            <li key={`${result.latitude}-${result.longitude}-${index}`}>
              <button
                type="button"
                onClick={() => pickResult(result)}
                className="flex w-full items-start gap-2.5 border-b border-line px-3.5 py-2.5 text-left text-xs leading-relaxed text-forest-900 transition last:border-b-0 hover:bg-forest-50"
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" />
                <span>{result.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="map-pin-shell" style={{ height }}>
        <div ref={containerRef} className="h-full w-full" aria-label="Map to choose delivery pin" />
        {!ready && (
          <div className="absolute inset-0 z-[1] grid place-items-center bg-forest-50 text-xs font-semibold text-muted">
            <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading map…</span>
          </div>
        )}
        <div className="pointer-events-none absolute left-3 top-3 z-[2] rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-forest-900 shadow-sm ring-1 ring-line">
          {value ? (
            <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-gold-600" /> Pin set · {value.latitude.toFixed(5)}, {value.longitude.toFixed(5)}</span>
          ) : (
            <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-gold-600" /> Tap the map or search to place your pin</span>
          )}
        </div>
      </div>

      <div className="flex items-start justify-between gap-3 text-[11px] leading-relaxed text-muted">
        <p>Drag the pin or tap the map to mark your exact door. Our partner uses this pin for navigation.</p>
        {resolving && <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-forest-700"><Loader2 className="h-3 w-3 animate-spin" /> Finding address…</span>}
      </div>
      {notice && <p className="rounded-xl bg-forest-50 px-3 py-2 text-[11px] font-semibold leading-relaxed text-forest-800">{notice}</p>}
    </div>
  );
}
