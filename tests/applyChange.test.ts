import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ApprovalError, ValidationError, applyChange as applyChangeJs, approvedIds, extractChange, processEvent } from '../scripts/apply-change.mjs';

// The script's JSDoc types the result as `object`; the tests read it as a places file.
const applyChange = (file: unknown, change: unknown, opts: { trusted?: boolean; now?: string }) =>
  applyChangeJs(file, change, opts) as unknown as { file: any; summary: string };

const NOW = '2026-06-15T10:00:00.000Z';
const PHOTO = { url: 'https://upload.wikimedia.org/a.jpg', page: 'https://commons.wikimedia.org/a', credit: 'A, CC BY' };

const baseFile = () => ({
  version: 1,
  categories: [
    { id: 'italian', name: 'Włoskie', emoji: '🍕', color: '#2E9E6B', kind: 'food' },
    { id: 'games', name: 'Gry', emoji: '🎮', color: '#6A4C93', kind: 'activity' },
  ],
  groups: [{ id: 'chain', name: 'Chain', type: 'chain' }],
  places: [
    {
      id: 'trattoria-aaaa', name: 'Trattoria', category: 'italian', tags: ['pizza'], lat: 52.23, lng: 21.01, price: 2,
      googleUrl: 'https://maps.google.com/?cid=123', photo: PHOTO, group: 'chain',
      ratings: { Ala: { rating: 4 } }, visits: ['2026-01-01'], addedAt: '2026-01-01T10:00:00.000Z',
    },
    { id: 'arcade-bbbb', name: 'Arcade', category: 'games', tags: [], lat: 52.2, lng: 21.0, visits: [], addedAt: '2026-01-02T10:00:00.000Z' },
  ],
});

const newPlace = (name: string, over: Record<string, unknown> = {}) => ({ name, category: 'italian', lat: 52.25, lng: 21.0, ...over });
const add = (name: string, over?: Record<string, unknown>) => ({ op: 'add-place', place: newPlace(name, over) });
const change = (ops: unknown[], extra: Record<string, unknown> = {}) => ({ v: 1, by: 'Ala', ops, ...extra });
const run = (ops: unknown[], trusted = false) => applyChange(baseFile(), change(ops), { trusted, now: NOW });

describe('applyChange: untrusted (approved account without approval)', () => {
  it('accepts add-place and fills in the server-side fields', () => {
    const { file, summary } = run([add('Nowa Pizzeria', { tags: ['pizza'], price: 3 })]);
    const p = file.places.at(-1);
    expect(p).toMatchObject({ name: 'Nowa Pizzeria', category: 'italian', price: 3, tags: ['pizza'], visits: [], addedAt: NOW, addedBy: 'Ala' });
    expect(p.id).toMatch(/^nowa-pizzeria-[a-z0-9]{4}$/);
    expect(summary).toBe('added "Nowa Pizzeria"');
    expect(file.places).toHaveLength(3);
  });
  // Documented behaviour: the server does not check these, which is why tests/data.test.ts runs those checks locally only.
  it('accepts unreadable hours, an unknown tag and an e-mail in the description', () => {
    const { file } = run([add('Loose Place', { hours: 'whenever we feel like it', tags: ['never-heard-of-it'], description: 'write to someone@example.com' })]);
    expect(file.places.at(-1)).toMatchObject({ hours: 'whenever we feel like it', tags: ['never-heard-of-it'], description: 'write to someone@example.com' });
  });
  it('accepts a first rating without approval', () => {
    const { file } = run([{ op: 'rate', id: 'arcade-bbbb', who: 'Zed', rating: { rating: 5, note: 'fun' } }]);
    expect(file.places[1].ratings).toEqual({ Zed: { rating: 5, note: 'fun' } });
  });
  it.each([
    ['changing a saved rating', { op: 'rate', id: 'trattoria-aaaa', who: 'Ala', rating: { rating: 1 } }],
    ['removing a saved rating', { op: 'rate', id: 'trattoria-aaaa', who: 'Ala', rating: null }],
    ['update-place', { op: 'update-place', id: 'arcade-bbbb', set: { price: 1 } }],
    ['delete-place', { op: 'delete-place', id: 'arcade-bbbb' }],
    ['visit', { op: 'visit', id: 'arcade-bbbb', date: '2026-06-01' }],
    ['set-modes', { op: 'set-modes', modes: [] }],
  ])('needs approval for %s', (_n, op) => {
    expect(() => run([op])).toThrow(ApprovalError);
  });
  it('allows 20 ops but not 21', () => {
    const ops = (n: number) => Array.from({ length: n }, (_, i) => add(`Lokal numer ${i + 1}`));
    expect(run(ops(20)).file.places).toHaveLength(22);
    expect(() => run(ops(21))).toThrow(ApprovalError);
  });
  it('a mixed issue is all-or-nothing: one privileged op blocks the harmless ones', () => {
    expect(() => run([add('Fine Place'), { op: 'delete-place', id: 'arcade-bbbb' }])).toThrow(ApprovalError);
  });
});

