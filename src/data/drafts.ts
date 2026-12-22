import { signal } from '@preact/signals';
import type { Op } from '../lib/changes';

/** Changes saved on this phone and not sent yet. They never expire. */
const KEY = 'randomka.drafts.v1';
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

function validOp(o: unknown): o is Op {
  if (!isObj(o) || !isStr(o.op)) return false;
  switch (o.op) {
    case 'add-place': return isObj(o.place) && isStr(o.place.id);
    case 'update-place': return isStr(o.id) && (o.set === undefined || isObj(o.set)) && (o.unset === undefined || Array.isArray(o.unset));
    case 'delete-place': return isStr(o.id);
    case 'rate': return isStr(o.id) && isStr(o.who) && (o.rating === null || isObj(o.rating));
    case 'visit': return isStr(o.id) && isStr(o.date) && /^\d{4}-\d{2}-\d{2}$/.test(o.date) && (o.remove === undefined || o.remove === true);
    case 'set-categories': return Array.isArray(o.categories);
    case 'set-modes': return Array.isArray(o.modes);
    default: return false;
  }
}

function read(): Op[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(validOp) : [];
  } catch {
    return [];
  }
}

export const drafts = signal<Op[]>(read());

/** Replace the list of drafts and persist it. */
export function setDrafts(list: Op[]) {
  drafts.value = list;
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Another tab changed the drafts: reload them and let `cb` rebuild the view. */
export function onDraftsChangedElsewhere(cb: () => void) {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY && e.key !== null) return;
    drafts.value = read();
    cb();
  });
}
