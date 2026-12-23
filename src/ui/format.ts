import { useMemo } from 'react';
import { useStore } from '../game/store';
import { ROLE_UNITS } from '../game/roles';
import type { Text, Value } from '../game/questions/types';
import { beaufort, compass16, ftToM, ktToKmh } from '../sim/units';
import { useT } from '../i18n';

/** Numbers with the player's units. Pilots read kt and ft, mariners kt and Beaufort, the curious km/h and m. */
export function useFormat() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const role = useStore((s) => s.role) ?? 'public';
  return useMemo(() => {
    const units = ROLE_UNITS[role];
    const num = (v: number, digits = 0) => new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
    const speed = (kt: number) => {
      if (units.speed === 'kmh') return t('units.kmh', { v: num(ktToKmh(kt)) });
      return t('units.kt', { v: num(kt) });
    };
    const force = (kt: number) => t('units.force', { n: beaufort(kt) });
    return {
      lang,
      units,
      num,
      speed,
      force,
      /** speed plus the Beaufort force for mariners */
      wind: (kt: number) => (units.beaufort ? `${speed(kt)} · ${force(kt)}` : speed(kt)),
      from: (deg: number) => {
        const d = Math.round(((deg % 360) + 360) % 360) % 360;
        return t('units.from', { dir: t(`compass.${compass16(d)}`), deg: String(d).padStart(3, '0') });
      },
      hpa: (p: number, digits = 0) => t('units.hpa', { v: new Intl.NumberFormat(lang, { useGrouping: false, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(p) }),
      degC: (v: number) => t('units.degC', { v: num(v) }),
      height: (ft: number) => (units.height === 'ft' ? t('units.ft', { v: num(Math.round(ft / 10) * 10) }) : t('units.m', { v: num(Math.round(ftToM(ft) / 10) * 10) })),
      dist: (km: number) => (units.distance === 'nm' ? t('units.nm', { v: num(km / 1.852) }) : t('units.km', { v: num(km) })),
    };
  }, [t, lang, role]);
}
export type Format = ReturnType<typeof useFormat>;

/** Turns a question's text (key + values + quantities) into a sentence. */
export function useText(): (x: Text) => string {
  const t = useT();
  const f = useFormat();
  return useMemo(() => {
    const value = (v: Value): string | number => {
      if (typeof v !== 'object') return v;
      if ('key' in v) return text(v);
      if ('kt' in v) return f.speed(v.kt);
      if ('hpa' in v) return f.hpa(v.hpa, v.digits);
      if ('degC' in v) return f.degC(v.degC);
      if ('ft' in v) return f.height(v.ft);
      if ('from' in v) return f.from(v.from);
      return f.dist(v.km);
    };
    const text = (x: Text): string => t(x.key, x.vars && Object.fromEntries(Object.entries(x.vars).map(([k, v]) => [k, value(v)])));
    return text;
  }, [t, f]);
}
