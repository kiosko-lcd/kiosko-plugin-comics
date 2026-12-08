/**
 * `comics/strip`: today's strip, as big as the tile lets it be, with its
 * title, xkcd's title text where there is room and, always, who drew it, its
 * licence and where it comes from. On a dark theme a black-and-white strip
 * is painted light on dark; on e-ink (the Kindle) as drawn. A tap shows the
 * title text big.
 */
import { defineWidget, isDarkTheme, t, type Box, type Graphics, type Image, type RenderContext, type Theme } from '@kiosko/sdk';
import { COMIC_IDS, COMICS, type ComicId, type Strip } from './comics.ts';
import { DEMO_H, DEMO_W, demoStrip, paintDemoStrip } from './demo.ts';
import { chooseStrip, forgetPicture, picture, type StripPick } from './fetch.ts';
import { L } from './i18n.ts';

export interface StripData {
  strip: Strip;
  /** The picture, decoded at about the size it is shown at. */
  picture?: Image;
  /** Its size in pixels (of the sample strip, its proportions). */
  w: number;
  h: number;
  /** Black and white (or nearly): it can be turned round on a dark theme. */
  gray: boolean;
  /** The made-up sample strip (gallery, store, docs/). */
  demo?: boolean;
}

const options = t.object({
  comic: t.enum(COMIC_IDS, {
    default: 'xkcd',
    label: L('Comic', 'Cómic', 'Comic', '漫画', '漫畫'),
    help: L(
      'Only comics whose licence lets anyone show them, with their author and a link: the credit stays on the tile. Their words are in English, as their authors write them.',
      'Solo cómics cuya licencia deja mostrarlos a cualquiera, con su autor y un enlace: el crédito se queda en la tesela. Sus textos están en inglés, como los escriben sus autores.',
      'Nur Comics, deren Lizenz jedem erlaubt, sie mit Autor und Link zu zeigen: die Quellenangabe bleibt auf der Kachel. Ihre Texte sind englisch, wie ihre Autoren sie schreiben.',
      '只收录许可证允许任何人在注明作者并附链接的前提下展示的漫画：署名会一直留在图块上。漫画文字为英文，与作者原文一致。',
      '只收錄授權允許任何人在註明作者並附連結的前提下展示的漫畫：署名會一直留在圖塊上。漫畫文字為英文，與作者原文一致。',
    ),
    labels: Object.fromEntries(COMIC_IDS.map((c) => [c, COMICS[c].label])) as Record<ComicId, ReturnType<typeof L>>,
  }),
  pick: t.enum(['latest', 'random'] as const, {
    default: 'latest',
    label: L('Which strip', 'Qué tira', 'Welcher Strip', '显示哪一则', '顯示哪一則'),
    labels: {
      latest: L('The newest', 'La más reciente', 'Der neueste', '最新的一则', '最新的一則'),
      random: L('One from the archive, a different one each day', 'Una del archivo, distinta cada día', 'Einer aus dem Archiv, jeden Tag ein anderer', '每天从存档中换一则', '每天從存檔中換一則'),
    },
    help: L(
      'xkcd’s whole archive; for the others, the last strips of their feed.',
      'Todo el archivo de xkcd; de los demás, las últimas tiras de su canal.',
      'Bei xkcd das ganze Archiv; bei den anderen die letzten Strips ihres Feeds.',
      'xkcd 可选全部存档；其他漫画为其订阅源中的最近几则。',
      'xkcd 可選全部存檔；其他漫畫為其訂閱源中的最近幾則。',
    ),
  }),
  showTitle: t.boolean({ default: true, label: L('Show the title', 'Mostrar el título', 'Titel zeigen', '显示标题', '顯示標題') }),
  showAlt: t.boolean({
    default: true,
    label: L('Show xkcd’s title text', 'Mostrar el texto oculto de xkcd', 'xkcds Titeltext zeigen', '显示 xkcd 的悬停文字', '顯示 xkcd 的懸停文字'),
    help: L(
      'The joke under the joke, beside the strip when the tile has room. A tap shows it big.',
      'El chiste debajo del chiste, junto a la tira cuando la tesela tiene sitio. Un toque lo muestra en grande.',
      'Der Witz unter dem Witz, neben dem Strip, wenn die Kachel Platz hat. Ein Tippen zeigt ihn groß.',
      '笑话背后的笑话：图块有空间时显示在漫画旁边。轻触可放大显示。',
      '笑話背後的笑話：圖塊有空間時顯示在漫畫旁邊。輕觸可放大顯示。',
    ),
  }),
  darkStyle: t.enum(['auto', 'invert', 'original'] as const, {
    default: 'auto',
    advanced: true,
    label: L('On a dark theme', 'Con un tema oscuro', 'Bei dunklem Thema', '深色主题下', '深色主題下'),
    labels: {
      auto: L('Light lines on dark, when the strip is black and white', 'Líneas claras sobre oscuro, si la tira es en blanco y negro', 'Helle Linien auf Dunkel, wenn der Strip schwarzweiß ist', '黑白漫画显示为深底浅线', '黑白漫畫顯示為深底淺線'),
      invert: L('Always light lines on dark', 'Siempre líneas claras sobre oscuro', 'Immer helle Linien auf Dunkel', '始终深底浅线', '始終深底淺線'),
      original: L('As drawn, on its white page', 'Como está dibujada, en su página blanca', 'Wie gezeichnet, auf weißem Grund', '保持原样（白底）', '保持原樣（白底）'),
    },
  }),
});

