import assert from 'node:assert/strict';
import { capture, open, PATIENCE, pause, screen, solveHall, start } from './helpers.mjs';

export default [
  {
    name: 'every screen draws, in both languages and orientations',
    timeout: 30000,
    async run(ctx) {
      const { page, artifacts } = ctx;
      for (const [name, lang, viewport] of [
        ['desktop', 'en', { width: 1280, height: 760 }],
        ['phone', 'tr', { width: 390, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
        ['landscape', 'tr', { width: 740, height: 360, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
      ]) {
        await page.setViewport(viewport);
        await open(ctx, { lang });
        assert.equal(await page.$eval('html', (h) => h.lang), lang);
        await pause(700);
        await capture(page, artifacts, `${name}-menu`);
        await start(page, 'journey', 23);
        await pause(600);
        const dark = await capture(page, artifacts, `${name}-play`);
        await solveHall(page);
        await pause(1300);
        const lit = await capture(page, artifacts, `${name}-lit`);
        assert.ok(lit > dark * 1.2, `Solving did not brighten the hall: ${dark} → ${lit}`);
        await screen(page, 'result');
        await capture(page, artifacts, `${name}-result`);
        const box = await page.$eval('.hz-panel', (p) => [p.scrollWidth <= p.clientWidth, p.scrollHeight - p.clientHeight]);
        assert.ok(box[0], 'Result panel is wider than the screen');
      }
    },
  },
  {
    name: 'pausing a timed run stops the clock and hides the hall',
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await start(page, 'watch', 9);
      await page.evaluate(() => window.__huzme.setManual(false));
      await pause(300);
      await page.keyboard.press('Escape');
      await screen(page, 'paused');
      const ticks = () => page.evaluate(() => window.__huzme.snapshot().ticks);
      const at = await ticks();
      assert.ok(at > 30, 'The clock never ran');
      await pause(300);
      assert.equal(await ticks(), at);
      assert.equal(await page.$eval('.hz-panel', (p) => getComputedStyle(p).backgroundColor), 'rgb(11, 14, 22)');
      await page.keyboard.press('Escape');
      await screen(page, 'playing');
    },
  },
  {
    name: 'pausing while a solved hall is admired holds the next one back',
    async run(ctx) {
      const { page } = ctx;
      await open(ctx);
      await start(page, 'watch', 4);
      await solveHall(page);
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await screen(page, 'paused');
      await pause(2300);
      assert.equal(await page.evaluate(() => window.__huzme.snapshot().index), 0);
      await page.click('.hz-paused .hz-primary');
      await page.waitForFunction(() => window.__huzme.snapshot().index === 1, { timeout: 5000 * PATIENCE });
    },
  },
  {
    name: 'settings are kept, sound starts only after a gesture',
    async run(ctx) {
      const { page } = ctx;
      await page.evaluateOnNewDocument(() => {
        window.contexts = [];
        const Native = window.AudioContext;
        window.AudioContext = class extends Native { constructor(...a) { super(...a); window.contexts.push(this); } };
      });
      await open(ctx);
      assert.equal(await page.evaluate(() => window.contexts.length), 0);
      await page.click('[data-toggle=motion]');
      await page.waitForFunction(() => window.contexts[0]?.state === 'running', { timeout: 5000 });
      await page.click('[data-toggle=sound]');
      await open(ctx);
      assert.deepEqual(await page.$$eval('[data-toggle]', (b) => b.map((x) => x.getAttribute('aria-pressed'))), ['false', 'true']);
    },
  },
];
