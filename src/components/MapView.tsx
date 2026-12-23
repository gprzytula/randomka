import { useEffect, useRef, useState } from 'preact/hooks';
import type * as maplibregl from 'maplibre-gl';
import { loadMaplibre, currentStyle, darkQuery, type ML } from '../lib/maplibre';
import { categories, filteredPlaces, filters, locateRequest, navigate, selectedPlaceId, userLocation } from '../state';
import { loadDistricts } from '../lib/districts';
import { loadTransit } from '../lib/transit';
import { t } from '../i18n';
import { Icon } from './Icon';
import { CENTER, MAX_BOUNDS, inWarsaw } from '../lib/geo';
import { activeFilterCount } from '../lib/filter';
import { buildClusters, MAX_LEVEL, MIN_LEVEL, type CNode, type ClusterIndex } from '../lib/cluster';
import type { Category } from '../types';

const DSRC = 'districts';
const DFILL = 'districts-fill';
const DLINE = 'districts-line';
const OVERLAY_KEY = 'randomka.districts';
const TSRC = 'transit';
const T_SKM_CASE = 'transit-skm-case';
const T_SKM = 'transit-skm';
const T_METRO_CASE = 'transit-metro-case';
const T_METRO = 'transit-metro';
const T_DOT_SKM = 'transit-dots-skm';
const T_DOT_METRO = 'transit-dots-metro';
const T_LABELS = 'transit-labels';
const T_LAYERS = [T_SKM_CASE, T_SKM, T_METRO_CASE, T_METRO, T_DOT_SKM, T_DOT_METRO, T_LABELS]; // bottom to top
const TRANSIT_KEY = 'randomka.transit';
const FLIGHT = 320; // ms
const HYST = 0.12; // margin when zooming out, so a pinch around an integer zoom does not flicker

type LL = [number, number];
interface Entry {
  node: CNode;
  mk: maplibregl.Marker;
  el: HTMLButtonElement;
  cur: LL; // displayed position (interpolated while flying)
  fl: { from: LL; to: LL; t0: number } | null;
  leaving: boolean;
  sig: string;
}

const easeOut = (x: number) => 1 - (1 - x) ** 3;
const clampLevel = (z: number) => Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, z));

