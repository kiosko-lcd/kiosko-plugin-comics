/**
 * The sample strip of the gallery, the store and docs/: drawn here with
 * canvas paths, made up for Kiosko (no one's comic is copied into the
 * plugin). Three panels, two stick figures and a small screen.
 */
import type { Box, Graphics, Theme } from '@kiosko/sdk';
import type { Strip } from './comics.ts';
import { L } from './i18n.ts';

export const DEMO_TITLE = L('At a glance', 'De un vistazo', 'Auf einen Blick', '一眼看清', '一眼看清');
export const DEMO_ALT = L(
  'The screen also shows the weather, so now I worry about that too.',
  'La pantalla también enseña el tiempo, así que ahora también me preocupa eso.',
  'Der Bildschirm zeigt auch das Wetter, also sorge ich mich jetzt auch darum.',
  '屏幕上还显示天气，所以现在我连天气也担心了。',
  '螢幕上還顯示天氣，所以現在我連天氣也擔心了。',
);
const LINES = [
  L('I put my calendar and the build on a little screen.', 'He puesto mi agenda y la compilación en una pantallita.', 'Ich habe Kalender und Build auf einen kleinen Bildschirm gelegt.', '我把日程和构建状态放到了一块小屏幕上。', '我把行事曆和建置狀態放到了一塊小螢幕上。'),
  L('Now I know at a glance when to worry.', 'Ahora sé de un vistazo cuándo preocuparme.', 'Jetzt sehe ich auf einen Blick, wann ich mir Sorgen machen muss.', '现在我一眼就知道什么时候该担心。', '現在我一眼就知道什麼時候該擔心。'),
  L('…I worry at a glance.', '…me preocupo de un vistazo.', '…ich sorge mich auf einen Blick.', '……我一眼就开始担心。', '……我一眼就開始擔心。'),
];

/** The sample's strip: no address of anyone's (the tests check there is no domain in the demo). */
export const demoStrip = (t: (x: typeof DEMO_TITLE) => string): Strip => ({ comic: 'xkcd', key: 'sample', title: t(DEMO_TITLE), alt: t(DEMO_ALT), link: '', img: '' });

/** The proportions of the sample strip: three square-ish panels in a row. */
export const DEMO_W = 3 * 300 + 2 * 12;
export const DEMO_H = 300;

function figure(g: Graphics, x: number, y: number, s: number, armUp: boolean): void {
  // Head, body, arms, legs: a stick figure `s` tall standing at (x, y).
  g.beginPath();
  g.arc(x, y - s * 0.86, s * 0.12, 0, Math.PI * 2);
  g.moveTo(x, y - s * 0.74);
  g.lineTo(x, y - s * 0.34);
  g.moveTo(x, y - s * 0.62);
  g.lineTo(x - s * 0.18, y - (armUp ? s * 0.78 : s * 0.44));
  g.moveTo(x, y - s * 0.62);
  g.lineTo(x + s * 0.18, y - s * 0.44);
  g.moveTo(x, y - s * 0.34);
  g.lineTo(x - s * 0.14, y);
  g.moveTo(x, y - s * 0.34);
  g.lineTo(x + s * 0.14, y);
  g.stroke();
}

function screen(g: Graphics, x: number, y: number, w: number, h: number, ink: string, worried: boolean): void {
  g.strokeRect(x, y, w, h);
  g.beginPath();
  g.moveTo(x + w / 2, y + h);
  g.lineTo(x + w / 2, y + h * 1.5);
  g.stroke();
  // A tiny calendar block and a build tick (or a cross).
  g.fillStyle = ink;
  g.fillRect(x + w * 0.12, y + h * 0.2, w * 0.34, h * 0.14);
  g.fillRect(x + w * 0.12, y + h * 0.45, w * 0.22, h * 0.1);
  g.beginPath();
  if (worried) {
    g.moveTo(x + w * 0.62, y + h * 0.3);
    g.lineTo(x + w * 0.84, y + h * 0.7);
    g.moveTo(x + w * 0.84, y + h * 0.3);
    g.lineTo(x + w * 0.62, y + h * 0.7);
  } else {
    g.moveTo(x + w * 0.6, y + h * 0.5);
    g.lineTo(x + w * 0.7, y + h * 0.68);
    g.lineTo(x + w * 0.88, y + h * 0.28);
  }
  g.stroke();
}

/**
 * Paints the sample strip into `r` (its proportions kept by the caller),
 * with the theme's ink on the theme's card, and its words in the user's
 * language, wrapped by `wrap`.
 */
export function paintDemoStrip(g: Graphics, r: Box, theme: Theme, t: (x: typeof DEMO_TITLE) => string, wrap: (text: string, w: number, lines: number, size: number) => string[]): void {
  const k = r.w / DEMO_W;
  const ink = theme.colors.ink;
  g.save();
  g.strokeStyle = ink;
  g.fillStyle = ink;
  g.lineWidth = Math.max(1, 3 * k);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const px = r.x + i * 312 * k;
    const pw = 300 * k;
    const ph = r.h;
    g.strokeRect(px + g.lineWidth / 2, r.y + g.lineWidth / 2, pw - g.lineWidth, ph - g.lineWidth);
    const s = ph * 0.46;
    const floor = r.y + ph * 0.92;
    if (i === 0) {
      figure(g, px + pw * 0.3, floor, s, true);
      screen(g, px + pw * 0.58, floor - s * 0.78, pw * 0.3, s * 0.3, ink, false);
    } else if (i === 1) {
      figure(g, px + pw * 0.28, floor, s, false);
      figure(g, px + pw * 0.72, floor, s * 0.95, false);
    } else {
      figure(g, px + pw * 0.24, floor, s, false);
      figure(g, px + pw * 0.46, floor, s * 0.95, false);
      screen(g, px + pw * 0.62, floor - s * 0.78, pw * 0.3, s * 0.3, ink, true);
    }
    // The words, over the figures, as hand lettering would be.
    const size = Math.max(6, 19 * k);
    const lines = wrap(t(LINES[i]!), pw * 0.86, 3, size);
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = `${size}px ${theme.fonts.sans}`;
    lines.forEach((line, j) => g.fillText(line, px + pw / 2, r.y + ph * 0.06 + size * (1.05 + j * 1.15)));
    g.textAlign = 'left';
  }
  g.restore();
}
