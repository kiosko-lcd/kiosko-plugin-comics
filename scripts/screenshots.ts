/**
 * The pictures of the README and the store (docs/*.png), painted by Kiosko's
 * own compositor with the sample strip (drawn for Kiosko, no one's comic),
 * at the sizes panels have: a card, a 1920×462 bar, a small tile and a
 * Kindle page in the e-ink theme.
 *
 *   node --conditions=source scripts/screenshots.ts
 */
import { writeFileSync } from 'node:fs';
import { Registry, composeWidget, normalize } from '@kiosko/core';
import { themeById } from '@kiosko/sdk';
import core from '@kiosko/plugin-core';
import plugin from '../src/index.ts';

const registry = new Registry();
registry.add(core);
registry.add(plugin);
const now = Date.parse('2026-12-07T19:42:00');

const shots: [string, number, number, string, string, string?][] = [
  ['strip.png', 640, 240, 'en', 'midnight', 'Comic'],
  ['strip-bar.png', 1920, 462, 'es', 'midnight'],
  ['strip-small.png', 240, 110, 'de', 'graphite'],
  ['strip-kindle.png', 600, 800, 'en', 'ink', 'Comic'],
];
for (const [file, width, height, locale, themeId, title] of shots) {
  const cfg = normalize({ locale, theme: themeId });
  const r = composeWidget({ cfg, registry, theme: themeById(themeId), type: 'comics/strip', width, height, now, ...(title ? { title } : {}) });
  writeFileSync(new URL(`../docs/${file}`, import.meta.url), r.canvas.toBuffer('image/png'));
  console.log(`docs/${file}`);
}
