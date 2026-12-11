export const MS_TO_KT = 1 / 0.514444;
export const KT_TO_KMH = 1.852;
export const FT_TO_M = 0.3048;

export function msToKt(ms: number): number {
  return ms * MS_TO_KT;
}
export function ktToKmh(kt: number): number {
  return kt * KT_TO_KMH;
}
export function ftToM(ft: number): number {
  return ft * FT_TO_M;
}

/**
 * Beaufort force from mean wind speed in knots.
 * Upper knot limits per force, Met Office "Beaufort wind force scale" (specifications and
 * equivalent speeds): 0 <1, 1 1-3, 2 4-6, 3 7-10, 4 11-16, 5 17-21, 6 22-27, 7 28-33,
 * 8 34-40, 9 41-47, 10 48-55, 11 56-63, 12 64+.
 */
export const BEAUFORT_UPPER_KT = [0, 3, 6, 10, 16, 21, 27, 33, 40, 47, 55, 63] as const;

export function beaufort(kt: number): number {
  const k = Math.round(kt);
  for (let f = 0; f < BEAUFORT_UPPER_KT.length; f++) {
    if (k <= BEAUFORT_UPPER_KT[f]) return f;
  }
  return 12;
}

/** Compass point (16-wind) for a bearing. */
export const COMPASS16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'] as const;
export function compass16(deg: number): (typeof COMPASS16)[number] {
  return COMPASS16[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}
