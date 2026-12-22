import { useEffect, useRef } from 'preact/hooks';
import { allPlaces, data, loadError, closePlace, reload, route, selectedPlaceId, sharePrefill, shakeEnabled, showToast, toast } from './state';
import { DRAW_ROUTE, reveal, startDraw } from './draw';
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
import { Stats } from './components/Stats';
import { Notices } from './components/Notices';
import { DrawReveal } from './components/DrawReveal';
import { Mascot } from './components/Mascot';
import { startIssueWatcher } from './data/issueStatus';

type Tab = 'map' | 'list' | 'random' | 'add' | 'settings' | 'stats';

function parseRoute(h: string): { tab: Tab; placeId: string | null } {
  const m = h.replace(/^#\/?/, '').split('/');
  if (m[0] === 'place' && m[1]) return { tab: 'map', placeId: decodeURIComponent(m[1]) };
  if (m[0] === 'map' || m[0] === 'list' || m[0] === 'random' || m[0] === 'add' || m[0] === 'settings' || m[0] === 'stats') return { tab: m[0], placeId: null };
  return { tab: 'random', placeId: null };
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
  if (!r.placeId) { lastTab.current = r.tab; lastHash.current = route.value; }
  const bgTab = r.placeId ? lastTab.current : r.tab;
  if (bgTab === 'map') mapMounted.current = true; // maplibre is only loaded once the map tab was shown
  const revealOpen = reveal.value !== null;
  selectedPlaceId.value = r.placeId;

  useEffect(() => {
    reload(true);
    startIssueWatcher(() => {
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
      if (cur === '#/random' && !rv) startDraw();
      else if (cur === DRAW_ROUTE && rv?.phase === 'shown') startDraw();
    });
  }, [shakeEnabled.value]);

  const place = r.placeId ? allPlaces.value.find((p) => p.id === r.placeId) : undefined;

  return (
    <div class="app">
      {bgTab !== 'settings' && <Notices inert={revealOpen} />}
      {showBar && <TopBar key={bgTab} />}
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
            {bgTab === 'settings' && <Settings />}
            {bgTab === 'stats' && <Stats />}
          </>
        )}
      </main>
      {r.placeId && data.value && (
        <PlaceSheet place={place} onClose={() => closePlace(lastHash.current)} />
      )}
      <TabBar current={bgTab === 'settings' || bgTab === 'stats' ? 'settings' : bgTab} inert={revealOpen} />
      <DrawReveal />
      {toast.value && <div class={'toast ' + toast.value.kind} role="status">{toast.value.msg}</div>}
    </div>
  );
}
