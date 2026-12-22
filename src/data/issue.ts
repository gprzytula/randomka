import type { Op } from '../lib/changes';
import { ISSUES_NEW_URL } from './repo';

const MAX_URL = 7000;

export const TITLE_PREFIX = '[randomka] ';

/** Issue body: one human line + exactly one `randomka-change` fenced block. */
export function buildBody(description: string, by: string, ops: Op[], ref?: string): string {
  const json = JSON.stringify(ref ? { v: 1, by, ref, ops } : { v: 1, by, ops }); // compact: more ops fit in the URL
  return `${description}\n\n\`\`\`randomka-change\n${json}\n\`\`\`\n`;
}

/**
 * Open a prefilled "new issue" page. When the URL would be too long, the full body is copied to
 * the clipboard and the form opens with a short body asking the user to paste over it.
 * Returns false only if opening failed synchronously.
 */
export function openChangeIssue(summary: string, by: string, ops: Op[], pasteHint: string, ref?: string): boolean {
  const title = (TITLE_PREFIX + summary).slice(0, 120);
  const body = buildBody(summary, by, ops, ref);
  let url = `${ISSUES_NEW_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  if (url.length > MAX_URL) {
    void navigator.clipboard?.writeText(body).catch(() => {});
    url = `${ISSUES_NEW_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(pasteHint)}`;
  }
  try {
    window.open(url, '_blank', 'noopener');
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}
