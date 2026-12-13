import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MousePointerClick } from 'lucide-react';
import { createPinSvgUrl } from '@/hooks/useMapMarkers';

const FALLBACK_CENTER: [number, number] = [32.887, 13.189]; // Tripoli

interface LocationMapProps {
  lat: number | null;
  lng: number | null;
  sizeStr: string;
  onPick: (lat: number, lng: number) => void;
}

/** Satellite map with one draggable pin. Click or drag to set the billboard location. */
export const LocationMap: React.FC<LocationMapProps> = ({ lat, lng, sizeStr, onPick }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  // Always call the latest callback (the selected photo changes while the map stays mounted)
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  const hasCoords = lat != null && lng != null;

  // Create the map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: FALLBACK_CENTER,
      zoom: 13,
      zoomControl: true,
      maxZoom: 20,
      // page scrolling must not zoom the map; use the +/− buttons or double-click
      scrollWheelZoom: false,
      attributionControl: false,
    });
    L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { maxZoom: 20 }).addTo(map);

    const emit = (ll: L.LatLng) => onPickRef.current(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
    map.on('click', (e: L.LeafletMouseEvent) => emit(e.latlng));
    mapRef.current = map;

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(containerRef.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Sync pin with the selected photo
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!hasCoords) {
      markerRef.current?.remove();
      markerRef.current = null;
      map.setView(FALLBACK_CENTER, 13);
      return;
    }
    const pin = createPinSvgUrl(sizeStr || '8×3', 'متاحة', false);
    const icon = L.icon({
      iconUrl: pin.url,
      iconSize: [pin.width, pin.height],
      iconAnchor: [pin.anchorX, pin.anchorY],
    });
    if (!markerRef.current) {
      const marker = L.marker([lat!, lng!], { draggable: true, icon }).addTo(map);
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        onPickRef.current(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([lat!, lng!]);
      markerRef.current.setIcon(icon);
    }
    map.setView([lat!, lng!], Math.max(map.getZoom(), 18));
  }, [lat, lng, sizeStr, hasCoords]);

  return (
    <div className="relative h-full min-h-[280px] w-full overflow-hidden rounded-xl border border-border bg-muted">
      <div ref={containerRef} className="absolute inset-0 z-0" />
      {!hasCoords && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[500] justify-center flex items-center gap-2 rounded-lg bg-background/95 px-3 py-2 text-xs font-semibold text-foreground shadow-md">
          <MousePointerClick className="h-4 w-4 shrink-0 text-primary" />
          انقر على الخريطة في مكان اللوحة لتحديد موقعها
        </div>
      )}
      {hasCoords && (
        <div
          dir="ltr"
          className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-md bg-background/95 px-2 py-1 font-mono text-[11px] font-semibold text-foreground shadow"
        >
          {lat!.toFixed(6)}, {lng!.toFixed(6)}
        </div>
      )}
    </div>
  );
};

export default LocationMap;
