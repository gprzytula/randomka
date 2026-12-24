import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { CSP } from '../csp';

test('every https address in a fetching file is in connect-src', () => {
  const allowed = CSP.split('; ').find((d) => d.startsWith('connect-src '))!.split(' ');
  const src = new URL('../src/', import.meta.url);
  const used = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => readFileSync(new URL(f.replaceAll('\\', '/'), src), 'utf8'))
    // maplibre fetches its style URLs itself
    .filter((code) => /\bfetch\(|STYLE_LIGHT =/.test(code))
    .flatMap((code) => code.match(/https:\/\/[\w.-]+/g) ?? []);
  expect(used).toContain('https://api.github.com');
  expect(used.filter((origin) => !allowed.includes(origin))).toEqual([]);
});

test('place photos may load', () => {
  const allowed = CSP.split('; ').find((d) => d.startsWith('img-src '))!.split(' ');
  const { places } = JSON.parse(readFileSync(new URL('../public/data/places.json', import.meta.url), 'utf8'));
  const hosts = places.flatMap((p: { photo?: { url: string } }) => (p.photo ? [new URL(p.photo.url).origin] : []));
  expect(hosts.filter((origin: string) => !allowed.includes(origin))).toEqual([]);
});
