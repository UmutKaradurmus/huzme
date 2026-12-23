import assert from 'node:assert/strict';
import { open, openHost, pause, screen, snapshot, solveHall, start, waitFor } from './helpers.mjs';

const submitted = async (page) => {
  await waitFor(page, 'submit message', () => window.messages.some((m) => m.type === 'submit'));
  return page.evaluate(() => window.messages.find((m) => m.type === 'submit'));
};
const verifier = () => import('../../dist-verify/huzme-verify.js');

export default [
  {
    name: 'a finished watch can be handed to the host and replays to the same score',
    async run(ctx) {
      const { page } = ctx;
      const frame = await openHost(ctx, true);
      await start(frame, 'watch', 77);
      for (let i = 0; i < 2; i++) {
        await solveHall(frame);
        await waitFor(frame, 'next hall', (n) => window.__huzme.snapshot().index === n, i + 1);
        await frame.evaluate(() => window.__huzme.tick(30));
      }
      await frame.click('.hz-skip');
      assert.equal((await snapshot(frame)).index, 3);
      await frame.evaluate(() => window.__huzme.tick(1e5));
      const end = await snapshot(frame);
      assert.equal(end.phase, 'over');
      await screen(frame, 'result');
      await pause(500);
      await frame.click('.hz-submit');
      const run = await submitted(page);
      assert.deepEqual([run.score, run.seed, run.mode, run.day], [end.score, 77, 'watch', null]);
      const { replay, RULES_VERSION } = await verifier();
      assert.equal(run.rules, RULES_VERSION);
      const again = replay('watch', run.seed, Buffer.from(run.data, 'base64'));
      assert.deepEqual([again?.score, again?.solved], [end.score, 2]);
    },
  },
  {
    name: 'daily: continues after a reload, counts once, can still be submitted later',
    async run(ctx) {
      const { page } = ctx;
      let frame = await openHost(ctx, true);
      await frame.evaluate(() => window.__huzme.setManual(true));
      await frame.click('.hz-daily');
      await screen(frame, 'playing');
      await frame.evaluate(() => window.__huzme.tick(100));
      await solveHall(frame);
      await waitFor(frame, 'second hall', () => window.__huzme.snapshot().index === 1);
      const before = await snapshot(frame);

      frame = await openHost(ctx, true);
      await frame.evaluate(() => window.__huzme.setManual(true));
      assert.match(await frame.$eval('.hz-daily small', (e) => e.textContent), /hall 2/);
      await frame.click('.hz-daily');
      await screen(frame, 'playing');
      const after = await snapshot(frame);
      assert.deepEqual([after.index, after.score, after.ticks], [1, before.score, before.ticks]);
      for (const hall of [1, 2]) {
        await waitFor(frame, `hall ${hall}`, (n) => window.__huzme.snapshot()?.index === n, hall);
        await frame.evaluate(() => window.__huzme.tick(200));
        await solveHall(frame);
      }
      // Reload while the last hall is still being admired: the winning turn is already stored.
      const { score } = await snapshot(frame);
      frame = await openHost(ctx, true);
      assert.match(await frame.$eval('.hz-daily small', (e) => e.textContent), /Done today/);
      await frame.click('.hz-daily');
      await screen(frame, 'result');
      await pause(500);
      await frame.click('.hz-submit');
      const run = await submitted(page);
      const { dailySeed, replay } = await verifier();
      assert.equal(run.seed, dailySeed(run.day));
      assert.equal(run.score, score);
      assert.equal(replay('daily', run.seed, Buffer.from(run.data, 'base64'))?.score, score);

      await frame.click('.hz-again');
      await screen(frame, 'playing');
      assert.match(await frame.$eval('.hz-tip', (e) => e.textContent), /Practice/);
    },
  },
  {
    name: 'no save button without a leaderboard',
    async run(ctx) {
      await open(ctx);
      await start(ctx.page, 'watch', 5);
      await solveHall(ctx.page);
      await waitFor(ctx.page, 'next hall', () => window.__huzme.snapshot().index === 1);
      await ctx.page.evaluate(() => window.__huzme.tick(1e5));
      await screen(ctx.page, 'result');
      assert.equal(await ctx.page.$('.hz-submit'), null);
    },
  },
];
