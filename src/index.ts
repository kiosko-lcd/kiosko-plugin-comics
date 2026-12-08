/**
 * Today's comic strip on the panel: xkcd, Cat and Girl or turnoff.us, whose
 * licences let anyone show them with their author and a link. As big as the
 * tile allows, a bar or a Kindle page, with the credit always on it.
 */
import { definePlugin } from '@kiosko/sdk';
import { HOSTS } from './comics.ts';
import { L, LANGUAGES } from './i18n.ts';
import { strip } from './strip.ts';
import { VERSION } from './version.ts';

export { strip } from './strip.ts';

export default definePlugin({
  id: 'comics',
  name: L('Comics', 'Cómics', 'Comics', '漫画', '漫畫'),
  version: VERSION,
  description: L(
    'Today’s comic strip, as big as the tile allows, from a bar to a Kindle page: xkcd, Cat and Girl or turnoff.us, whose licences let anyone show them with their author and a link, which stay on the tile. Light lines on dark on a dark theme; as drawn on e-ink. No key, no account.',
    'La tira cómica del día, tan grande como deja la tesela, de una barra a una página del Kindle: xkcd, Cat and Girl o turnoff.us, cuyas licencias dejan mostrarlas a cualquiera con su autor y un enlace, que se quedan en la tesela. Líneas claras sobre oscuro con un tema oscuro; tal cual en tinta electrónica. Sin clave ni cuenta.',
    'Der heutige Comicstrip, so groß, wie die Kachel erlaubt, von der Leiste bis zur Kindle-Seite: xkcd, Cat and Girl oder turnoff.us, deren Lizenzen jedem erlauben, sie mit Autor und Link zu zeigen, die auf der Kachel bleiben. Helle Linien auf Dunkel bei dunklem Thema; wie gezeichnet auf E-Ink. Ohne Schlüssel, ohne Konto.',
    '今日漫画，在图块中尽量放大，从长条屏到 Kindle 整页都适用：xkcd、Cat and Girl 或 turnoff.us，其许可证允许任何人在注明作者并附链接的前提下展示，署名会一直留在图块上。深色主题下为深底浅线；电子墨水屏上保持原样。无需密钥或账号。',
    '今日漫畫，在圖塊中盡量放大，從長條螢幕到 Kindle 整頁都適用：xkcd、Cat and Girl 或 turnoff.us，其授權允許任何人在註明作者並附連結的前提下展示，署名會一直留在圖塊上。深色主題下為深底淺線；電子墨水螢幕上保持原樣。無需金鑰或帳號。',
  ),
  author: 'Loksly',
  license: 'MIT',
  homepage: 'https://github.com/kiosko-lcd/kiosko-plugin-comics#readme',
  repository: 'https://github.com/kiosko-lcd/kiosko-plugin-comics',
  icon: 'smile',
  sdk: '^0.2.24',
  platforms: ['linux', 'darwin', 'win32'],
  languages: LANGUAGES,
  // Each comic's API or feed, and where its pictures are. Nothing else.
  permissions: { network: HOSTS },
  resources: {
    memoryMb: 30,
    cpu: 'low',
    note: L(
      'The strip is kept decoded at the size it is shown at; the newest dozen pictures stay in its cache folder.',
      'La tira se guarda descodificada al tamaño al que se ve; las doce imágenes más recientes quedan en su carpeta de caché.',
      'Der Strip wird in der angezeigten Größe dekodiert gehalten; die zwölf neuesten Bilder bleiben im Cache-Ordner.',
      '漫画按显示尺寸解码后保存在内存中；最近的十二张图片保留在缓存文件夹里。',
      '漫畫按顯示尺寸解碼後保存在記憶體中；最近的十二張圖片保留在快取資料夾裡。',
    ),
  },
  widgets: [strip],
});