type Options = { comic: ComicId; pick: StripPick; showTitle: boolean; showAlt: boolean; darkStyle: 'auto' | 'invert' | 'original' };

/** Where everything goes in the tile: one function for `render` (and the tests). */
export interface Layout {
  title?: { x: number; y: number; w: number; size: number };
  picture: Box;
  /** Beside the strip (or under it), when it leaves room: the title text. */
  side?: Box;
  below?: boolean;
  credit: { x: number; y: number; w: number; size: number };
}

/** Text sizes from the tile's height, so a strip of a bar and a Kindle page both read from afar. */
export function layoutOf(box: Box, data: Pick<StripData, 'w' | 'h' | 'strip'>, o: Pick<Options, 'showTitle' | 'showAlt'>): Layout {
  const credit = Math.round(Math.max(9, Math.min(18, box.h * 0.055, box.w * 0.035)));
  const titleSize = Math.round(Math.max(11, Math.min(30, box.h * 0.085)));
  const showTitle = o.showTitle && box.h >= 110 && !!data.strip.title;
  const top = showTitle ? Math.round(titleSize * 1.35) : 0;
  const bottom = Math.round(credit * 1.5);
  const avail: Box = { x: box.x, y: box.y + top, w: box.w, h: Math.max(1, box.h - top - bottom) };
  const ratio = data.w / Math.max(1, data.h);
  const pw = Math.min(avail.w, avail.h * ratio);
  const ph = pw / ratio;
  const restW = avail.w - pw;
  const restH = avail.h - ph;
  const gap = Math.round(credit * 1.2);
  // Room left over goes to the title text: beside a tall strip in a wide tile, under a wide one in a tall tile.
  let side: Box | undefined;
  if (o.showAlt && data.strip.alt) {
    if (restW >= Math.max(140, box.w * 0.22)) side = { x: avail.x + pw + gap, y: avail.y, w: restW - gap, h: avail.h };
    else if (restH >= Math.max(60, box.h * 0.2)) side = { x: avail.x, y: avail.y + ph + gap, w: avail.w, h: restH - gap };
  }
  const beside = side && side.x > avail.x;
  const x = beside ? avail.x : avail.x + (avail.w - pw) / 2;
  const y = side && !beside ? avail.y : avail.y + (avail.h - ph) / 2;
  return {
    ...(showTitle ? { title: { x: box.x, y: box.y + titleSize, w: box.w, size: titleSize } } : {}),
    picture: { x: Math.round(x), y: Math.round(y), w: Math.round(pw), h: Math.round(ph) },
    ...(side ? { side, ...(beside ? {} : { below: true }) } : {}),
    credit: { x: box.x, y: box.y + box.h - Math.round(credit * 0.35), w: box.w, size: credit },
  };
}

