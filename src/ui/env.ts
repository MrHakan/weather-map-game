import { createContext, useContext, useEffect, useState } from 'react';
import { DAY, type Theme } from '../chart/theme';
import { useStore } from '../game/store';

export const ThemeContext = createContext<Theme>(DAY);
export const useTheme = () => useContext(ThemeContext);

export function useMedia(query: string): boolean {
  const [m, setM] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}

/** Whether moving things may move: the player's setting, or the system preference. */
export function useMotion(): boolean {
  const pref = useStore((s) => s.motion);
  const reduce = useMedia('(prefers-reduced-motion: reduce)');
  return pref === 'on' || (pref === 'auto' && !reduce);
}

export const NARROW = '(max-width: 860px)';
export const useNarrow = () => useMedia(NARROW);
