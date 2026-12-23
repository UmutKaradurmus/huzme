import { LEVEL_COUNT, RULES_VERSION } from '../core';
import type { Lang, RunRecord } from '../contracts';

export interface Settings { muted: boolean; lang: Lang | null; /** null: follow the system. */ reducedMotion: boolean | null }
export interface Best { score: number; solved: number }
/** Today's official attempt: the first one. `result` is set once it is finished. */
export interface DailySave { day: string; rules: number; data: string; result: (Best & { perfect: number; ticks: number; /** null when the recording grew too long to verify. */ record: RunRecord | null }) | null }

export interface Store {
  settings: Settings;
  saveSettings(): void;
  /** Stars per level, 0 = unsolved. */
  stars: number[];
  saveStars(): void;
  best: Best;
  saveBest(): void;
  daily: DailySave | null;
  /** Another tab may have finished today's halls in the meantime: its result stands. */
  syncDaily(): void;
  saveDaily(): void;
  /** Tips the player has already lived through. */
  seen: string[];
  saveSeen(): void;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/** `access` is called inside try: merely reading window.localStorage throws in sandboxed iframes. */
export function createStore(access: () => StorageLike): Store {
  const read = (key: string): Record<string, unknown> => {
    try {
      const v: unknown = JSON.parse(access().getItem(`huzme:${key}`) ?? 'null');
      return typeof v === 'object' && v !== null ? v as Record<string, unknown> : {};
    } catch { return {}; }
  };
  const write = (key: string, value: unknown): void => {
    try { access().setItem(`huzme:${key}`, JSON.stringify(value)); } catch { /* blocked or full: this session still works */ }
  };
  const count = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);

  const s = read('settings');
  const stars = read('journey').stars;
  const b = read('watch');
  const seen = read('tips').seen;
  const store: Store = {
    settings: {
      muted: s.muted === true,
      lang: s.lang === 'tr' || s.lang === 'en' ? s.lang : null,
      reducedMotion: typeof s.reducedMotion === 'boolean' ? s.reducedMotion : null,
    },
    saveSettings: () => write('settings', store.settings),
    stars: Array.from({ length: LEVEL_COUNT }, (_, i) => Math.min(3, count(Array.isArray(stars) ? stars[i] : 0))),
    saveStars: () => write('journey', { stars: store.stars }),
    best: { score: count(b.score), solved: count(b.solved) },
    saveBest: () => write('watch', store.best),
    daily: parseDaily(read('daily')),
    syncDaily: () => {
      const other = parseDaily(read('daily'));
      if (other?.result && !(store.daily?.result && store.daily.day >= other.day)) store.daily = other;
    },
    saveDaily: () => write('daily', store.daily),
    seen: Array.isArray(seen) ? seen.filter((x): x is string => typeof x === 'string') : [],
    saveSeen: () => write('tips', { seen: store.seen }),
  };
  return store;

  function parseDaily(d: Record<string, unknown>): DailySave | null {
    if (typeof d.day !== 'string' || typeof d.data !== 'string' || d.rules !== RULES_VERSION) return null;
    const r = d.result as DailySave['result'] | null | undefined;
    const ok = r && [r.score, r.solved, r.perfect, r.ticks].every((n) => typeof n === 'number')
      && (r.record === null || (r.record?.mode === 'daily' && r.record.day === d.day && typeof r.record.data === 'string'));
    return { day: d.day, rules: RULES_VERSION, data: d.data, result: ok ? r : null };
  }
}