const INVERTED = L('colours inverted', 'colores invertidos', 'Farben invertiert', '颜色已反转', '顏色已反轉');

/**
 * The credit the licences ask for: where it comes from (with its number), who drew it, the licence,
 * and that its colours were turned round when they were (CC BY-NC-SA asks to say what was changed).
 * Shorter on a small tile; the change is said in every length.
 */
export function creditLines(strip: Strip, demo: boolean, t: RenderContext<Options, StripData>['t'], inverted = false): string[] {
  if (demo) return [t(L('Sample strip, drawn for Kiosko', 'Tira de ejemplo, dibujada para Kiosko', 'Beispielstrip, für Kiosko gezeichnet', '示例漫画，为 Kiosko 绘制', '示例漫畫，為 Kiosko 繪製'))];
  const c = COMICS[strip.comic];
  const where = strip.comic === 'xkcd' ? `xkcd.com/${strip.key}` : strip.link.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const changed = inverted ? ` · ${t(INVERTED)}` : '';
  return [`${where} · ${c.author} · ${c.licence}${changed}`, `${where} · ${c.licence}${changed}`, `${where}${changed}`];
}

/** How the picture is painted on this theme. */
export function styleOf(theme: Theme, data: Pick<StripData, 'gray' | 'strip'>, darkStyle: Options['darkStyle']): 'invert' | 'blend' | 'plain' {
  const adapt = COMICS[data.strip.comic].adapt;
  if (isDarkTheme(theme)) {
    if (!adapt || darkStyle === 'original') return 'plain';
    return darkStyle === 'invert' || data.gray ? 'invert' : 'plain';
  }
  // On a light card, a black-and-white strip's white page takes the card's colour.
  return adapt && data.gray ? 'blend' : 'plain';
}

function paintPicture(g: Graphics, img: Image, r: Box, style: 'invert' | 'blend' | 'plain', theme: Theme): void {
  g.save();
  g.beginPath();
  g.rect(r.x, r.y, r.w, r.h);
  g.clip();
  g.imageSmoothingEnabled = true;
  g.drawImage(img, r.x, r.y, r.w, r.h);
  if (style === 'invert') {
    // Black lines on white become the ink on the card: turned round, then held between the two colours.
    g.globalCompositeOperation = 'difference';
    g.fillStyle = '#ffffff';
    g.fillRect(r.x, r.y, r.w, r.h);
    g.globalCompositeOperation = 'lighten';
    g.fillStyle = theme.colors.surface;
    g.fillRect(r.x, r.y, r.w, r.h);
    g.globalCompositeOperation = 'darken';
    g.fillStyle = theme.colors.ink;
    g.fillRect(r.x, r.y, r.w, r.h);
  } else if (style === 'blend') {
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = theme.colors.surface;
    g.fillRect(r.x, r.y, r.w, r.h);
  }
  g.restore();
}

/** The biggest size (from `max` down to `min`) at which all of `text` fits in `w` × `h`, and its lines. */
export function fitText(g: Graphics, kit: RenderContext<Options, StripData>['kit'], text: string, w: number, h: number, family: string, max: number, min = 9): { size: number; lines: string[] } {
  const want = text.replace(/\s+/g, ' ').trim();
  let lines: string[] = [];
  let size = Math.max(min, Math.round(max));
  for (; size > min; size -= 1) {
    lines = kit.wrapLines(g, want, w, Math.max(1, Math.floor(h / (size * 1.25))), { size, family });
    if (lines.join(' ').length >= want.length - 1) return { size, lines };
  }
  return { size: min, lines: kit.wrapLines(g, want, w, Math.max(1, Math.floor(h / (min * 1.25))), { size: min, family }) };
}

function drawCredit(g: Graphics, ctx: RenderContext<Options, StripData>, l: Layout['credit'], lines: string[]): void {
  const font = { size: l.size, family: ctx.theme.fonts.sans, color: ctx.theme.colors.inkDim };
  const line = lines.find((s) => ctx.kit.measureTracked(g, s, font) <= l.w) ?? ctx.kit.truncate(g, lines[lines.length - 1]!, l.w, font);
  ctx.kit.drawTracked(g, line, l.x + l.w, l.y, { ...font, align: 'right' });
}

