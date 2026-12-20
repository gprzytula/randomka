import { signal } from '@preact/signals';
import { REPO_NAME, REPO_OWNER } from './repo';
import { pendingRefs, removePendingRef, newestPendingAt, oldestPendingAt } from './pending';
import { classifyIssue, findIssueForRef, reasonFromComments, type GhComment, type GhIssue } from '../lib/issueMatch';

export interface FailedNotice {
  ref: string;
  summary: string;
  reason: string;
  issueUrl: string;
  at: number;
}
export interface AwaitingNotice {
  ref: string;
  summary: string;
  issueUrl: string;
}

const KEY = 'randomka.failed.v1';
const MAX_KEEP = 10;
const MAX_AGE = 7 * 24 * 3600 * 1000;
const MIN_GAP = 20_000;
const POLL_MS = 30_000;
const POLL_WINDOW = 10 * 60 * 1000;

function readFailed(): FailedNotice[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    const now = Date.now();
    return Array.isArray(v)
      ? v.filter((n) => n && typeof n.ref === 'string' && typeof n.at === 'number' && now - n.at < MAX_AGE).slice(0, MAX_KEEP)
      : [];
  } catch {
    return [];
  }
}
function saveFailed(list: FailedNotice[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

export const failedNotices = signal<FailedNotice[]>(readFailed());
export const awaitingNotices = signal<AwaitingNotice[]>([]);

export function dismissFailed(ref: string) {
  failedNotices.value = failedNotices.value.filter((n) => n.ref !== ref);
  saveFailed(failedNotices.value);
}

let lastCall = 0;
let backoffUntil = 0;
let running = false;

const API = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`;
const H = { Accept: 'application/vnd.github+json' };

async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { headers: H });
  if (res.status === 403 || res.status === 429) {
    backoffUntil = Date.now() + 5 * 60 * 1000;
    return null;
  }
  if (!res.ok) return null;
  return (await res.json()) as T;
}

/**
 * Check submitted changes against their GitHub issues. Silent on every failure.
 * `onRejected` is called after a rejection was recorded and pending entries were removed.
 */
export async function checkIssueStatus(onRejected: () => void): Promise<void> {
  const refs = pendingRefs();
  const oldest = oldestPendingAt();
  if (!refs.length || oldest == null || running) return;
  const now = Date.now();
  if (now < backoffUntil || now - lastCall < MIN_GAP) return;
  running = true;
  lastCall = now;
  try {
    const since = new Date(oldest - 60_000).toISOString();
    const issues = await getJson<GhIssue[]>(
      `${API}/issues?state=all&per_page=30&sort=created&direction=desc&since=${encodeURIComponent(since)}`,
    );
    if (!issues) return;
    const awaiting: AwaitingNotice[] = [];
    let rejectedAny = false;
    for (const { ref, summary } of refs) {
      const issue = findIssueForRef(issues, ref);
      const out = classifyIssue(issue);
      if (out.kind === 'awaiting') {
        awaiting.push({ ref, summary, issueUrl: out.issue.html_url ?? '' });
      } else if (out.kind === 'rejected') {
        let reason = '';
        if (out.issue.comments_url) {
          try {
            const cs = await getJson<GhComment[]>(out.issue.comments_url + '?per_page=100');
            if (cs) reason = reasonFromComments(cs);
          } catch {
            /* reason stays empty */
          }
        }
        const notice: FailedNotice = { ref, summary, reason, issueUrl: out.issue.html_url ?? '', at: Date.now() };
        failedNotices.value = [notice, ...failedNotices.value.filter((n) => n.ref !== ref)].slice(0, MAX_KEEP);
        saveFailed(failedNotices.value);
        removePendingRef(ref);
        rejectedAny = true;
      }
    }
    awaitingNotices.value = awaiting;
    if (rejectedAny) onRejected();
  } catch {
    /* offline etc.: stay silent */
  } finally {
    running = false;
  }
}

let started = false;
/** Start startup check + visibility check + light poll. Idempotent. */
export function startIssueWatcher(onRejected: () => void) {
  if (started) return;
  started = true;
  const run = () => void checkIssueStatus(onRejected);
  run();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') run();
  });
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const newest = newestPendingAt();
    if (newest == null || Date.now() - newest > POLL_WINDOW) return;
    run();
  }, POLL_MS);
}
