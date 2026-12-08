/**
 * Getting today's strip, politely: each comic's list (xkcd's latest, a feed)
 * is asked again only when it is due (every 2 h for xkcd, 6 h for Cat and
 * Girl, 12 h for turnoff.us), with ETag and Last-Modified; a strip of
 * xkcd's archive is asked once and kept; and each picture is downloaded once
 * and kept in the plugin's cache folder (RAM on Linux), the newest few.
 * When a site is down, the last strip got is shown; with nothing to show
 * instead, what failed waits before it is asked again, longer each time.
 */
import { createHttp, HttpError, retryAtOf, type HttpClient } from '@kiosko/sdk';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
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
  /** "One from the archive": the strip each comic showed today, so a new strip mid-day doesn't change it. */
  picks: Partial<Record<ComicId, { day: string; strip: Strip }>>;
}

/** Pictures kept, at most (the newest by use). */
export const MAX_PICTURES = 12;
/** The largest picture downloaded: xkcd has a few posters. */
export const MAX_PICTURE_BYTES = 8 * 1024 * 1024;
/** After a failure, before asking that list again. */
export const RETRY_MS = 15 * 60_000;
/** The longest wait after failures in a row with nothing to show instead. */
export const RETRY_MAX_MS = 6 * 3_600_000;

/**
 * What failed with nothing to show instead (a list never got, a picture never downloaded), by
 * folder and what: not asked again before `until`, twice as long after each failure in a row
 * (Kiosko retries a failed fetch every minute). In memory: a restart tries once more.
 */
const failures = new Map<string, { until: number; error: Error; n: number }>();

function failed(key: string, err: unknown, now: number): unknown {
  // Cut short (the screen went, Kiosko stopped): not the site's failure.
  if (err instanceof Error && err.name === 'AbortError') return err;
  const n = (failures.get(key)?.n ?? 0) + 1;
  const said = err instanceof HttpError && err.retryAt ? err.retryAt : 0;
  failures.set(key, { until: Math.max(now + Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** (n - 1)), said), error: err instanceof Error ? err : new Error(String(err)), n });
  return err;
}

/** The failure still waited for, said again (without asking the site). */
function waiting(key: string, now: number): Error | undefined {
  const f = failures.get(key);
  return f && f.until > now ? new Error(`${f.error.message} (asking again at ${new Date(f.until).toISOString()})`) : undefined;
}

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
    const k = JSON.parse(readFileSync(join(dir, 'comics.json'), 'utf8')) as Partial<Kept>;
    const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    return { lists: obj(k.lists), xkcd: obj(k.xkcd), picks: obj(k.picks) } as Kept;
  } catch {
    return { lists: {}, xkcd: {}, picks: {} };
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
  const key = `${d.cacheDir}|list:${comic}`;
  if (!had?.strips.length) {
    const wait = waiting(key, d.now);
    if (wait) throw wait;
  }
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
    failures.delete(key);
    return fresh;
  } catch (err) {
    if (had?.strips.length) {
      // Keep showing what it had; ask again in a while (or when the site said).
      const retryAt = err instanceof HttpError && err.retryAt ? err.retryAt : d.now + RETRY_MS;
      kept.lists[comic] = { ...had, at: Math.min(d.now, retryAt - c.everyMs) };
      return had;
    }
    throw failed(key, err, d.now);
  }
}

/** An xkcd of the archive, once; `undefined` while it failed recently (asked again later). */
async function xkcdNumber(n: number, d: Deps, kept: Kept): Promise<Strip | null | undefined> {
  if (String(n) in kept.xkcd) return kept.xkcd[String(n)]!;
  const key = `${d.cacheDir}|xkcd:${n}`;
  if (waiting(key, d.now)) return undefined;
  try {
    const { data } = await httpOf(d).json<XkcdJson>(`https://xkcd.com/${n}/info.0.json`, { signal: d.signal, maxBytes: 64 * 1024, noCache: true });
    const s = parseXkcd(data);
    kept.xkcd[String(n)] = s;
    failures.delete(key);
    return s;
  } catch (err) {
    failed(key, err, d.now);
    if (d.signal?.aborted) throw err;
    return undefined;
  }
}

/** The same strip asked twice at once (two widgets of a comic): one answer, one set of requests. */
const inflight = new Map<string, Promise<Strip>>();

