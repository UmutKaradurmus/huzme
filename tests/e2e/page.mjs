import assert from 'node:assert/strict';
import { capture, open, openHost, pause, screen, snapshot, solveHall, start, waitFor } from './helpers.mjs';

const send = (page, message, from = 'main') => (from === 'main' ? page.mainFrame() : page.frames().find((f) => f.name() === 'sibling'))
  .evaluate((m) => { window.parent.document.getElementById('game-frame').contentWindow.postMessage(m, location.origin); }, message);

export default [
  {
    name: 'embedding: ready and gameover events, commands only from the parent',
    async run(ctx) {
      const { page } = ctx;
      const frame = await openHost(ctx, false);
      await start(frame, 'watch', 3);
      await send(page, { target: 'huzme', type: 'pause' }, 'sibling');
      await send(page, { target: 'other', type: 'pause' });
      await pause(200);
      assert.equal(await frame.evaluate(() => window.__huzme.screen), 'playing');
      await send(page, { target: 'huzme', type: 'pause' });
      await screen(frame, 'paused');
      await send(page, { target: 'huzme', type: 'resume' });
      await screen(frame, 'playing');
      await solveHall(frame);
      await waitFor(frame, 'next hall', () => window.__huzme.snapshot().index === 1);
      await frame.evaluate(() => window.__huzme.tick(1e5));
      const { score } = await snapshot(frame);
      await screen(frame, 'result');
      const messages = await page.evaluate(() => window.messages);
      assert.deepEqual(messages, [{ source: 'huzme', type: 'ready' }, { source: 'huzme', type: 'gameover', score, solved: 1 }]);
    },
  },
  {
    name: 'the picture comes back after the graphics context was lost',
    async run(ctx) {
      const { page, artifacts } = ctx;
      await open(ctx);
      await start(page, 'journey', 8);
      await page.evaluate(async () => {
        const ext = document.getElementById('game').getContext('webgl2').getExtension('WEBGL_lose_context');
        ext.loseContext();
        await new Promise((r) => setTimeout(r, 200));
        ext.restoreContext();
        await new Promise((r) => setTimeout(r, 300));
      });
      await screen(page, 'paused');
      await page.keyboard.press('Escape');
      await screen(page, 'playing');
      await pause(500);
      await capture(page, artifacts, 'context-restored');
    },
  },
  {
    name: 'without WebGL2 the player is told so',
    async run({ page, origin }) {
      await page.evaluateOnNewDocument(() => {
        const native = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type === 'webgl2' ? null : native.call(this, type, ...rest); };
      });
      await page.goto(`${origin}/?lang=tr`, { waitUntil: 'load' });
      assert.match(await page.$eval('.hz-unsupported', (e) => e.textContent), /WebGL2/);
    },
  },
  {
    name: 'blocked storage does not stop the game',
    async run(ctx) {
      await ctx.page.evaluateOnNewDocument(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }));
      await open(ctx);
      await start(ctx.page, 'journey', 0);
      await solveHall(ctx.page);
      await screen(ctx.page, 'result');
    },
  },
];
