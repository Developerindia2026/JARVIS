'use client';

import { useEffect, useRef, useState } from 'react';
import type { LayerGroup, Map as LeafletMap } from 'leaflet';
import { LocateFixed, LocateOff } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import { formatDistance, straightDistance, type Point } from '@/lib/daily/geo';
import type { ReportMap } from '@/lib/report';

/** Positions less exact than this would add distance while standing still. */
const MAX_ERROR_METERS = 50;
const MIN_STEP_METERS = 10;

/** Map with places and a route. Live tracking measures the distance travelled while it is open. */
export default function RouteMap({ map }: { map: ReportMap }) {
  const box = useRef<HTMLDivElement>(null);
  const live = useRef<{ map: LeafletMap; layer: LayerGroup } | null>(null);
  const [tracking, setTracking] = useState(false);
  const [trip, setTrip] = useState<{ travelled: number; left?: number } | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    let removed = false;
    let cleanUp = () => {};
    // Leaflet needs "window", so it is loaded only in the browser
    void import('leaflet').then(({ default: L }) => {
      if (removed) return;
      const leaflet = L.map(element);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      }).addTo(leaflet);

      const points: [number, number][] = map.markers.map(({ lat, lon }) => [lat, lon]);
      if (map.line) L.polyline(map.line, { color: '#d6330a', weight: 5, opacity: 0.9 }).addTo(leaflet);
      map.markers.forEach(({ label }, index) => {
        // An element, because Leaflet would read a string as HTML
        const text = document.createElement('span');
        text.textContent = label;
        L.circleMarker(points[index], { radius: 8, color: '#131416', weight: 2, fillColor: index === 0 ? '#ff7a3d' : '#fbbf24', fillOpacity: 1 })
          .bindPopup(text)
          .addTo(leaflet);
      });
      leaflet.fitBounds(L.latLngBounds([...points, ...(map.line ?? [])]), { padding: [28, 28], maxZoom: 16 });
      live.current = { map: leaflet, layer: L.layerGroup().addTo(leaflet) };

      // The popup is still opening when the map starts
      const observer = new ResizeObserver(() => leaflet.invalidateSize());
      observer.observe(element);
      cleanUp = () => {
        observer.disconnect();
        live.current = null;
        leaflet.remove();
      };
    });
    return () => {
      removed = true;
      cleanUp();
    };
  }, [map]);

  useEffect(() => {
    if (!tracking) return;
    let last: Point | null = null;
    let travelled = 0;
    let stopped = false;
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const here = { lat: coords.latitude, lon: coords.longitude };
        if (coords.accuracy <= MAX_ERROR_METERS) {
          const step = last ? straightDistance(last, here) : 0;
          if (!last || step >= Math.max(MIN_STEP_METERS, coords.accuracy / 2)) {
            travelled += step;
            last = here;
          }
        }
        setProblem('');
        setTrip({ travelled, left: map.destination && straightDistance(here, map.destination) });
        void import('leaflet').then(({ default: L }) => {
          if (stopped || !live.current) return;
          live.current.layer.clearLayers();
          L.circleMarker([here.lat, here.lon], { radius: 9, color: '#ffffff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(live.current.layer);
          live.current.map.panTo([here.lat, here.lon]);
        });
      },
      (error) => {
        setProblem(error.code === error.PERMISSION_DENIED ? 'Location ki permission nahi hai. Address bar se Allow karo.' : 'Location abhi nahi mil rahi.');
        if (error.code === error.PERMISSION_DENIED) setTracking(false);
      },
      { enableHighAccuracy: true, maximumAge: 2_000 }
    );
    return () => {
      stopped = true;
      navigator.geolocation.clearWatch(watch);
    };
  }, [tracking, map]);

  return (
    <div className="border-b border-white/10">
      {/* isolate: Leaflet uses high z-index values inside */}
      <div ref={box} role="region" aria-label="Map" className="isolate h-[38dvh] min-h-56 w-full bg-[#131416] text-slate-900" />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-sm sm:px-6">
        <button
          type="button"
          aria-pressed={tracking}
          onClick={() => {
            setTrip(null);
            setTracking(!tracking);
          }}
          className="inline-flex items-center gap-2 border border-white/10 px-3 py-1.5 text-stone-200 hover:bg-white/10"
        >
          {tracking ? <LocateOff size={15} /> : <LocateFixed size={15} />}
          {tracking ? 'Tracking band karo' : 'Live tracking'}
        </button>
        <p role="status" className="text-stone-200/80">
          {problem ||
            (trip
              ? `Tay kiya: ${formatDistance(trip.travelled)}${trip.left === undefined ? '' : ` · Baaki (seedhi doori): ${formatDistance(trip.left)}`}`
              : tracking
                ? 'Location dhundh raha hoon'
                : '')}
        </p>
      </div>
    </div>
  );
}
