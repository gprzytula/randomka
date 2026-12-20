import { allPlaces, categories, navigate } from '../state';
import type { Place } from '../types';
import { formatDate, locale, t } from '../i18n';

const s_ = t.stats;
const isVisited = (p: Place) => p.visits.length > 0 || p.status === 'visited' || p.status === 'favorite';
const lastVisit = (p: Place) => [...p.visits].sort().pop() ?? '';

function PlaceRows({ items, sub }: { items: Place[]; sub: (p: Place) => string }) {
  if (!items.length) return <div class="muted">{s_.none}</div>;
  return (
    <ul class="stat-list">
      {items.map((p) => {
        const cat = categories.value.find((c) => c.id === p.category);
        return (
          <li key={p.id}>
            <button onClick={() => navigate('#/place/' + encodeURIComponent(p.id))}>
              <span>{cat?.emoji} {p.name}</span>
              <small class="muted">{sub(p)}</small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function Stats() {
  const places = allPlaces.value.filter((p) => p.status !== 'nope');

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
    .filter((p) => p.visits.length === 0 && p.status !== 'visited' && p.status !== 'favorite')
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt))
    .slice(0, 10);
  const longAgo = places
    .filter((p) => p.visits.length > 0)
    .sort((a, b) => lastVisit(a).localeCompare(lastVisit(b)))
    .slice(0, 10);

  return (
    <div class="scroll form">
      <div class="page-head">
        <button class="icon-btn" onClick={() => (history.length > 1 ? history.back() : navigate('#/settings'))} aria-label={t.aria.back}>←</button>
        <h2 class="page-title">{s_.title}</h2>
      </div>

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

      <section class="card pad">
        <h3>{s_.longAgo}</h3>
        <PlaceRows items={longAgo} sub={(p) => s_.lastVisit(formatDate(lastVisit(p)))} />
      </section>
    </div>
  );
}
