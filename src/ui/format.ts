import { useTranslation } from 'react-i18next';
import { useStore } from '../game/store';
import { ROLE_UNITS } from '../game/roles';
import { beaufort, compass16, ftToM, ktToKmh, msToKt } from '../sim/units';
import type { WindVector } from '../sim/wind';
import { directionFromDeg, speed } from '../sim/wind';

const MPH_TO_KT = 0.868976;
const MPH_TO_KMH = 1.609344;

export function useFormat() {
  const { t, i18n } = useTranslation();
  const role = useStore((s) => s.role) ?? 'public';
  const units = ROLE_UNITS[role];
  const nf = new Intl.NumberFormat(i18n.language);

  const num = (v: number) => nf.format(v);

  const speedKt = (kt: number): string => {
    if (units.speed === 'kmh') return t('units.kmh', { v: num(Math.round(ktToKmh(kt))) });
    const base = t('units.kt', { v: num(Math.round(kt)) });
    return units.beaufort ? `${base} · ${t('units.bft', { n: beaufort(kt) })}` : base;
  };

  const windText = (w: WindVector): string => {
    const kt = msToKt(speed(w));
    if (Math.round(kt) < 1) return t('map.calm');
    const from = Math.round(directionFromDeg(w));
    return `${speedKt(kt)}, ${t('map.windFrom', { dir: t(`compass.${compass16(from)}`), deg: from })}`;
  };

  const bearingText = (deg: number): string => {
    const d = Math.round(((deg % 360) + 360) % 360);
    return t('map.windFrom', { dir: t(`compass.${compass16(d)}`), deg: d });
  };

  const heightFt = (ft: number): string => {
    const f = Math.round(ft / 10) * 10;
    if (units.height === 'ft') return t('units.ft', { v: num(f) });
    const m = Math.round(ftToM(ft) / 10) * 10;
    return `${t('units.ft', { v: num(f) })} (${t('units.m', { v: num(m) })})`;
  };

  /** Front speed range given in mph by the FAA, shown in the role's unit. */
  const mphText = (mph: number): string => {
    if (units.speed === 'kmh') return t('units.kmh', { v: num(Math.round(mph * MPH_TO_KMH)) });
    return t('units.kt', { v: num(Math.round(mph * MPH_TO_KT)) });
  };

  const hpa = (p: number, digits = 0): string =>
    t('units.hpa', { v: new Intl.NumberFormat(i18n.language, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(p) });

  const degC = (v: number): string => t('units.degC', { v: num(v) });

  return { num, speedKt, windText, bearingText, heightFt, mphText, hpa, degC, role, units };
}
