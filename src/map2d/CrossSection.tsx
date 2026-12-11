import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../ui/format';
import { freezingLevelFt } from '../sim/weather';
import type { FlightSample } from '../game/missions';

const W = 640;
const H = 240;
const PAD_L = 46;
const PAD_R = 10;
const PAD_T = 10;
const PAD_B = 26;
export const XS_TOP_FT = 14000;

interface Props {
  samples: FlightSample[];
  altFt: number;
  /** show icing, VFR and Cb problems on the flight line */
  reveal: boolean;
}

/** Vertical cut along the route: clouds, rain, the 0 °C level and the planned altitude. */
export function CrossSection({ samples, altFt, reveal }: Props) {
  const { t } = useTranslation();
  const f = useFormat();
  if (samples.length < 2) return null;
  const total = samples[samples.length - 1].km || 1;
  const X = (km: number) => PAD_L + (km / total) * (W - PAD_L - PAD_R);
  const Y = (ft: number) => PAD_T + (1 - Math.min(ft, XS_TOP_FT) / XS_TOP_FT) * (H - PAD_T - PAD_B);

  const cells: ReactElement[] = [];
  const rain: ReactElement[] = [];
  const labels: ReactElement[] = [];
  let run: { type: string; from: number; mid: number } | null = null;
  const flushRun = (endKm: number) => {
    if (run && endKm - run.from > total * 0.06) {
      labels.push(
        <text key={`l${run.from}`} x={X((run.from + endKm) / 2)} y={Y(run.mid)} className="xs-label">
          {run.type}
        </text>,
      );
    }
  };
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const x0 = X(a.km);
    const w = X(b.km) - x0 + 0.5;
    for (const c of a.w.clouds) {
      cells.push(<rect key={`c${i}${c.type}`} x={x0} y={Y(c.top)} width={w} height={Y(c.base) - Y(c.top)} className={`xs-cloud xs-${c.type} xs-${c.cover}`} />);
    }
    const lowest = a.w.clouds.reduce((m, c) => Math.min(m, c.base), Infinity);
    if (a.w.precip !== 'none' && Number.isFinite(lowest)) {
      rain.push(<rect key={`r${i}`} x={x0} y={Y(lowest)} width={w} height={Y(0) - Y(lowest)} className={`xs-precip xs-${a.w.precip}`} />);
    }
    const main = a.w.clouds[a.w.clouds.length - 1];
    const type = main?.type ?? '';
    if (!run || run.type !== type) {
      flushRun(a.km);
      run = type ? { type, from: a.km, mid: main ? (main.base + Math.min(main.top, XS_TOP_FT)) / 2 : 0 } : null;
    }
  }
  flushRun(total);

  const zero = samples.map((s) => `${X(s.km).toFixed(1)},${Y(freezingLevelFt(s.w.tempC)).toFixed(1)}`).join(' ');
  const bad = reveal
    ? samples.slice(0, -1).map((s, i) => {
        const cls = s.cb ? 'xs-bad-cb' : s.icing !== 'none' ? 'xs-bad-ice' : s.vfrBust ? 'xs-bad-vfr' : s.tcu ? 'xs-bad-tcu' : null;
        return cls ? <line key={`b${i}`} x1={X(s.km)} x2={X(samples[i + 1].km)} y1={Y(altFt)} y2={Y(altFt)} className={`xs-bad ${cls}`} /> : null;
      })
    : null;

  const ticks = [0, 2000, 4000, 6000, 8000, 10000, 12000, 14000];
  const step = total > 500 ? 200 : 100;
  const xticks: number[] = [];
  for (let k = 0; k <= total; k += step) xticks.push(k);

  return (
    <figure className="xsection">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('xs.label')} data-testid="xsection">
        <rect x={PAD_L} y={PAD_T} width={W - PAD_L - PAD_R} height={H - PAD_T - PAD_B} className="xs-sky" />
        {ticks.map((ft) => (
          <g key={ft}>
            <line x1={PAD_L} x2={W - PAD_R} y1={Y(ft)} y2={Y(ft)} className="xs-grid" />
            <text x={PAD_L - 4} y={Y(ft) + 3} className="xs-tick" textAnchor="end">
              {f.heightShort(ft)}
            </text>
          </g>
        ))}
        {xticks.map((k) => (
          <text key={k} x={X(k)} y={H - 8} className="xs-tick" textAnchor="middle">
            {f.distKm(k)}
          </text>
        ))}
        {rain}
        {cells}
        {labels}
        <polyline points={zero} className="xs-zero" />
        <text x={W - PAD_R - 4} y={Y(freezingLevelFt(samples[samples.length - 1].w.tempC)) - 4} className="xs-zero-label" textAnchor="end">
          {t('xs.zero')}
        </text>
        <line x1={PAD_L} x2={W - PAD_R} y1={Y(altFt)} y2={Y(altFt)} className="xs-alt" data-testid="xs-alt" />
        {bad}
        <text x={PAD_L + 4} y={Y(altFt) - 5} className="xs-alt-label">
          {f.heightFt(altFt)}
        </text>
      </svg>
      <figcaption className="xs-legend muted small">
        <span className="lg lg-zero">{t('xs.zero')}</span>
        <span className="lg lg-alt">{t('xs.alt')}</span>
        {reveal && <span className="lg lg-ice">{t('xs.ice')}</span>}
        {reveal && <span className="lg lg-vfr">{t('xs.vfr')}</span>}
        {reveal && <span className="lg lg-tcu">{t('xs.tcu')}</span>}
        {reveal && <span className="lg lg-cb">{t('xs.cb')}</span>}
        <span>{t('xs.unit', { unit: f.units.height === 'ft' ? t('units.ftName') : t('units.mName') })}</span>
      </figcaption>
    </figure>
  );
}
