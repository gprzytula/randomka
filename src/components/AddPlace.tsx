import { useEffect, useRef, useState } from 'preact/hooks';
import type * as maplibregl from 'maplibre-gl';
import { loadMaplibre, currentStyle, type ML } from '../lib/maplibre';
import type { Place } from '../types';
import { allPlaces, allTags, categories, commit, navigate, settings, sharePrefill, showToast } from '../state';
import { search, reverseDistrict, type Candidate } from '../lib/nominatim';
import { CENTER, MAX_BOUNDS, haversineKm, inWarsaw } from '../lib/geo';
import { norm } from '../lib/filter';
import { t } from '../i18n';
import { Icon } from './Icon';

const slug = (s: string) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'place';
const rand4 = () => Math.random().toString(36).slice(2, 6).padEnd(4, '0');

interface Loc { lat: number; lng: number; address?: string; district?: string }

function PickMap({ onPick, point }: { onPick: (lat: number, lng: number) => void; point: Loc | null }) {
  const el = useRef<HTMLDivElement>(null);
  const mk = useRef<maplibregl.Marker | null>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [ml, setMl] = useState<ML | null>(null);
  useEffect(() => {
    let dead = false;
    let cleanup = () => {};
    loadMaplibre().then((lib) => {
      if (dead || !el.current) return;
      const m = new lib.Map({
        container: el.current, style: currentStyle(),
        center: point ? [point.lng, point.lat] : CENTER, zoom: point ? 15 : 11, maxBounds: MAX_BOUNDS,
        attributionControl: { compact: true },
        dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0,
      });
      m.touchZoomRotate.disableRotation();
      m.keyboard.disableRotation();
      m.on('click', (e) => onPick(e.lngLat.lat, e.lngLat.lng));
      map.current = m;
      setMl(lib);
      cleanup = () => { m.remove(); map.current = null; };
    });
    return () => { dead = true; cleanup(); };
  }, []);
  useEffect(() => {
    if (!point || !map.current || !ml) return;
    if (!mk.current) mk.current = new ml.Marker({ color: '#D7263D' }).setLngLat([point.lng, point.lat]).addTo(map.current);
    else mk.current.setLngLat([point.lng, point.lat]);
  }, [point?.lat, point?.lng, ml]);
  return <div ref={el} class="pick-map" />;
}

