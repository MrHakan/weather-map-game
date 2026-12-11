import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CloudBaseMethod } from '../sim/cloudBase';
import { defaultCloudBase, type Role } from './roles';

export type Lang = 'tr' | 'en';
export type ChapterId = 'ch1' | 'ch2' | 'ch3' | 'ch4pilot' | 'ch4mariner' | 'ch4public' | 'ch5';

export interface ChapterProgress {
  best: number;
  max: number;
  plays: number;
}

interface State {
  role: Role | null;
  lang: Lang;
  /** null = the role's default */
  cloudBase: CloudBaseMethod | null;
  progress: Partial<Record<ChapterId, ChapterProgress>>;
  setRole: (r: Role) => void;
  setLang: (l: Lang) => void;
  setCloudBase: (m: CloudBaseMethod | null) => void;
  recordScore: (ch: ChapterId, score: number, max: number) => void;
  resetProgress: () => void;
}

export function initialLang(): Lang {
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('tr')) return 'tr';
  return 'en';
}

export const STORAGE_KEY = 'weather-map-game:v1';

export const useStore = create<State>()(
  persist(
    (set) => ({
      role: null,
      lang: initialLang(),
      cloudBase: null,
      progress: {},
      setRole: (role) => set({ role }),
      setLang: (lang) => set({ lang }),
      setCloudBase: (cloudBase) => set({ cloudBase }),
      recordScore: (ch, score, max) =>
        set((s) => {
          const prev = s.progress[ch];
          const best = Math.max(prev?.best ?? 0, score);
          return { progress: { ...s.progress, [ch]: { best, max, plays: (prev?.plays ?? 0) + 1 } } };
        }),
      resetProgress: () => set({ progress: {} }),
    }),
    { name: STORAGE_KEY, version: 1 },
  ),
);

export function useCloudBaseMethod(): CloudBaseMethod {
  const role = useStore((s) => s.role);
  const m = useStore((s) => s.cloudBase);
  return m ?? defaultCloudBase(role);
}
