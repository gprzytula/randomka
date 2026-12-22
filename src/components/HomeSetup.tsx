import { useEffect, useState } from 'preact/hooks';
import { homeLocation, leaveOverlay, locationState, showToast, startLocation, userLocation } from '../state';
import { drawMood, homeIntent } from '../draw';
import { coarsePoint, inWarsaw } from '../lib/geo';
import { t } from '../i18n';
import { Icon } from './Icon';
import { PickMap } from './PickMap';

const h_ = t.homePage;

/** #/settings/home: where "near home" is measured from. Kept on this phone only; never sent anywhere. */
export function HomeSetup() {
  const [pt, setPt] = useState(homeLocation.peek());
  const [wantLoc, setWantLoc] = useState(false); // only a press of the button may move the pin
  const loc = userLocation.value;
  const ls = locationState.value;
  const saved = homeLocation.value;

  useEffect(() => () => { homeIntent.value = false; }, []); // leaving without saving drops the intent
  useEffect(() => {
    if (!wantLoc) return;
    if (ls === 'denied') return setWantLoc(false);
    if (!loc) return;
    setWantLoc(false);
    if (inWarsaw(loc.lat, loc.lng)) setPt(coarsePoint(loc));
    else showToast(t.add.outsideWarsaw, 'err');
  }, [wantLoc, loc?.lat, loc?.lng, ls]);

  const pick = (lat: number, lng: number) => {
    if (!inWarsaw(lat, lng)) return showToast(t.add.outsideWarsaw, 'err');
    setPt(coarsePoint({ lat, lng }));
  };
  const useMine = () => { setWantLoc(true); startLocation(); };
  const done = (fallback: string) => leaveOverlay(fallback);
  const save = () => {
    if (!pt) return;
    if (!inWarsaw(pt.lat, pt.lng)) return showToast(t.add.outsideWarsaw, 'err');
    homeLocation.value = { lat: pt.lat, lng: pt.lng };
    const intent = homeIntent.peek();
    homeIntent.value = false;
    if (intent) drawMood.value = 'home';
    done(intent ? '#/random' : '#/settings');
  };
  const remove = () => {
    homeLocation.value = null;
    done('#/settings');
  };

  return (
    <div class="scroll form">
      <div class="page-head">
        <button class="icon-btn" onClick={() => done('#/settings')} aria-label={t.aria.back}><Icon name="back" /></button>
        <h2 class="page-title">{h_.title}</h2>
      </div>
      <div class="muted">{h_.hint}</div>
      <PickMap zoom={14} point={pt} onPick={pick} />
      {!pt && <div class="muted">{h_.pick}</div>}
      <button class="btn block" disabled={wantLoc && ls === 'locating'} onClick={useMine}><Icon name="locate" size={20} />{wantLoc && ls === 'locating' ? t.locating : h_.useLocation}</button>
      <div class="btn-row">
        <button class="btn primary grow" disabled={!pt} onClick={save}>{h_.save}</button>
        {saved && <button class="btn danger grow" onClick={remove}><Icon name="trash" size={18} />{h_.remove}</button>}
      </div>
    </div>
  );
}
