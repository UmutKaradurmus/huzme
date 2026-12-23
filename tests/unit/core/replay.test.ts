import { describe, expect, it } from 'vitest';
import {
  MAX_TICKS, OPENING, Recorder, WATCH_OIL,
  createRun, groupCount, next, skip, solve, tick, turn,
  type Run, type ScoredMode,
} from '../../../src/core';
import { MAX_RECORDING, RULES_VERSION, replay } from '../../../src/verify';

function advance(run: Run, ticks: number): void {
  for (let i = 0; i < ticks; i++) tick(run);
}

function result(run: Run) {
  return {
    score: run.score, solved: run.solved, perfect: run.perfect, ticks: run.ticks,
  };
}

function playSolution(run: Run, recorder: Recorder): void {
  const answer = solve(run.board, run.turns, groupCount(run.board));
  expect(answer).not.toBeNull();

  for (const [group, delta] of answer!.deltas.entries()) {
    if (!delta) continue;
    expect(turn(run, group, delta)).toBe(true);
    recorder.turn(run, group, delta);
  }
  expect(run.trace.solved).toBe(true);
}

function dailyRecording() {
  const run = createRun('daily', 1);
  const recorder = new Recorder();

  for (const wait of [127, 128, 16384]) {
    advance(run, wait);
    playSolution(run, recorder);
    if (run.phase === 'solved') expect(next(run)).toBe(true);
  }
  expect(run.phase).toBe('over');
  return { data: recorder.finish(run), expected: result(run) };
}

function watchRecording() {
  const run = createRun('watch', 1);
  const recorder = new Recorder();
  advance(run, OPENING);
  expect(skip(run)).toBe(true);
  recorder.skip(run);

  advance(run, 128);
  playSolution(run, recorder);
  expect(next(run)).toBe(true);
  advance(run, run.oil);
  expect(run.phase).toBe('over');
  return { data: recorder.finish(run), expected: result(run) };
}

