export const DIRS8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Dir8 = (typeof DIRS8)[number];

export function dir8(deg: number): Dir8 {
  return DIRS8[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}
