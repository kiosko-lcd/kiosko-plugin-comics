/**
 * Records the answers the tests read (src/fixtures): xkcd's JSON for the
 * latest strip and two of the archive, and the RSS feeds of Cat and Girl and
 * turnoff.us. Five requests; no picture is kept.
 *
 *   node --conditions=source scripts/capture.ts
 */
import { writeFileSync } from 'node:fs';
import { USER_AGENT } from '../src/version.ts';

const take: [string, string][] = [
  ['https://xkcd.com/info.0.json', 'xkcd-latest.json'],
  ['https://xkcd.com/1/info.0.json', 'xkcd-1.json'],
  ['https://xkcd.com/2000/info.0.json', 'xkcd-2000.json'],
  ['https://catandgirl.com/feed/', 'catandgirl-feed.xml'],
  ['https://turnoff.us/feed.xml', 'turnoff-feed.xml'],
];
for (const [url, file] of take) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  writeFileSync(new URL(`../src/fixtures/${file}`, import.meta.url), await res.text());
  console.log(`src/fixtures/${file}`);
}
