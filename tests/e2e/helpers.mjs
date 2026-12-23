import assert from 'node:assert/strict';
import { resolve } from 'node:path';

/** CI machines draw on the CPU: use the lowest quality and be patient. */
export const SLOW = Boolean(process.env.CI);
export const PATIENCE = SLOW ? 6 : 1;
export const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export async function deadline(promise, milliseconds, description) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${description} timed out after ${milliseconds * PATIENCE} ms`)), milliseconds * PATIENCE);
    })]);
  } finally { clearTimeout(timer); }
}

export async function waitFor(target, description, predicate, ...args) {
  try {
    await (await target.waitForFunction(predicate, { timeout: 6000 * PATIENCE, polling: 'raf' }, ...args)).dispose();
  } catch (error) { throw new Error(`Waiting for ${description}: ${error.message}`, { cause: error }); }
}

export const screen = (target, name) => waitFor(target, `${name} screen`, (n) =>
  window.__huzme?.screen === n && document.getElementById('ui').dataset.screen === n, name);

export async function open({ page, origin }, query = {}) {
  const url = new URL('/', origin);
  url.search = new URLSearchParams({ test: '1', lang: 'en', ...(SLOW && { quality: '0' }), ...query }).toString();
  await page.goto(url.href, { waitUntil: 'load' });
  await screen(page, 'menu');
}

export const snapshot = (target) => target.evaluate(() => window.__huzme.snapshot());

/** Starts a run and lets the doors open. */
export async function start(target, mode, seed) {
  await target.evaluate((m, s) => { const h = window.__huzme; h.setManual(true); h.start(m, s); h.tick(30); }, mode, seed);
  await screen(target, 'playing');
  // Let the new layout be drawn once: positions depend on it.
  await target.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

export async function solveHall(target) {
  await target.evaluate(() => { const h = window.__huzme; for (const [g, d] of h.solution()) h.turn(g, d); });
}

/** First turnable piece and where it is on the screen. */
export async function firstPiece(page) {
  return page.evaluate(() => {
    const h = window.__huzme;
    const { board } = h.snapshot();
    const piece = board.pieces.findIndex((p) => p.group >= 0 && p.kind === 'mirror');
    return { piece, ...h.at(piece) };
  });
}
export const turnOf = async (page, piece) => (await snapshot(page)).turns[piece];

/** Mean and variance of brightness in a screenshot, to tell a picture from an empty canvas. */
export async function capture(page, artifacts, name) {
  const bytes = await page.screenshot({ type: 'png', path: resolve(artifacts, `${name}.png`) });
  const { mean, variance } = await page.evaluate(async (encoded) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const canvas = Object.assign(document.createElement('canvas'), { width: 96, height: 96 });
    const g = canvas.getContext('2d');
    g.drawImage(bitmap, 0, 0, 96, 96);
    const px = g.getImageData(0, 0, 96, 96).data;
    let sum = 0; let squares = 0;
    for (let i = 0; i < px.length; i += 4) { const v = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += v; squares += v * v; }
    const n = px.length / 4;
    return { mean: sum / n, variance: squares / n - (sum / n) ** 2 };
  }, Buffer.from(bytes).toString('base64'));
  assert.ok(variance > 20, `${name} looks blank, variance ${variance}`);
  return mean;
}

export async function openHost({ page, origin }, leaderboard) {
  await page.goto(`${origin}/e2e-host.html`, { waitUntil: 'load' });
  const frame = page.frames().find((f) => f.name() === 'game');
  assert.ok(frame, 'Missing embedded game frame');
  await screen(frame, 'menu');
  if (leaderboard) await page.evaluate(() => document.getElementById('game-frame').contentWindow.postMessage({ target: 'huzme', type: 'host', leaderboard: true }, location.origin));
  return frame;
}
