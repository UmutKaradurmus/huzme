import './styles.css';
import { CHAPTER_COUNT, CHAPTER_SIZE, LEVEL_COUNT } from '../core';
import type { Run } from '../core/types';
import type { Lang, Screen } from '../contracts';
import { icons } from './icons';
import { clock, text, type StringKey } from './strings';

export interface UiCallbacks {
  journey(): void;
  daily(): void;
  watch(): void;
  practice(): void;
  level(n: number): void;
  levels(): void;
  pause(): void;
  resume(): void;
  menu(): void;
  hint(): void;
  reset(): void;
  skip(): void;
  next(): void;
  again(): void;
  submit(): void;
  toggleMute(): void;
  toggleMotion(): void;
  lang(l: Lang): void;
  sound(kind: 'hover' | 'click'): void;
}

export interface MenuState {
  stars: readonly number[];
  /** Highest level that may be played. */
  open: number;
  /** Level the journey button continues with. */
  current: number;
  best: number;
  daily: { state: 'new' | 'running' | 'done'; hall: number; score: number };
}

export type Result =
  | { kind: 'level'; level: number; moves: number; par: number; stars: number; hinted: boolean; /** Every level is solved now. */ finale: boolean }
  | { kind: 'watch' | 'daily'; score: number; solved: number; perfect: number; ticks: number; record: boolean; submittable: boolean; practice: boolean };

export type Tip = 'tipMirror' | 'tipDrag' | 'tipSplitter' | 'tipFilter' | 'tipColor' | 'tipPrism' | 'tipMix' | 'tipSleeper' | 'tipLamp' | 'tipLink' | 'practiceRun';

/** The finger that solved a hall must not press the button that appears under it. */
const GUARD_MS = 450;

