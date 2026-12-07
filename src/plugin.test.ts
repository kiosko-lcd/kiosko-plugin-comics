import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plugin from './index.ts';
import { VERSION } from './version.ts';

const json = (file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

test('one version everywhere: package.json, the manifest, the plugin and its User-Agent', () => {
  const pkg = json('package.json');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(plugin.version, pkg.version);
  assert.equal(json('kiosko-manifest.json').version, pkg.version);
  assert.equal(VERSION, pkg.version);
  assert.equal(pkg.kiosko.id, plugin.id);
  assert.equal(pkg.kiosko.sdk, plugin.sdk);
  assert.deepEqual(pkg.kiosko.languages, plugin.languages);
});

test('it contacts the comics’ sites only, and has no option that sends anything anywhere', () => {
  assert.deepEqual(plugin.permissions, { network: ['xkcd.com', 'imgs.xkcd.com', 'catandgirl.com', 'turnoff.us'] });
  assert.deepEqual(plugin.languages, ['en', 'es', 'de', 'zh-Hant', 'zh-Hans']);
});

test('demo data names no real place on the network: no domain in it', () => {
  const text = JSON.stringify((plugin.widgets ?? []).map((w) => w.demo?.({ options: {} as never, now: 0, locale: 'en' })));
  assert.deepEqual([...text.matchAll(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi)].map((m) => m[0]), []);
});