function drawAltView(g: Graphics, ctx: RenderContext<Options, StripData>, data: StripData): void {
  const { box, kit, theme } = ctx;
  const credit = Math.round(Math.max(9, Math.min(18, box.h * 0.055)));
  const titleSize = Math.round(Math.max(12, Math.min(34, box.h * 0.11)));
  kit.drawTracked(g, kit.truncate(g, data.strip.title, box.w, { size: titleSize, family: theme.fonts.sansBold }), box.x, box.y + titleSize, { size: titleSize, family: theme.fonts.sansBold, color: theme.colors.ink });
  const area = { y: box.y + titleSize * 1.6, h: box.h - titleSize * 1.6 - credit * 1.6 };
  // The biggest size at which the whole title text fits.
  const { size, lines } = fitText(g, kit, data.strip.alt ?? '', box.w, area.h, theme.fonts.sans, Math.min(44, area.h / 2), 10);
  lines.forEach((line, i) => kit.drawTracked(g, line, box.x, area.y + size * (1 + i * 1.25), { size, family: theme.fonts.sans, color: theme.colors.ink }));
  drawCredit(g, ctx, { x: box.x, y: box.y + box.h - Math.round(credit * 0.35), w: box.w, size: credit }, creditLines(data.strip, !!data.demo, ctx.t));
}

/** The strips decoded last, by folder, strip and size: a few, for the tiles on the screens. */
const decoded = new Map<string, StripData>();
const MAX_DECODED = 4;

