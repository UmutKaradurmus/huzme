# HUZME

A light puzzle for the browser. An oil lamp shines into the hall of an old temple; turn mirrors, half mirrors and prisms until every crystal receives exactly the colour it wants. *Huzme* is Turkish for a beam of light. Built with TypeScript and WebGL2, with zero runtime dependencies and not a single image or sound file.

**[Play it in your browser](https://www.umut-karadurmus.com/projects/huzme)**

![A hall with a lamp, a prism splitting its light into red, green and blue, mirrors and crystals](docs/screenshot.jpg)

## Three ways to play

- **Journey**: 36 levels in six chapters. Up to three stars for few moves.
- **Today's halls**: three puzzles a day, the same for everyone. Your first attempt counts.
- **Night watch**: endless halls. Every hall you light refills some oil; when the lamp goes out, the watch is over.

## Pieces

| Piece | What it does |
|---|---|
| Mirror | Reflects light. Turns in steps of 22.5°, so light always travels in one of eight directions |
| Half mirror | Reflects the light and lets the same light through |
| Coloured glass | Only its own colours pass |
| Prism | Bends red 45° to the left and blue 45° to the right, green goes straight on. It also works backwards |
| Crystal | Wakes when it receives exactly the colours marked around it: red on top, green right, blue left |
| Closed eye | Must stay dark |
| Coloured studs | Mirrors with the same studs turn together |

Turning the same piece several times in a row is one move.

## Controls

| Device | Controls |
|---|---|
| Touch | Tap to turn, or hold and turn it like a dial |
| Mouse | Left click, drag or wheel; right click turns the other way |
| Keyboard | Arrow keys or N choose a piece, Space and Q turn it, H hint, R start over, Esc pause, M sound |

## Quick start

Requirements are Node.js 22.12 or newer and npm. Browser tests also need an installed Chrome or Chromium.

```sh
npm ci
npm run dev
```

| Command | Purpose |
|---|---|
| `npm run dev` | Development server; `dev:lan` opens it to phones on your network |
| `npm run check` | Type checks, unit tests, both builds and the size budget |
| `npm run test:e2e` | Plays the production build in headless Chrome (`-- --build` builds first) |
| `npm run levels` | Searches the journey's levels again |
| `node scripts/balance.mjs` | Plays night watches with assumed thinking times |

`?lang=en` and `?lang=tr` choose the language. `/dev/render.html?level=17&solve=1` shows any level without the game around it.

## How it works

```text
src/app/      loop, screens, input, storage, embedding
  src/render/   WebGL2 light           src/audio/  synthesised sound
  src/ui/       menus and texts        src/contracts.ts  interfaces between them
        src/core/     rules, light tracing, solver, generator, replay
```

**Light without rounding.** Directions are whole numbers from 0 to 7 and a mirror's orientation is one too, so a reflection is `(mirror − direction) mod 8`. The core contains no trigonometry and no fractions of a cell: every browser computes the same light.

**Every "possible in N moves" is proven.** `src/core/solver.ts` searches with one move, then two, and so on. It only decides pieces the light actually reaches; a piece left dark in the solution never needs to be turned. A unit test compares it with a brute-force search.

**Halls are built backwards.** The generator sends light through an empty hall, places a piece wherever the light should bend and a crystal wherever a branch should end, then turns everything away. This takes a few milliseconds, so the daily halls and the night watch need no server.

**Real light.** The marble floor is drawn once into a colour and a normal texture. Each frame, every stretch of a beam and every glowing crystal is a line or point light on that floor, with soft shadows marched through a distance field of the walls. On integrated laptop graphics (Iris Xe) this runs at about 90 fps in 1080p.

The build is about 36 KiB of gzipped JavaScript and CSS.

## Embedding and scores

The game and its direct parent exchange objects through `postMessage`.

| Direction | Message |
|---|---|
| Game → parent | `{ source: 'huzme', type: 'ready' }` |
| Game → parent | `{ source: 'huzme', type: 'gameover', score, solved }` |
| Game → parent | `{ source: 'huzme', type: 'submit', rules, mode, day, seed, score, data }` when the player presses "save score" |
| Parent → game | `{ target: 'huzme', type: 'host', leaderboard: true }` in reply to `ready`, to show that button |
| Parent → game | `{ target: 'huzme', type: 'pause' }`, `'resume'`, or `{ type: 'mute', muted }` |

A submission holds the player's turns, not just a number. The server plays them again:

```js
import { dailySeed, replay, RULES_VERSION } from './huzme-verify.js'; // from dist-verify/

const result = replay(message.mode, message.seed, new Uint8Array(Buffer.from(message.data, 'base64')), () => Date.now() > deadline);
if (message.rules !== RULES_VERSION || !result) reject();
else save(result.score); // never message.score
```

For daily runs also check `seed === dailySeed(day)` for the current UTC day. This stops invented scores. It does not stop someone who solves a puzzle with a program or claims to have been faster than they were: the recording carries the player's own clock.

## Browser support

A current browser with WebGL2, on phones and desktops, in portrait and landscape. The game makes no network requests after loading and uses no cookies or analytics. Progress is kept in local storage when available.

## License

[MIT](LICENSE) © 2026 Umut Karadurmuş.

## Türkçe

HUZME, tarayıcıda oynanan bir ışık bulmacasıdır. Aynaları, yarım aynaları ve prizmaları çevirerek kandilin ışığını kristallere ulaştırırsın; her kristal tam olarak istediği rengi almalıdır. 36 bölümlük bir yolculuk, her gün herkese aynı üç oda ve kandilin yağına karşı oynanan sonsuz bir gece nöbeti var. Dokununca parça döner; basılı tutup bir düğme gibi de çevirebilirsin. Yerelde çalıştırmak için `npm ci` ve `npm run dev` yeterlidir.
