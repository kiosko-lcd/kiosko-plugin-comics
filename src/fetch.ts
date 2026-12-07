/**
 * Getting today's strip, politely: each comic's list (xkcd's latest, a feed)
 * is asked again only when it is due (every 2 h for xkcd, 6 h for Cat and
 * Girl, 12 h for turnoff.us), with ETag and Last-Modified; a strip of
 * xkcd's archive is asked once and kept; and each picture is downloaded once
 * and kept in the plugin's cache folder (RAM on Linux), the newest few.
 * When a site is down, the last strip got is shown.
 */
import { createHttp, HttpError, type HttpClient } from '@kiosko/sdk';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMICS, hash, localDay, parseFeed, parseXkcd, xkcdOfDay, type ComicId, type Strip, type XkcdJson } from './comics.ts';
import { AGENT, USER_AGENT } from './version.ts';

export type StripPick = 'latest' | 'random';

/** What is kept between fetches, in `comics.json` of the cache folder. */
interface Kept {
  /** Per comic: when its list was last asked, and what it said. */
  lists: Partial<Record<ComicId, { at: number; latest?: number; strips: Strip[] }>>;
  /** xkcd strips of the archive already asked, by number (`null`: it has no picture). */
  xkcd: Record<string, Strip | null>;
}

/** Pictures kept, at most (the newest by use). */
export const MAX_PICTURES = 12;
/** The largest picture downloaded: xkcd has a few posters. */
export const MAX_PICTURE_BYTES = 8 * 1024 * 1024;
/** After a failure, before asking that list again. */
export const RETRY_MS = 15 * 60_000;

export interface Deps {
  cacheDir: string;
  now: number;
  signal?: AbortSignal;
  http?: HttpClient;
  fetch?: typeof fetch;
}

let shared: HttpClient | undefined;
const httpOf = (d: Deps) => d.http ?? (shared ??= createHttp({ agent: AGENT }));

function readKept(dir: string): Kept {
  try {
    const k = JSON.parse(readFileSync(join(dir, 'comics.json'), 'utf8')) as Kept;
    return { lists: k.lists ?? {}, xkcd: k.xkcd ?? {} };
  } catch {
    return { lists: {}, xkcd: {} };
  }
}

function writeAtomic(file: string, body: string | Uint8Array): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, body);
  renameSync(tmp, file);
}

function writeKept(dir: string, k: Kept): void {
  mkdirSync(dir, { recursive: true });
  // The archive's strips asked are few (one a day), but bounded all the same.
  const nums = Object.keys(k.xkcd);
  for (const n of nums.slice(0, Math.max(0, nums.length - 60))) delete k.xkcd[n];
  writeAtomic(join(dir, 'comics.json'), JSON.stringify(k));
}

/** A comic's list of strips (newest first) and, for xkcd, the latest number: asked again only when due. */
async function listOf(comic: ComicId, d: Deps, kept: Kept): Promise<{ latest?: number; strips: Strip[] }> {
  const c = COMICS[comic];
  const had = kept.lists[comic];
  if (had && d.now - had.at < c.everyMs && had.strips.length) return had;
  const http = httpOf(d);
  try {
    let fresh: { latest?: number; strips: Strip[] };
    if (c.kind === 'xkcd') {
      const { data } = await http.json<XkcdJson>('https://xkcd.com/info.0.json', { signal: d.signal, maxBytes: 64 * 1024 });
      const s = parseXkcd(data);
      fresh = { latest: data.num, strips: s ? [s] : (had?.strips ?? []) };
    } else {
      const { data } = await http.text(c.feed!, { signal: d.signal, maxBytes: 2 * 1024 * 1024 });
      fresh = { strips: parseFeed(c, data) };
    }
    if (!fresh.strips.length && !fresh.latest) throw new Error(`${c.site}: no strips in its answer`);
    kept.lists[comic] = { at: d.now, ...fresh };
    return fresh;
  } catch (err) {
    if (had?.strips.length) {
      // Keep showing what it had; ask again in a while (or when the site said).
      const retryAt = err instanceof HttpError && err.retryAt ? err.retryAt : d.now + RETRY_MS;
      kept.lists[comic] = { ...had, at: Math.min(d.now, retryAt - c.everyMs) };
      return had;
    }
    throw err;
  }
}

/** An xkcd of the archive, once. */
async function xkcdNumber(n: number, d: Deps, kept: Kept): Promise<Strip | null> {
  if (String(n) in kept.xkcd) return kept.xkcd[String(n)]!;
  const { data } = await httpOf(d).json<XkcdJson>(`https://xkcd.com/${n}/info.0.json`, { signal: d.signal, maxBytes: 64 * 1024, noCache: true });
  const s = parseXkcd(data);
  kept.xkcd[String(n)] = s;
  return s;
}

/** Which strip to show now. */
export async function chooseStrip(comic: ComicId, pick: StripPick, d: Deps): Promise<Strip> {
  const kept = readKept(d.cacheDir);
  try {
    const list = await listOf(comic, d, kept);
    if (pick === 'latest' || !list.strips.length) {
      const s = list.strips[0];
      if (!s) throw new Error(`${COMICS[comic].site}: nothing to show`);
      return s;
    }
    const day = localDay(d.now);
    if (comic === 'xkcd' && list.latest) {
      for (let skip = 0; skip < 4; skip++) {
        const s = await xkcdNumber(xkcdOfDay(list.latest, day, skip), d, kept);
        if (s) return s;
      }
      return list.strips[0]!;
    }
    // A feed keeps the last few: one of them, a different one each day.
    return list.strips[hash(`${comic} ${day}`) % list.strips.length]!;
  } finally {
    try {
      writeKept(d.cacheDir, kept);
    } catch {
      /* a cache that can't be written is only a cache */
    }
  }
}

const pictureFile = (dir: string, url: string) => join(dir, `pic-${createHash('sha1').update(url).digest('hex').slice(0, 16)}${/\.(png|jpe?g|gif|webp)$/i.exec(new URL(url).pathname)?.[0]?.toLowerCase() ?? ''}`);

/** The newest `MAX_PICTURES` by use; the rest deleted. */
function prune(dir: string): void {
  const pics = readdirSync(dir)
    .filter((f) => f.startsWith('pic-'))
    .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const { f } of pics.slice(MAX_PICTURES)) unlinkSync(join(dir, f));
}

/** A strip's picture: from the cache folder, or downloaded once and kept. */
export async function picture(strip: Strip, d: Deps): Promise<Buffer> {
  mkdirSync(d.cacheDir, { recursive: true });
  const file = pictureFile(d.cacheDir, strip.img);
  try {
    const buf = readFileSync(file);
    // Touched, so pruning keeps the ones in use.
    writeFileSync(file, buf);
    return buf;
  } catch {
    /* not there yet */
  }
  const host = new URL(strip.img).hostname;
  if (!COMICS[strip.comic].hosts.includes(host)) throw new Error(`picture from an unexpected host: ${host}`);
  const res = await (d.fetch ?? fetch)(strip.img, { headers: { 'User-Agent': USER_AGENT }, ...(d.signal ? { signal: d.signal } : {}) });
  if (!res.ok) throw new HttpError(`HTTP ${res.status} from ${host}`, { status: res.status, url: strip.img });
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_PICTURE_BYTES) throw new Error(`picture too large (${declared} bytes) from ${host}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_PICTURE_BYTES) throw new Error(`picture too large (${buf.length} bytes) from ${host}`);
  writeAtomic(file, buf);
  try {
    prune(d.cacheDir);
  } catch {
    /* only tidying */
  }
  return buf;
}
