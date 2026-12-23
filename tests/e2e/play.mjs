import assert from 'node:assert/strict';
import { firstPiece, open, pause, screen, snapshot, solveHall, start, turnOf, waitFor } from './helpers.mjs';

const arc = async (page, at, r, from, to, act) => {
  for (let i = 0; i <= 12; i++) { const a = from + (to - from) * i / 12; await act(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r); }
};

export default [
  {
    name: 'mouse turns pieces by click, right click, wheel and drag',
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await start(page, 'journey', 3);
      const at = await firstPiece(page);
      const first = await turnOf(page, at.piece);
      const turned = (n) => turnOf(page, at.piece).then((t) => assert.equal(t, (first + n + 16) % 8));
      await page.mouse.click(at.x, at.y);
      await turned(1);
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await turned(0);
      await page.mouse.wheel({ deltaY: 100 });
      await waitFor(page, 'wheel', (p, t) => window.__huzme.snapshot().turns[p] === t, at.piece, (first + 1) % 8);
      await page.mouse.move(at.x + 40, at.y);
      await page.mouse.down();
      await arc(page, at, 40, 0, Math.PI / 2, (x, y) => page.mouse.move(x, y));
      await page.mouse.up();
      const dragged = (await turnOf(page, at.piece) - first - 1 + 16) % 8;
      assert.ok(dragged >= 3 && dragged <= 4, `A quarter turn moved the mirror by ${dragged} notches`);
      assert.equal((await snapshot(page)).moves, 1, 'Turning one mirror is one move');
    },
  },
  {
    name: 'keyboard alone plays a level from the menu to the next hall',
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await page.focus('.hz-journey');
      await page.keyboard.press('Enter');
      await screen(page, 'playing');
      await pause(650);
      await page.keyboard.press('ArrowRight');
      const { board } = await snapshot(page);
      const piece = board.pieces.findIndex((p) => p.group >= 0);
      for (let i = 0; i < 8 && (await snapshot(page)).phase === 'playing'; i++) await page.keyboard.press('Space');
      assert.equal((await snapshot(page)).phase, 'over', `Turning piece ${piece} all the way round did not solve level 1`);
      await screen(page, 'result');
      assert.equal(await page.$$eval('.hz-result .hz-star.on', (s) => s.length), 3);
      await pause(500);
      await page.keyboard.press('Enter');
      await screen(page, 'playing');
      assert.equal((await snapshot(page)).seed, 1);
    },
  },
  {
    name: 'touch: tap and dial on a phone, every target is large enough and nothing overflows',
    async run(ctx) {
      const { page } = ctx;
      await page.setViewport({ width: 360, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await open(ctx, { lang: 'tr' });
      const small = () => page.$$eval('.hz-btn', (list) => list.filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth); }).map((b) => b.textContent));
      assert.deepEqual(await small(), []);
      await start(page, 'journey', 20);
      assert.deepEqual(await small(), []);
      const at = await firstPiece(page);
      const first = await turnOf(page, at.piece);
      await page.touchscreen.tap(at.x, at.y);
      assert.equal(await turnOf(page, at.piece), (first + 1) % 8);
      const touch = await page.touchscreen.touchStart(at.x + 27, at.y);
      await arc(page, at, 27, 0, -Math.PI / 2, (x, y) => touch.move(x, y));
      await touch.end();
      const back = (first + 1 - await turnOf(page, at.piece) + 16) % 8;
      assert.ok(back >= 3 && back <= 4, `Dial moved ${back} notches back`);
      const cells = await page.evaluate(() => { const h = window.__huzme; const { board } = h.snapshot(); return board.pieces.map((_, i) => h.at(i)); });
      const [top, tools] = await page.evaluate(() => [document.querySelector('.hz-top').getBoundingClientRect().bottom, document.querySelector('.hz-tools').getBoundingClientRect().top]);
      assert.ok(cells.every((c) => c.x > 20 && c.x < 340 && c.y > top + 10 && c.y < tools - 10), 'A piece lies under the HUD');
    },
  },
  {
    name: 'hints lead to the solution and cost the third star',
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await start(page, 'journey', 2);
      await page.click('.hz-hint');
      await solveHall(page);
      await screen(page, 'result');
      assert.equal(await page.$$eval('.hz-result .hz-star.on', (s) => s.length), 2);
    },
  },
  {
    name: 'progress survives a reload and opens further levels',
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await start(page, 'journey', 0);
      await solveHall(page);
      await screen(page, 'result');
      await open(ctx);
      await page.click('.hz-journey');
      await screen(page, 'levels');
      assert.equal(await page.$$eval('.hz-level:not([disabled])', (l) => l.length), 4);
      assert.equal(await page.$eval('.hz-current', (b) => b.textContent), '2');
    },
  },
];