describe('applyChange: trusted', () => {
  it('may update, delete, visit and re-rate', () => {
    const { file } = run(
      [
        { op: 'update-place', id: 'arcade-bbbb', set: { price: 1, name: 'Arcade Plus' } },
        { op: 'visit', id: 'arcade-bbbb', date: '2026-06-10' },
        { op: 'rate', id: 'trattoria-aaaa', who: 'Ala', rating: { rating: 2 } },
        { op: 'delete-place', id: 'trattoria-aaaa' },
      ],
      true,
    );
    expect(file.places).toHaveLength(1);
    expect(file.places[0]).toMatchObject({ name: 'Arcade Plus', price: 1, visits: ['2026-06-10'] });
  });
  it('allows more than 20 ops, up to 100', () => {
    const ops = (n: number) => Array.from({ length: n }, (_, i) => add(`Lokal numer ${i + 1}`));
    expect(run(ops(100), true).file.places).toHaveLength(102);
    expect(() => run(ops(101), true)).toThrow(/Too many ops/);
  });
  it('rejects a bad op with ValidationError, not ApprovalError', () => {
    try {
      run([{ op: 'delete-place', id: 'missing-zzzz' }], true);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect(e).not.toBeInstanceOf(ApprovalError);
    }
  });
});

describe('applyChange: one bad op rejects everything', () => {
  const bad: [string, unknown][] = [
    ['coordinates outside Warsaw', add('Berlin Bar', { lat: 52.52, lng: 13.4 })],
    ['unknown category', add('Mystery', { category: 'nope' })],
    ['a duplicate name', add('trattoria')],
    ['a duplicate Google link', add('Other Name', { googleUrl: 'https://maps.google.com/?cid=123' })],
    ['an unknown field', add('Sneaky', { isAdmin: true })],
    ['a photo (hand-maintained)', add('Sneaky', { photo: PHOTO })],
    ['a group (hand-maintained)', add('Sneaky', { group: 'chain' })],
    ['a bad price', add('Pricey', { price: 9 })],
  ];
  it.each(bad)('%s', (_n, badOp) => {
    const input = baseFile();
    const snapshot = structuredClone(input);
    expect(() => applyChange(input, change([add('Good One'), badOp]), { trusted: true, now: NOW })).toThrow(/^Op #2 \(add-place\)/);
    expect(input).toEqual(snapshot);
  });
  it('never mutates the input, also on success', () => {
    const input = baseFile();
    const snapshot = structuredClone(input);
    applyChange(input, change([add('Fresh'), { op: 'visit', id: 'arcade-bbbb', date: '2026-06-01' }]), { trusted: true, now: NOW });
    expect(input).toEqual(snapshot);
  });
  it('rejects a malformed envelope', () => {
    for (const c of [null, [], { v: 2, ops: [add('A')] }, { v: 1, ops: [] }, { v: 1, ops: [{ op: 'explode' }] }, { v: 1, ops: [add('A')], extra: 1 }]) {
      expect(() => applyChange(baseFile(), c, { trusted: true, now: NOW })).toThrow(ValidationError);
    }
  });
});

describe('applyChange: hand-maintained fields', () => {
  it('keeps group and photo when a place is updated', () => {
    const { file } = run([{ op: 'update-place', id: 'trattoria-aaaa', set: { name: 'Trattoria Roma', price: 3 }, unset: ['googleUrl'] }], true);
    expect(file.places[0]).toMatchObject({ name: 'Trattoria Roma', price: 3, photo: PHOTO, group: 'chain' });
    expect(file.places[0].googleUrl).toBeUndefined();
  });
  it('keeps group, photo and top-level groups through rate, visit and category changes', () => {
    const { file } = run(
      [
        { op: 'rate', id: 'trattoria-aaaa', who: 'Bob', rating: { rating: 5 } },
        { op: 'visit', id: 'trattoria-aaaa', date: '2026-06-01' },
        { op: 'set-categories', categories: [...baseFile().categories, { id: 'cafes', name: 'Kawa', emoji: '☕', color: '#C2338A', kind: 'food' }] },
      ],
      true,
    );
    expect(file.places[0]).toMatchObject({ photo: PHOTO, group: 'chain' });
    expect(file.groups).toEqual(baseFile().groups);
  });
  it('refuses to set or unset group and photo through an issue', () => {
    expect(() => run([{ op: 'update-place', id: 'arcade-bbbb', set: { group: 'chain' } }], true)).toThrow(ValidationError);
    expect(() => run([{ op: 'update-place', id: 'trattoria-aaaa', unset: ['photo'] }], true)).toThrow(/cannot be unset/);
    expect(() => run([{ op: 'update-place', id: 'trattoria-aaaa', unset: ['group'] }], true)).toThrow(/cannot be unset/);
  });
});

describe('applyChange: field rules', () => {
  it('normalises a short Google link and drops its tracking query', () => {
    const { file } = run([add('Short Link', { googleUrl: 'https://maps.app.goo.gl/AbC123xY?g_st=ic' })]);
    expect(file.places.at(-1).googleUrl).toBe('https://maps.app.goo.gl/AbC123xY');
  });
  it('rejects other Google URLs and a future visit date', () => {
    expect(() => run([add('Evil', { googleUrl: 'https://evil.example/?cid=1' })])).toThrow(ValidationError);
    expect(() => run([{ op: 'visit', id: 'arcade-bbbb', date: '2031-01-01' }], true)).toThrow(/future/);
    expect(() => run([{ op: 'visit', id: 'arcade-bbbb', date: '2026-02-30' }], true)).toThrow(/real calendar date/);
  });
  it('keeps visits newest first and without duplicates', () => {
    const { file } = run(
      [
        { op: 'visit', id: 'trattoria-aaaa', date: '2026-05-01' },
        { op: 'visit', id: 'trattoria-aaaa', date: '2026-05-01' },
        { op: 'visit', id: 'trattoria-aaaa', date: '2026-03-01' },
      ],
      true,
    );
    expect(file.places[0].visits).toEqual(['2026-05-01', '2026-03-01', '2026-01-01']);
  });
  it('refuses to remove a category that places still use', () => {
    expect(() => run([{ op: 'set-categories', categories: [baseFile().categories[0]] }], true)).toThrow(/still used by 1 place/);
  });
  it('rejects prototype-pollution names as rater', () => {
    expect(() => run([{ op: 'rate', id: 'arcade-bbbb', who: '__proto__', rating: { rating: 3 } }])).toThrow(ValidationError);
  });
});

describe('extractChange', () => {
  const body = (json: string, fence = '```') => `Hello\n\n${fence}randomka-change\n${json}\n${fence}\n\nbye`;
  it('parses the single block', () => {
    expect(extractChange(body('{"v":1,"ops":[]}'))).toEqual({ v: 1, ops: [] });
  });
  it('accepts CRLF line endings', () => {
    expect(extractChange(body('{"v":1}').replace(/\n/g, '\r\n'))).toEqual({ v: 1 });
  });
  it('rejects no block, two blocks, bad JSON, a non-string body and oversized JSON', () => {
    expect(() => extractChange('nothing here')).toThrow(/found 0/);
    expect(() => extractChange(body('{}') + '\n' + body('{}'))).toThrow(/found 2/);
    expect(() => extractChange(body('{nope'))).toThrow(/not valid JSON/);
    expect(() => extractChange(undefined as unknown as string)).toThrow(ValidationError);
    expect(() => extractChange(body(JSON.stringify({ pad: 'x'.repeat(60 * 1024) })))).toThrow(/too large/);
  });
  it('ignores a block with a different language tag', () => {
    expect(() => extractChange('```json\n{}\n```')).toThrow(/found 0/);
  });
});

describe('processEvent', () => {
  const fileText = JSON.stringify(baseFile(), null, 2) + '\n';
  const OWNER = 369857878;
  const FAMILY = 119245902;
  const STRANGER = 1;
  const APPROVED = new Set([OWNER, FAMILY]);
  const run = (event: unknown) => processEvent(event, fileText, APPROVED);
  const issue = (ops: unknown[], over: Record<string, unknown> = {}) => ({
    user: { id: FAMILY },
    title: '[randomka] 1 change',
    state: 'open',
    author_association: 'NONE',
    labels: [],
    body: '```randomka-change\n' + JSON.stringify(change(ops)) + '\n```',
    ...over,
  });
  const opened = (i: unknown, sender: unknown = FAMILY) => ({ action: 'opened', sender: { id: sender }, issue: i });
  const approvedByOwner = (i: unknown) => ({ action: 'labeled', label: { name: 'approved' }, sender: { id: OWNER }, issue: i });

  it('skips issues that are not ours, closed, or irrelevant', () => {
    expect(run(opened(issue([add('A')], { title: 'Bug report' }))).status).toBe('skipped');
    expect(run(opened(issue([add('A')], { state: 'closed' }))).status).toBe('skipped');
    expect(run({ ...opened(issue([add('A')])), action: 'edited' }).status).toBe('skipped');
    expect(run({ ...approvedByOwner(issue([add('A')])), label: { name: 'bug' } }).status).toBe('skipped');
    expect(run({}).status).toBe('skipped');
  });
  it('applies an approved account\'s add-place and returns canonical file text', () => {
    const r = run(opened(issue([add('Nowa Knajpa')])));
    expect(r.status).toBe('applied');
    expect(r.text!.endsWith('}\n')).toBe(true);
    const out = JSON.parse(r.text!);
    expect(out.places).toHaveLength(3);
    expect(out.groups).toEqual(baseFile().groups);
    expect(out.places[0].photo).toEqual(PHOTO);
  });
  it('asks for approval when an untrusted approved account sends a privileged op', () => {
    const r = run(opened(issue([{ op: 'delete-place', id: 'arcade-bbbb' }])));
    expect(r.status).toBe('needs-approval');
    expect(r.text).toBeUndefined();
  });
  it('trusts OWNER, MEMBER and COLLABORATOR', () => {
    for (const a of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
      expect(run(opened(issue([{ op: 'delete-place', id: 'arcade-bbbb' }], { author_association: a }))).status).toBe('applied');
    }
    expect(run(opened(issue([{ op: 'delete-place', id: 'arcade-bbbb' }], { author_association: 'CONTRIBUTOR' }))).status).toBe('needs-approval');
  });
  it('applies after the `approved` label is added', () => {
    const i = issue([{ op: 'delete-place', id: 'arcade-bbbb' }], { labels: [{ name: 'approved' }] });
    expect(run(approvedByOwner(i)).status).toBe('applied');
  });
  it('rejects invalid changes', () => {
    const r = run(opened(issue([add('Berlin', { lat: 52.52, lng: 13.4 })])));
    expect(r.status).toBe('rejected');
    expect(r.message).toMatch(/outside the Warsaw area/);
  });
  it('reports nochange when the file would be identical', () => {
    const r = run(opened(issue([{ op: 'update-place', id: 'arcade-bbbb', set: { name: 'Arcade' } }], { author_association: 'OWNER' })));
    expect(r.status).toBe('nochange');
  });
  it('neutralises @mentions in messages', () => {
    const r = run(opened(issue([{ op: 'delete-place', id: '@octocat' }], { author_association: 'OWNER' })));
    expect(r.status).toBe('rejected');
    expect(r.message).not.toMatch(/@(?!\u200b)/);
  });
  it('skips an unlisted author or an unlisted sender', () => {
    expect(run(opened(issue([add('A')], { user: { id: STRANGER } }))).status).toBe('skipped');
    const r = run(opened(issue([add('A')]), STRANGER));
    expect(r).toEqual({ status: 'skipped', message: 'Not an approved account.' });
  });
  it('skips an unlisted author even when the owner adds `approved`, or with association OWNER', () => {
    const i = issue([add('A')], { user: { id: STRANGER }, labels: [{ name: 'approved' }] });
    expect(run(approvedByOwner(i)).status).toBe('skipped');
    expect(run(opened(issue([add('A')], { user: { id: STRANGER }, author_association: 'OWNER' }), OWNER)).status).toBe('skipped');
  });
  it('skips a string ID, a missing user or sender, and a missing or empty list', () => {
    expect(run(opened(issue([add('A')], { user: { id: String(FAMILY) } }))).status).toBe('skipped');
    expect(run(opened(issue([add('A')]), String(FAMILY))).status).toBe('skipped');
    expect(run(opened(issue([add('A')], { user: undefined }))).status).toBe('skipped');
    expect(run({ action: 'opened', issue: issue([add('A')]) }).status).toBe('skipped');
    const lists = [undefined, new Set<number>(), [OWNER, FAMILY]] as unknown as Set<number>[];
    for (const list of lists) expect(processEvent(opened(issue([add('A')])), fileText, list).status).toBe('skipped');
  });
  it('lets the family account add a place, and delete one only after the owner approves', () => {
    expect(run(opened(issue([add('Nowa Knajpa')]))).status).toBe('applied');
    const ops = [{ op: 'delete-place', id: 'arcade-bbbb' }];
    expect(run(opened(issue(ops))).status).toBe('needs-approval');
    expect(run(approvedByOwner(issue(ops, { labels: [{ name: 'approved' }] }))).status).toBe('applied');
  });
});

describe('approvedIds', () => {
  it('reads one ID per line, skipping comments and blank lines, with CRLF', () => {
    expect(approvedIds('# who\r\n369857878\r\n\r\n# more\r\n119245902\r\n')).toEqual(new Set([369857878, 119245902]));
  });
  it('throws on any other line', () => {
    for (const bad of ['someone', '12 34', '-1', '1e3', '123 # note']) expect(() => approvedIds(`1\n${bad}\n`)).toThrow(/Bad line/);
  });
  it('matches the ID lists in the workflow', () => {
    const listed = [...approvedIds(readFileSync('.github/change-authors.txt', 'utf8'))];
    const workflow = readFileSync('.github/workflows/apply-change.yml', 'utf8');
    const lists = [...workflow.matchAll(/fromJSON\('(\[.*?\])'\)/g)].map((match) => JSON.parse(match[1]));
    // One list for who wrote the issue, one for who changed it last.
    expect(lists).toEqual([listed, listed]);
  });
});