export function createUi(root: HTMLElement, on: UiCallbacks, initial: { lang: Lang; muted: boolean; reducedMotion: boolean }) {
  let { lang, muted, reducedMotion } = initial;
  let screen: Screen = 'menu';
  let menu: MenuState = { stars: [], open: 0, current: 0, best: 0, daily: { state: 'new', hall: 1, score: 0 } };
  let result: Result | null = null;
  let help = false;
  let hideHall = false;
  let shownAt = 0;
  let tip: Tip | null = null;
  let opened = false;
  const t = (key: StringKey, vars?: Record<string, string | number>): string => text(lang, key, vars);

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', content: string | Node[] = ''): HTMLElementTagNameMap[K] => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (typeof content === 'string') n.textContent = content; else n.append(...content);
    return n;
  };
  const icon = (name: keyof typeof icons, cls = 'hz-icon'): HTMLSpanElement => {
    const n = el('span', cls);
    n.innerHTML = icons[name];
    return n;
  };
  const button = (cls: string, content: string | Node[], act: () => void): HTMLButtonElement => {
    const b = el('button', `hz-btn ${cls}`, content);
    b.type = 'button';
    b.addEventListener('click', () => {
      if (performance.now() - shownAt < GUARD_MS && screen === 'result') return;
      on.sound('click');
      act();
    });
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on.sound('hover'); });
    return b;
  };

  // The HUD lives through a whole run and is updated in place; panels are rebuilt whenever they open.
  const title = el('span', 'hz-title');
  const status = el('span', 'hz-status');
  const pauseButton = button('hz-square hz-pause', [icon('pause')], on.pause);
  const oilFill = el('i');
  const oil = el('div', 'hz-oil', [oilFill]);
  const top = el('header', 'hz-top', [pauseButton, el('div', 'hz-heading', [title, oil]), status]);
  const tipBox = el('p', 'hz-tip');
  const toast = el('p', 'hz-toast');
  const hintButton = button('hz-tool hz-hint', '', on.hint);
  const resetButton = button('hz-tool hz-reset', '', on.reset);
  const skipButton = button('hz-tool hz-skip', '', on.skip);
  const tools = el('div', 'hz-tools', [resetButton, hintButton, skipButton]);
  const hud = el('div', 'hz-hud', [top, toast, el('footer', 'hz-bottom', [tipBox, tools])]);
  const panel = el('div', 'hz-panel');
  const live = el('p', 'hz-sr');
  live.setAttribute('aria-live', 'polite');
  toast.setAttribute('role', 'status');
  root.replaceChildren(hud, panel, live);
  root.classList.add('hz-ui');

  const stars = (n: number): HTMLSpanElement => {
    const s = el('span', 'hz-stars', [0, 1, 2].map((i) => icon('star', i < n ? 'hz-star on' : 'hz-star')));
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', t('stars', { n }));
    return s;
  };
  const big = (cls: string, label: string, note: string, act: () => void): HTMLButtonElement =>
    button(cls, [el('strong', '', label), el('small', '', note)], act);

  function menuPanel(): Node[] {
    const total = LEVEL_COUNT;
    const done = menu.stars.filter((s) => s > 0).length;
    const { daily } = menu;
    const name = el('h1', 'hz-logo', 'HUZME');
    const settings = el('div', 'hz-settings', [
      toggle('sound', !muted, on.toggleMute), toggle('motion', reducedMotion, on.toggleMotion),
      button('hz-chip', lang === 'tr' ? 'English' : 'Türkçe', () => on.lang(lang === 'tr' ? 'en' : 'tr')),
      button('hz-chip', t('how'), () => { help = true; rebuild(); }),
    ]);
    return [name, el('p', 'hz-tagline', t('tagline')), el('nav', 'hz-modes', [
      big('hz-primary hz-journey', done === 0 ? t('journeyNew') : t('journey'),
        done >= total ? t('journeyDone', { total }) : t('journeyAt', { n: menu.current + 1, total }), done > 0 ? on.levels : on.journey),
      big('hz-daily', t('daily'), daily.state === 'done' ? t('dailyDone', { score: daily.score }) : daily.state === 'running' ? t('dailyGoOn', { n: daily.hall }) : t('dailyNote'), on.daily),
      big('hz-watch', t('watch'), menu.best > 0 ? t('watchBest', { score: menu.best }) : t('watchNote'), on.watch),
    ]), settings];
  }
  function toggle(key: 'sound' | 'motion', value: boolean, act: () => void): HTMLButtonElement {
    const b = button('hz-chip', `${t(key)}: ${t(value ? 'on' : 'off')}`, act);
    b.dataset.toggle = key;
    b.setAttribute('aria-pressed', String(value));
    return b;
  }

  function levelsPanel(): Node[] {
    const chapters = Array.from({ length: CHAPTER_COUNT }, (_, c) => {
      const list = el('div', 'hz-levels', Array.from({ length: CHAPTER_SIZE }, (_, i) => {
        const n = c * CHAPTER_SIZE + i;
        const locked = n > menu.open;
        const got = menu.stars[n] ?? 0;
        const b = button(`hz-level${n === menu.current ? ' hz-current' : ''}${got ? ' hz-done' : ''}`,
          locked ? [icon('lock')] : [el('span', '', String(n + 1)), got ? stars(got) : el('span', 'hz-stars')], () => on.level(n));
        b.disabled = locked;
        b.setAttribute('aria-label', `${t('level', { n: n + 1 })}, ${locked ? t('locked') : got ? t('stars', { n: got }) : t('unsolved')}`);
        return b;
      }));
      return el('section', '', [el('h3', '', t(`chapter${c + 1}` as StringKey)), list]);
    });
    return [el('h2', '', t('journey')), el('div', 'hz-chapters', chapters), button('', t('back'), on.menu)];
  }

  function helpPanel(): Node[] {
    const rows: [keyof typeof icons, StringKey][] = [['mirror', 'tipMirror'], ['splitter', 'tipSplitter'], ['crystal', 'tipColor'], ['filter', 'tipFilter'], ['prism', 'tipPrism'], ['sleeper', 'tipSleeper'], ['lamp', 'tipLamp'], ['link', 'tipLink']];
    return [el('h2', '', t('how')), el('div', 'hz-help', [
      ...rows.map(([i, key]) => el('p', '', [icon(i), el('span', '', t(key))])),
      ...(['tipDrag', 'helpMoves', 'helpDaily', 'helpWatch', 'helpMouse', 'helpKeys'] as const).map((key) => el('p', 'hz-plain', t(key))),
    ]), button('hz-primary', t('close'), () => { help = false; rebuild(); })];
  }

  function pausePanel(): Node[] {
    return [el('h2', '', t('paused')), ...(hideHall ? [el('p', 'hz-note', t('dailyHidden'))] : []),
      button('hz-primary', t('resume'), on.resume),
      el('div', 'hz-settings', [toggle('sound', !muted, on.toggleMute), button('hz-chip', t('how'), () => { help = true; rebuild(); })]),
      button('', t('quit'), on.menu)];
  }

  function resultPanel(r: Result): Node[] {
    if (r.kind === 'level') {
      const last = r.level + 1 >= LEVEL_COUNT;
      return [el('p', 'hz-over', t('level', { n: r.level + 1 })), el('h2', '', t(r.stars === 3 ? 'perfect' : 'solved')), stars(r.stars),
        el('p', 'hz-note', r.moves <= r.par ? t('solvedIn', { n: r.moves }) : `${t('solvedIn', { n: r.moves })} · ${t('bestIs', { n: r.par })}`),
        ...(r.hinted ? [el('p', 'hz-note', t('hinted'))] : []), ...(r.finale ? [el('p', 'hz-note', t('finale'))] : []),
        last ? button('hz-primary hz-next', t('levels'), on.levels) : button('hz-primary hz-next', t('next'), on.next),
        el('div', 'hz-row', [button('hz-again', t('again'), on.again), button('', t('menu'), on.menu)])];
    }
    const cell = (label: string, value: string): HTMLElement => el('div', '', [el('dt', '', label), el('dd', '', value)]);
    const daily = r.kind === 'daily';
    return [el('p', 'hz-over', t(r.kind)), el('h2', '', t(daily ? 'dailyOver' : 'watchOver')),
      el('p', 'hz-score', [el('strong', '', text(lang, 'gained', { n: r.score }).slice(1)), document.createTextNode(` ${t('points')}`)]),
      ...(r.record ? [el('p', 'hz-record', t('record'))] : []),
      el('dl', 'hz-facts', [cell(t('hallsLit'), String(r.solved)), cell(t('flawless'), String(r.perfect)), cell(t('time'), clock(r.ticks))]),
      ...(r.practice ? [el('p', 'hz-note', t('practiceRun'))] : daily ? [el('p', 'hz-note', t('practiceNote'))] : []),
      ...(r.submittable ? [button('hz-primary hz-submit', t('submit'), on.submit)] : []),
      button(`${r.submittable ? '' : 'hz-primary '}hz-again`, t(daily ? 'practice' : 'again'), daily ? on.practice : on.again),
      button('', t('menu'), on.menu)];
  }

  function message(titleKey: StringKey, body: StringKey, reload: boolean): Node[] {
    return [el('h2', '', t(titleKey)), el('p', 'hz-note', t(body)), ...(reload ? [button('hz-primary', t('reload'), () => location.reload())] : [])];
  }

  function rebuild(): void {
    const playing = screen === 'playing';
    root.dataset.screen = screen;
    root.classList.toggle('hz-calm', reducedMotion);
    root.classList.toggle('hz-hide-hall', hideHall && screen === 'paused');
    document.documentElement.lang = lang;
    hud.hidden = !playing;
    panel.hidden = playing;
    labelTools();
    if (playing) { panel.replaceChildren(); return; }
    const body = help ? helpPanel()
      : screen === 'menu' ? menuPanel()
        : screen === 'levels' ? levelsPanel()
          : screen === 'paused' ? pausePanel()
            : screen === 'result' && result ? resultPanel(result)
              : screen === 'crashed' ? message('crashedTitle', 'crashed', true)
                : message('unsupportedTitle', 'unsupported', false);
    const box = el('div', `hz-box hz-${help ? 'helpbox' : screen}`, body);
    box.setAttribute('role', screen === 'menu' && !help ? 'main' : 'dialog');
    if (screen !== 'menu' || help) { box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', body.find((n) => n.nodeName === 'H2')?.textContent ?? 'HUZME'); }
    panel.replaceChildren(box);
    opened ||= screen !== 'menu' || help;
    // No focus ring on the very first screen: nobody has touched a key yet.
    if (opened) (box.querySelector<HTMLElement>('.hz-current') ?? box.querySelector<HTMLElement>('.hz-primary') ?? box.querySelector<HTMLElement>('button'))?.focus({ preventScroll: screen !== 'levels' });
  }

  function labelTools(): void {
    const label = (b: HTMLButtonElement, key: StringKey, name: keyof typeof icons): void => { b.replaceChildren(icon(name), el('span', '', t(key))); };
    label(hintButton, 'hint', 'hint');
    label(resetButton, 'reset', 'reset');
    label(skipButton, 'skip', 'skip');
    pauseButton.setAttribute('aria-label', t('pause'));
    oil.setAttribute('aria-label', t('oil'));
    tipBox.textContent = tip ? t(tip) : '';
    tipBox.hidden = !tip;
  }

  const shown = { status: '', title: '', oil: -2 };
  let toastTimer = 0;

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && help) { help = false; e.stopPropagation(); rebuild(); return; }
    if (e.key !== 'Tab' || panel.hidden || (screen === 'menu' && !help)) return;
    const items = [...panel.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
    const edge = e.shiftKey ? items[0] : items[items.length - 1];
    if (items.length && document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? items[items.length - 1] : items[0])!.focus(); }
  });

  return {
    setScreen(next: Screen, options: { result?: Result; hideHall?: boolean } = {}): void {
      screen = next;
      help = false;
      hideHall = options.hideHall ?? false;
      if (options.result) result = options.result;
      if (next === 'result') { shownAt = performance.now(); const b = document.activeElement; if (b instanceof HTMLElement) b.blur(); }
      rebuild();
      if (next === 'playing') (document.activeElement as HTMLElement | null)?.blur?.();
    },
    setMenu(m: MenuState): void { menu = m; if (screen === 'menu' || screen === 'levels') rebuild(); },
    /** Called every frame; only touches the DOM for values that changed. */
    updateHud(run: Run): void {
      const name = run.mode === 'journey' ? `${t('level', { n: run.seed + 1 })} · ${t(`chapter${Math.floor(run.seed / CHAPTER_SIZE) + 1}` as StringKey)}`
        : run.mode === 'daily' ? `${t('hall', { n: run.index + 1 })} · ${clock(run.ticks)}` : `${t('hallN', { n: run.index + 1 })}`;
      const state = `${t('moves')} ${run.moves} · ${t('of', { n: run.board.par })}${run.mode === 'watch' ? `\n${t('score')} ${text(lang, 'gained', { n: run.score }).slice(1)}` : ''}`;
      if (name !== shown.title) title.textContent = shown.title = name;
      if (state !== shown.status) status.textContent = shown.status = state;
      const width = run.mode === 'watch' ? Math.round(run.oil / 72) : -1;
      if (width !== shown.oil) {
        shown.oil = width;
        oil.hidden = width < 0;
        oilFill.style.width = `${Math.min(100, width)}%`;
        oil.classList.toggle('hz-low', width >= 0 && run.oil < 600);
      }
      const journey = run.mode === 'journey';
      if (hintButton.hidden === journey) { hintButton.hidden = resetButton.hidden = !journey; skipButton.hidden = run.mode !== 'watch'; }
      if (run.mode !== 'watch' && !skipButton.hidden) skipButton.hidden = true;
      if (run.mode === 'watch' && skipButton.hidden) skipButton.hidden = false;
    },
    setSkippable(yes: boolean): void { if (skipButton.disabled === yes) skipButton.disabled = !yes; },
    setTip(next: Tip | null): void { if (next !== tip) { tip = next; labelTools(); } },
    /** Points or praise that float in for a moment. */
    toast(parts: { points?: number; oil?: number; perfect?: boolean }): void {
      toast.replaceChildren(
        ...(parts.points ? [el('strong', '', t('gained', { n: parts.points }))] : []),
        ...(parts.perfect ? [el('span', '', t('perfect'))] : []),
        ...(parts.oil ? [el('span', '', t('oilBack', { n: parts.oil }))] : []));
      toast.classList.add('hz-show');
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toast.classList.remove('hz-show'), 1700);
    },
    say(key: 'sayPiece' | 'sayAwake', vars: Record<string, string | number>): void {
      const kind = vars.kind;
      live.textContent = t(key, kind ? { ...vars, kind: t(kind as StringKey) } : vars);
    },
    boardLabel: (): string => t('board'),
    setMuted(m: boolean): void { muted = m; retoggle(); },
    setReducedMotion(m: boolean): void { reducedMotion = m; root.classList.toggle('hz-calm', m); retoggle(); },
    setLang(l: Lang): void { lang = l; shown.title = shown.status = ''; rebuild(); },
    destroy(): void { clearTimeout(toastTimer); root.replaceChildren(); },
  };

  /** Update the toggles in place, so that keyboard focus stays on them. */
  function retoggle(): void {
    for (const [key, value] of [['sound', !muted], ['motion', reducedMotion]] as const) {
      const b = panel.querySelector<HTMLButtonElement>(`[data-toggle=${key}]`);
      if (b) { b.textContent = `${t(key)}: ${t(value ? 'on' : 'off')}`; b.setAttribute('aria-pressed', String(value)); }
    }
  }
}

export type Ui = ReturnType<typeof createUi>;