export function AddPlace() {
  const share = useRef(sharePrefill.value).current;
  const cats = categories.value;
  const [name, setName] = useState(share?.name ?? '');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(cats[0]?.id ?? '');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [googleUrl, setGoogleUrl] = useState(share?.url ?? '');
  const [query, setQuery] = useState(share?.address ?? share?.name ?? '');
  const [loc, setLoc] = useState<Loc | null>(share?.lat !== undefined && share?.lng !== undefined ? { lat: share.lat, lng: share.lng } : null);
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [dupOf, setDupOf] = useState<Place | null>(null);
  const skipSearch = useRef(!!loc);
  const reqId = useRef(0);

  useEffect(() => { sharePrefill.value = null; }, []);

  // debounced Nominatim search (1 s), the client also throttles globally
  useEffect(() => {
    if (skipSearch.current) { skipSearch.current = false; return; }
    const q = query.trim();
    if (q.length < 3) { setCands(null); return; }
    const id = ++reqId.current;
    setBusy(true);
    const h = setTimeout(async () => {
      try {
        const r = await search(q);
        if (id === reqId.current) setCands(r);
      } catch { if (id === reqId.current) setCands([]); }
      if (id === reqId.current) setBusy(false);
    }, 1000);
    return () => clearTimeout(h);
  }, [query]);

  const pickCandidate = (c: Candidate) => {
    setLoc({ lat: c.lat, lng: c.lng, address: c.address, district: c.district });
    if (!name.trim()) setName(c.name);
    setCands(null);
    skipSearch.current = true;
  };

  const pickOnMap = async (lat: number, lng: number) => {
    if (!inWarsaw(lat, lng)) { showToast(t.add.outsideWarsaw, 'err'); return; }
    setLoc({ lat, lng });
    const district = await reverseDistrict(lat, lng);
    setLoc((l) => (l && l.lat === lat ? { ...l, district } : l));
  };

  const addTag = (raw: string) => {
    const tag = raw.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-');
    setTagInput('');
    if (tag && !tags.includes(tag)) setTags([...tags, tag]);
  };

  const findDup = (): Place | null => {
    const n = norm(name.trim());
    return allPlaces.value.find((p) =>
      (googleUrl.trim() && p.googleUrl === googleUrl.trim()) ||
      (loc && norm(p.name) === n && haversineKm(p, loc) <= 0.15)) ?? null;
  };

  async function save(force = false) {
    setErr('');
    if (!name.trim()) return setErr(t.add.needName);
    if (!loc) return setErr(t.add.needLocation);
    if (!force) {
      const d = findDup();
      if (d) { setDupOf(d); return; }
    }
    setSaving(true);
    const place: Place = {
      id: `${slug(name)}-${rand4()}`,
      name: name.trim(),
      category,
      tags: [...new Set([...tags, ...(tagInput.trim() ? [tagInput.trim().toLowerCase()] : [])])],
      lat: loc.lat, lng: loc.lng,
      ...(loc.address ? { address: loc.address } : {}),
      ...(loc.district ? { district: loc.district } : {}),
      ...(googleUrl.trim() ? { googleUrl: googleUrl.trim() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
      visits: [], addedAt: new Date().toISOString(),
      ...(settings.value.name.trim() ? { addedBy: settings.value.name.trim() } : {}),
    };
    const ok = await commit(`add: ${place.name}`, (f) => ({ ...f, places: [...f.places, place] }), t.toast.added);
    setSaving(false);
    if (ok) navigate('#/place/' + encodeURIComponent(place.id));
  }

  const tagSug = allTags.value.filter((x) => !tags.includes(x) && (!tagInput || x.includes(tagInput.toLowerCase()))).slice(0, 6);

  return (
    <div class="scroll form">
      <h2 class="page-title">{t.add.title}</h2>
      {share && <div class="hint ok">{t.add.fromShare}{share.lat !== undefined ? ` · ${t.add.coordsFromLink}` : ''}</div>}

      <label class="field"><span class="field-label">{t.add.name}</span>
        <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      </label>

      <div class="field"><span class="field-label">{t.add.category}</span>
        <div class="chips">
          {cats.map((c) => (
            <button key={c.id} class={'chip' + (category === c.id ? ' on' : '')} style={{ '--c': c.color }} onClick={() => setCategory(c.id)}>{c.emoji} {c.name}</button>
          ))}
        </div>
      </div>

      <div class="field"><span class="field-label">{t.add.tags}</span>
        <div class="chips">
          {tags.map((tg) => <span key={tg} class="chip on static">#{tg}<button class="x" onClick={() => setTags(tags.filter((x) => x !== tg))} aria-label={t.aria.removeTag(tg)}><Icon name="close" size={14} /></button></span>)}
          <input class="tag-input" value={tagInput} placeholder={t.place.addTag}
            onInput={(e) => setTagInput((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ',') && (e.preventDefault(), addTag(tagInput))} />
        </div>
        <div class="chips">{tagSug.map((s) => <button key={s} class="chip" onClick={() => addTag(s)}>#{s}</button>)}</div>
      </div>

      <div class="field"><span class="field-label">{t.add.location}</span>
        <input type="search" value={query} placeholder={t.add.searchPlaceholder} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
        {busy && <div class="muted">{t.add.searching}</div>}
        {cands && !busy && cands.length === 0 && <div class="muted">{t.add.noCandidates}</div>}
        {cands && cands.map((c, i) => (
          <button key={i} class="cand" onClick={() => pickCandidate(c)}>
            <strong>{c.name}</strong>
            <span>{c.address}{c.district ? ` · ${c.district}` : ''}</span>
          </button>
        ))}
        <button class="btn" onClick={() => setPickMode(!pickMode)}><Icon name="locate" size={20} />{t.add.pickOnMap}</button>
        {pickMode && (<><div class="muted">{t.add.pickHint}</div><PickMap point={loc} onPick={pickOnMap} /></>)}
        {loc && (
          <div class="selected-loc"><Icon name="check" size={18} /><span>{t.add.selected}: {loc.address ?? `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`}{loc.district ? ` · ${loc.district}` : ''}</span></div>
        )}
      </div>

      <label class="field"><span class="field-label">{t.place.description}</span>
        <input value={description} maxLength={200} placeholder={t.place.descriptionPlaceholder} onInput={(e) => setDescription((e.target as HTMLInputElement).value)} />
      </label>

      <label class="field"><span class="field-label">{t.add.googleLink}</span>
        <input type="url" inputMode="url" value={googleUrl} placeholder="https://maps.app.goo.gl/…" onInput={(e) => setGoogleUrl((e.target as HTMLInputElement).value)} />
      </label>

      {err && <div class="hint err">{err}</div>}
      {dupOf && (
        <div class="hint err">
          {t.add.duplicate(dupOf.name)}
          <div class="btn-row">
            <button class="btn" onClick={() => navigate('#/place/' + encodeURIComponent(dupOf.id))}>{t.random.open}</button>
            <button class="btn danger" onClick={() => { setDupOf(null); save(true); }}>{t.add.saveAnyway}</button>
          </div>
        </div>
      )}
      <button class="btn primary block" disabled={saving} onClick={() => save()}>{saving ? t.add.saving : t.add.save}</button>
    </div>
  );
}
