'use client';

import { useEffect, useRef } from 'react';

/** Small read-only map with a single pin. Used on the delivery detail screen. */
export function MiniMap({ latitude, longitude, height = 190 }: { latitude: number; longitude: number; height?: number }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const L = (await import('leaflet')).default;
      if (cancelled || !containerRef.current || mapRef.current) return;
      const map = L.map(containerRef.current, {
        center: [latitude, longitude],
        zoom: 16,
        zoomControl: false,
        attributionControl: true,
        scrollWheelZoom: false,
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);
      const icon = L.divIcon({
        className: '',
        iconSize: [30, 40],
        iconAnchor: [15, 38],
        html: `<div style="width:30px;height:40px;filter:drop-shadow(0 4px 6px rgba(18,53,38,0.35));">
          <svg viewBox="0 0 24 34" width="30" height="40" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 22 12 22s12-13 12-22C24 5.4 18.6 0 12 0z" fill="#123526"/>
            <circle cx="12" cy="12" r="4.6" fill="#D3A94B"/>
          </svg>
        </div>`,
      });
      L.marker([latitude, longitude], { icon, interactive: false }).addTo(map);
      mapRef.current = map;
    }
    void init();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        (mapRef.current as { remove: () => void }).remove();
        mapRef.current = null;
      }
    };
  }, [latitude, longitude]);

  return (
    <div className="map-pin-shell" style={{ height }}>
      <div ref={containerRef} className="h-full w-full" aria-label="Delivery location map" />
    </div>
  );
}