function bytes(...values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

function leb(value: number): number[] {
  const out: number[] = [];
  do {
    const digit = value % 128;
    value = Math.floor(value / 128);
    out.push(value ? digit + 128 : digit);
  } while (value);
  return out;
}

describe('recording and server verification', () => {
  it('publishes the recording limits and a positive rules version', () => {
    expect(MAX_RECORDING).toBe(40_000);
    expect(MAX_TICKS).toBe(216_000);
    expect(Number.isInteger(RULES_VERSION)).toBe(true);
    expect(RULES_VERSION).toBeGreaterThan(0);
  });

  it('replays a complete daily across LEB128 boundaries and automatic next', () => {
    const { data, expected } = dailyRecording();
    const original = data.slice();
    expect(expected.solved).toBe(3);
    expect(expected.perfect).toBe(3);
    expect(expected.ticks).toBe(16639);
    expect(replay('daily', 1, data)).toEqual(expected);
    expect(replay('daily', 1, data)).toEqual(expected);
    expect(data).toEqual(original);
  });

  it('reproduces a watch with skipping, scoring, oil reward and timeout', () => {
    const { data, expected } = watchRecording();
    expect(expected.solved).toBe(1);
    expect(expected.score).toBeGreaterThan(0);
    expect(replay('watch', 1, data)).toEqual(expected);
  });

  it('records idle expiration exactly once', () => {
    const run = createRun('watch', 1);
    const recorder = new Recorder();
    advance(run, WATCH_OIL);
    const first = recorder.finish(run);
    expect(first).toEqual(bytes(240, 46, 0));
    expect(recorder.finish(run)).toEqual(first);
    expect(replay('watch', 1, first)).toEqual(result(run));
  });

  it('preserves simultaneous turns and non-perfect scores', () => {
    const run = createRun('watch', 1);
    const recorder = new Recorder();
    advance(run, 127);
    for (const delta of [1, 7]) {
      expect(turn(run, 1, delta)).toBe(true);
      recorder.turn(run, 1, delta);
    }
    playSolution(run, recorder);
    expect(run.perfect).toBe(0);
    expect(next(run)).toBe(true);
    advance(run, run.oil);
    const data = recorder.finish(run);
    expect(Array.from(data.slice(0, 4))).toEqual([127, 9, 0, 15]);
    expect(replay('watch', 1, data)).toEqual(result(run));
  });

  it('rejects every strict prefix of a complete watch and daily', () => {
    const cases: [ScoredMode, Uint8Array][] = [
      ['watch', watchRecording().data],
      ['daily', dailyRecording().data],
    ];
    for (const [mode, data] of cases) {
      for (let n = 0; n < data.length; n++) {
        expect(replay(mode, 1, data.subarray(0, n)), `${mode} prefix ${n}`)
          .toBeNull();
      }
    }
  });

  it('rejects unfinished runs, invalid actions and impossible timing', () => {
    const bad = [
      bytes(),
      bytes(0),
      bytes(128),
      bytes(128, 128, 128, 128, 128, 0, 0),
      bytes(255, 255, 255, 127, 0),
      bytes(30, 255),
      bytes(30, 16),
      bytes(30, 248),
      bytes(29, 1),
      bytes(29, 8),
      bytes(30, 0),
      bytes(...leb(WATCH_OIL - 1), 0),
      bytes(...leb(WATCH_OIL + 1), 0),
      bytes(...leb(WATCH_OIL), 1),
      bytes(...leb(WATCH_OIL), 8),
      bytes(...leb(WATCH_OIL), 0, 0, 0),
      bytes(...leb(MAX_TICKS + 1), 0),
      bytes(...leb(WATCH_OIL - 900), 8),
    ];

    for (const data of bad) {
      expect(replay('watch', 1, data), JSON.stringify(Array.from(data))).toBeNull();
    }
    expect(replay('daily', 1, bytes(30, 8))).toBeNull();
    expect(replay('daily', 1, bytes(...leb(MAX_TICKS), 0))).toBeNull();
    expect(replay('daily', 1, bytes(...leb(MAX_TICKS), 0, 1, 0))).toBeNull();
  });

  it('rejects noncanonical LEB128 encodings of an otherwise valid timeout', () => {
    expect(replay('watch', 1, bytes(192, 165, 0, 0))).toBeNull();
    expect(replay('watch', 1, bytes(192, 165, 128, 0, 0))).toBeNull();
  });

  it('rejects injected no-op records but accepts waiting in several parts', () => {
    expect(replay('watch', 1, bytes(0, 0, 240, 46, 0))).toBeNull();
    // Waiting in the middle is fine: that is how an interrupted attempt is stored.
    expect(replay('watch', 1, bytes(30, 0, ...leb(5970), 0))).toEqual(replay('watch', 1, bytes(...leb(6000), 0)));
  });

  it('takes a changed action for what it is: another run, scored as such', () => {
    const run = createRun('watch', 1);
    const recorder = new Recorder();
    advance(run, 30);
    expect(turn(run, 0, 1)).toBe(true);
    recorder.turn(run, 0, 1);
    advance(run, run.oil);
    const data = recorder.finish(run);
    expect(replay('watch', 1, data)).toEqual(result(run));

    const tampered = data.slice();
    tampered[1] = 2;
    const other = createRun('watch', 1);
    advance(other, 30);
    expect(turn(other, 0, 2)).toBe(true);
    advance(other, other.oil);
    expect(replay('watch', 1, tampered)).toEqual(result(other));
  });

  it('rejects appended records even after a successful final daily turn', () => {
    const { data } = dailyRecording();
    const extra = new Uint8Array(data.length + 2);
    extra.set(data);
    expect(replay('daily', 1, extra)).toBeNull();
    extra[extra.length - 1] = 1;
    expect(replay('daily', 1, extra)).toBeNull();
  });

  it('checks cancellation between records and does not modify the input', () => {
    const { data } = watchRecording();
    const copy = data.slice();
    let calls = 0;
    expect(replay('watch', 1, data, () => ++calls === 2)).toBeNull();
    expect(calls).toBe(2);
    expect(data).toEqual(copy);
    expect(replay('watch', 1, data, () => true)).toBeNull();
  });

  it('bounds oversized, unterminated and zero-time streams', () => {
    const oversized = new Uint8Array(MAX_RECORDING + 1);
    let calls = 0;
    expect(replay('watch', 1, oversized, () => {
      calls++;
      return false;
    })).toBeNull();
    expect(calls).toBe(0);

    expect(replay('watch', 1, new Uint8Array(MAX_RECORDING).fill(128))).toBeNull();
    expect(replay('watch', 1, new Uint8Array(MAX_RECORDING))).toBeNull();

    const endless = new Uint8Array(MAX_RECORDING);
    for (let i = 0; i < endless.length; i += 2) {
      endless[i] = i === 0 ? 30 : 0;
      endless[i + 1] = i % 4 === 0 ? 9 : 15;
    }
    expect(replay('watch', 1, endless)).toBeNull();
  });

  it('fuzzes seeded arbitrary bytes and structurally invalid recordings', () => {
    let state = 0x6d2b79f5;
    function random(n: number): number {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return Math.floor(((state >>> 0) / 4294967296) * n);
    }

    for (let i = 0; i < 256; i++) {
      const seed = random(0x100000000);
      const mode: ScoredMode = i % 8 === 0 ? 'daily' : 'watch';
      const body = Uint8Array.from(
        { length: random(96) },
        () => random(256),
      );
      const copy = body.slice();
      const value = replay(mode, seed, body);
      expect(body, `case=${i} seed=${seed}`).toEqual(copy);

      if (value !== null) {
        expect(Object.values(value).every(Number.isSafeInteger)).toBe(true);
        expect(value.ticks).toBeGreaterThanOrEqual(OPENING);
        expect(value.ticks).toBeLessThanOrEqual(MAX_TICKS);
        expect(value.score).toBeGreaterThanOrEqual(0);
        expect(value.perfect).toBeLessThanOrEqual(value.solved);
        expect(replay(mode, seed, body)).toEqual(value);
      }

      // No suffix can repair an invalid first command during opening.
      const invalid = new Uint8Array(body.length + 2);
      invalid[0] = random(OPENING);
      invalid[1] = 1 + random(255);
      invalid.set(body, 2);
      expect(replay(mode, seed, invalid), `invalid case=${i} seed=${seed}`)
        .toBeNull();
    }
  });
});
