/** The chart of the day: the same five questions for everyone, chosen by the date. */
import { hashSeed, Rng } from '../sim/rng';
import { makeQuestion } from './questions/make';
import type { Question, Skill } from './questions/types';

const FIRST_DAY = Date.UTC(2026, 11, 1);
export const DAILY_COUNT = 5;

/** The player's own calendar day as YYYY-MM-DD. */
export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - FIRST_DAY) / 86_400_000) + 1;
}

/** Easy reading first, a drawn front last. */
const SLOTS: Skill[][] = [['pressure', 'station'], ['gradient', 'front', 'stage'], ['wind', 'ballot'], ['weather', 'passage', 'motion', 'cloud'], ['draw']];

export function dailyQuestions(key: string): Question[] {
  const rng = new Rng(hashSeed('daily', key));
  return SLOTS.map((s, i) => makeQuestion(rng.pick(s), hashSeed('daily', key, i)));
}

/** Days in a row up to today (or yesterday, if today is still open). */
export function streak(done: Record<string, unknown>, today = new Date()): number {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!done[dayKey(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (done[dayKey(d)]) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/** One square per question, like an okta: full, three quarters, half, empty. */
export const markGlyph = (points: number) => (points >= 90 ? '●' : points >= 60 ? '◕' : points >= 30 ? '◑' : points > 0 ? '◔' : '○');
