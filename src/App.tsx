import { useEffect, useRef } from 'preact/hooks';
import { allPlaces, data, loadError, closePlace, reload, route, selectedPlaceId, sharePrefill, showToast, toast } from './state';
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
import { startIssueWatcher } from './data/issueStatus';

type Tab = 'map' | 'list' | 'random' | 'add' | 'settings' | 'stats';

function parseRoute(h: string): { tab: Tab; placeId: string | null } {
  const m = h.replace(/^#\/?/, '').split('/');
  if (m[0] === 'place' && m[1]) return { tab: 'map', placeId: decodeURIComponent(m[1]) };
  if (m[0] === 'list' || m[0] === 'random' || m[0] === 'add' || m[0] === 'settings' || m[0] === 'stats') return { tab: m[0], placeId: null };
  return { tab: 'map', placeId: null };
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
  if (!r.placeId) lastTab.current = r.tab;
  const bgTab = r.placeId ? lastTab.current : r.tab;
  selectedPlaceId.value = r.placeId;

  useEffect(() => {
    reload(true);
    startIssueWatcher(() => {
      reload(true);
      showToast(t.issue.rejectedToast, 'err', 9000);
    });
  }, []);

  const showBar = bgTab === 'map' || bgTab === 'list' || bgTab === 'random';
  const place = r.placeId ? allPlaces.value.find((p) => p.id === r.placeId) : undefined;

  return (
    <div class="app">
      {bgTab !== 'settings' && <Notices />}
      {showBar && <TopBar key={bgTab} />}
      <main class="main">
        {!data.value && !loadError.value && <div class="center-msg">{t.loading}</div>}
        {loadError.value && !data.value && (
          <div class="center-msg">
            <p>{t.loadFailed}</p>
            <small>{loadError.value}</small>
            <button class="btn primary" onClick={() => reload(true)}>{t.retry}</button>
          </div>
        )}
        {data.value && (
          <>
            <div class={'pane' + (bgTab === 'map' ? '' : ' hidden')}><MapView active={bgTab === 'map'} /></div>
            {bgTab === 'list' && <ListView />}
            {bgTab === 'random' && <RandomView />}
            {bgTab === 'add' && <AddPlace />}
            {bgTab === 'settings' && <Settings />}
            {bgTab === 'stats' && <Stats />}
          </>
        )}
      </main>
      {r.placeId && data.value && (
        <PlaceSheet place={place} onClose={() => closePlace('#/' + lastTab.current)} />
      )}
      <TabBar current={bgTab === 'settings' || bgTab === 'stats' ? 'settings' : bgTab} />
      {toast.value && <div class={'toast ' + toast.value.kind} role="status">{toast.value.msg}</div>}
    </div>
  );
}
