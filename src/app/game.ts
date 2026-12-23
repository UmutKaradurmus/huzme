import {
  canSkip, createRun, dailySeed, LEVEL_COUNT, MAX_RECORDING, next, OPENING, Recorder, restore, RULES_VERSION, skip, solve, stars, tick, turn,
  type Mode, type Run,
} from '../core';
import type { GameEvent, Lang, Quality, Renderer, RunRecord, Screen, View } from '../contracts';
import { createAudio } from '../audio';
import { createRenderer } from '../render';
import { createUi, type Tip } from '../ui';
import { fromBase64, toBase64 } from './base64';
import { createControls } from './controls';
import { createEmbed } from './embed';
import { awakeShare, turnEvents } from './events';
import { findHint } from './hint';
import { parseParams, randomSeed } from './params';
import { QualityController } from './quality';
import { createStore } from './storage';

/** Seconds the lit hall is shown before the game moves on. */
const ADMIRE = 1.9;
const LAMP_OUT = 1.6;
/** After this long without input the picture is drawn at half the rate: nothing moves but dust. */
const IDLE = 4;
/** Levels that solve themselves behind the menu. */
const SHOWCASE = [22, 16, 27, 34, 10];
/** How many levels beyond the solved ones are open: nobody should be stuck on a single hall. */
const AHEAD = 2;
/** The scores of a day are taken for one more hour after midnight UTC. */
const GRACE_MS = 55 * 60_000;

export interface Game { destroy(): void }

