import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Place } from '../types';
import { allPlaces, allTags, categories, commit, navigate, settings, sharePrefill, showToast } from '../state';
import { search, reverseDistrict, type Candidate } from '../lib/nominatim';
import { inWarsaw } from '../lib/geo';
import { parseShare } from '../lib/share';
import { normalizeGoogleUrl } from '../lib/googleUrl';
import { findDuplicate, makeId } from '../lib/placeRules';
import { priceLabel } from '../lib/price';
import { t } from '../i18n';
import { Icon } from './Icon';
import { PickMap } from './PickMap';

type Step = 1 | 2 | 3;
interface Loc { lat: number; lng: number; address?: string; district?: string }

// the server's limits (scripts/apply-change.mjs)
const MAX_NAME = 100;
const MAX_ADDRESS = 200;
const MAX_DISTRICT = 60;
const MAX_DESC = 200;
const MAX_TAGS = 20;
const MAX_TAG = 40;
const hasUrl = (s: string) => /https?:\/\//i.test(s);
const toTag = (raw: string) => raw.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-').slice(0, MAX_TAG);
const coordsText = (l: Loc) => `${l.lat.toFixed(5)}, ${l.lng.toFixed(5)}`;

function Duplicate({ dup }: { dup: Place }) {
  return (
    <div class="hint err" role="alert">
      <strong>{t.add.duplicate(dup.name)}</strong>
      <div>{t.add.duplicateHint}</div>
      <div class="btn-row"><button class="btn" onClick={() => navigate('#/place/' + encodeURIComponent(dup.id))}>{t.add.open}</button></div>
    </div>
  );
}

