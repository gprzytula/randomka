import type { Category, Place } from '../types';
import type { Op } from './changes';
import { formatDate, t } from '../i18n';

/** One human line for a change. `places` should also contain deleted places (use the server base). */
export function describeOp(op: Op, places: Place[], _categories: Category[]): string {
  const d = t.describe;
  const name = (id: string) => places.find((p) => p.id === id)?.name ?? id;
  switch (op.op) {
    case 'add-place': return d.added(op.place.name);
    case 'delete-place': return d.removed(name(op.id));
    case 'visit': return (op.remove ? d.visitUndone : d.visit)(name(op.id), formatDate(op.date));
    case 'rate': return (op.rating ? d.rated : d.ratingRemoved)(name(op.id));
    case 'update-place': {
      const keys = [...new Set([...Object.keys(op.set ?? {}), ...(op.unset ?? [])].map((k) => d.fields[k] ?? k))];
      return d.changed(name(op.id), keys.join(', '));
    }
    case 'set-categories': return d.categories;
    case 'set-modes': return d.modes;
  }
}
