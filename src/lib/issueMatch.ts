/** Pure helpers: match a submitted change (by ref) to its GitHub issue and classify the outcome. */

export const ISSUE_TITLE_PREFIX = '[randomka] ';

export interface GhIssue {
  title?: string;
  body?: string | null;
  state?: string;
  state_reason?: string | null;
  comments?: number;
  comments_url?: string;
  html_url?: string;
  created_at?: string;
  pull_request?: unknown;
}

export interface GhComment {
  body?: string | null;
  user?: { login?: string } | null;
}

export type Outcome =
  | { kind: 'waiting' } // no issue yet: user has not pressed Submit
  | { kind: 'applied' }
  | { kind: 'rejected'; issue: GhIssue }
  | { kind: 'awaiting'; issue: GhIssue }
  | { kind: 'open'; issue: GhIssue }; // issue exists, no bot reaction yet

export function newRef(): string {
  const a = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => a[b % a.length]).join('');
}

export function findIssueForRef(issues: GhIssue[], ref: string): GhIssue | undefined {
  const needles = [`"ref":"${ref}"`, `"ref": "${ref}"`];
  return issues.find(
    (i) =>
      !i.pull_request &&
      typeof i.title === 'string' &&
      i.title.startsWith(ISSUE_TITLE_PREFIX) &&
      typeof i.body === 'string' &&
      needles.some((n) => (i.body as string).includes(n)),
  );
}

export function classifyIssue(issue: GhIssue | undefined): Outcome {
  if (!issue) return { kind: 'waiting' };
  if (issue.state === 'closed') {
    return issue.state_reason === 'not_planned' ? { kind: 'rejected', issue } : { kind: 'applied' };
  }
  // Open: the bot comments when approval is needed.
  return (issue.comments ?? 0) > 0 ? { kind: 'awaiting', issue } : { kind: 'open', issue };
}

const BOT = 'github-actions[bot]';

/** Last comment written by the Actions bot, lightly stripped of markdown and capped. */
export function reasonFromComments(comments: GhComment[], cap = 300): string {
  const mine = comments.filter((c) => c.user?.login === BOT && typeof c.body === 'string');
  const last = mine[mine.length - 1];
  if (!last?.body) return '';
  const s = last.body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`/g, '')
    .replace(/\*\*|__/g, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > cap ? s.slice(0, cap - 1).trimEnd() + '…' : s;
}
