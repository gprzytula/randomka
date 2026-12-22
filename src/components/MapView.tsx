import { useEffect, useRef, useState } from 'preact/hooks';
import type * as maplibregl from 'maplibre-gl';
import { loadMaplibre, currentStyle, darkQuery, type ML } from '../lib/maplibre';
import { allPlaces, categories, filteredPlaces, filters, locateRequest, navigate, selectedPlaceId, userLocation } from '../state';
import { loadDistricts } from '../lib/districts';
import { t } from '../i18n';
import { Icon } from './Icon';
import { CENTER, MAX_BOUNDS, inWarsaw } from '../lib/geo';
import type { Category, Place } from '../types';

const SRC = 'places';
const DSRC = 'districts';
const DFILL = 'districts-fill';
const DLINE = 'districts-line';
const OVERLAY_KEY = 'randomka.districts';

function toGeoJSON(places: Place[], cats: Category[]) {
  return {
    type: 'FeatureCollection' as const,
    features: places.map((p) => {
      const cat = cats.find((c) => c.id === p.category);
      return {
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
        properties: {
          id: p.id,
          name: p.name,
          category: p.category,
          emoji: cat?.emoji ?? '📍',
          color: cat?.color ?? '#888',
        },
      };
    }),
  };
}

export function MapView({ active }: { active: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const dataRef = useRef<any>({ type: 'FeatureCollection', features: [] });
  const selectedRef = useRef<string | null>(null);
  const userMarker = useRef<maplibregl.Marker | null>(null);
  const lastFitKey = useRef('');
  const [ml, setMl] = useState<ML | null>(null);
  const [overlay, setOverlay] = useState(() => localStorage.getItem(OVERLAY_KEY) === '1');
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const applyDistricts = useRef<() => void>(() => {});
  const district = filters.value.district;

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
        // always north-up: no rotate/tilt gestures
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        maxPitch: 0,
      });
      m.touchZoomRotate.disableRotation();
      m.keyboard.disableRotation();
      const mq = darkQuery();
      const onScheme = () => {
        m.setStyle(currentStyle());
      };
      mq.addEventListener('change', onScheme);

      // district polygons: lazy-loaded, drawn under the clusters, re-applied after every style load
      const paintDistricts = () => {
        if (!m.getLayer(DFILL)) return;
        const sel = filters.value.district;
        m.setPaintProperty(DFILL, 'fill-color', ['case', ['==', ['get', 'name'], sel], '#D7263D', '#2B7BB9']);
        m.setPaintProperty(DFILL, 'fill-opacity', ['case', ['==', ['get', 'name'], sel], 0.2, 0.07]);
        m.setPaintProperty(DLINE, 'line-color', ['case', ['==', ['get', 'name'], sel], '#D7263D', mq.matches ? '#8fb8de' : '#2B7BB9']);
      };
      const syncDistricts = async () => {
        if (!m.getStyle()) return;
        if (!overlayRef.current) {
          for (const id of [DFILL, DLINE]) if (m.getLayer(id)) m.removeLayer(id);
          if (m.getSource(DSRC)) m.removeSource(DSRC);
          return;
        }
        if (m.getSource(DSRC)) return paintDistricts();
        const geo = await loadDistricts();
        if (!geo || !overlayRef.current || m.getSource(DSRC) || !m.getStyle()) return;
        m.addSource(DSRC, { type: 'geojson', data: geo });
        const before = m.getLayer('clusters') ? 'clusters' : undefined;
        m.addLayer({ id: DFILL, type: 'fill', source: DSRC, paint: { 'fill-color': '#2B7BB9', 'fill-opacity': 0.07 } }, before);
        m.addLayer({ id: DLINE, type: 'line', source: DSRC, paint: { 'line-color': '#2B7BB9', 'line-width': 1.5, 'line-opacity': 0.75 } }, before);
        paintDistricts();
      };
      applyDistricts.current = () => void syncDistricts();
      m.on('click', DFILL, (e) => {
        if (m.getLayer('clusters') && m.queryRenderedFeatures(e.point, { layers: ['clusters'] }).length) return;
        const name = e.features?.[0]?.properties?.name as string | undefined;
        if (!name) return;
        filters.value = { ...filters.value, district: filters.value.district === name ? '' : name };
      });

      // HTML markers for unclustered points only
      const sync = () => {
        if (!m.getSource(SRC)) return;
        const seen = new Map<string, any>();
        for (const f of m.querySourceFeatures(SRC)) {
          const pr = f.properties as any;
          if (pr.point_count || pr.cluster) continue;
          if (!seen.has(pr.id)) seen.set(pr.id, f);
        }
        for (const [id, mk] of markers.current) {
          if (!seen.has(id)) {
            mk.remove();
            markers.current.delete(id);
          }
        }
        for (const [id, f] of seen) {
          if (markers.current.has(id)) continue;
          const pr = f.properties;
          const d = document.createElement('button');
          d.className = 'map-pin' + "" + (id === selectedRef.current ? ' sel' : '');
          d.style.setProperty('--c', pr.color);
          d.textContent = pr.emoji;
          d.setAttribute('aria-label', pr.name ?? id);
          d.addEventListener('click', (ev) => {
            ev.stopPropagation();
            navigate('#/place/' + encodeURIComponent(id));
          });
          markers.current.set(
            id,
            new lib.Marker({ element: d }).setLngLat(f.geometry.coordinates as [number, number]).addTo(m),
          );
        }
      };

      // source + layers; re-added on every style load (theme switch)
      m.on('style.load', () => {
        const dark = mq.matches;
        m.addSource(SRC, { type: 'geojson', data: dataRef.current, cluster: true, clusterRadius: 45, clusterMaxZoom: 15 });
        m.addLayer({
          id: 'clusters',
          type: 'circle',
          source: SRC,
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': '#D7263D',
            'circle-stroke-color': dark ? '#16130F' : '#ffffff',
            'circle-stroke-width': 2.5,
            'circle-radius': ['step', ['get', 'point_count'], 18, 10, 22, 25, 28],
            'circle-opacity': 0.92,
          },
        });
        m.addLayer({
          id: 'cluster-count',
          type: 'symbol',
          source: SRC,
          filter: ['has', 'point_count'],
          layout: {
            'text-field': ['get', 'point_count_abbreviated'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 13,
            'text-allow-overlap': true,
          },
          paint: { 'text-color': '#ffffff' },
        });
        markers.current.forEach((x) => x.remove());
        markers.current.clear();
        sync();
        void syncDistricts();
      });

      // fall back to the regular font if the bold glyphs fail to load
      let fontFallback = false;
      m.on('error', (e: any) => {
        const txt = String(e?.error?.url ?? '') + String(e?.error?.message ?? '');
        if (!fontFallback && /Noto(%20|\+| )Sans(%20|\+| )Bold/.test(txt) && m.getLayer('cluster-count')) {
          fontFallback = true;
          console.warn('[map] Noto Sans Bold failed to load, falling back to Regular:', txt);
          m.setLayoutProperty('cluster-count', 'text-font', ['Noto Sans Regular']);
        }
      });

      m.on('click', 'clusters', (e) => {
        const f = m.queryRenderedFeatures(e.point, { layers: ['clusters'] })[0];
        if (!f) return;
        const src = m.getSource(SRC) as maplibregl.GeoJSONSource;
        const center = (f.geometry as any).coordinates as [number, number];
        Promise.resolve(src.getClusterExpansionZoom(f.properties!.cluster_id)).then((zoom) => {
          m.easeTo({ center, zoom });
        });
      });
      m.on('mouseenter', 'clusters', () => (m.getCanvas().style.cursor = 'pointer'));
      m.on('mouseleave', 'clusters', () => (m.getCanvas().style.cursor = ''));

      let last = 0;
      let timer: number | undefined;
      const throttled = () => {
        const now = performance.now();
        if (now - last >= 150) {
          last = now;
          sync();
        } else if (timer === undefined) {
          timer = window.setTimeout(() => {
            timer = undefined;
            last = performance.now();
            sync();
          }, 150);
        }
      };
      m.on('sourcedata', (e: any) => {
        if (e.sourceId === SRC) throttled();
      });
      m.on('moveend', throttled);
      m.on('render', throttled);

      map.current = m;
      setMl(lib);
      cleanup = () => {
        window.clearTimeout(timer);
        mq.removeEventListener('change', onScheme);
        markers.current.clear();
        m.remove();
        map.current = null;
      };
    });
    return () => {
      dead = true;
      cleanup();
    };
  }, []);

  // push filtered places into the clustered source
  const places = filteredPlaces.value;
  const cats = categories.value;
  const selected = selectedPlaceId.value;
  useEffect(() => {
    dataRef.current = toGeoJSON(places, cats);
    const src = map.current?.getSource(SRC) as maplibregl.GeoJSONSource | undefined;
    src?.setData(dataRef.current);
  }, [places, cats, ml]);

  // overlay toggle / district filter changes
  useEffect(() => {
    try { localStorage.setItem(OVERLAY_KEY, overlay ? '1' : '0'); } catch { /* storage unavailable */ }
    applyDistricts.current();
  }, [overlay, district, ml]);

  // highlight the selected marker
  useEffect(() => {
    selectedRef.current = selected;
    markers.current.forEach((mk, id) => mk.getElement().classList.toggle('sel', id === selected));
  }, [selected, ml]);

  // fit when the set of visible places changes (or the tab becomes active)
  const fitSig = JSON.stringify(filters.value) + (filters.value.maxKm !== null && userLocation.value ? '@' : '');
  const fitCause = useRef('');
  const fitAll = useRef<Place[] | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m || !ml || !active) return;
    m.resize();
    const key = places.map((p) => p.id).sort().join(',');
    if (key === lastFitKey.current || !places.length) return;
    // With a distance limit the set also drifts as the user moves: only refit when the filters or the data
    // changed (or the first fix arrived), not on every GPS update.
    if (lastFitKey.current && fitCause.current === fitSig && fitAll.current === allPlaces.value) return;
    fitCause.current = fitSig;
    fitAll.current = allPlaces.value;
    lastFitKey.current = key;
    const b = new ml.LngLatBounds();
    places.forEach((p) => b.extend([p.lng, p.lat]));
    m.fitBounds(b, {
      padding: { top: 70, bottom: 90, left: 50, right: 50 },
      maxZoom: places.length > 20 ? 11 : 15,
      duration: 600,
    });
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

  // centre on the user once per "near me" tap (also when the first fix arrives after the tap)
  const request = locateRequest.value;
  const handledRequest = useRef(request);
  useEffect(() => {
    if (request === handledRequest.current) return;
    if (!active) {
      handledRequest.current = request;
      return;
    }
    const m = map.current;
    if (!m || !ml || !loc) return;
    handledRequest.current = request;
    if (!inWarsaw(loc.lat, loc.lng)) return;
    m.easeTo({ center: [loc.lng, loc.lat], zoom: Math.max(m.getZoom(), 14), duration: 600 });
  }, [request, loc, active, ml]);

  return (
    <>
      <div ref={el} class="map" />
      <div class="map-tools">
        <button class={'map-tool' + (overlay ? ' on' : '')} aria-pressed={overlay} title={overlay ? t.map.districtsOn : t.map.districtsOff} onClick={() => setOverlay(!overlay)}>
          <Icon name="map" size={16} />{t.map.districts}
        </button>
        {district && (
          <button class="map-tool on" onClick={() => (filters.value = { ...filters.value, district: '' })} aria-label={t.filterPanel.allDistricts}>
            {district}<Icon name="close" size={14} />
          </button>
        )}
      </div>
    </>
  );
}
