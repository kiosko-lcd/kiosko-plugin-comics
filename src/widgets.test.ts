import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { themeById } from '@kiosko/sdk';
import { renderWidget, tapWidget } from '@kiosko/sdk/testing';
import type { Strip } from './comics.ts';
import { isGray, layoutOf, strip, styleOf } from './strip.ts';
import { PNG } from './test-helpers.ts';

const XKCD: Strip = { comic: 'xkcd', key: '3334', title: 'Metacleaner', alt: 'UPDATE: I’m reading the metacleaner’s maintenance manual.', link: 'https://xkcd.com/3334/', date: '2026-12-07', img: 'https://imgs.xkcd.com/comics/metacleaner.png' };
const opts = { comic: 'xkcd', pick: 'latest', showTitle: true, showAlt: true, darkStyle: 'auto' } as const;

test('the sample strip paints at its smallest and preferred sizes, with its credit', () => {
  for (const size of [strip.size!.min!, strip.size!.preferred!, { w: 1920, h: 462 }, { w: 758, h: 1024 }]) {
    const r = renderWidget(strip, { size, locale: 'en' });
    assert.equal(r.outside, 0, `${size.w}×${size.h}`);
    assert.ok(r.texts.some((t) => /Sample strip/.test(t)), `credit at ${size.w}×${size.h}: ${r.texts.join(' | ')}`);
  }
});

test('a real strip always carries its credit: where it comes from, the author and the licence', async () => {
  const picture = await loadImage(PNG);
  const data = { strip: XKCD, picture, w: 740, h: 230, gray: true };
  // As drawn (on a dark theme it would be inverted, and the credit would say so: see below).
  const wide = renderWidget(strip, { size: { w: 900, h: 300 }, data, options: { ...opts, darkStyle: 'original' } });
  assert.ok(wide.texts.includes('xkcd.com/3334 · Randall Munroe · CC BY-NC 2.5'), wide.texts.join(' | '));
  assert.ok(wide.texts.includes('Metacleaner'));
  const small = renderWidget(strip, { size: { w: 200, h: 90 }, data, options: opts });
  assert.ok(small.texts.some((t) => t.startsWith('xkcd.com/3334')), small.texts.join(' | '));
  assert.equal(small.outside, 0);
});

test('the title text where the strip leaves room: beside a tall strip in a bar, under a wide one', () => {
  const l = layoutOf({ x: 0, y: 0, w: 1920, h: 462 }, { strip: XKCD, w: 600, h: 900 }, { showTitle: true, showAlt: true });
  assert.ok(l.side, 'room beside it');
  assert.ok(l.picture.x + l.picture.w <= l.side!.x);
  const wide = layoutOf({ x: 0, y: 0, w: 1920, h: 462 }, { strip: XKCD, w: 2000, h: 300 }, { showTitle: true, showAlt: true });
  assert.ok(wide.picture.w > 1800, 'a wide strip takes the width');
  assert.equal(wide.below, true);
  assert.ok(wide.side!.y >= wide.picture.y + wide.picture.h);
  const none = layoutOf({ x: 0, y: 0, w: 640, h: 240 }, { strip: XKCD, w: 900, h: 300 }, { showTitle: true, showAlt: true });
  assert.equal(none.side, undefined, 'no room: the strip alone');
});

test('a tap shows the title text big, and another goes back; without one it passes the tap on', async () => {
  const data = { strip: XKCD, w: 740, h: 230, gray: true };
  assert.deepEqual(await tapWidget(strip, { fx: 0.5, fy: 0.5 }, { data, options: opts }), { view: 'alt' });
  assert.deepEqual(await tapWidget(strip, { fx: 0.5, fy: 0.5 }, { data, options: opts, view: 'alt' }), { view: null });
  const r = renderWidget(strip, { size: { w: 480, h: 240 }, data, options: opts, view: 'alt' });
  assert.ok(r.texts.some((t) => /maintenance/.test(t)), r.texts.join(' | '));
  assert.ok(r.texts.some((t) => t.startsWith('xkcd.com/3334')), 'the credit stays');
  const { alt: _alt, ...noAlt } = XKCD;
  assert.deepEqual(await tapWidget(strip, { fx: 0.5, fy: 0.5 }, { data: { ...data, strip: { ...noAlt, comic: 'turnoff' } }, options: opts }), { pass: true });
});

