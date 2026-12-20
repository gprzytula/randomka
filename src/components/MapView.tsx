import { useEffect, useRef, useState } from 'preact/hooks';
import type * as maplibregl from 'maplibre-gl';
import { loadMaplibre, currentStyle, darkQuery, type ML } from '../lib/maplibre';
import { categories, filteredPlaces, navigate, selectedPlaceId, startLocation, userLocation } from '../state';
import { CENTER, MAX_BOUNDS } from '../lib/geo';

export function MapView({ active }: { active: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const userMarker = useRef<maplibregl.Marker | null>(null);
  const lastFitKey = useRef('');
  const [ml, setMl] = useState<ML | null>(null);
  const [styleN, setStyleN] = useState(0); // bumped on style swap so markers are re-added

  // create map once (maplibre is loaded lazily)
  useEffect(() => {
    let dead = false;
    let cleanup = () => {};
    loadMaplibre().then((lib) => {
      if (dead || !el.current) return;
      const m = new lib.Map({
        container: el.current,
        style: currentStyle(),
        center: CENTER,
        zoom: 12,
        maxBounds: MAX_BOUNDS,
        attributionControl: { compact: true },
      });
      const geo = new lib.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: false,
        showUserLocation: false,
      });
      (geo as any).on('trigger', () => startLocation());
      geo.on('geolocate', (e: any) => {
        userLocation.value = { lat: e.coords.latitude, lng: e.coords.longitude };
      });
      m.addControl(geo, 'bottom-right');
      const mq = darkQuery();
      const onScheme = () => {
        m.setStyle(currentStyle());
        setStyleN((n) => n + 1);
      };
      mq.addEventListener('change', onScheme);
      map.current = m;
      setMl(lib);
      cleanup = () => {
        mq.removeEventListener('change', onScheme);
        m.remove();
        map.current = null;
      };
    });
    return () => {
      dead = true;
      cleanup();
    };
  }, []);

  // markers + fit
  const places = filteredPlaces.value;
  const cats = categories.value;
  const selected = selectedPlaceId.value;
  useEffect(() => {
    const m = map.current;
    if (!m || !ml) return;
    markers.current.forEach((x) => x.remove());
    markers.current = places.map((p) => {
      const cat = cats.find((c) => c.id === p.category);
      const d = document.createElement('button');
      d.className = 'map-pin' + (p.status === 'nope' ? ' nope' : '') + (p.id === selected ? ' sel' : '');
      d.style.setProperty('--c', cat?.color ?? '#888');
      d.textContent = cat?.emoji ?? '📍';
      d.setAttribute('aria-label', p.name);
      d.addEventListener('click', (ev) => {
        ev.stopPropagation();
        navigate('#/place/' + encodeURIComponent(p.id));
      });
      // TODO: above ~150 places switch to a clustered GeoJSON source instead of HTML markers.
      return new ml.Marker({ element: d }).setLngLat([p.lng, p.lat]).addTo(m);
    });
  }, [places, cats, selected, ml, styleN]);

  // fit when the set of visible places changes (or the tab becomes active)
  useEffect(() => {
    const m = map.current;
    if (!m || !ml || !active) return;
    m.resize();
    const key = places.map((p) => p.id).join(',');
    if (key === lastFitKey.current || !places.length) return;
    lastFitKey.current = key;
    const b = new ml.LngLatBounds();
    places.forEach((p) => b.extend([p.lng, p.lat]));
    m.fitBounds(b, { padding: { top: 70, bottom: 90, left: 50, right: 50 }, maxZoom: 15, duration: 600 });
  }, [places, active, ml]);

  // fly to selected place
  useEffect(() => {
    const p = places.find((x) => x.id === selected);
    if (p && map.current) map.current.easeTo({ center: [p.lng, p.lat], offset: [0, -120], duration: 400 });
  }, [selected, ml]);

  // user dot
  const loc = userLocation.value;
  useEffect(() => {
    const m = map.current;
    if (!m || !ml) return;
    if (!loc) return;
    if (!userMarker.current) {
      const d = document.createElement('div');
      d.className = 'user-dot';
      userMarker.current = new ml.Marker({ element: d }).setLngLat([loc.lng, loc.lat]).addTo(m);
    } else userMarker.current.setLngLat([loc.lng, loc.lat]);
  }, [loc, ml]);

  return <div ref={el} class="map" />;
}