export const strip = defineWidget({
  id: 'strip',
  name: L('Comic strip', 'Tira cómica', 'Comicstrip', '漫画', '漫畫'),
  description: L(
    'Today’s strip of xkcd, Cat and Girl or turnoff.us, as big as the tile allows, with its author, licence and link. Light on dark on a dark theme; as drawn on e-ink.',
    'La tira del día de xkcd, Cat and Girl o turnoff.us, tan grande como deja la tesela, con su autor, licencia y enlace. Clara sobre oscuro con un tema oscuro; tal cual en tinta electrónica.',
    'Der heutige Strip von xkcd, Cat and Girl oder turnoff.us, so groß, wie die Kachel erlaubt, mit Autor, Lizenz und Link. Hell auf Dunkel bei dunklem Thema; wie gezeichnet auf E-Ink.',
    '今日的 xkcd、Cat and Girl 或 turnoff.us 漫画，在图块中尽量放大，并注明作者、许可证和链接。深色主题下显示为深底浅线；电子墨水屏上保持原样。',
    '今日的 xkcd、Cat and Girl 或 turnoff.us 漫畫，在圖塊中盡量放大，並註明作者、授權和連結。深色主題下顯示為深底淺線；電子墨水螢幕上保持原樣。',
  ),
  icon: 'smile',
  category: 'fun',
  tags: ['comic', 'xkcd', 'strip', 'kindle', 'e-ink'],
  size: { min: { w: 200, h: 90 }, preferred: { w: 640, h: 240 } },
  options,
  fetchSize: true,
  intervalMs: 30 * 60_000,
  timeoutMs: 60_000,
  async fetch(ctx): Promise<StripData> {
    const deps = { cacheDir: ctx.cacheDir, now: ctx.now, signal: ctx.signal };
    const s = await chooseStrip(ctx.options.comic, ctx.options.pick, deps);
    // Decoded at the size it is shown at: a poster of a strip is not kept whole.
    const target = ctx.size ? { width: Math.round(ctx.size.width * ctx.size.zoom), height: Math.round(ctx.size.height * ctx.size.zoom) } : { width: 1600, height: 1000 };
    // The same strip at the same size as last time: the same data, so the tile isn't painted again for nothing.
    const key = `${ctx.cacheDir}|${s.comic}|${s.key}|${s.img}|${target.width}x${target.height}`;
    const had = decoded.get(key);
    if (had && JSON.stringify(had.strip) === JSON.stringify(s)) return had;
    const buf = await picture(s, deps);
    let img: Image;
    try {
      img = ctx.canvas.loadImageScaled ? await ctx.canvas.loadImageScaled(buf, { ...target, fit: 'contain' }) : await ctx.canvas.loadImage(buf);
    } catch (err) {
      // A kept picture that doesn't decode (cut short, not a picture): gone, so it is downloaded again (after a wait).
      forgetPicture(s, deps, err);
      throw err;
    }
    const data: StripData = { strip: s, picture: img, w: img.width, h: img.height, gray: isGray(ctx.canvas, img) };
    decoded.delete(key);
    decoded.set(key, data);
    for (const k of [...decoded.keys()].slice(0, Math.max(0, decoded.size - MAX_DECODED))) decoded.delete(k);
    return data;
  },
  viewMs: 45_000,
  tap: ({ data, view }) => {
    if (!data?.strip.alt) return { pass: true };
    return { view: view === 'alt' ? null : 'alt' };
  },
  render(g, ctx) {
    const data = ctx.data;
    if (!data) return;
    if (ctx.view === 'alt' && data.strip.alt) return drawAltView(g, ctx, data);
    const { box, kit, theme } = ctx;
    const l = layoutOf(box, data, ctx.options);
    if (l.title) {
      const font = { size: l.title.size, family: theme.fonts.sansBold, color: theme.colors.ink };
      kit.drawTracked(g, kit.truncate(g, data.strip.title, l.title.w, font), l.title.x, l.title.y, font);
    }
    if (data.demo) {
      paintDemoStrip(g, l.picture, theme, ctx.t, (text, w, n, size) => kit.wrapLines(g, text, w, n, { size, family: theme.fonts.sans }));
    }
    const style = data.demo ? 'plain' : styleOf(theme, data, ctx.options.darkStyle);
    if (!data.demo && data.picture) paintPicture(g, data.picture, l.picture, style, theme);
    if (l.side && data.strip.alt) {
      const { size, lines } = fitText(g, kit, data.strip.alt, l.side.w, l.side.h, theme.fonts.sans, Math.min(30, l.side.h / 3, (l.title?.size ?? 30) * 0.9));
      const top = l.below ? l.side.y : l.side.y + (l.side.h - lines.length * size * 1.25) / 2;
      lines.forEach((line, i) => kit.drawTracked(g, line, l.side!.x, top + size * (0.95 + i * 1.25), { size, family: theme.fonts.sans, color: theme.colors.inkDim }));
    }
    drawCredit(g, ctx, l.credit, creditLines(data.strip, !!data.demo, ctx.t, style === 'invert'));
  },
  demo: ({ locale }) => {
    const tr = (x: Parameters<typeof localizeDemo>[0]) => localizeDemo(x, locale);
    return { data: { strip: demoStrip(tr), w: DEMO_W, h: DEMO_H, gray: true, demo: true } };
  },
});

/** The demo's texts in a language, without a render context. */
function localizeDemo(x: ReturnType<typeof L>, locale: string): string {
  if (typeof x === 'string') return x;
  const l = locale.toLowerCase();
  const key = l.startsWith('zh') ? (/hant|tw|hk|mo/.test(l) ? 'zh-Hant' : 'zh-Hans') : l.split('-')[0]!;
  return (x as Record<string, string>)[key] ?? x.en;
}

/** Whether a picture is black and white, or nearly (a strip with a touch of colour is not). */
export function isGray(canvas: { createCanvas: (w: number, h: number) => { getContext: (k: '2d') => Graphics } }, img: Image): boolean {
  const n = 48;
  const c = canvas.createCanvas(n, n);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, n, n);
  const px = g.getImageData(0, 0, n, n).data;
  let colour = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3]! < 16) continue;
    const r = px[i]!, gg = px[i + 1]!, b = px[i + 2]!;
    if (Math.max(r, gg, b) - Math.min(r, gg, b) > 40) colour++;
  }
  return colour <= n * n * 0.01;
}