test('how it is painted: light lines on dark for a black-and-white strip, as drawn for colour or when asked', () => {
  const dark = themeById('midnight');
  const paper = themeById('paper');
  assert.equal(styleOf(dark, { strip: XKCD, gray: true }, 'auto'), 'invert');
  assert.equal(styleOf(dark, { strip: XKCD, gray: false }, 'auto'), 'plain');
  assert.equal(styleOf(dark, { strip: XKCD, gray: false }, 'invert'), 'invert');
  assert.equal(styleOf(dark, { strip: XKCD, gray: true }, 'original'), 'plain');
  assert.equal(styleOf(paper, { strip: XKCD, gray: true }, 'auto'), 'blend');
  assert.equal(styleOf(themeById('ink'), { strip: XKCD, gray: false }, 'auto'), 'plain');
});

test('black and white or not, from the picture itself', async () => {
  const bw = createCanvas(60, 40);
  const g = bw.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 60, 40);
  g.fillStyle = '#222';
  g.fillRect(10, 10, 30, 4);
  const canvas = { createCanvas: createCanvas as never };
  assert.equal(isGray(canvas, await loadImage(bw.toBuffer('image/png'))), true);
  g.fillStyle = '#e0302a';
  g.fillRect(0, 20, 60, 20);
  assert.equal(isGray(canvas, await loadImage(bw.toBuffer('image/png'))), false);
});

test('the inverted strip stays inside the theme: its page becomes the card, its lines the ink', async () => {
  const bw = createCanvas(40, 20);
  const g = bw.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 40, 20);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 20, 20);
  const picture = await loadImage(bw.toBuffer('image/png'));
  const r = renderWidget(strip, { size: { w: 400, h: 220 }, theme: 'midnight', data: { strip: XKCD, picture, w: 40, h: 20, gray: true }, options: { ...opts, showTitle: false, showAlt: false } });
  assert.equal(r.outside, 0);
});

test('inverted on a dark theme, the credit says so (CC BY-NC-SA asks to say what was changed); as drawn, it doesn’t', async () => {
  const picture = await loadImage(PNG);
  const data = { strip: XKCD, picture, w: 740, h: 230, gray: true };
  const dark = renderWidget(strip, { size: { w: 1200, h: 300 }, data, options: opts, theme: themeById('midnight') });
  assert.equal(styleOf(themeById('midnight'), data, 'auto'), 'invert');
  assert.ok(dark.texts.includes('xkcd.com/3334 · Randall Munroe · CC BY-NC 2.5 · colours inverted'), dark.texts.join(' | '));
  const es = renderWidget(strip, { size: { w: 200, h: 90 }, data, options: opts, theme: themeById('midnight'), locale: 'es' });
  assert.ok(es.texts.some((t) => t.includes('colores invertidos')), es.texts.join(' | '));
  const original = renderWidget(strip, { size: { w: 1200, h: 300 }, data, options: { ...opts, darkStyle: 'original' }, theme: themeById('midnight') });
  assert.ok(original.texts.includes('xkcd.com/3334 · Randall Munroe · CC BY-NC 2.5'), original.texts.join(' | '));
});

test('fetch: the same strip at the same size is the same data (no repaint for nothing); a kept picture that doesn’t decode is deleted', async () => {
  const { sites, tempDir } = await import('./test-helpers.ts');
  const { readdirSync, writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const dir = tempDir();
  const f = sites();
  const now = Date.parse('2026-12-07T20:00:00+01:00');
  // The widget asks through the shared client: the fake sites stand in for the network.
  const realFetch = globalThis.fetch;
  globalThis.fetch = f.fetch;
  try {
    const ctx = (at: number, width = 640, height = 240) => ({ cacheDir: dir, now: at, options: opts, size: { width, height, zoom: 1 }, canvas: { createCanvas, loadImage } }) as never;
    const a = await strip.fetch!(ctx(now));
    const b = await strip.fetch!(ctx(now + 30 * 60_000));
    assert.equal(a, b, 'the very same data');
    assert.deepEqual(f.asked.map((x) => x.url.host), ['xkcd.com', 'imgs.xkcd.com'], 'the fake sites, never the network; once each');
    // Spoilt in the cache folder (cut short), with nothing decoded in memory for it: deleted, and an error.
    const pic = readdirSync(dir).find((x) => x.startsWith('pic-'))!;
    writeFileSync(join(dir, pic), 'not a png');
    await assert.rejects(strip.fetch!(ctx(now, 320, 120)));
    assert.ok(!readdirSync(dir).includes(pic), 'deleted, so it is downloaded again');
  } finally {
    globalThis.fetch = realFetch;
  }
});
