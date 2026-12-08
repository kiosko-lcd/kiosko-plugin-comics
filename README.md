# kiosko-plugin-comics

Today's comic strip on the panel, as big as the tile allows, from a 1920×462 bar to a Kindle page: **xkcd**, **Cat and Girl** or **turnoff.us**, whose licences let anyone show them with their author and a link, which stay on the tile. Light lines on dark on a dark theme; as drawn on e-ink. No key, no account.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![A strip on a card](docs/strip.png)

## Install

In Kiosko, **Plugins → Install from npm** → `kiosko-plugin-comics`, then restart Kiosko. Or from a terminal:

```sh
npm install --prefix ~/.config/kiosko/plugins kiosko-plugin-comics
```

(macOS: `~/Library/Application Support/Kiosko/plugins`, Windows: `%APPDATA%\Kiosko\plugins`.)

## Requirements

Nothing to sign up for: internet access to the comic's site.

**Non-commercial use only.** All three comics are under Creative Commons licences with *NonCommercial* (CC BY-NC 2.5, CC BY-NC-SA 2.5 and 4.0): they may be shown for non-commercial purposes only (a panel at home, say), with the credit the widget paints. Showing them for a business's benefit (a shop's or a café's screen, a paid service) is outside what their licences allow.

## What it does on your machine

- **Internet**: `xkcd.com` and `imgs.xkcd.com` (xkcd's JSON and its pictures), `catandgirl.com` (its RSS feed and pictures), `turnoff.us` (its RSS feed and pictures). Only the comic each widget shows, and only while it can be on a screen. Nothing about you is sent: the requests name the plugin and Kiosko, nothing else.
- **Politely**: each comic's list is asked again only when due (every 2 h for xkcd, which publishes on Mondays, Wednesdays and Fridays; every 6 h for Cat and Girl; every 12 h for turnoff.us), with ETag and Last-Modified; an archive strip is asked once; each picture is downloaded once. A site that answers 429 or 503 is left alone for as long as it says (or a quarter of an hour), and the last strip stays on the tile meanwhile. With nothing got yet to show instead, what failed (a list, a picture) is asked again after a quarter of an hour, then half an hour, and so on up to six hours, not every minute as Kiosko retries a failed fetch. A picture is kept only when the site sends a picture (an error page is not), and one that is spoilt in the cache folder is deleted and downloaded again.
- **Files**: only in its cache folder (RAM on Linux): `comics.json` (the lists it got, and today's strip from the archive) and the twelve newest pictures. Nothing in its data folder.

## Widgets

### Comic strip — `comics/strip`

The strip, as big as the tile lets it be, with its title above and, always, its credit at the foot: the strip's address, the author and the licence (`xkcd.com/3334 · Randall Munroe · CC BY-NC 2.5`; just the address on a small tile), and "colours inverted" whenever it is painted light on dark (the share-alike licences ask to say what was changed). Where the strip leaves room, **xkcd's title text** (the joke under the joke) goes beside it (a tall strip in a wide bar) or under it (a wide strip on a Kindle page). On a touch screen, or with **Tap** in the editor's Screens view, **a tap shows the title text big**; another, or 45 s, goes back.

On a **dark theme**, a black-and-white strip is painted light on dark, in the theme's own ink and card colours; a strip in colour stays as drawn (**On a dark theme**, advanced: always, or never). On a light theme its white page takes the card's colour. On **e-ink** (the Kindle, the `ink` theme) it is painted as drawn, and Kiosko turns it into the screen's grays.

| Option | |
|---|---|
| Comic | xkcd (default), Cat and Girl or turnoff.us. Their words are in English, as their authors write them. |
| Which strip | The newest (default), or one from the archive, a different one each day and the same all that day, even when a new strip comes out meanwhile (xkcd's whole archive; for the others, the last strips of their feed). |
| Show the title | On. |
| Show xkcd's title text | On: beside or under the strip when there is room. |
| On a dark theme | Light lines on dark when the strip is black and white (default), always, or as drawn (advanced). |

![On a 1920×462 bar, with the title text beside it](docs/strip-bar.png)

![On a Kindle page, in the e-ink theme](docs/strip-kindle.png) ![Small](docs/strip-small.png)

The pictures above are the sample strip, drawn for Kiosko; the gallery and the store show it too. Two widgets in one tile take turns, so a tile can rotate between comics.

## The comics, and why these

Only comics whose licence lets anyone show them, non-commercially, with their author and a link back; the credit is part of every picture the widget paints, whatever its size. Each licence was read on the comic's site before it went in (see NOTICE):

| Comic | Author | Licence | Read from |
|---|---|---|---|
| [xkcd](https://xkcd.com) | Randall Munroe | [CC BY-NC 2.5](https://xkcd.com/license.html) | its JSON (`info.0.json`) |
| [Cat and Girl](https://catandgirl.com) | Dorothy Gambrell | CC BY-NC-SA 2.5 | its RSS feed, only the posts filed as comics |
| [turnoff.us](https://turnoff.us) | Daniel Stori | CC BY-NC-SA 4.0 | its RSS feed (it publishes now and then; its last strip is from January 2025) |

Not here, on purpose: GoComics, The Far Side, newspaper strips and any comic whose licence doesn't allow it, and nothing that means reading a web page instead of the feed its author offers.

## Tested against

- **The real sites**, on 7 December 2026: xkcd's JSON (strips 1, 2000 and 3334) and both feeds, recorded in `src/fixtures` (`scripts/capture.ts`) and read by the tests: the parsers, Cat and Girl's news left out, http pictures asked over https, pictures from other hosts refused, what is asked when (and not asked again), a site down (the last strip stays), the strip of the day.
- **A Kiosko 0.2.29 sandbox**, live, isolated in its own process: xkcd 3334 on a 1920×462 bar (light on dark, its title text beside it), Cat and Girl's latest in colour next to it, and a turnoff.us strip from the feed on a 600×800 screen in the e-ink theme; a tap on xkcd showed its title text.

## Development

```sh
npm test                                          # the tests, on the recorded answers
npm run check                                     # types
node --conditions=source scripts/screenshots.ts   # docs/*.png from the sample strip
node --conditions=source scripts/capture.ts       # record the answers again (five requests)
```

## License

MIT. The comics are their authors', under the licences above, for non-commercial use only (see Requirements); the recorded answers in `src/fixtures` are theirs too (see NOTICE).
