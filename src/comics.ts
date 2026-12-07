/**
 * The comics the plugin shows, and only these: each one's licence lets
 * anyone show it, unchanged in what it says, with its author named and a
 * link back, as long as nobody sells it. Kiosko is free software and the
 * panel is the user's own, so a strip on it is that. The licence of each was
 * read on its own site (see NOTICE) before it went in. What the licence
 * doesn't allow (GoComics, The Far Side, newspaper strips) is not here, and
 * nothing is scraped from a page: xkcd answers in JSON, the others in RSS.
 */
import type { Localized } from '@kiosko/sdk';
import { L } from './i18n.ts';

export const COMIC_IDS = ['xkcd', 'catandgirl', 'turnoff'] as const;
export type ComicId = (typeof COMIC_IDS)[number];

export interface Comic {
  id: ComicId;
  /** As its author writes it. */
  name: string;
  author: string;
  /** Its site, as the credit line writes it (no scheme). */
  site: string;
  licence: string;
  licenceUrl: string;
  /** Whether its licence lets the strip be adapted: only then are its colours turned round on a dark theme. */
  adapt: boolean;
  /** How it is read: xkcd's JSON, or an RSS feed. */
  kind: 'xkcd' | 'rss';
  feed?: string;
  /** In the feed, only the items of this category are strips (Cat and Girl posts news too). */
  category?: string;
  /** The hosts asked: the feed or API, and where the pictures are. */
  hosts: string[];
  /** How often its list of strips is asked again, at most. */
  everyMs: number;
  /** What the editor says about it. */
  label: Localized;
}

const H = 3_600_000;

export const COMICS: Record<ComicId, Comic> = {
  xkcd: {
    id: 'xkcd',
    name: 'xkcd',
    author: 'Randall Munroe',
    site: 'xkcd.com',
    licence: 'CC BY-NC 2.5',
    licenceUrl: 'https://xkcd.com/license.html',
    adapt: true,
    kind: 'xkcd',
    hosts: ['xkcd.com', 'imgs.xkcd.com'],
    // A new one on Mondays, Wednesdays and Fridays.
    everyMs: 2 * H,
    label: L(
      'xkcd, by Randall Munroe (English)',
      'xkcd, de Randall Munroe (en inglés)',
      'xkcd von Randall Munroe (Englisch)',
      'xkcd，Randall Munroe 作（英文）',
      'xkcd，Randall Munroe 作（英文）',
    ),
  },
  catandgirl: {
    id: 'catandgirl',
    name: 'Cat and Girl',
    author: 'Dorothy Gambrell',
    site: 'catandgirl.com',
    licence: 'CC BY-NC-SA 2.5',
    licenceUrl: 'https://catandgirl.com/',
    adapt: true,
    kind: 'rss',
    feed: 'https://catandgirl.com/feed/',
    category: 'comic',
    hosts: ['catandgirl.com'],
    // About one a week.
    everyMs: 6 * H,
    label: L(
      'Cat and Girl, by Dorothy Gambrell (English)',
      'Cat and Girl, de Dorothy Gambrell (en inglés)',
      'Cat and Girl von Dorothy Gambrell (Englisch)',
      'Cat and Girl，Dorothy Gambrell 作（英文）',
      'Cat and Girl，Dorothy Gambrell 作（英文）',
    ),
  },
  turnoff: {
    id: 'turnoff',
    name: 'turnoff.us',
    author: 'Daniel Stori',
    site: 'turnoff.us',
    licence: 'CC BY-NC-SA 4.0',
    licenceUrl: 'https://turnoff.us/',
    adapt: true,
    kind: 'rss',
    feed: 'https://turnoff.us/feed.xml',
    hosts: ['turnoff.us'],
    // Now and then; its feed keeps the last ten.
    everyMs: 12 * H,
    label: L(
      'turnoff.us, by Daniel Stori: programming and Linux (English)',
      'turnoff.us, de Daniel Stori: programación y Linux (en inglés)',
      'turnoff.us von Daniel Stori: Programmierung und Linux (Englisch)',
      'turnoff.us，Daniel Stori 作：编程与 Linux（英文）',
      'turnoff.us，Daniel Stori 作：程式設計與 Linux（英文）',
    ),
  },
};

/** Every host the plugin may ask, once. */
export const HOSTS = [...new Set(COMIC_IDS.flatMap((c) => COMICS[c].hosts))];

