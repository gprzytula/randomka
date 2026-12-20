import { awaitingNotices, dismissFailed, failedNotices } from '../data/issueStatus';
import { t } from '../i18n';

/** Rejected / awaiting-approval notices for submitted changes. */
export function Notices() {
  const failed = failedNotices.value;
  const awaiting = awaitingNotices.value;
  if (!failed.length && !awaiting.length) return null;
  return (
    <div class="notices">
      {failed.map((n) => (
        <div class="hint err notice" role="alert" key={n.ref}>
          <div class="notice-text">
            ✗ {n.summary || t.issue.rejected} — {n.reason || t.issue.noReason}
          </div>
          <div class="notice-actions">
            {n.issueUrl && <a href={n.issueUrl} target="_blank" rel="noopener">{t.issue.open}</a>}
            <button class="notice-x" aria-label={t.issue.dismiss} onClick={() => dismissFailed(n.ref)}>✕</button>
          </div>
        </div>
      ))}
      {awaiting.map((n) => (
        <div class="hint notice" key={n.ref}>
          <div class="notice-text">⏳ {n.summary} — {t.issue.awaiting}</div>
          <div class="notice-actions">
            {n.issueUrl && <a href={n.issueUrl} target="_blank" rel="noopener">{t.issue.open}</a>}
          </div>
        </div>
      ))}
    </div>
  );
}