/** Add a place in three steps: find it, confirm the spot, choose a category. */
export function AddPlace() {
  const share = useRef(sharePrefill.value).current;
  const shareLoc: Loc | null = share?.name && share.lat !== undefined && share.lng !== undefined && inWarsaw(share.lat, share.lng)
    ? { lat: share.lat, lng: share.lng, address: share.address?.slice(0, MAX_ADDRESS) }
    : null;
  const cats = categories.value;

  const [step, setStep] = useState<Step>(shareLoc ? 2 : 1);
  const [text, setText] = useState(share ? [share.name, share.address, share.url].filter(Boolean).join('\n') : '');
  const [text2, setText2] = useState('');
  const [name, setName] = useState(shareLoc ? (share?.name ?? '').slice(0, MAX_NAME) : '');
  const [loc, setLoc] = useState<Loc | null>(shareLoc);
  const [category, setCategory] = useState('');
  const [more, setMore] = useState(false);
  const [price, setPrice] = useState<number | null>(null);
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [googleUrl, setGoogleUrl] = useState<string | null>(null); // null = not touched: use the link from step 1
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [dup, setDup] = useState<Place | null>(null);
  const reqId = useRef(0);
  const searched = useRef('');
  const distReq = useRef(0);
  const head = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);

  // ---- what step 1 understood from the text
  const parsed = useMemo(() => (hasUrl(text) ? parseShare({ text }) : null), [text]);
  const link = parsed?.url ? normalizeGoogleUrl(parsed.url) : undefined; // an unsupported link is silently not stored
  const hasCoords = parsed?.lat !== undefined && parsed?.lng !== undefined;
  const coordsOk = !!parsed && hasCoords && inWarsaw(parsed.lat!, parsed.lng!);
  const coordsOut = !!parsed && hasCoords && !coordsOk;
  const needsMore = !!parsed && !parsed.name && !parsed.address && !hasCoords;
  const typedName = (parsed ? (parsed.name ?? text2) : text).replace(/\s+/g, ' ').trim();
  let query = coordsOk ? '' : parsed ? (parsed.address ?? parsed.name ?? text2.trim()) : text.replace(/\s+/g, ' ').trim();
  if (hasUrl(query)) query = ''; // never send a URL to Nominatim

  useEffect(() => {
    sharePrefill.value = null;
    if (shareLoc) placePoint(shareLoc.lat, shareLoc.lng, { address: shareLoc.address });
  }, []);

  useEffect(() => {
    if (firstStep.current) { firstStep.current = false; return; }
    head.current?.focus({ preventScroll: true });
    head.current?.closest('.scroll')?.scrollTo(0, 0);
  }, [step]);

  // debounced Nominatim search (1 s); the client also throttles globally
  useEffect(() => {
    if (step !== 1) return;
    if (query.length < 3) { reqId.current++; searched.current = ''; setCands(null); setBusy(false); return; }
    if (query === searched.current) return;
    const id = ++reqId.current;
    setBusy(true);
    const h = setTimeout(async () => {
      try {
        const r = await search(query);
        if (id === reqId.current) setCands(r);
      } catch { if (id === reqId.current) setCands([]); }
      if (id === reqId.current) { searched.current = query; setBusy(false); }
    }, 1000);
    return () => clearTimeout(h);
  }, [query, step]);

  /** Put the pin somewhere; the district is looked up without blocking, and a late answer for an older point is ignored. */
  function placePoint(lat: number, lng: number, extra: { address?: string; district?: string } = {}) {
    setLoc({ lat, lng, ...extra });
    setDup(null);
    const id = ++distReq.current;
    if (extra.district) return;
    reverseDistrict(lat, lng).then((d) => {
      if (id === distReq.current && d) setLoc((l) => (l && l.lat === lat && l.lng === lng ? { ...l, district: d } : l));
    });
  }

  const pickCandidate = (c: Candidate) => {
    setName((parsed?.name ?? c.name).slice(0, MAX_NAME));
    placePoint(c.lat, c.lng, { address: c.address.slice(0, MAX_ADDRESS), district: c.district?.slice(0, MAX_DISTRICT) });
    setStep(2);
  };
  const goLink = () => {
    if (!parsed || parsed.lat === undefined || parsed.lng === undefined) return;
    if (parsed.name) setName(parsed.name.slice(0, MAX_NAME));
    placePoint(parsed.lat, parsed.lng, { address: parsed.address?.slice(0, MAX_ADDRESS) });
    setStep(2);
  };
  const goMap = () => {
    if (!name.trim() && typedName) setName(typedName.slice(0, MAX_NAME));
    setStep(2);
  };
  const onMapPick = (lat: number, lng: number) => {
    if (!inWarsaw(lat, lng)) return showToast(t.add.outsideWarsaw, 'err');
    placePoint(lat, lng);
  };
  const confirmSpot = () => {
    const d = findDuplicate(allPlaces.value, { name });
    setDup(d);
    if (!d) setStep(3);
  };

  const addTag = (raw: string) => {
    const tag = toTag(raw);
    setTagInput('');
    if (tag && !tags.includes(tag) && tags.length < MAX_TAGS) setTags([...tags, tag]);
  };
  const tagSug = allTags.value.filter((x) => !tags.includes(x) && (!tagInput || x.includes(tagInput.toLowerCase()))).slice(0, 6);

  const urlInput = googleUrl ?? link ?? '';
  const urlNorm = urlInput.trim() ? normalizeGoogleUrl(urlInput) : undefined;
  const urlBad = urlInput.trim() !== '' && !urlNorm && googleUrl !== null; // only what the user typed is an error

  const reset = () => {
    setStep(1); setText(''); setText2(''); setName(''); setLoc(null); setCategory(''); setMore(false); setPrice(null);
    setDescription(''); setTags([]); setTagInput(''); setGoogleUrl(null); setCands(null); setBusy(false); setDup(null);
    searched.current = ''; reqId.current++; distReq.current++;
  };

  const save = () => {
    const n = name.trim().slice(0, MAX_NAME);
    if (!loc || !n || !category || urlBad) return;
    const d = findDuplicate(allPlaces.value, { name: n, googleUrl: urlNorm });
    setDup(d);
    if (d) return;
    const finalTags = [...new Set([...tags, ...(toTag(tagInput) ? [toTag(tagInput)] : [])])].slice(0, MAX_TAGS);
    const by = settings.value.name.trim();
    const place: Place = {
      id: makeId(n, allPlaces.value),
      name: n,
      category,
      tags: finalTags,
      lat: Number(loc.lat.toFixed(6)), lng: Number(loc.lng.toFixed(6)),
      ...(loc.address?.trim() ? { address: loc.address.trim().slice(0, MAX_ADDRESS) } : {}),
      ...(loc.district?.trim() ? { district: loc.district.trim().slice(0, MAX_DISTRICT) } : {}),
      ...(urlNorm ? { googleUrl: urlNorm } : {}),
      ...(price ? { price: price as Place['price'] } : {}),
      ...(description.trim() ? { description: description.trim().slice(0, MAX_DESC) } : {}),
      visits: [], addedAt: new Date().toISOString(),
      ...(by ? { addedBy: by } : {}),
    };
    if (!commit((f) => ({ ...f, places: [...f.places, place] }))) return;
    reset();
    navigate('#/place/' + encodeURIComponent(place.id));
  };

  const needSpot = !loc ? t.add.needLocation : !name.trim() ? t.add.needName : '';

  return (
    <div class="scroll form add-flow">
      <div class="page-head">
        {step > 1 && <button class="icon-btn" onClick={() => setStep((step - 1) as Step)} aria-label={t.aria.back}><Icon name="back" /></button>}
        <h2 class="page-title" ref={head} tabIndex={-1}>{t.add.titles[step - 1]}</h2>
        <div class="steps" role="img" aria-label={t.add.stepOf(step)}>
          <span aria-hidden="true">{t.add.stepOf(step)}</span>
          {[1, 2, 3].map((n) => <i key={n} class={n <= step ? 'on' : ''} />)}
        </div>
      </div>
      {share && step < 3 && <div class="hint ok">{t.add.fromShare}{share.lat !== undefined ? ` · ${t.add.coordsFromLink}` : ''}</div>}

      {step === 1 && (
        <>
          <textarea
            class="add-input"
            rows={2}
            value={text}
            placeholder={t.add.step1Placeholder}
            aria-label={t.add.step1Placeholder}
            autocomplete="off"
            onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
          />
          {needsMore && (
            <>
              <div class="muted">{t.add.linkNeedsName}</div>
              <input value={text2} placeholder={t.add.nameOrAddress} aria-label={t.add.nameOrAddress} autocomplete="off" onInput={(e) => setText2((e.target as HTMLInputElement).value)} />
            </>
          )}
          {coordsOut && <div class="hint err">{t.add.outsideWarsaw}</div>}
          {coordsOk && (
            <>
              <div class="hint ok">{t.add.coordsFromLink}</div>
              <button class="btn primary block" onClick={goLink}>{t.add.next}</button>
            </>
          )}
          {busy && <div class="muted" role="status">{t.add.searching}</div>}
          {cands && !busy && cands.length === 0 && <div class="muted">{t.add.noCandidates}</div>}
          {cands && cands.map((c, i) => (
            <button key={i} class="cand" onClick={() => pickCandidate(c)}>
              <strong>{c.name}</strong>
              <span>{c.address}{c.district ? ` · ${c.district}` : ''}</span>
            </button>
          ))}
          <button class="btn block" onClick={goMap}><Icon name="locate" size={20} />{t.add.pickOnMap}</button>
        </>
      )}

      {step === 2 && (
        <>
          {loc && <div class="muted">{t.add.pickHint}</div>}
          <PickMap point={loc} onPick={onMapPick} />
          {loc && <div class="selected-loc"><Icon name="check" size={18} /><span>{loc.address ?? coordsText(loc)}{loc.district ? ` · ${loc.district}` : ''}</span></div>}
          <label class="field"><span class="field-label">{t.add.name}</span>
            <input value={name} maxLength={MAX_NAME} required aria-required="true" autocomplete="off" onInput={(e) => { setName((e.target as HTMLInputElement).value); setDup(null); }} />
          </label>
          {dup && <Duplicate dup={dup} />}
          {needSpot && <div class="muted" role="status">{needSpot}</div>}
          <button class="btn primary block" disabled={!!needSpot} onClick={confirmSpot}>{t.add.yesHere}</button>
        </>
      )}

      {step === 3 && (
        <>
          <div class="field" role="group" aria-labelledby="add-cat"><span class="field-label" id="add-cat">{t.add.category}</span>
            <div class="chips">
              {cats.map((c) => (
                <button key={c.id} class={'chip' + (category === c.id ? ' on' : '')} aria-pressed={category === c.id} style={{ '--c': c.color }} onClick={() => setCategory(c.id)}>{c.emoji} {c.name}</button>
              ))}
            </div>
          </div>

          <button class="more-btn" aria-expanded={more} aria-controls="add-more" onClick={() => setMore(!more)}>{t.add.more}<Icon name="chevron" size={18} /></button>
          {more && (
            <div class="add-more" id="add-more">
              <div class="field"><span class="field-label">{t.price.label}</span>
                <div class="price-seg" role="group" aria-label={t.price.label}>
                  {[1, 2, 3, 4].map((n) => (
                    <button key={n} class={price === n ? 'on' : ''} aria-pressed={price === n} aria-label={`${t.price.levels[n - 1]} (${priceLabel(n)})`} title={t.price.levels[n - 1]} onClick={() => setPrice(price === n ? null : n)}>
                      {priceLabel(n)}
                    </button>
                  ))}
                </div>
              </div>
              <label class="field"><span class="field-label">{t.place.description}</span>
                <input value={description} maxLength={MAX_DESC} placeholder={t.place.descriptionPlaceholder} onInput={(e) => setDescription((e.target as HTMLInputElement).value)} />
              </label>
              <div class="field"><span class="field-label">{t.add.tags}</span>
                <div class="chips">
                  {tags.map((tg) => <span key={tg} class="chip on static">#{tg}<button class="x" onClick={() => setTags(tags.filter((x) => x !== tg))} aria-label={t.aria.removeTag(tg)}><Icon name="close" size={14} /></button></span>)}
                  <input class="tag-input" value={tagInput} maxLength={MAX_TAG} placeholder={t.place.addTag} aria-label={t.place.addTag}
                    onInput={(e) => setTagInput((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ',') && (e.preventDefault(), addTag(tagInput))} />
                </div>
                <div class="chips">{tagSug.map((s) => <button key={s} class="chip" onClick={() => addTag(s)}>#{s}</button>)}</div>
              </div>
              <label class="field"><span class="field-label">{t.add.googleLink}</span>
                <input type="url" inputMode="url" value={urlInput} placeholder="https://maps.app.goo.gl/…" aria-invalid={urlBad} autocomplete="off" onInput={(e) => setGoogleUrl((e.target as HTMLInputElement).value)} />
                {urlBad && <span class="hint err" role="alert">{t.add.badLink}</span>}
              </label>
            </div>
          )}

          {urlBad && !more && <div class="hint err" role="alert">{t.add.badLink}</div>}
          {dup && <Duplicate dup={dup} />}
          <button class="btn primary block" disabled={!category || urlBad} onClick={save}>{t.add.save}</button>
          {!category && <div class="muted" role="status">{t.add.needCategory}</div>}
        </>
      )}
    </div>
  );
}
