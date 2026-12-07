import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHttp } from '@kiosko/sdk';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chooseStrip, MAX_PICTURES, picture } from './fetch.ts';
import { sites, tempDir } from './test-helpers.ts';
import { AGENT } from './version.ts';

const T0 = Date.parse('2026-12-07T20:00:00+01:00');
const H = 3_600_000;

function deps(now: number, cacheDir: string, f = sites()) {
  return { d: { cacheDir, now, http: createHttp({ agent: AGENT, fetch: f.fetch, now: () => now }), fetch: f.fetch }, f };
}

test('the newest xkcd: asked once, then not again for two hours (the list is kept in the cache folder)', async () => {
  const dir = tempDir();
  const f = sites();
  const a = deps(T0, dir, f);
  const s = await chooseStrip('xkcd', 'latest', a.d);
  assert.equal(s.key, '3334');
  assert.equal(f.asked.length, 1);
  assert.equal(f.asked[0]!.url.href, 'https://xkcd.com/info.0.json');
  // A restart (a new client) an hour later: from the cache folder, nothing asked.
  await chooseStrip('xkcd', 'latest', deps(T0 + H, dir, f).d);
  assert.equal(f.asked.length, 1);
  await chooseStrip('xkcd', 'latest', deps(T0 + 2 * H + 1, dir, f).d);
  assert.equal(f.asked.length, 2);
});

test('it names the plugin and Kiosko to the sites, never the person', async () => {
  const dir = tempDir();
  const f = sites();
  const s = await chooseStrip('xkcd', 'latest', deps(T0, dir, f).d);
  await picture(s, deps(T0, dir, f).d);
  for (const a of f.asked) assert.match(a.headers['user-agent']!, /^kiosko-plugin-comics\/\d+\.\d+\.\d+ Kiosko \(\+https:\/\/kioskolcd\.dev\)$/);
});

test('one from the archive: the same all day, asked once, from the latest number', async () => {
  const dir = tempDir();
  const f = sites();
  const s = await chooseStrip('xkcd', 'random', deps(T0, dir, f).d);
  assert.equal(s.key, '2000', 'the fixture served for any number');
  const numbered = f.asked.filter((a) => /^\/\d+\/info\.0\.json$/.test(a.url.pathname));
  assert.equal(numbered.length, 1);
  await chooseStrip('xkcd', 'random', deps(T0 + 60_000, dir, f).d);
  assert.equal(f.asked.filter((a) => /^\/\d+\/info\.0\.json$/.test(a.url.pathname)).length, 1, 'kept');
});

test('feeds: the newest strip, or one of the feed’s, a different one each day', async () => {
  const dir = tempDir();
  const f = sites();
  assert.equal((await chooseStrip('catandgirl', 'latest', deps(T0, dir, f).d)).title, 'Exchange Rates');
  assert.equal((await chooseStrip('turnoff', 'latest', deps(T0, dir, f).d)).title, 'git submodules adoption flow');
  const days = new Set<string>();
  for (let d = 0; d < 10; d++) days.add((await chooseStrip('turnoff', 'random', deps(T0 + d * 24 * H, dir, f).d)).key);
  assert.ok(days.size >= 4, `several strips over ten days: ${[...days]}`);
});

test('when the site fails, the last list is shown, and asked again when the site said (or in a quarter of an hour)', async () => {
  const dir = tempDir();
  await chooseStrip('catandgirl', 'latest', deps(T0, dir).d);
  const down = { fetch: (async () => new Response('busy', { status: 503, headers: { 'retry-after': '60' } })) as typeof fetch, asked: [] };
  const later = T0 + 7 * H;
  const s = await chooseStrip('catandgirl', 'latest', deps(later, dir, down).d);
  assert.equal(s.title, 'Exchange Rates');
  // Not again before the minute the site asked for…
  let n = 0;
  const counting = { fetch: (async () => (n++, new Response('busy', { status: 503 }))) as typeof fetch, asked: [] };
  await chooseStrip('catandgirl', 'latest', deps(later + 30_000, dir, counting).d);
  assert.equal(n, 0);
  // …but after it.
  await chooseStrip('catandgirl', 'latest', deps(later + 61_000 + 15 * 60_000, dir, counting).d);
  assert.equal(n, 1);
});

test('with nothing kept and the site down, the fetch fails (Kiosko keeps the last good picture)', async () => {
  const down = { fetch: (async () => new Response('', { status: 500 })) as typeof fetch, asked: [] };
  await assert.rejects(chooseStrip('xkcd', 'latest', deps(T0, tempDir(), down).d), /HTTP 500/);
});

test('pictures: downloaded once and kept, the newest dozen', async () => {
  const dir = tempDir();
  const f = sites();
  const s = await chooseStrip('xkcd', 'latest', deps(T0, dir, f).d);
  const a = await picture(s, deps(T0, dir, f).d);
  const b = await picture(s, deps(T0, dir, f).d);
  assert.deepEqual(a, b);
  assert.equal(f.asked.filter((x) => x.url.host === 'imgs.xkcd.com').length, 1);
  for (let i = 0; i < MAX_PICTURES + 5; i++) writeFileSync(join(dir, `pic-old${i}.png`), 'x');
  await picture({ ...s, img: 'https://imgs.xkcd.com/comics/other.png' }, deps(T0, dir, f).d);
  assert.equal(readdirSync(dir).filter((x) => x.startsWith('pic-')).length, MAX_PICTURES);
});

test('a picture from a host that is not the comic’s is refused', async () => {
  const s = await chooseStrip('xkcd', 'latest', deps(T0, tempDir()).d);
  await assert.rejects(picture({ ...s, img: 'https://tracker.example/x.png' }, deps(T0, tempDir()).d), /unexpected host/);
});
