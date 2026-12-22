import { useState } from 'preact/hooks';
import { allPlaces, categories, leaveOverlay, navigate } from '../state';
import type { Place } from '../types';
import { formatDate, locale, t } from '../i18n';
import { anniversaries, districtBadges, stamps } from '../lib/memories';
import { Icon } from './Icon';
import { Mascot } from './Mascot';

const s_ = t.stats;
const m_ = t.memories;
const FIRST = 12;
const isVisited = (p: Place) => p.visits.length > 0;
const lastVisit = (p: Place) => [...p.visits].sort().pop() ?? '';
const open = (p: Place) => navigate('#/place/' + encodeURIComponent(p.id));
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: '2-digit' });
/** A slight, stable tilt per stamp: -6..6 degrees. */
function tilt(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return (Math.abs(h) % 13) - 6;
}

function PlaceRows({ items, sub }: { items: Place[]; sub: (p: Place) => string }) {
  if (!items.length) return <div class="muted">{s_.none}</div>;
  return (
    <ul class="stat-list">
      {items.map((p) => {
        const cat = categories.value.find((c) => c.id === p.category);
        return (
          <li key={p.id}>
            <button onClick={() => open(p)}>
              <span>{cat?.emoji} {p.name}</span>
              <small class="muted">{sub(p)}</small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The old statistics, tucked away. */
function Numbers({ places }: { places: Place[] }) {
  const perCat = categories.value
    .map((c) => {
      const inCat = places.filter((p) => p.category === c.id);
      return { c, total: inCat.length, visited: inCat.filter(isVisited).length };
    })
    .filter((r) => r.total > 0);

  // Visits per month, last 12 months (oldest → newest).
  const now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString(locale, { month: 'narrow' }), n: 0 };
  });
  for (const p of places) for (const v of p.visits) {
    const m = months.find((x) => v.startsWith(x.key));
    if (m) m.n++;
  }
  const maxM = Math.max(1, ...months.map((m) => m.n));
  const totalVisits = places.reduce((n, p) => n + p.visits.length, 0);

  const never = places
    .filter((p) => p.visits.length === 0)
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt))
    .slice(0, 10);
  const longAgo = places
    .filter((p) => p.visits.length > 0)
    .sort((a, b) => lastVisit(a).localeCompare(lastVisit(b)))
    .slice(0, 10);

  return (
    <>
      <section class="card pad">
        <h3>{s_.perCategory}</h3>
        <div class="stats-bars">
          {perCat.map(({ c, total, visited }) => (
            <div class="stat-row" key={c.id} style={{ '--c': c.color }}>
              <span class="lbl">{c.emoji} {c.name}</span>
              <div class="bar"><i style={{ width: `${(visited / total) * 100}%` }} /></div>
              <span class="num">{s_.visited(visited, total)}</span>
            </div>
          ))}
        </div>
      </section>

      <section class="card pad">
        <h3>{s_.perMonth}</h3>
        <div class="heat">
          {months.map((m) => (
            <div key={m.key} title={`${m.key}: ${m.n}`} style={{ opacity: m.n ? 0.25 + 0.75 * (m.n / maxM) : 0.08 }}>{m.n || ''}</div>
          ))}
        </div>
        <div class="heat-labels">{months.map((m) => <span key={m.key}>{m.label}</span>)}</div>
        <small class="muted">{s_.totalVisits(totalVisits)}</small>
      </section>

      <section class="card pad">
        <h3>{s_.neverVisited}</h3>
        <PlaceRows items={never} sub={(p) => p.district ?? ''} />
      </section>

      {longAgo.length > 0 && (
        <section class="card pad">
          <h3>{s_.longAgo}</h3>
          <PlaceRows items={longAgo} sub={(p) => s_.lastVisit(formatDate(lastVisit(p)))} />
        </section>
      )}
    </>
  );
}

/** #/stats: the stamp book (a stamp per visit), "a year ago" cards, district badges, numbers. */
export function Memories() {
  const places = allPlaces.value;
  const [all, setAll] = useState(false);
  const [numbers, setNumbers] = useState(false);
  const cats = categories.value;
  const book = stamps(places);
  const ann = anniversaries(places, new Date()).slice(0, 3);
  const badges = districtBadges(places);
  const shown = all ? book : book.slice(0, FIRST);

  return (
    <div class="scroll form memories">
      <div class="page-head">
        <button class="icon-btn" onClick={() => leaveOverlay('#/random')} aria-label={t.aria.back}><Icon name="back" /></button>
        <h2 class="page-title">{m_.title}</h2>
      </div>

      {ann.length > 0 && (
        <section class="card pad ann">
          {ann.map((a) => {
            const cat = cats.find((c) => c.id === a.place.category);
            return (
              <button key={a.place.id + a.date} class="ann-row" style={{ '--c': cat?.color ?? '#888' }} onClick={() => open(a.place)}>
                <span class="ann-ago">{m_.ago(a.years)}</span>
                <span class="ann-place"><span class="pin-emoji">{cat?.emoji ?? '📍'}</span><span class="ann-name">{a.place.name}</span><small class="muted">{formatDate(a.date)}</small></span>
              </button>
            );
          })}
        </section>
      )}

      <section class="card pad">
        <div class="sec-head"><h3>{m_.stamps}</h3>{book.length > 0 && <span class="muted">{m_.stampCount(book.length)}</span>}</div>
        {book.length === 0 ? (
          <div class="stamp-empty">
            <Mascot mood="sleepy" size={96} />
            <strong>{m_.emptyTitle}</strong>
            <p class="muted">{m_.emptyHint}</p>
            <button class="btn primary" onClick={() => navigate('#/random')}><Icon name="dice" size={20} />{t.random.go}</button>
          </div>
        ) : (
          <>
            <ul class="stamp-grid">
              {shown.map((s) => {
                const cat = cats.find((c) => c.id === s.place.category);
                return (
                  <li key={s.place.id + s.date}>
                    <button class="stamp-btn" aria-label={`${s.place.name}, ${formatDate(s.date)}`} onClick={() => open(s.place)}>
                      <span class="stamp" style={{ '--c': cat?.color ?? '#888', '--rot': tilt(s.place.id + s.date) + 'deg' }}>
                        <span class="stamp-emoji">{cat?.emoji ?? '📍'}</span>
                        <span class="stamp-date">{shortDate(s.date)}</span>
                      </span>
                      <span class="stamp-name">{s.place.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {!all && book.length > FIRST && <button class="btn" onClick={() => setAll(true)}>{m_.showAll(book.length)}</button>}
          </>
        )}
      </section>

      <section class="card pad">
        <div class="sec-head"><h3>{m_.districts}</h3><span class="muted">{m_.districtsCount(badges.visited)}</span></div>
        <ul class="dist-grid">
          {badges.list.map((b) => (
            <li key={b.name} class={'dist' + (b.n ? ' on' : '')} aria-label={m_.districtAria(b.name, b.n)}>
              <span class="dist-name">{b.name}</span>{b.n > 0 && <b class="dist-n">{b.n}</b>}
            </li>
          ))}
          {badges.outside > 0 && (
            <li class="dist on" aria-label={m_.districtAria(m_.outside, badges.outside)}>
              <span class="dist-name">{m_.outside}</span><b class="dist-n">{badges.outside}</b>
            </li>
          )}
        </ul>
      </section>

      <button class="more-btn numbers-btn" aria-expanded={numbers} aria-controls="memories-numbers" onClick={() => setNumbers(!numbers)}>
        {m_.numbers}<Icon name="chevron" size={18} />
      </button>
      {numbers && <div class="memories-numbers" id="memories-numbers"><Numbers places={places} /></div>}
    </div>
  );
}
