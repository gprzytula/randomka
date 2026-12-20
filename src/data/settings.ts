import type { Settings } from '../types';

const KEY = 'randomka.settings.v1';

const DEFAULTS: Settings = { name: '' };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const j = JSON.parse(raw);
      const s: Settings = { name: typeof j?.name === 'string' ? j.name : '' };
      // Old versions stored a GitHub token here: rewrite without it.
      if (j && Object.keys(j).some((k) => k !== 'name')) saveSettings(s);
      return s;
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { ...DEFAULTS };
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify({ name: s.name }));
}
