import type { Settings } from '../types';

const KEY = 'randomka.settings.v1';

const DEFAULTS: Settings = { owner: '', repo: '', branch: 'main', token: '', login: '', name: '' };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* ignore corrupt storage */
  }
  return { ...DEFAULTS };
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
