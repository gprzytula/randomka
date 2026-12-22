import { useEffect, useRef } from 'preact/hooks';
import { allPlaces, data, loadError, closePlace, leaveOverlay, rebuild, reload, route, selectedPlaceId, sharePrefill, shakeEnabled, showToast, toast } from './state';
import { drafts } from './data/drafts';
import { DRAW_ROUTE, reveal, startDraw } from './draw';
import { duel } from './duel';
import { onShake } from './lib/shake';
import { parseShare } from './lib/share';
import { t } from './i18n';
import { TopBar } from './components/TopBar';
import { TabBar } from './components/TabBar';
import { MapView } from './components/MapView';
import { ListView } from './components/ListView';
import { RandomView } from './components/RandomView';
import { PlaceSheet } from './components/PlaceSheet';
import { AddPlace } from './components/AddPlace';
import { Settings } from './components/Settings';
import { Categories } from './components/Categories';
import { FilterSheet } from './components/FilterSheet';
import { Memories } from './components/Memories';
import { HomeSetup } from './components/HomeSetup';
import { Notices } from './components/Notices';
import { OutboxSheet } from './components/OutboxSheet';
import { OutboxPill } from './components/OutboxPill';
import { DrawReveal } from './components/DrawReveal';
import { DuelOverlay } from './components/Duel';
import { Mascot } from './components/Mascot';
import { startIssueWatcher } from './data/issueStatus';

type Tab = 'map' | 'list' | 'random' | 'add' | 'settings' | 'stats';

interface Parsed { tab: Tab; placeId: string | null; changes: boolean; filters: boolean; categories: boolean; home: boolean }

function parseRoute(h: string): Parsed {
  const m = h.replace(/^#\/?/, '').split('/');
  const r: Parsed = { tab: 'random', placeId: null, changes: false, filters: false, categories: false, home: false };
  if (m[0] === 'place' && m[1]) return { ...r, tab: 'map', placeId: decodeURIComponent(m[1]) };
  if (m[0] === 'changes') return { ...r, tab: 'map', changes: true };
  if (m[0] === 'map' || m[0] === 'list') return { ...r, tab: m[0], filters: m[1] === 'filters' };
  if (m[0] === 'settings') return { ...r, tab: 'settings', categories: m[1] === 'categories', home: m[1] === 'home' };
  if (m[0] === 'random' || m[0] === 'add' || m[0] === 'stats') return { ...r, tab: m[0] };
  return r;
}

// Handle the Android share target once, before first render.
(function consumeShare() {
  const q = new URLSearchParams(location.search);
  if (q.has('title') || q.has('text') || q.has('url')) {
    sharePrefill.value = parseShare({ title: q.get('title'), text: q.get('text'), url: q.get('url') });
    history.replaceState(null, '', location.pathname + '#/add');
    route.value = '#/add';
  }
})();

export function App() {
  const r = parseRoute(route.value);
  const lastTab = useRef<Tab>('map');
  const lastHash = useRef('#/map');
  const mapMounted = useRef(false);
  const overlay = !!(r.placeId || r.changes); // sheets keep the last tab behind them
  if (!overlay) { lastTab.current = r.tab; lastHash.current = r.filters ? '#/' + r.tab : route.value; } // never come back to the filters route
  const bgTab = overlay ? lastTab.current : r.tab;
  if (bgTab === 'map') mapMounted.current = true; // maplibre is only loaded once the map tab was shown
  const revealOpen = reveal.value !== null || duel.value !== null; // a full-screen overlay is open
  selectedPlaceId.value = r.placeId;

  useEffect(() => {
    reload(true);
    startIssueWatcher(() => {
      rebuild();
      reload(true);
      showToast(t.issue.rejectedToast, 'err', 9000);
    });
  }, []);

  const showBar = bgTab === 'map' || bgTab === 'list';
  // shake to draw: on the home screen and in the reveal, but not while rolling or with a sheet open
  useEffect(() => {
    if (!shakeEnabled.value) return;
    return onShake(() => {
      const cur = route.peek();
      const rv = reveal.peek();
      if (duel.peek()) return;
      if (cur === '#/random' && !rv) startDraw();
      else if (cur === DRAW_ROUTE && rv?.phase === 'shown') startDraw();
    });
  }, [shakeEnabled.value]);

  const floatPill = !revealOpen && !r.filters && drafts.value.length > 0 && (bgTab === 'map' || bgTab === 'list' || bgTab === 'stats');
  const place = r.placeId ? allPlaces.value.find((p) => p.id === r.placeId) : undefined;

  return (
    <div class={'app' + (floatPill ? ' has-pill' : '')}>
      {bgTab !== 'settings' && <Notices inert={revealOpen} />}
      {showBar && <TopBar key={bgTab} tab={bgTab as 'map' | 'list'} filtersOpen={r.filters} />}
      <main class="main" {...({ inert: revealOpen } as object)}>
        {!data.value && !loadError.value && <div class="center-msg"><Mascot mood="idle" />{t.loading}</div>}
        {loadError.value && !data.value && (
          <div class="center-msg">
            <Mascot mood="confused" />
            <p>{t.loadFailed}</p>
            <small>{loadError.value}</small>
            <button class="btn primary" onClick={() => reload(true)}>{t.retry}</button>
          </div>
        )}
        {data.value && (
          <>
            {mapMounted.current && <div class={'pane' + (bgTab === 'map' ? '' : ' hidden')}><MapView active={bgTab === 'map'} /></div>}
            {bgTab === 'list' && <ListView />}
            {bgTab === 'random' && <RandomView />}
            {bgTab === 'add' && <AddPlace />}
            {bgTab === 'settings' && (r.categories ? <Categories /> : r.home ? <HomeSetup /> : <Settings />)}
            {bgTab === 'stats' && <Memories />}
          </>
        )}
      </main>
      {r.placeId && data.value && (
        <PlaceSheet place={place} onClose={() => closePlace(lastHash.current)} />
      )}
      {r.changes && data.value && <OutboxSheet onClose={() => leaveOverlay(lastHash.current)} />}
      {r.filters && data.value && <FilterSheet onClose={() => leaveOverlay('#/' + r.tab)} />}
      {floatPill && <OutboxPill variant="float" />}
      <TabBar current={bgTab === 'stats' ? 'random' : bgTab} inert={revealOpen} />
      <DrawReveal />
      <DuelOverlay />
      {toast.value && <div class={'toast ' + toast.value.kind} role="status">{toast.value.msg}</div>}
    </div>
  );
}
