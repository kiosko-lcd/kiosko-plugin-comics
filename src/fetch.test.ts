import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHttp } from '@kiosko/sdk';
import { readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chooseStrip, MAX_PICTURES, picture } from './fetch.ts';
import { fakeFetch, fixture, sites, tempDir } from './test-helpers.ts';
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

const json = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });

test('with nothing kept and the site down: asked once, then not again every minute; the wait grows', async () => {
  const dir = tempDir();
  let n = 0;
  const down = { fetch: (async () => (n++, new Response('', { status: 500 }))) as typeof fetch, asked: [] };
  await assert.rejects(chooseStrip('xkcd', 'latest', deps(T0, dir, down).d), /HTTP 500/);
  for (let m = 1; m <= 10; m++) await assert.rejects(chooseStrip('xkcd', 'latest', deps(T0 + m * 60_000, dir, down).d), /HTTP 500.*asking again at/);
  assert.equal(n, 1, 'Kiosko retried for ten minutes: one request');
  await assert.rejects(chooseStrip('xkcd', 'latest', deps(T0 + 15 * 60_000 + 1, dir, down).d), /HTTP 500/);
  assert.equal(n, 2);
  // The second failure in a row waits half an hour.
  await assert.rejects(chooseStrip('xkcd', 'latest', deps(T0 + 40 * 60_000, dir, down).d), /asking again/);
  assert.equal(n, 2);
  await assert.rejects(chooseStrip('xkcd', 'latest', deps(T0 + 46 * 60_000, dir, down).d), /HTTP 500/);
  assert.equal(n, 3);
  // Back: shown, and the waits forgotten.
  assert.equal((await chooseStrip('xkcd', 'latest', deps(T0 + 200 * 60_000, dir).d)).key, '3334');
});

test('a page instead of a picture (an error page) is never kept as the picture, and not asked again at once', async () => {
  const dir = tempDir();
  const s = await chooseStrip('xkcd', 'latest', deps(T0, dir).d);
  let n = 0;
  const html = { fetch: (async () => (n++, new Response('<!DOCTYPE html><title>Oops</title>', { status: 200, headers: { 'content-type': 'text/html' } }))) as typeof fetch, asked: [] };
  await assert.rejects(picture(s, deps(T0, dir, html).d), /not a picture \(text\/html\)/);
  assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('pic-')), []);
  await assert.rejects(picture(s, deps(T0 + 60_000, dir, html).d), /asking again/);
  assert.equal(n, 1);
  // A site that says when to come back (429 with Retry-After): not before.
  const busy = { fetch: (async () => (n++, new Response('', { status: 429, headers: { 'retry-after': '3600' } }))) as typeof fetch, asked: [] };
  const other = { ...s, img: 'https://imgs.xkcd.com/comics/busy.png' };
  await assert.rejects(picture(other, deps(T0, dir, busy).d), /HTTP 429/);
  await assert.rejects(picture(other, deps(T0 + 30 * 60_000, dir, busy).d), /asking again/);
  assert.equal(n, 2);
});

test('a kept picture is touched by its time, never written again', async () => {
  const dir = tempDir();
  const f = sites();
  const s = await chooseStrip('xkcd', 'latest', deps(T0, dir, f).d);
  await picture(s, deps(T0, dir, f).d);
  const file = join(dir, readdirSync(dir).find((x) => x.startsWith('pic-'))!);
  const old = new Date(Date.now() - 3_600_000);
  utimesSync(file, old, old);
  const ino = statSync(file).ino;
  await picture(s, deps(T0, dir, f).d);
  assert.ok(statSync(file).mtimeMs > old.getTime() + 1000, 'touched');
  assert.equal(statSync(file).ino, ino, 'the same file, not a new one');
});

test('one from the archive stays all day, even when a new strip comes out meanwhile', async () => {
  const dir = tempDir();
  const first = await chooseStrip('xkcd', 'random', deps(T0, dir).d);
  // Three hours later xkcd has a new strip (the list is due again): today's pick doesn't change.
  const latest = JSON.parse(fixture('xkcd-latest.json')) as { num: number };
  const newer = fakeFetch([
    [/^xkcd\.com\/info\.0\.json$/, () => json(JSON.stringify({ ...latest, num: latest.num + 1, title: 'Newer', safe_title: 'Newer' }))],
    [/^xkcd\.com\/\d+\/info\.0\.json$/, (u) => json(fixture('xkcd-2000.json').replace('"num": 2000', `"num": ${u.pathname.split('/')[1]}`))],
  ]);
  const later = await chooseStrip('xkcd', 'random', deps(T0 + 3 * H, dir, newer).d);
  assert.deepEqual(later, first);
  assert.equal((await chooseStrip('xkcd', 'latest', deps(T0 + 3 * H, dir, newer).d)).title, 'Newer');
  // The next day, another one.
  const tomorrow = await chooseStrip('xkcd', 'random', deps(T0 + 24 * H, dir, newer).d);
  assert.ok(newer.asked.some((a) => /^\/\d+\/info\.0\.json$/.test(a.url.pathname)), 'asked for tomorrow’s');
  void tomorrow;
});

test('two at once: the same strip asked once; two comics at once both kept', async () => {
  const dir = tempDir();
  const f = sites();
  const [a, b] = await Promise.all([chooseStrip('xkcd', 'latest', deps(T0, dir, f).d), chooseStrip('xkcd', 'latest', deps(T0, dir, f).d)]);
  assert.deepEqual(a, b);
  assert.equal(f.asked.length, 1);
  await Promise.all([chooseStrip('catandgirl', 'latest', deps(T0, dir, f).d), chooseStrip('turnoff', 'latest', deps(T0, dir, f).d)]);
  const kept = JSON.parse(readFileSync(join(dir, 'comics.json'), 'utf8')) as { lists: Record<string, unknown> };
  assert.deepEqual(Object.keys(kept.lists).sort(), ['catandgirl', 'turnoff', 'xkcd']);
});
