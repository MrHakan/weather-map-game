/** Points for a wind arrow: full marks inside the accepted arc, then -2 per degree. */
export function windPoints(errorDeg: number): number {
  return Math.max(0, Math.round(100 - 2 * Math.max(0, errorDeg - 5)));
}

export type Grade = 'perfect' | 'good' | 'ok' | 'miss';

export function windGrade(errorDeg: number): Grade {
  if (errorDeg <= 10) return 'perfect';
  if (errorDeg <= 25) return 'good';
  if (errorDeg <= 45) return 'ok';
  return 'miss';
}

/** Positions that match the correct order 0..n-1, for the cyclone ordering task. */
export function orderScore(picked: number[]): number {
  return picked.reduce((acc, v, i) => acc + (v === i ? 1 : 0), 0);
}

/** Deterministic shuffle so a round looks the same after reload. */
export function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = arr.slice();
  let s = seed >>> 0 || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
