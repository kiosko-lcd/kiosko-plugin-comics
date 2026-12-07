import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMICS, HOSTS, hash, localDay, parseFeed, parseXkcd, plain, xkcdOfDay, type XkcdJson } from './comics.ts';
import { fixture, fixtureJson } from './test-helpers.ts';

test('xkcd: the latest and an old one, from their real JSON', () => {
  const latest = parseXkcd(fixtureJson('xkcd-latest.json') as XkcdJson)!;
  assert.equal(latest.comic, 'xkcd');
  assert.equal(latest.key, '3334');
  assert.equal(latest.title, 'Metacleaner');
  assert.equal(latest.date, '2026-12-07');
  assert.equal(latest.link, 'https://xkcd.com/3334/');
  assert.match(latest.img, /^https:\/\/imgs\.xkcd\.com\/comics\/metacleaner\.png$/);
  assert.match(latest.alt!, /maintenance manual/);
  const first = parseXkcd(fixtureJson('xkcd-1.json') as XkcdJson)!;
  assert.equal(first.key, '1');
  assert.equal(first.date, '2006-01-01');
});

test('xkcd: one without a picture of its own (an interactive one) is not a strip', () => {
  assert.equal(parseXkcd({ num: 1608, title: 'Hoverboard', img: 'https://imgs.xkcd.com/comics/' } as XkcdJson), null);
  assert.equal(parseXkcd({ num: 5, title: 'x', img: 'https://evil.example/x.png' } as XkcdJson), null);
});

test('Cat and Girl: only the posts of the comic category, with their picture, newest first', () => {
  const strips = parseFeed(COMICS.catandgirl, fixture('catandgirl-feed.xml'));
  assert.equal(strips.length, 9, 'ten posts, one of them news ("Things for Sale")');
  assert.ok(!strips.some((s) => /for sale/i.test(s.title)));
  assert.equal(strips[0]!.title, 'Exchange Rates');
  assert.equal(strips[0]!.date, '2026-12-03');
  assert.equal(strips[0]!.link, 'https://catandgirl.com/exchange-rates/');
  assert.equal(strips[0]!.key, 'exchange-rates');
  for (const s of strips) assert.match(s.img, /^https:\/\/catandgirl\.com\/wp-content\/uploads\/.+\.png$/);
  // Entities in titles are read.
  assert.ok(strips.some((s) => s.title === 'They’re going to kill us all to build a beach resort'));
});

test('turnoff.us: every item is a strip; pictures asked over https', () => {
  const strips = parseFeed(COMICS.turnoff, fixture('turnoff-feed.xml'));
  assert.equal(strips.length, 10);
  assert.equal(strips[0]!.title, 'git submodules adoption flow');
  assert.equal(strips[0]!.img, 'https://turnoff.us/image/en/gitsubmodule.png');
  assert.equal(strips[0]!.link, 'https://turnoff.us/geek/git-submodules/');
  assert.equal(strips[0]!.key, 'git-submodules');
});

test('a feed decides nothing else: a picture from another host is left out', () => {
  const xml = '<rss><channel><item><title>x</title><link>https://turnoff.us/geek/x/</link><description><![CDATA[<img src="https://tracker.example/x.png">]]></description></item></channel></rss>';
  assert.deepEqual(parseFeed(COMICS.turnoff, xml), []);
});

test('plain text out of RSS: CDATA, tags and entities', () => {
  assert.equal(plain('<![CDATA[A &amp; B]]>'), 'A & B');
  assert.equal(plain('They&#8217;re <b>here</b> &#x263A;'), 'They’re here ☺');
});

test('the xkcd of the day: the same all day, another tomorrow, never 404 nor past the latest', () => {
  const a = xkcdOfDay(3334, '2026-12-07');
  assert.equal(xkcdOfDay(3334, '2026-12-07'), a);
  assert.notEqual(xkcdOfDay(3334, '2026-12-08'), a);
  for (let d = 1; d <= 400; d++) {
    const n = xkcdOfDay(3334, `day ${d}`);
    assert.ok(n >= 1 && n <= 3334 && n !== 404, String(n));
  }
  assert.notEqual(xkcdOfDay(3334, '2026-12-07', 1), a, 'skipping one gives another');
  assert.equal(localDay(Date.parse('2026-12-07T23:30:00+01:00')), '2026-12-07');
  assert.equal(typeof hash('x'), 'number');
});

test('it asks only its comics’ own hosts', () => {
  assert.deepEqual(HOSTS, ['xkcd.com', 'imgs.xkcd.com', 'catandgirl.com', 'turnoff.us']);
});