/** Which strip to show now. */
export function chooseStrip(comic: ComicId, pick: StripPick, d: Deps): Promise<Strip> {
  const key = `${d.cacheDir}|${comic}|${pick}`;
  let p = inflight.get(key);
  if (!p) {
    p = choose(comic, pick, d).finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

async function choose(comic: ComicId, pick: StripPick, d: Deps): Promise<Strip> {
  const kept = readKept(d.cacheDir);
  try {
    const list = await listOf(comic, d, kept);
    if (pick === 'latest' || !list.strips.length) {
      const s = list.strips[0];
      if (!s) throw new Error(`${COMICS[comic].site}: nothing to show`);
      return s;
    }
    // One from the archive: the one picked today, all day, even when a new strip comes out meanwhile.
    const day = localDay(d.now);
    const today = kept.picks[comic];
    if (today?.day === day) return today.strip;
    let s: Strip | undefined;
    if (comic === 'xkcd' && list.latest) {
      for (let skip = 0; skip < 4 && !s; skip++) {
        const got = await xkcdNumber(xkcdOfDay(list.latest, day, skip), d, kept);
        // Not answering (undefined): the newest meanwhile, not kept as today's.
        if (got === undefined) return list.strips[0]!;
        if (got) s = got;
      }
      if (!s) return list.strips[0]!;
    } else {
      // A feed keeps the last few: one of them, a different one each day.
      s = list.strips[hash(`${comic} ${day}`) % list.strips.length]!;
    }
    kept.picks[comic] = { day, strip: s };
    return s;
  } finally {
    try {
      // Others (another comic, at the same time) may have written meanwhile: what this one changed, over what is there now.
      const now = readKept(d.cacheDir);
      const mine = kept.lists[comic];
      const picked = kept.picks[comic];
      writeKept(d.cacheDir, {
        lists: { ...now.lists, ...(mine ? { [comic]: mine } : {}) },
        xkcd: { ...now.xkcd, ...kept.xkcd },
        picks: { ...now.picks, ...(picked ? { [comic]: picked } : {}) },
      });
    } catch {
      /* a cache that can't be written is only a cache */
    }
  }
}

const pictureFile = (dir: string, url: string) => join(dir, `pic-${createHash('sha1').update(url).digest('hex').slice(0, 16)}${/\.(png|jpe?g|gif|webp)$/i.exec(new URL(url).pathname)?.[0]?.toLowerCase() ?? ''}`);

/** A kept picture that could not be decoded: deleted, so the next fetch downloads it again (after a wait). */
export function forgetPicture(strip: Strip, d: Deps, err: unknown): void {
  try {
    unlinkSync(pictureFile(d.cacheDir, strip.img));
  } catch {
    /* already gone */
  }
  failed(`${d.cacheDir}|pic:${strip.img}`, err, d.now);
}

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
    try {
      // Touched (its time only), so pruning keeps the ones in use.
      const t = new Date();
      utimesSync(file, t, t);
    } catch {
      /* only for pruning */
    }
    return buf;
  } catch {
    /* not there yet */
  }
  const host = new URL(strip.img).hostname;
  if (!COMICS[strip.comic].hosts.includes(host)) throw new Error(`picture from an unexpected host: ${host}`);
  const key = `${d.cacheDir}|pic:${strip.img}`;
  const wait = waiting(key, d.now);
  if (wait) throw wait;
  let buf: Buffer;
  try {
    const res = await (d.fetch ?? fetch)(strip.img, { headers: { 'User-Agent': USER_AGENT }, ...(d.signal ? { signal: d.signal } : {}) });
    if (!res.ok) throw new HttpError(`HTTP ${res.status} from ${host}`, { status: res.status, url: strip.img, ...((s) => (s ? { retryAt: s } : {}))(retryAtOf(res.headers, d.now)) });
    // A page instead of a picture (an error page, a login): never kept as the picture.
    const type = res.headers.get('content-type') ?? '';
    if (!/^image\//i.test(type)) throw new Error(`not a picture (${type || 'no type'}) from ${host}`);
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_PICTURE_BYTES) throw new Error(`picture too large (${declared} bytes) from ${host}`);
    buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_PICTURE_BYTES) throw new Error(`picture too large (${buf.length} bytes) from ${host}`);
  } catch (err) {
    throw failed(key, err, d.now);
  }
  failures.delete(key);
  writeAtomic(file, buf);
  try {
    prune(d.cacheDir);
  } catch {
    /* only tidying */
  }
  return buf;
}