/** One strip, as the plugin keeps it. */
export interface Strip {
  comic: ComicId;
  /** Its number (xkcd) or the last part of its address. */
  key: string;
  title: string;
  /** xkcd's "title text", the joke under the joke. */
  alt?: string;
  /** Its page, for the credit. */
  link: string;
  /** Its day, `YYYY-MM-DD`, when known. */
  date?: string;
  /** The picture's address. */
  img: string;
}

/* ---------- xkcd ---------- */

export interface XkcdJson {
  num: number;
  title?: string;
  safe_title?: string;
  alt?: string;
  img?: string;
  year?: string;
  month?: string;
  day?: string;
  link?: string;
}

const pad = (n: string | undefined) => (n ?? '').padStart(2, '0');

/** A strip from xkcd's `info.0.json`; `null` when it has no picture to show (some interactive ones). */
export function parseXkcd(j: XkcdJson): Strip | null {
  if (!j || !Number.isInteger(j.num) || typeof j.img !== 'string' || !/^https:\/\/imgs\.xkcd\.com\/comics\/.+\.(png|jpg|jpeg|gif)$/i.test(j.img)) return null;
  const date = j.year && j.month && j.day ? `${j.year}-${pad(j.month)}-${pad(j.day)}` : undefined;
  return {
    comic: 'xkcd',
    key: String(j.num),
    title: (j.safe_title || j.title || `#${j.num}`).trim(),
    ...(j.alt?.trim() ? { alt: j.alt.trim() } : {}),
    link: `https://xkcd.com/${j.num}/`,
    ...(date ? { date } : {}),
    img: j.img,
  };
}

/** xkcd has no 404: the number is the joke. */
export const XKCD_MISSING = new Set([404]);

/* ---------- RSS ---------- */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Text out of an RSS field: CDATA opened, tags dropped, entities read. */
export function plain(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

const field = (item: string, tag: string) => {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(item);
  return m ? m[1]! : '';
};

/** The day of an RSS date (`Sat, 05 Dec 2026 20:16:56 +0000`), as `YYYY-MM-DD` in UTC. */
function dayOf(rss: string): string | undefined {
  const t = Date.parse(rss);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : undefined;
}

/**
 * The strips of a comic's RSS feed, newest first: items of its category (when
 * it has one) with a picture in them. Pictures asked over https always.
 */
export function parseFeed(comic: Comic, xml: string): Strip[] {
  const out: Strip[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const item = m[1]!;
    if (comic.category) {
      const cats = [...item.matchAll(/<category>([\s\S]*?)<\/category>/gi)].map((c) => plain(c[1]!).toLowerCase());
      if (!cats.includes(comic.category)) continue;
    }
    const html = `${field(item, 'content:encoded')} ${field(item, 'description')}`.replace(/<!\[CDATA\[|\]\]>/g, '');
    const src = /<img\b[^>]*\bsrc="([^"]+)"/i.exec(html)?.[1];
    const link = plain(field(item, 'link'));
    if (!src || !link) continue;
    let img: URL;
    try {
      img = new URL(src.replace(/&amp;/g, '&'), link);
    } catch {
      continue;
    }
    if (!/\.(png|jpe?g|gif|webp)$/i.test(img.pathname)) continue;
    // Only pictures from the comic's own hosts: the feed decides nothing else.
    if (!comic.hosts.includes(img.hostname)) continue;
    img.protocol = 'https:';
    const page = link.replace(/^http:\/\//, 'https://');
    const date = dayOf(plain(field(item, 'pubDate')));
    out.push({
      comic: comic.id,
      key: page.replace(/\/+$/, '').split('/').pop() || page,
      title: plain(field(item, 'title')) || comic.name,
      link: page,
      ...(date ? { date } : {}),
      img: img.href,
    });
  }
  return out;
}

/* ---------- which one today ---------- */

/** A number from a text, the same everywhere (FNV-1a). */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The local day of a moment, `YYYY-MM-DD`. */
export function localDay(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The xkcd of the day from its archive: the same all day for everyone with
 * the same day, a different one tomorrow. `skip` moves on when one can't be
 * shown (no picture).
 */
export function xkcdOfDay(latest: number, day: string, skip = 0): number {
  let n = 1 + ((hash(`xkcd ${day}`) + skip * 7919) % Math.max(1, latest));
  while (XKCD_MISSING.has(n)) n = n === latest ? 1 : n + 1;
  return n;
}
