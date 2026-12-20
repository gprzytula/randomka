import { useState } from 'preact/hooks';
import { allPlaces, categories, commit, data, navigate, reload, settings, showToast } from '../state';
import { getLogin, isConfigured } from '../data/github';
import type { Category } from '../types';
import { t, lang, setLang, type Lang } from '../i18n';

const PALETTE = ['#D7263D', '#C2338A', '#2B7BB9', '#2E9E6B', '#E07B1F', '#7B52C9', '#0F9CA8', '#8A6D3B'];
const s_ = t.settings_;

export function Settings() {
  const cur = settings.value;
  const [f, setF] = useState(cur);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const connected = isConfigured(cur) && !!cur.login;

  async function test() {
    setBusy(true);
    setMsg(null);
    const next = { ...f, owner: f.owner.trim(), repo: f.repo.trim(), branch: f.branch.trim() || 'main', token: f.token.trim() };
    try {
      const login = await getLogin(next);
      settings.value = { ...next, login };
      setF({ ...next, login });
      setMsg({ ok: true, text: s_.connected(login) });
      reload(true);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  }
  function disconnect() {
    const n = { ...cur, token: '', login: '' };
    settings.value = n;
    setF(n);
    setMsg(null);
  }

  const edit = isConfigured(cur);
  const upCat = (id: string, patch: Partial<Category>) =>
    commit(`category: ${id}`, (d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const delCat = (id: string) => commit(`delete category: ${id}`, (d) => ({ ...d, categories: d.categories.filter((c) => c.id !== id) }));
  const addCat = () => {
    let id = 'category';
    for (let i = 2; categories.value.some((c) => c.id === id); i++) id = `category-${i}`;
    commit(`add category: ${id}`, (d) => ({
      ...d,
      categories: [...d.categories, { id, name: s_.newCategoryName, emoji: '📍', color: PALETTE[d.categories.length % PALETTE.length] }],
    }));
  };

  function exportJson() {
    const blob = new Blob([JSON.stringify(data.value, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'places.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const field = (k: 'owner' | 'repo' | 'branch' | 'token', label: string, type: 'text' | 'password' = 'text') => (
    <label class="field"><span class="field-label">{label}</span>
      <input type={type as 'text'} autocomplete="off" autocapitalize="off" value={f[k]} onInput={(e) => setF({ ...f, [k]: (e.target as HTMLInputElement).value })} />
    </label>
  );

  return (
    <div class="scroll form">
      <div class="page-head"><button class="icon-btn" onClick={() => history.length > 1 ? history.back() : navigate('#/map')} aria-label={t.aria.back}>←</button><h2 class="page-title">{s_.title}</h2></div>

      <section class="card pad">
        <label class="field"><span class="field-label">{s_.language}</span>
          <select value={lang} onChange={(e) => setLang((e.target as HTMLSelectElement).value as Lang)}>
            <option value="pl">Polski</option>
            <option value="en">English</option>
          </select>
        </label>
      </section>

      <section class="card pad">
        <h3>{s_.github}</h3>
        {connected && <div class="hint ok">{s_.connected(cur.login)}</div>}
        {field('owner', s_.owner)}
        {field('repo', s_.repo)}
        {field('branch', s_.branch)}
        {field('token', s_.token, 'password')}
        <small class="muted">{s_.tokenHelp}</small>
        <a class="link" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">{s_.createToken} ↗</a>
        {msg && <div class={'hint ' + (msg.ok ? 'ok' : 'err')}>{msg.text}</div>}
        <div class="btn-row">
          <button class="btn primary" disabled={busy || !f.token || !f.owner || !f.repo} onClick={test}>{busy ? s_.testing : s_.test}</button>
          {cur.token && <button class="btn ghost" onClick={disconnect}>{s_.disconnect}</button>}
        </div>
      </section>

      <section class="card pad">
        <h3>{s_.categories}</h3>
        {!edit && <div class="hint">{t.readOnlyHint}</div>}
        {categories.value.map((c) => {
          const used = allPlaces.value.some((p) => p.category === c.id);
          return (
            <div class="cat-row" key={c.id}>
              <input class="emoji-in" value={c.emoji} disabled={!edit} maxLength={4} onChange={(e) => upCat(c.id, { emoji: (e.target as HTMLInputElement).value || '📍' })} />
              <input class="name-in" value={c.name} disabled={!edit} onChange={(e) => upCat(c.id, { name: (e.target as HTMLInputElement).value.trim() || c.name })} />
              <select class="color-in" value={c.color} disabled={!edit} style={{ background: c.color }} onChange={(e) => upCat(c.id, { color: (e.target as HTMLSelectElement).value })}>
                {PALETTE.map((p) => <option key={p} value={p} style={{ background: p }}>{p}</option>)}
                {!PALETTE.includes(c.color) && <option value={c.color}>{c.color}</option>}
              </select>
              <button class="icon-btn" disabled={!edit || used} title={used ? s_.deleteBlocked : t.place.delete} onClick={() => delCat(c.id)}>🗑</button>
            </div>
          );
        })}
        <button class="btn" disabled={!edit} onClick={addCat}>＋ {s_.addCategory}</button>
      </section>

      <section class="card pad">
        <h3>{s_.data}</h3>
        <div class="btn-row">
          <button class="btn" onClick={exportJson}>{s_.export}</button>
          <button class="btn" onClick={() => reload()}>{s_.reload}</button>
        </div>
        <small class="muted">{s_.version}: {__BUILD_TIME__}</small>
      </section>
    </div>
  );
}
