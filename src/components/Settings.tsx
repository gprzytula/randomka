import { useState } from 'preact/hooks';
import { data, homeLocation, leaveOverlay, navigate, rebuild, reload, settings, shakeEnabled, showToast, weatherDefault } from '../state';
import { Notices } from './Notices';
import { requestShakePermission, shakeSupported } from '../lib/shake';
import { clearPending, pendingCount } from '../data/pending';
import { t, lang, setLang, type Lang } from '../i18n';
import { Icon } from './Icon';
import { OutboxPill } from './OutboxPill';

const s_ = t.settings_;

export function Settings() {
  const [name, setName] = useState(settings.peek().name);
  async function toggleShake(on: boolean) {
    if (!on) { shakeEnabled.value = false; return; }
    if (!shakeSupported()) return showToast(s_.shakeUnsupported, 'err');
    if (await requestShakePermission()) shakeEnabled.value = true;
    else showToast(s_.shakeDenied, 'err');
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(data.value, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'places.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div class="scroll form">
      <div class="page-head"><button class="icon-btn" onClick={() => leaveOverlay('#/random')} aria-label={t.aria.back}><Icon name="back" /></button><h2 class="page-title">{s_.title}</h2></div>

      <section class="card pad">
        <label class="field"><span class="field-label">{s_.language}</span>
          <select value={lang} onChange={(e) => setLang((e.target as HTMLSelectElement).value as Lang)}>
            <option value="pl">Polski</option>
            <option value="en">English</option>
          </select>
        </label>
      </section>

      <section class="card pad">
        <label class="toggle row-toggle">
          <input type="checkbox" checked={shakeEnabled.value} onChange={(e) => toggleShake((e.target as HTMLInputElement).checked)} />
          <span>{s_.shake}</span>
        </label>
        <small class="muted">{s_.shakeHelp}</small>
        <label class="toggle row-toggle">
          <input type="checkbox" checked={weatherDefault.value} onChange={(e) => (weatherDefault.value = (e.target as HTMLInputElement).checked)} />
          <span>{s_.weather}</span>
        </label>
        <small class="muted">{s_.weatherHelp}</small>
        <label class="field"><span class="field-label">{s_.name}</span>
          <input type="text" autocomplete="off" maxLength={40} value={name} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setName(v); settings.value = { ...settings.value, name: v.trim() }; }} />
        </label>
        <small class="muted">{s_.nameHelp}</small>
      </section>

      <button class="btn row-link" onClick={() => navigate('#/settings/categories')}>
        <span>{s_.categories}</span><Icon name="chevron" size={18} />
      </button>

      <button class="btn row-link" onClick={() => navigate('#/settings/home')}>
        <span>{s_.home} <small class="muted">· {homeLocation.value ? s_.homeSet : s_.homeUnset}</small></span><Icon name="chevron" size={18} />
      </button>

      <section class="card pad">
        <h3>{s_.data}</h3>
        <Notices />
        <OutboxPill variant="inline" />
        {pendingCount.value > 0 && (
          <>
            <div class="hint">{s_.pending(pendingCount.value)}</div>
            <button class="btn ghost" onClick={() => { clearPending(); rebuild(); }}>{s_.clearPending}</button>
          </>
        )}
        <div class="btn-row">
          <button class="btn" onClick={exportJson}>{s_.export}</button>
          <button class="btn" onClick={() => reload()}>{s_.reload}</button>
        </div>
        <small class="muted">{s_.version}: {__BUILD_TIME__}</small>
      </section>
    </div>
  );
}
