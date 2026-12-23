import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CloudBaseMethod } from '../sim/cloudBase';
import { defaultCloudBase, type Role } from './roles';
import type { Skill } from './questions/types';

export type Lang = 'tr' | 'en';
export type ThemePref = 'auto' | 'day' | 'night';
export type MotionPref = 'auto' | 'on' | 'off';
export type MissionId = 'voyage' | 'flight' | 'forecast';

export interface SkillState {
  n: number;
  /** running average of the last answers, 0..1 */
  level: number;
}

export interface Saved {
  role: Role | null;
  lang: Lang;
  theme: ThemePref;
  motion: MotionPref;
  /** null = the role's default */
  cloudBase: CloudBaseMethod | null;
  xp: number;
  skills: Partial<Record<Skill, SkillState>>;
  /** best score 0..100 per lesson */
  lessons: Record<string, number>;
  missions: Partial<Record<MissionId, { n: number; best: number }>>;
  /** marks 0..100 per question, by day key */
  daily: Record<string, number[]>;
}

interface State extends Saved {
  set: (p: Partial<Pick<Saved, 'role' | 'lang' | 'theme' | 'motion' | 'cloudBase'>>) => void;
  answer: (skill: Skill, points: number) => void;
  finishLesson: (id: string, score: number) => void;
  finishMission: (id: MissionId, score: number) => void;
  finishDaily: (day: string, marks: number[]) => void;
  reset: () => void;
}

export function initialLang(): Lang {
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

export const STORAGE_KEY = 'weather-map-game:v2';
export const OLD_KEY = 'weather-map-game:v1';

const EMPTY = { xp: 0, skills: {}, lessons: {}, missions: {}, daily: {} } satisfies Partial<Saved>;

/** Settings and points carried over from the first version of the game. */
export function migrateV1(raw: string | null): Partial<Saved> {
  if (!raw) return {};
  try {
    const s = (JSON.parse(raw) as { state?: { role?: Role | null; lang?: Lang; cloudBase?: CloudBaseMethod | null; progress?: Record<string, { best: number; max: number }> } }).state ?? {};
    const xp = Object.values(s.progress ?? {}).reduce((a, p) => a + Math.round((60 * p.best) / Math.max(1, p.max)), 0);
    return { role: s.role ?? null, ...(s.lang ? { lang: s.lang } : {}), cloudBase: s.cloudBase ?? null, xp };
  } catch {
    return {};
  }
}

function old(): Partial<Saved> {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(STORAGE_KEY) ? {} : migrateV1(localStorage.getItem(OLD_KEY));
  } catch {
    return {};
  }
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      role: null,
      lang: initialLang(),
      theme: 'auto',
      motion: 'auto',
      cloudBase: null,
      ...EMPTY,
      ...old(),
      set: (p) => set(p),
      answer: (skill, points) =>
        set((s) => {
          const prev = s.skills[skill] ?? { n: 0, level: 0 };
          const k = prev.n < 3 ? 1 / (prev.n + 1) : 0.3;
          return { xp: s.xp + Math.round(points / 10), skills: { ...s.skills, [skill]: { n: prev.n + 1, level: prev.level + (points / 100 - prev.level) * k } } };
        }),
      finishLesson: (id, score) => set((s) => ({ lessons: { ...s.lessons, [id]: Math.max(score, s.lessons[id] ?? 0) }, xp: s.xp + (s.lessons[id] === undefined ? 20 : 5) })),
      finishMission: (id, score) => set((s) => ({ xp: s.xp + Math.round(score / 20), missions: { ...s.missions, [id]: { n: (s.missions[id]?.n ?? 0) + 1, best: Math.max(score, s.missions[id]?.best ?? 0) } } })),
      finishDaily: (day, marks) => set((s) => (s.daily[day] ? s : { daily: { ...s.daily, [day]: marks }, xp: s.xp + 20 })),
      reset: () => set({ ...EMPTY }),
    }),
    { name: STORAGE_KEY, version: 2 },
  ),
);

export function useCloudBaseMethod(): CloudBaseMethod {
  const role = useStore((s) => s.role);
  const m = useStore((s) => s.cloudBase);
  return m ?? defaultCloudBase(role);
}

/** Points needed for Beaufort force n: the player's rank is a wind force, 0 (calm) to 12. */
export const xpForForce = (n: number) => 15 * n * (n + 1);

export function forceOf(xp: number): number {
  let n = 0;
  while (n < 12 && xp >= xpForForce(n + 1)) n++;
  return n;
}