export function createGame(canvas: HTMLCanvasElement, root: HTMLElement): Game {
  const params = parseParams(location.search);
  const store = createStore(() => window.localStorage);
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)').matches;

  let lang: Lang = params.lang ?? store.settings.lang ?? (navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en');
  let reducedMotion = store.settings.reducedMotion ?? systemMotion.matches;
  let screen: Screen = 'menu';
  let run: Run | null = null;
  let recorder: Recorder | null = null;
  /** The daily run that counts, kept while the player is in the menu. */
  let official: { run: Run; recorder: Recorder } | null = null;
  let day = utcDay();
  let hinted = false;
  /** Counts down after a hall was solved or the lamp went out. */
  let after = 0;
  let renderer: Renderer | null = null;
  let hostLeaderboard = false;
  let hostPaused = false;
  let lastRecord: RunRecord | null = null;
  let manual = false;
  let destroyed = false;
  let frameId = 0;
  let last = 0;
  let carry = 0;
  let idle = 0;
  let skipFrame = false;
  let sizeDirty = true;
  let lowSecond = 0;

  const view: View = { focus: -1, hint: null, lampLevel: 1, backdrop: true };
  const quality = new QualityController(params.quality ?? (coarse ? 1 : 2));
  const audio = createAudio();
  audio.setMuted(store.settings.muted);

  // ---- The hall behind the menu, solving itself ----
  let show: { run: Run; steps: [number, number][]; wait: number; n: number } = showcase(0);
  function showcase(n: number): typeof show {
    const demo = createRun('journey', SHOWCASE[n % SHOWCASE.length]!);
    demo.chamberTicks = OPENING;
    return { run: demo, steps: notches(demo), wait: 1.6, n };
  }

  const ui = createUi(root, {
    journey: () => startLevel(currentLevel()),
    levels: () => { run = null; go('levels'); },
    level: (n) => startLevel(n),
    daily: () => playDaily(),
    // The day of the result on screen: practising tomorrow's halls tonight would spoil them.
    practice: () => begin(createRun('daily', dailySeed(day)), null),
    watch: () => { const seed = params.seed ?? randomSeed(); begin(createRun('watch', seed), new Recorder()); },
    pause: () => pause(),
    resume: () => resume(),
    menu: () => toMenu(),
    hint: () => showHint(),
    reset: () => { if (run?.phase === 'playing') startLevel(run.seed, hinted); },
    skip: () => doSkip(),
    next: () => startLevel(Math.min(LEVEL_COUNT - 1, (run?.seed ?? -1) + 1)),
    again: () => { if (run?.mode === 'journey') startLevel(run.seed); else begin(createRun('watch', randomSeed()), new Recorder()); },
    submit: () => { if (lastRecord) post({ source: 'huzme', type: 'submit', ...lastRecord }); },
    toggleMute: () => mute(!audio.muted, true),
    toggleMotion: () => { reducedMotion = !reducedMotion; store.settings.reducedMotion = reducedMotion; store.saveSettings(); applyMotion(); },
    lang: (l) => { lang = l; store.settings.lang = l; store.saveSettings(); ui.setLang(l); labelBoard(); },
    sound: (s) => { audio.unlock(); audio.ui(s); },
  }, { lang, muted: store.settings.muted, reducedMotion });

  const controls = createControls(canvas, {
    active: () => (screen === 'playing' && run?.phase === 'playing' ? run : null),
    toCell: (x, y) => renderer!.screenToCell(x, y),
    turn: (piece, delta) => { if (run) turnGroup(run.board.pieces[piece]!.group, delta, piece); },
    focus: (piece) => {
      view.focus = piece;
      idle = 0;
      const p = run?.board.pieces[piece];
      if (p) ui.say('sayPiece', { kind: p.kind === 'lamp' ? 'kindLamp' : p.kind === 'splitter' ? 'kindSplitter' : 'kindMirror', x: p.x + 1, y: p.y + 1, turn: run!.turns[piece]! + 1 });
    },
    key: (action) => {
      if (action === 'mute') mute(!audio.muted, true);
      else if (action === 'pause') { if (screen === 'paused') resume(); else pause(); }
      else if (run?.mode === 'journey') { if (action === 'hint') showHint(); else startLevel(run.seed, hinted); }
    },
  }, signal);

  function labelBoard(): void {
    canvas.tabIndex = -1;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', ui.boardLabel());
  }

  function applyMotion(): void { renderer?.setReducedMotion(reducedMotion); ui.setReducedMotion(reducedMotion); }

  function mute(on: boolean, persist: boolean): void {
    audio.setMuted(on);
    ui.setMuted(on);
    if (persist) { store.settings.muted = on; store.saveSettings(); }
  }

  function emit(events: GameEvent[]): void {
    renderer?.consume(events);
    audio.consume(events);
  }

  // ---- Screens ----
  function go(next: Screen, options?: Parameters<typeof ui.setScreen>[1]): void {
    screen = next;
    hostPaused = false;
    idle = 0;
    controls.reset();
    sizeDirty = true;
    if (next === 'paused') audio.suspend(); else if (!document.hidden) audio.resume();
    if (next === 'playing') quality.restart();
    view.backdrop = next === 'menu' || next === 'levels';
    if (view.backdrop) { view.lampLevel = 1; view.hint = null; audio.setGlow(0.2); ui.setMenu(menuState()); }
    ui.setScreen(next, options);
    if (next === 'playing') canvas.focus({ preventScroll: true });
  }

  function menuState(): Parameters<typeof ui.setMenu>[0] {
    const today = utcDay();
    store.syncDaily();
    const d = store.daily?.day === today ? store.daily : null;
    const running = !d?.result && officialRun(today);
    return {
      stars: store.stars, open: openLevel(), current: currentLevel(), best: store.best.score,
      daily: d?.result ? { state: 'done', hall: 3, score: d.result.score }
        : running ? { state: 'running', hall: running.run.index + 1, score: 0 } : { state: 'new', hall: 1, score: 0 },
    };
  }
  function openLevel(): number { return Math.min(LEVEL_COUNT - 1, store.stars.filter((s) => s > 0).length + AHEAD); }
  function currentLevel(): number { const n = store.stars.indexOf(0); return n < 0 ? LEVEL_COUNT - 1 : n; }

  function toMenu(): void {
    if (run?.mode === 'watch' && run.phase !== 'over') keepBest(run);
    saveOfficial();
    run = null;
    renderer?.setRun(show.run, true);
    go('menu');
  }

  function pause(): void {
    if (screen !== 'playing' || !run) return;
    saveOfficial();
    // Thinking time must not be free while a clock runs.
    go('paused', { hideHall: run.mode !== 'journey' });
  }
  function resume(): void { if (screen === 'paused' && renderer?.ready) go('playing'); }

  // ---- Runs ----
  function begin(nextRun: Run, nextRecorder: Recorder | null, fade = true): void {
    // Inside an iframe, key events only arrive once the frame has focus.
    window.focus();
    audio.unlock();
    run = nextRun;
    recorder = nextRecorder;
    after = 0;
    carry = 0;
    lowSecond = 0;
    hinted = false;
    lastRecord = null;
    view.lampLevel = 1;
    enterHall(fade);
    go('playing');
  }

  function enterHall(fade = true): void {
    if (!run) return;
    view.hint = null;
    controls.reset();
    renderer?.setRun(run, fade);
    if (fade) emit([{ type: 'chamber_enter' }]);
    audio.setGlow(awakeShare(run));
    ui.setTip(currentTip(run));
  }

  function startLevel(n: number, keepHinted = false): void {
    if (n > openLevel()) return;
    begin(createRun('journey', n), null, !keepHinted && !(run?.mode === 'journey' && run.seed === n));
    hinted = keepHinted;
  }

  function officialRun(today: string): typeof official {
    if (official && day === today) return official;
    official = null;
    const saved = store.daily;
    if (saved?.day !== today || saved.result) return null;
    const bytes = fromBase64(saved.data);
    const restored = restore('daily', dailySeed(today), bytes);
    if (!restored || restored.phase === 'over') return null;
    if (restored.phase === 'solved') next(restored);
    day = today;
    return official = { run: restored, recorder: new Recorder(bytes, restored.ticks) };
  }

  function playDaily(): void {
    const today = utcDay();
    store.syncDaily();
    const done = store.daily?.day === today ? store.daily.result : null;
    if (done) {
      run = null;
      day = today;
      lastRecord = done.record;
      go('result', { result: { kind: 'daily', ...done, record: false, practice: false, submittable: canSubmit() } });
      return;
    }
    const current = officialRun(today) ?? { run: createRun('daily', dailySeed(today)), recorder: new Recorder() };
    day = today;
    official = current;
    begin(current.run, current.recorder);
    saveOfficial();
  }

  /** The attempt survives a closed tab: it is stored as its own recording. */
  function saveOfficial(): void {
    if (!official || run !== official.run) return;
    store.syncDaily();
    if (store.daily?.day === day && store.daily.result) return;
    const finished = run.phase === 'over' ? { score: run.score, solved: run.solved, perfect: run.perfect, ticks: run.ticks, record: record(run) } : null;
    store.daily = { day, rules: RULES_VERSION, data: finished ? '' : toBase64(official.recorder.finish(run)), result: finished };
    store.saveDaily();
  }

  function turnGroup(group: number, delta: number, piece = run?.board.pieces.findIndex((p) => p.group === group) ?? -1): void {
    if (!run || screen !== 'playing') return;
    const before = run.trace;
    const hadPar = run;
    if (!turn(run, group, delta)) return;
    idle = 0;
    recorder?.turn(run, group, delta);
    if (view.hint && run.turns[view.hint.piece] === view.hint.turn) view.hint = null;
    const events = turnEvents(run, before, piece);
    emit(events);
    audio.setGlow(awakeShare(run));
    if (events.some((e) => e.type === 'crystal_on' || e.type === 'crystal_off')) {
      const crystals = hadPar.board.pieces.map((p, i) => ({ p, got: hadPar.trace.received[i] })).filter(({ p }) => p.kind === 'crystal');
      ui.say('sayAwake', { n: crystals.filter(({ p, got }) => p.color === got).length, total: crystals.length });
    }
    saveOfficial();
    if (run.trace.solved) hallSolved(run);
  }

  function hallSolved(r: Run): void {
    view.focus = -1;
    view.hint = null;
    after = ADMIRE;
    for (const tip of tips(r)) if (!store.seen.includes(tip)) { store.seen.push(tip); break; }
    store.saveSeen();
    ui.setTip(null);
    if (r.mode === 'journey') {
      const got = stars(r.moves, r.board.par, hinted);
      if (got > store.stars[r.seed]!) { store.stars[r.seed] = got; store.saveStars(); }
    } else {
      ui.toast({ points: r.gained, perfect: r.moves <= r.board.par, oil: Math.round(r.oilGained / 60) });
    }
  }

  function doSkip(): void {
    if (!run || screen !== 'playing' || !canSkip(run)) return;
    recorder?.skip(run);
    // Recorded first: the recording counts ticks up to the moment of the skip.
    skip(run);
    emit([{ type: 'skip' }]);
    enterHall();
  }

  function showHint(): void {
    if (!run || run.mode !== 'journey' || run.phase !== 'playing') return;
    view.hint = findHint(run);
    hinted ||= view.hint !== null;
    idle = 0;
    emit([{ type: 'hint' }]);
  }

  /** What may need explaining here, simplest first. */
  function tips(r: Run): Tip[] {
    const { pieces } = r.board;
    const has = (kind: string): boolean => pieces.some((p) => p.kind === kind);
    const groups = pieces.filter((p) => p.group >= 0).map((p) => p.group);
    const colours = pieces.some((p) => p.kind === 'crystal' && p.color !== 7);
    return [
      has('mirror') && 'tipMirror', r.seed > 0 && 'tipDrag', has('splitter') && 'tipSplitter', has('filter') && 'tipFilter', has('prism') && 'tipPrism',
      colours && 'tipColor', pieces.some((p) => p.kind === 'crystal' && [3, 5, 6].includes(p.color)) && 'tipMix', has('sleeper') && 'tipSleeper',
      pieces.some((p) => p.kind === 'lamp' && p.group >= 0) && 'tipLamp', new Set(groups).size < groups.length && 'tipLink',
    ].filter((x): x is Tip => typeof x === 'string');
  }
  function currentTip(r: Run): Tip | null {
    if (r.mode === 'daily' && !recorder) return 'practiceRun';
    return tips(r).find((x) => !store.seen.includes(x)) ?? null;
  }

  function keepBest(r: Run): boolean {
    if (r.score <= store.best.score) return false;
    store.best = { score: r.score, solved: r.solved };
    store.saveBest();
    return true;
  }

  function record(r: Run): RunRecord | null {
    if (!recorder || r.mode === 'journey' || r.score <= 0) return null;
    const bytes = recorder.finish(r);
    if (bytes.length > MAX_RECORDING) return null;
    return { rules: RULES_VERSION, mode: r.mode, day: r.mode === 'daily' ? day : null, seed: r.seed, score: r.score, data: toBase64(bytes) };
  }

  /** The pause after a solved hall is over: go on or show the result. */
  function moveOn(r: Run): void {
    if (next(r)) { saveOfficial(); enterHall(); return; }
    if (r.mode === 'journey') {
      go('result', { result: { kind: 'level', level: r.seed, moves: r.moves, par: r.board.par, stars: stars(r.moves, r.board.par, hinted), hinted, finale: store.stars.every((s) => s > 0) } });
      return;
    }
    const practice = recorder === null;
    lastRecord = record(r);
    const facts = { score: r.score, solved: r.solved, perfect: r.perfect, ticks: r.ticks };
    let isRecord = false;
    if (r.mode === 'watch') isRecord = keepBest(r);
    else official = null;
    if (!practice) post({ source: 'huzme', type: 'gameover', score: r.score, solved: r.solved });
    go('result', { result: { kind: r.mode, ...facts, record: isRecord, practice, submittable: canSubmit() } });
  }

  function canSubmit(): boolean {
    if (!hostLeaderboard || !lastRecord) return false;
    return lastRecord.day === null || [utcDay(), utcDay(Date.now() - GRACE_MS)].includes(lastRecord.day);
  }

  // ---- Time ----
  function advance(r: Run, ticks: number): void {
    for (let i = 0; i < ticks && r.phase === 'playing'; i++) tick(r);
    if (r.mode !== 'watch') return;
    if (r.phase === 'over' && after <= 0) {
      after = LAMP_OUT;
      view.focus = -1;
      emit([{ type: 'gameover' }]);
      return;
    }
    const seconds = Math.ceil(r.oil / 60);
    if (r.phase === 'playing' && seconds <= 10 && seconds !== lowSecond) emit([{ type: 'oil_low', seconds }]);
    lowSecond = seconds;
  }

  function frame(now: number): void {
    frameId = requestAnimationFrame(frame);
    const dt = Math.min(1, Math.max(0, (now - last) / 1000));
    idle += dt;
    // Hidden or covered scenes and long thinking do not need every frame.
    skipFrame = !skipFrame && (idle > IDLE || (screen !== 'playing' && screen !== 'menu')) && after <= 0;
    if (skipFrame) return;
    last = now;
    try { step(dt); } catch (err) {
      cancelAnimationFrame(frameId);
      go('crashed');
      audio.suspend();
      throw err;
    }
  }

  function step(dt: number): void {
    const r = renderer!;
    if (sizeDirty) {
      sizeDirty = false;
      const menu = screen === 'menu' || screen === 'levels';
      // The same condition as in the stylesheet: HUD beside the hall instead of above and below it.
      const wide = innerHeight <= 540 && innerWidth >= innerHeight * 1.5;
      r.resize(innerWidth, innerHeight, devicePixelRatio || 1, menu ? 10 : wide ? 8 : 62, menu ? 10 : wide ? 8 : 116);
    }
    if (!run) { runShowcase(dt); r.render(show.run, dt, view); return; }
    if (screen === 'playing') {
      if (!manual && r.ready) {
        carry += dt * 60;
        const ticks = Math.floor(carry);
        carry -= ticks;
        advance(run, ticks);
      }
      if (after > 0 && (after -= dt) <= 0) { after = 0; moveOn(run); if (!run) return; }
      if (idle < IDLE && quality.frame(dt)) r.setQuality(quality.level);
      ui.updateHud(run);
      ui.setSkippable(canSkip(run));
    }
    if (run.mode === 'watch') {
      const goal = run.phase === 'over' ? 0 : run.oil < 600 ? 0.4 + 0.6 * run.oil / 600 : 1;
      view.lampLevel += (goal - view.lampLevel) * Math.min(1, dt * 3.5);
    }
    r.render(run, screen === 'paused' ? 0 : dt, view);
  }

  function runShowcase(dt: number): void {
    if (reducedMotion) return;
    show.wait -= dt;
    if (show.wait > 0) return;
    const step_ = show.steps.shift();
    if (!step_) { show = showcase(show.n + 1); renderer?.setRun(show.run, true); return; }
    turn(show.run, step_[0], step_[1]);
    show.wait = show.steps[0]?.[0] === step_[0] ? 0.16 : 1.1;
    if (show.run.trace.solved) { renderer?.consume(turnEvents(show.run, { segments: [], received: [], solved: false }, 0)); show.steps = []; show.wait = 4.5; }
  }

  // ---- Page ----
  const post = createEmbed(window, (m) => {
    if (m.type === 'host') hostLeaderboard = m.leaderboard;
    else if (m.type === 'mute') mute(m.muted, false);
    else if (m.type === 'pause') { if (screen === 'playing') { pause(); hostPaused = screen === ('paused' as Screen); } }
    else if (hostPaused && !document.hidden) resume();
  }, signal);

  const away = (): void => { pause(); controls.reset(); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { away(); audio.suspend(); } else if (screen !== 'paused' && screen !== 'crashed') audio.resume();
  }, { signal });
  window.addEventListener('blur', away, { signal });
  window.addEventListener('pagehide', () => { away(); saveOfficial(); }, { signal });
  canvas.addEventListener('webglcontextlost', away, { signal });
  for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => { idle = 0; audio.unlock(); }, { signal });
  window.addEventListener('pointermove', () => { idle = 0; }, { signal, passive: true });
  window.addEventListener('resize', () => { sizeDirty = true; }, { signal });
  systemMotion.addEventListener('change', () => {
    if (store.settings.reducedMotion === null) { reducedMotion = systemMotion.matches; applyMotion(); }
  }, { signal });

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(frameId);
    lifetime.abort();
    audio.destroy();
    ui.destroy();
    renderer?.destroy();
    delete window.__huzme;
  }

  try {
    renderer = createRenderer(canvas, { reducedMotion });
  } catch (err) {
    if (!(err instanceof Error) || err.message !== 'webgl2-unavailable') console.error(err);
    screen = 'unsupported';
    ui.setScreen('unsupported');
    return { destroy };
  }
  labelBoard();
  renderer.setQuality(quality.level);
  renderer.setRun(show.run, true);
  go('menu');

  if (params.test) {
    window.__huzme = {
      get screen() { return screen; },
      get quality(): Quality { return quality.level; },
      snapshot: () => (run ? structuredClone(run) : null),
      setManual: (on) => { manual = on; },
      start: (mode: Mode, seed: number) => begin(createRun(mode, seed), mode === 'journey' ? null : new Recorder()),
      tick: (n) => { if (run) advance(run, n); },
      turn: (group, delta) => turnGroup(group, delta),
      solution: () => (run ? pairs(run) : []),
      at: (piece) => { const p = run!.board.pieces[piece]!; return renderer!.cellToScreen(p.x, p.y); },
    };
  }

  last = performance.now();
  frameId = requestAnimationFrame(frame);
  post({ source: 'huzme', type: 'ready' });
  return { destroy };
}

function pairs(run: Run): [number, number][] {
  const deltas = solve(run.board, run.turns, 9, 400_000)?.deltas ?? [];
  return deltas.map((d, g): [number, number] => [g, d]).filter(([, d]) => d > 0);
}

/** The same solution one notch at a time, the short way round. */
function notches(run: Run): [number, number][] {
  return pairs(run).flatMap(([g, d]) => (d <= 4 ? Array.from({ length: d }, (): [number, number] => [g, 1]) : Array.from({ length: 8 - d }, (): [number, number] => [g, 7])));
}

function utcDay(at = Date.now()): string {
  return new Date(at).toISOString().slice(0, 10);
}
