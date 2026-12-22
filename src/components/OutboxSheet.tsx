import { useState } from 'preact/hooks';
import { drafts } from '../data/drafts';
import { categories, discardDrafts, lookupPlaces, removeDraft, sendDrafts } from '../state';
import { describeOp } from '../lib/describe';
import { t } from '../i18n';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { Mascot } from './Mascot';

/** The changes saved on this phone, to be sent to GitHub as one issue. */
export function OutboxSheet({ onClose }: { onClose: () => void }) {
  const [sent, setSent] = useState(false);
  const list = drafts.value;
  const places = lookupPlaces();
  const send = () => { if (sendDrafts()) setSent(true); };
  const discard = () => { if (confirm(t.outbox.confirmDiscard)) discardDrafts(); };
  return (
    <BottomSheet
      onClose={onClose}
      label={t.outbox.title}
      footer={list.length > 0 && (
        <>
          <button class="btn primary block" onClick={send}><Icon name="send" size={20} />{t.outbox.send}</button>
          <button class="btn ghost block" onClick={discard}>{t.outbox.discardAll}</button>
        </>
      )}
    >
      {(requestClose) => list.length === 0 ? (
        <div class="outbox-empty">
          <Mascot mood={sent ? 'idle' : 'happy'} size={72} />
          <p role="status">{sent ? t.outbox.sent : t.outbox.nothing}</p>
          <button class="btn" onClick={requestClose}>{t.place.close}</button>
        </div>
      ) : (
        <div class="sheet-body">
          <h2>{t.outbox.title}</h2>
          <div class="muted">{t.outbox.hint}</div>
          <ul class="outbox-list">
            {list.map((op, i) => {
              const line = describeOp(op, places, categories.value);
              return (
                <li key={i}>
                  <span>{line}</span>
                  <button class="icon-btn" aria-label={t.outbox.remove(line)} onClick={() => removeDraft(i)}><Icon name="close" size={18} /></button>
                </li>
              );
            })}
          </ul>
          {list.length > 100 && <div class="muted">{t.outbox.more(100)}</div>}
        </div>
      )}
    </BottomSheet>
  );
}
