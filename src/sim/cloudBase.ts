/**
 * Cloud base from the surface temperature / dew point spread. Two sourced rules of thumb:
 *
 *  - PHAK (FAA-H-8083-25, ch.12): unsaturated rising air cools 5.4 °F per 1,000 ft while its
 *    dew point drops 1 °F per 1,000 ft, so they converge at 4.4 °F per 1,000 ft:
 *    base = spread(°F) ÷ 4.4 × 1,000 ft. In °C that is 2.44 °C per 1,000 ft; the game uses the
 *    usual metric rounding 2.5 °C per 1,000 ft (spread 10 °C -> 4,000 ft).
 *  - MGM "Havacılık Meteorolojisi" (p. 25): dry adiabatic lapse rate 3 °C per 1,000 ft:
 *    base = spread(°C) ÷ 3 × 1,000 ft  (book example: spread 10 °C -> 3,300 ft).
 *
 * Neither is "the right one": PHAK also lets the dew point fall, MGM only uses dry cooling.
 */
export type CloudBaseMethod = 'phak' | 'mgm' | 'both';

export const PHAK_CONVERGENCE_F_PER_1000FT = 4.4;
export const PHAK_CONVERGENCE_C_PER_1000FT = 2.5;
export const MGM_DRY_LAPSE_C_PER_1000FT = 3;

/** PHAK's own form, °F spread (book example: 85 °F / 71 °F -> 3,180 ft). */
export function cloudBasePhakFtFromF(tempF: number, dewF: number): number {
  return (Math.max(0, tempF - dewF) / PHAK_CONVERGENCE_F_PER_1000FT) * 1000;
}

export function cloudBasePhakFt(tempC: number, dewC: number): number {
  const spread = Math.max(0, tempC - dewC);
  return (spread / PHAK_CONVERGENCE_C_PER_1000FT) * 1000;
}

export function cloudBaseMgmFt(tempC: number, dewC: number): number {
  const spread = Math.max(0, tempC - dewC);
  return (spread / MGM_DRY_LAPSE_C_PER_1000FT) * 1000;
}

export interface CloudBaseResult {
  phakFt?: number;
  mgmFt?: number;
}

export function cloudBase(tempC: number, dewC: number, method: CloudBaseMethod): CloudBaseResult {
  const r: CloudBaseResult = {};
  if (method === 'phak' || method === 'both') r.phakFt = cloudBasePhakFt(tempC, dewC);
  if (method === 'mgm' || method === 'both') r.mgmFt = cloudBaseMgmFt(tempC, dewC);
  return r;
}
