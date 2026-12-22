import { drafts } from '../data/drafts';
import { navigate } from '../state';
import { t } from '../i18n';
import { Icon } from './Icon';

/** "3 changes to send": opens the changes sheet. Renders nothing without drafts. */
export function OutboxPill({ variant }: { variant: 'float' | 'head' | 'inline' }) {
  const n = drafts.value.length;
  if (!n) return null;
  const full = t.outbox.pill(n);
  return (
    <button class={'outbox-pill ' + variant} aria-label={full} onClick={() => navigate('#/changes')}>
      <Icon name="send" size={18} /><span>{variant === 'head' ? t.outbox.pillShort(n) : full}</span>
    </button>
  );
}
