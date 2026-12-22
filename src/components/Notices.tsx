import { awaitingNotices, dismissFailed, failedNotices, unsentNotices, type UnsentNotice } from '../data/issueStatus';
import { opsForRef, removePendingRef } from '../data/pending';
import { openChangeIssue } from '../data/issue';
import { rebuild, settings, showToast } from '../state';
import { t } from '../i18n';
import { Icon } from './Icon';

function resend(n: UnsentNotice) {
  // synchronous in the click handler so the browser allows the new tab
  const ops = opsForRef(n.ref);
  if (!ops.length || !openChangeIssue(n.summary, settings.value.name.trim(), ops, t.toast.pasteBody, n.ref)) {
    showToast(t.issue.resendFailed, 'err');
    return;
  }
  unsentNotices.value = unsentNotices.value.filter((x) => x.ref !== n.ref);
}
function discard(n: UnsentNotice) {
  removePendingRef(n.ref);
  unsentNotices.value = unsentNotices.value.filter((x) => x.ref !== n.ref);
  rebuild();
}

/** Rejected / awaiting-approval notices for submitted changes. */
export function Notices({ inert }: { inert?: boolean } = {}) {
  const failed = failedNotices.value;
  const awaiting = awaitingNotices.value;
  const unsent = unsentNotices.value;
  if (!failed.length && !awaiting.length && !unsent.length) return null;
  return (
    <div class="notices" {...({ inert } as object)}>
      {failed.map((n) => (
        <div class="hint err notice" role="alert" key={n.ref}>
          <div class="notice-text">
            <Icon name="warning" size={18} /><span>{n.summary || t.issue.rejected} — {n.reason || t.issue.noReason}. {t.issue.backToDrafts}</span>
          </div>
          <div class="notice-actions">
            {n.issueUrl && <a href={n.issueUrl} target="_blank" rel="noopener">{t.issue.open}</a>}
            <button class="notice-x" aria-label={t.issue.dismiss} onClick={() => dismissFailed(n.ref)}><Icon name="close" size={16} /></button>
          </div>
        </div>
      ))}
      {unsent.map((n) => (
        <div class="hint notice" key={n.ref}>
          <div class="notice-text"><Icon name="send" size={18} /><span>{n.summary} — {t.issue.unsent}</span></div>
          <div class="notice-actions">
            <button class="notice-btn" onClick={() => resend(n)}>{t.issue.send}</button>
            <button class="notice-btn" onClick={() => discard(n)}>{t.issue.discard}</button>
          </div>
        </div>
      ))}
      {awaiting.map((n) => (
        <div class="hint notice" key={n.ref}>
          <div class="notice-text"><Icon name="clock" size={18} /><span>{n.summary} — {t.issue.awaiting}</span></div>
          <div class="notice-actions">
            {n.issueUrl && <a href={n.issueUrl} target="_blank" rel="noopener">{t.issue.open}</a>}
          </div>
        </div>
      ))}
    </div>
  );
}
