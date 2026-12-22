import { useEffect, useRef, useState } from 'preact/hooks';
import type * as maplibregl from 'maplibre-gl';
import { loadMaplibre, currentStyle, type ML } from '../lib/maplibre';
import { CENTER, MAX_BOUNDS } from '../lib/geo';
import { t } from '../i18n';

/** A small map: centred on `point` (when there is one), a pin on it, a tap moves the pin. */
export function PickMap({ onPick, point, zoom = 16 }: { onPick: (lat: number, lng: number) => void; point: { lat: number; lng: number } | null; zoom?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const mk = useRef<maplibregl.Marker | null>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const [ml, setMl] = useState<ML | null>(null);
  useEffect(() => {
    let dead = false;
    let cleanup = () => {};
    loadMaplibre().then((lib) => {
      if (dead || !el.current) return;
      const m = new lib.Map({
        container: el.current, style: currentStyle(),
        center: point ? [point.lng, point.lat] : CENTER, zoom: point ? zoom : 11, maxBounds: MAX_BOUNDS,
        attributionControl: { compact: true },
        dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0,
      });
      m.touchZoomRotate.disableRotation();
      m.keyboard.disableRotation();
      m.on('click', (e) => pick.current(e.lngLat.lat, e.lngLat.lng));
      map.current = m;
      setMl(lib);
      cleanup = () => { m.remove(); map.current = null; mk.current = null; };
    });
    return () => { dead = true; cleanup(); };
  }, []);
  useEffect(() => {
    if (!point || !map.current || !ml) return;
    if (!mk.current) mk.current = new ml.Marker({ color: '#D7263D' }).setLngLat([point.lng, point.lat]).addTo(map.current);
    else mk.current.setLngLat([point.lng, point.lat]);
    if (!map.current.getBounds().contains([point.lng, point.lat])) map.current.easeTo({ center: [point.lng, point.lat] }); // keep the pin in view
  }, [point?.lat, point?.lng, ml]);
  return <div ref={el} class="pick-map" role="application" aria-label={t.tabs.map} />;
}
