import { decodeBoard } from './codec';
import { LEVELS } from './levels-data';
import type { Board } from './types';

export const CHAPTER_SIZE = 6;
export const LEVEL_COUNT = LEVELS.length;
export const CHAPTER_COUNT = LEVELS.length / CHAPTER_SIZE;

export function journeyBoard(level: number): Board {
  return decodeBoard(LEVELS[Math.min(Math.max(0, level), LEVELS.length - 1)]!);
}
