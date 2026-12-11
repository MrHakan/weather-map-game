/**
 * Hazard rules used by the game. Sources: FAA-H-8083-28B §20.2–20.3 (icing).
 * Fog rule is a game rule, not a forecasting rule.
 */

export type IcingBand = 'none' | 'common' | 'peak' | 'possible';

/**
 * Icing in cloud: most reports between 0 and -20 °C, about half between -8 and -12 °C.
 * Supercooled water can exist down to -40 °C, so colder than -20 is NOT "safe": it is "possible".
 */
export function icingBand(tempC: number, inCloud: boolean): IcingBand {
  if (!inCloud || tempC > 0 || tempC < -40) return 'none';
  if (tempC <= -8 && tempC >= -12) return 'peak';
  if (tempC >= -20) return 'common';
  return 'possible';
}

/** Game rule: fog when the spread is 1 °C or less and the wind is light (≤ 5 kt). */
export function fogLikely(tempC: number, dewC: number, windKt: number): boolean {
  return tempC - dewC <= 1 && windKt <= 5;
}