export function MapView({ active }: { active: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const entries = useRef(new Map<string, Entry>());
  const indexRef = useRef<ClusterIndex | null>(null);
  const catsRef = useRef(new Map<string, Category>());
  const refresh = useRef<(structural: boolean) => void>(() => {});
  const selectedRef = useRef<string | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const userMarker = useRef<maplibregl.Marker | null>(null);
  const appliedSig = useRef<string | null>(null);
  const [ml, setMl] = useState<ML | null>(null);
  const [overlay, setOverlay] = useState(() => localStorage.getItem(OVERLAY_KEY) === '1');
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const applyDistricts = useRef<() => void>(() => {});
  const [transit, setTransit] = useState(() => localStorage.getItem(TRANSIT_KEY) === '1');
  const transitRef = useRef(transit);
  transitRef.current = transit;
  const applyTransit = useRef<() => void>(() => {});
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
      const reduce = matchMedia('(prefers-reduced-motion: reduce)');

      // district polygons: lazy-loaded, re-applied after every style load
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
        // below the transit overlay, whichever was switched on first
        const above = m.getLayer(T_LAYERS[0]) ? T_LAYERS[0] : undefined;
        m.addLayer({ id: DFILL, type: 'fill', source: DSRC, paint: { 'fill-color': '#2B7BB9', 'fill-opacity': 0.07 } }, above);
        m.addLayer({ id: DLINE, type: 'line', source: DSRC, paint: { 'line-color': '#2B7BB9', 'line-width': 1.5, 'line-opacity': 0.75 } }, above);
        paintDistricts();
      };
      applyDistricts.current = () => void syncDistricts();

      // metro / SKM / rail overlay: lazy-loaded, re-added after every style load (setStyle on a theme change)
      const syncTransit = async () => {
        if (!m.getStyle()) return;
        if (!transitRef.current) {
          for (const id of [...T_LAYERS].reverse()) if (m.getLayer(id)) m.removeLayer(id);
          if (m.getSource(TSRC)) m.removeSource(TSRC);
          return;
        }
        if (m.getSource(TSRC)) return;
        const geo = await loadTransit();
        if (!geo || !transitRef.current || m.getSource(TSRC) || !m.getStyle()) return;
        const dark = mq.matches;
        const M1 = dark ? '#4da3ff' : '#0055A4';
        const M2 = dark ? '#ff6b82' : '#c60c30';
        const SKM = dark ? '#2dd4a7' : '#00957a';
        const casing = dark ? '#12161b' : '#ffffff';
        const dotFill = dark ? '#12161b' : '#ffffff';
        const text = dark ? '#eef1f4' : '#1f2933';
        const halo = dark ? '#12161b' : '#ffffff';
        const type = (v: string) => ['==', ['get', 'type'], v];
        const mode = (v: string) => ['all', type('line'), ['==', ['get', 'mode'], v]];
        const w = (a: number, b: number, c: number) => ['interpolate', ['linear'], ['zoom'], 10, a, 14, b, 17, c];
        const metroColor = ['match', ['get', 'ref'], 'M2', M2, M1];
        const dotColor = ['case', ['==', ['get', 'lines'], 'M1'], M1, ['==', ['get', 'lines'], 'M2'], M2, ['==', ['get', 'mode'], 'metro'], text, SKM];
        m.addSource(TSRC, { type: 'geojson', data: geo });
        // above the districts overlay (it may be added before or after this)
        const L = (l: any) => m.addLayer({ source: TSRC, ...l });
        L({ id: T_SKM_CASE, type: 'line', filter: mode('skm'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': casing, 'line-width': w(3, 5, 8), 'line-opacity': 0.7 } });
        L({ id: T_SKM, type: 'line', filter: mode('skm'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': SKM, 'line-width': w(1.6, 3, 5) } });
        L({ id: T_METRO_CASE, type: 'line', filter: mode('metro'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': casing, 'line-width': w(4, 6.5, 9.5), 'line-opacity': 0.8 } });
        L({ id: T_METRO, type: 'line', filter: mode('metro'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': metroColor, 'line-width': w(2.4, 4, 6) } });
        L({ id: T_DOT_SKM, type: 'circle', minzoom: 11, filter: ['all', type('station'), ['!=', ['get', 'mode'], 'metro']], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2, 14, 3.5, 17, 5.5], 'circle-color': dotFill, 'circle-stroke-color': SKM, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 15, 2] } });
        L({ id: T_DOT_METRO, type: 'circle', minzoom: 11, filter: ['all', type('station'), ['==', ['get', 'mode'], 'metro']], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 3, 14, 5, 17, 7.5], 'circle-color': dotFill, 'circle-stroke-color': dotColor, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 15, 2.5] } });
        L({
          id: T_LABELS,
          type: 'symbol',
          minzoom: 13,
          filter: type('station'),
          layout: {
            // SKM / rail stops carry their line numbers on a second line
            'text-field': ['format', ['get', 'name'], {}, ['case', ['==', ['get', 'mode'], 'metro'], '', ['concat', '\n', ['get', 'lines']]], { 'font-scale': 0.85 }],
            'text-font': ['Noto Sans Regular'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10.5, 16, 12.5],
            'text-offset': [0, 0.9],
            'text-anchor': 'top',
            'text-optional': true,
            'text-padding': 2,
          },
          paint: { 'text-color': text, 'text-halo-color': halo, 'text-halo-width': 1.6 },
        });
      };
      applyTransit.current = () => void syncTransit();
      m.on('click', DFILL, (e) => {
        const name = e.features?.[0]?.properties?.name as string | undefined;
        if (!name) return;
        filters.value = { ...filters.value, district: filters.value.district === name ? '' : name };
      });
      // markers survive setStyle; the district and transit overlays have to be re-added
      m.on('style.load', () => {
        void syncDistricts();
        void syncTransit();
      });

      // ---- markers: every node (cluster or single) is an HTML marker, moved with setLngLat in one rAF loop
      let level = -1;
      let dirty = false;
      let pend = 0;
      let pendStruct = false;
      let flRaf = 0;

      const tick = (now: number) => {
        flRaf = 0;
        let more = false;
        for (const [id, e] of entries.current) {
          const f = e.fl;
          if (!f) continue;
          const p = Math.min(1, Math.max(0, (now - f.t0) / FLIGHT));
          const k = easeOut(p);
          e.cur = [f.from[0] + (f.to[0] - f.from[0]) * k, f.from[1] + (f.to[1] - f.from[1]) * k];
          e.mk.setLngLat(e.cur);
          if (p < 1) more = true;
          else {
            e.fl = null;
            e.mk.setSubpixelPositioning(false);
            if (e.leaving) {
              e.mk.remove();
              entries.current.delete(id);
            }
          }
        }
        if (more) flRaf = requestAnimationFrame(tick);
      };
      const go = (e: Entry, to: LL, anim: boolean) => {
        if (!anim) {
          if (e.fl) e.mk.setSubpixelPositioning(false);
          e.fl = null;
          e.cur = to;
          e.mk.setLngLat(to);
          return;
        }
        if (!e.fl) e.mk.setSubpixelPositioning(true);
        e.fl = { from: e.cur, to, t0: performance.now() };
        if (!flRaf) flRaf = requestAnimationFrame(tick);
      };

      const zoomInto = (node: CNode) => {
        const idx = indexRef.current;
        if (!idx) return;
        const b = new lib.LngLatBounds();
        node.places.forEach((p) => b.extend(idx.pos(p.id)));
        const cam = m.cameraForBounds(b, { padding: { top: 90, bottom: 130, left: 60, right: 60 }, maxZoom: MAX_LEVEL });
        m.easeTo({
          center: cam?.center ?? [node.lng, node.lat],
          zoom: Math.max(cam?.zoom ?? 0, idx.splitLevel(node) + 0.15), // just past the split level, so it always splits
          duration: 650,
          easing: easeOut,
        });
      };

      const fill = (e: Entry) => {
        const n = e.node;
        const single = n.places.length === 1;
        const p = n.places[0];
        const cat = catsRef.current.get(p.category);
        const sig = single ? [p.name, cat?.emoji, cat?.color].join('|') : String(n.places.length);
        if (sig === e.sig) return;
        e.sig = sig;
        const inner = e.el.firstElementChild as HTMLElement;
        e.el.classList.toggle('cl', !single);
        if (single) {
          inner.className = 'map-pin';
          inner.style.setProperty('--c', cat?.color ?? '#888');
          inner.textContent = cat?.emoji ?? '📍';
          e.el.setAttribute('aria-label', p.name);
        } else {
          inner.className = 'map-cluster' + (n.places.length >= 25 ? ' l' : n.places.length >= 10 ? ' m' : '');
          inner.textContent = String(n.places.length);
          e.el.setAttribute('aria-label', t.map.cluster(n.places.length));
        }
      };

      const make = (node: CNode, at: LL): Entry => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'map-mk';
        b.appendChild(document.createElement('span'));
        const e: Entry = { node, mk: new lib.Marker({ element: b }).setLngLat(at).addTo(m), el: b, cur: at, fl: null, leaving: false, sig: '' };
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (e.leaving) return;
          if (e.node.places.length > 1) zoomInto(e.node);
          else navigate('#/place/' + encodeURIComponent(e.node.id));
        });
        fill(e);
        return e;
      };

      const markSel = () => {
        const s = selectedRef.current;
        entries.current.forEach((e) => e.el.classList.toggle('sel', !!s && e.node.places.some((p) => p.id === s)));
      };

      const reconcile = (structural: boolean) => {
        const idx = indexRef.current;
        if (!idx) return;
        if (!m.getContainer().clientWidth) {
          dirty ||= structural; // hidden pane: wait for a resize
          return;
        }
        structural ||= dirty;
        dirty = false;
        const z = m.getZoom() + 1e-6; // eases can end at 11.9999…
        let lv = level;
        if (lv < 0) lv = clampLevel(Math.floor(z));
        else if (clampLevel(Math.floor(z)) > lv) lv = clampLevel(Math.floor(z));
        else if (clampLevel(Math.floor(z + HYST)) < lv) lv = clampLevel(Math.floor(z + HYST));
        if (lv !== level) {
          level = lv;
          structural = true;
        }
        const anim = structural && activeRef.current && !reduce.matches;

        // nodes inside the viewport padded by half a viewport on every side
        const bb = m.getBounds();
        const w = bb.getEast() - bb.getWest();
        const h = bb.getNorth() - bb.getSouth();
        const want = new Map<string, CNode>();
        for (const n of idx.nodesAt(lv)) {
          if (n.lng >= bb.getWest() - w / 2 && n.lng <= bb.getEast() + w / 2 && n.lat >= bb.getSouth() - h / 2 && n.lat <= bb.getNorth() + h / 2) want.set(n.id, n);
        }

        // where each place currently is on screen (for flying out of / into clusters)
        const prev = new Map<string, Entry>();
        if (anim) for (const e of entries.current.values()) if (!e.leaving) for (const p of e.node.places) if (!prev.has(p.id)) prev.set(p.id, e);

        for (const [id, e] of [...entries.current]) {
          if (e.leaving || want.has(id)) continue;
          if (!anim) {
            e.mk.remove();
            entries.current.delete(id);
            continue;
          }
          e.leaving = true;
          e.el.classList.add('leaving', 'out');
          e.el.setAttribute('aria-hidden', 'true');
          e.el.tabIndex = -1;
          let to = e.cur;
          for (const p of e.node.places) {
            const n = idx.nodeOf(lv, p.id);
            if (n) {
              to = [n.lng, n.lat];
              break;
            }
          }
          go(e, to, true);
        }

        const entering: Entry[] = [];
        for (const n of want.values()) {
          const pos: LL = [n.lng, n.lat];
          const e = entries.current.get(n.id);
          if (e) {
            e.node = n;
            fill(e);
            if (e.leaving) {
              e.leaving = false;
              e.el.classList.remove('leaving', 'out');
              e.el.removeAttribute('aria-hidden');
              e.el.removeAttribute('tabindex');
              go(e, pos, anim);
            } else {
              const to = e.fl ? e.fl.to : e.cur;
              if (to[0] !== pos[0] || to[1] !== pos[1]) go(e, pos, anim);
            }
            continue;
          }
          let start = pos;
          if (anim) for (const p of n.places) {
            const s = prev.get(p.id);
            if (s) {
              start = [...s.cur];
              break;
            }
          }
          const ne = make(n, start);
          entries.current.set(n.id, ne);
          if (anim) {
            ne.el.classList.add('out');
            entering.push(ne);
            if (start !== pos) go(ne, pos, true);
          }
        }
        if (entering.length) {
          void el.current?.offsetWidth; // flush so the fade-in starts from the hidden state
          entering.forEach((e) => e.el.classList.remove('out'));
        }
        markSel();
      };

      const schedule = (structural: boolean) => {
        pendStruct ||= structural;
        if (pend) return;
        pend = requestAnimationFrame(() => {
          pend = 0;
          const s = pendStruct;
          pendStruct = false;
          reconcile(s);
        });
      };
      refresh.current = schedule;
      m.on('move', () => schedule(false));
      m.on('resize', () => schedule(false));

      map.current = m;
      setMl(lib);
      cleanup = () => {
        cancelAnimationFrame(pend);
        cancelAnimationFrame(flRaf);
        mq.removeEventListener('change', onScheme);
        entries.current.forEach((e) => e.mk.remove());
        entries.current.clear();
        refresh.current = () => {};
        m.remove();
        map.current = null;
      };
    });
    return () => {
      dead = true;
      cleanup();
    };
  }, []);

  // rebuild the cluster tree when the shown places change
  const places = filteredPlaces.value;
  const cats = categories.value;
  const selected = selectedPlaceId.value;
  useEffect(() => {
    indexRef.current = buildClusters(places);
    catsRef.current = new Map(cats.map((c) => [c.id, c]));
    refresh.current(true);
  }, [places, cats, ml]);

  // overlay toggle / district filter changes
  useEffect(() => {
    try { localStorage.setItem(OVERLAY_KEY, overlay ? '1' : '0'); } catch { /* storage unavailable */ }
    applyDistricts.current();
  }, [overlay, district, ml]);

  useEffect(() => {
    try { localStorage.setItem(TRANSIT_KEY, transit ? '1' : '0'); } catch { /* storage unavailable */ }
    applyTransit.current();
  }, [transit, ml]);

  // highlight the selected marker (or the cluster holding it)
  useEffect(() => {
    selectedRef.current = selected;
    refresh.current(false);
  }, [selected, ml]);

  // Start view (your location if known, else central Warsaw) while no filter narrows the set; fit to the
  // result only when a narrowing filter is on and changes. Data reloads and drafts never move the map.
  // With a distance limit the set also drifts as the user moves, so the signature only notes the first fix.
  const f = filters.value;
  const narrowed = activeFilterCount(f) > 0 || f.text.trim() !== '';
  const viewSig = JSON.stringify({ ...f, sort: 0 }) + (f.maxKm !== null && userLocation.value ? '@' : '');
  useEffect(() => {
    const m = map.current;
    if (!m || !ml || !active) return;
    m.resize();
    if (appliedSig.current === viewSig) return;
    if (narrowed && !places.length) return; // wait for data (or an empty result)
    const first = appliedSig.current === null;
    appliedSig.current = viewSig;
    if (selected && first) return; // opened on a place: the effect below brings it into view
    const duration = first ? 0 : 600;
    if (!narrowed) {
      const u = userLocation.value;
      if (u && inWarsaw(u.lat, u.lng)) m.easeTo({ center: [u.lng, u.lat], zoom: 13, duration });
      else m.easeTo({ center: CENTER, zoom: 12, duration });
      return;
    }
    const b = new ml.LngLatBounds();
    places.forEach((p) => b.extend([p.lng, p.lat]));
    m.fitBounds(b, {
      padding: { top: 70, bottom: 90, left: 50, right: 50 },
      maxZoom: places.length > 20 ? 11 : 15,
      duration,
    });
  }, [viewSig, active, ml, places.length > 0]);

  // fly to selected place (once the data is there, so a deep link works too)
  useEffect(() => {
    const p = places.find((x) => x.id === selected);
    const m = map.current;
    if (!p || !m) return;
    // 75 px below the top edge, so the place sheet does not cover it
    const up = Math.max(120, m.getContainer().clientHeight / 2 - 75);
    m.easeTo({ center: [p.lng, p.lat], zoom: Math.max(m.getZoom(), 13), offset: [0, -up], duration: 500 });
  }, [selected, ml, places.length > 0]);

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
        <button class={'map-tool' + (transit ? ' on' : '')} aria-pressed={transit} title={transit ? t.map.transitOn : t.map.transitOff} onClick={() => setTransit(!transit)}>
          <Icon name="transit" size={16} />{t.map.transit}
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
