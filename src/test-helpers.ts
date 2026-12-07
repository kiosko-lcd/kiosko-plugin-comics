/**
 * For the tests: the real answers recorded from xkcd, Cat and Girl and
 * turnoff.us (src/fixtures, see NOTICE), a `fetch` that serves them and
 * keeps what was asked, and a throwaway cache folder.
 */
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.TZ = 'Europe/Madrid';

export const fixture = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
export const fixtureJson = (name: string): unknown => JSON.parse(fixture(name));

export const tempDir = () => mkdtempSync(join(tmpdir(), 'comics-test-'));

export interface Asked {
  url: URL;
  headers: Record<string, string>;
}

/** A tiny PNG (4×3, a black bar on white), made with the canvas: what a strip's bytes look like. */
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAAgSURBVAiZTcqxEQAgAAMh3nP/lWMrNW2bz4FKBS786QHjpwcHJjZw9gAAAABJRU5ErkJggg==', 'base64');

/** A `fetch` that answers with the first route whose test matches `host/path`, 404 otherwise. */
export function fakeFetch(routes: [RegExp, (url: URL) => Response][]) {
  const asked: Asked[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const h = init?.headers instanceof Headers ? Object.fromEntries(init.headers.entries()) : ((init?.headers ?? {}) as Record<string, string>);
    asked.push({ url, headers: Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v])) });
    const route = routes.find(([re]) => re.test(`${url.host}${url.pathname}`));
    return route ? route[1](url) : new Response('<!DOCTYPE html><title>404</title>', { status: 404, headers: { 'content-type': 'text/html' } });
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}

const json = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'application/json', etag: '"x"' } });
const xml = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'application/rss+xml' } });
const png = () => new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });

/** The three sites, as they answered on 7 December 2026. */
export function sites() {
  return fakeFetch([
    [/^xkcd\.com\/info\.0\.json$/, () => json(fixture('xkcd-latest.json'))],
    [/^xkcd\.com\/1\/info\.0\.json$/, () => json(fixture('xkcd-1.json'))],
    [/^xkcd\.com\/\d+\/info\.0\.json$/, () => json(fixture('xkcd-2000.json'))],
    [/^catandgirl\.com\/feed\/$/, () => xml(fixture('catandgirl-feed.xml'))],
    [/^turnoff\.us\/feed\.xml$/, () => xml(fixture('turnoff-feed.xml'))],
    [/^(imgs\.xkcd\.com|catandgirl\.com|turnoff\.us)\/.+\.(png|jpe?g|gif)$/, () => png()],
  ]);
}
