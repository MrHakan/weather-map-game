import { useMemo, useState } from 'react';
import { Chart, type ChartApi } from '../chart/Chart';
import { FORECAST_H, makeForecast, scoreTown, SKIES, TRENDS, type SkyPick, type TownForecast, type Trend } from '../game/missions/forecast';
import { type Dir8 } from '../game/dirs';
import { placeName } from '../game/places';
import { sceneAt, stormCentre } from '../game/world';
import { useStore } from '../game/store';
import type { Vec2 } from '../sim/geo';
import { observe } from '../sim/observe';
import { useT } from '../i18n';
import { useFormat } from '../ui/format';
import { Icon } from '../ui/Icon';
import { Panel, Seg, Slip, usePanel, useTicker } from '../ui/parts';
import { useSceneProps } from '../ui/sceneProps';

const SKY_ICON: Record<SkyPick, string> = { sun: 'sun', cloud: 'cloud', rain: 'rain', storm: 'storm' };
// the rose laid out as a 3 × 3 pad; the middle stays empty
const ROSE: (Dir8 | null)[] = ['NW', 'N', 'NE', 'W', null, 'E', 'SW', 'S', 'SE'];
const TURN: Record<Dir8, number> = { N: 180, NE: 225, E: 270, SE: 315, S: 0, SW: 45, W: 90, NW: 135 };

export function Forecast({ seed, onNew }: { seed: number; onNew: () => void }) {
  const t = useT();
  const f = useFormat();
  const m = useMemo(() => makeForecast(seed), [seed]);
  const record = useStore((s) => s.finishMission);
  const { ref, inset } = usePanel();
  const [guess, setGuess] = useState<Partial<TownForecast>[]>(() => m.towns.map(() => ({})));
  const [hour, setHour] = useState(0);
  const [sent, setSent] = useState(false);
  const over = sent && hour >= FORECAST_H;

  const quarter = Math.round(hour * 4) / 4;
  const scene = useMemo(() => sceneAt(m.world, quarter), [m, quarter]);
  const props = useSceneProps(scene);
  const from = stormCentre(m.world.storm, 0);
  const to = stormCentre(m.world.storm, FORECAST_H);
  const frame = useMemo(() => ({ points: [...m.towns.map((x) => x.at), from, to] as Vec2[], pad: 70, minKm: 1600 }), [m]);
  const stations = useMemo(() => m.towns.map((x) => ({ id: x.town.id, obs: observe(x.at, scene), style: { label: placeName(x.town, f.lang) } })), [m, scene, f.lang]);
  const full = guess.every((g) => g.sky && g.wind && g.temp);
  const marks = m.towns.map((x, i) => (full ? scoreTown(guess[i] as TownForecast, x) : null));
  const total = Math.round((marks.reduce((a, b) => a + (b?.total ?? 0), 0) / (m.towns.length * 100)) * 1000);

  useTicker(sent && hour < FORECAST_H, (dt) => {
    const n = hour + (dt * FORECAST_H) / 6;
    if (n >= FORECAST_H) {
      setHour(FORECAST_H);
      record('forecast', total);
    } else setHour(n);
  });

  const put = (i: number, p: Partial<TownForecast>) => setGuess((g) => g.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const overlay = (api: ChartApi) => {
    const a = api.P(from);
    const b = api.P(to);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const s = [a[0] + u[0] * 34, a[1] + u[1] * 34];
    return (
      !sent && (
        <g className="track">
          <path d={`M${s.join(' ')}L${b.join(' ')}`} />
          <path d={`M${b[0] - u[0] * 14 - u[1] * 7} ${b[1] - u[1] * 14 + u[0] * 7}L${b.join(' ')}L${b[0] - u[0] * 14 + u[1] * 7} ${b[1] - u[1] * 14 - u[0] * 7}`} />
          <text x={b[0]} y={b[1] - 14}>
            {t('common.plusH', { h: FORECAST_H })}
          </text>
        </g>
      )
    );
  };

  const cls = (ok: boolean, half?: boolean) => (over ? (ok ? ' got' : half ? ' half' : ' lost') : '');
  return (
    <div className="play">
      <Chart {...props} stations={stations} frame={frame} inset={inset} moving={sent && !over} reveal={seed} testId="chart">
        {overlay}
      </Chart>
      <Panel panelRef={ref} tag={t('mission.tag', { name: t('forecast.title'), n: seed })}>
        <p className="ask is-small">{t('forecast.task', { h: FORECAST_H })}</p>
        {over && (
          <div className="verdict" data-testid="result" data-score={total}>
            <p className="big-score">{t('common.outOf', { n: total, max: 1000 })}</p>
            <div className="row">
              <button type="button" className="btn is-main" onClick={onNew} data-testid="new-mission">
                {t('mission.next')}
              </button>
              <button type="button" className="btn" onClick={() => { setHour(0); setSent(false); }}>
                {t('mission.replan')}
              </button>
            </div>
          </div>
        )}
        {m.towns.map((x, i) => {
          const g = guess[i];
          const r = marks[i];
          return (
            <Slip key={x.town.id} tag={placeName(x.town, f.lang)} className="town" testId={`town-${i}`}>
              <div className={`town-row${cls(r?.sky === 40)}`}>
                <Seg
                  label={t('forecast.sky')}
                  value={g.sky ?? null}
                  disabled={sent}
                  onChange={(sky: SkyPick) => put(i, { sky })}
                  testId={`sky-${i}`}
                  options={SKIES.map((s) => ({ v: s, label: <Icon name={SKY_ICON[s]} size={24} />, aria: t(`forecast.is.${s}`) }))}
                />
                <span className="small">{g.sky ? t(`forecast.is.${g.sky}`) : t('forecast.sky')}</span>
              </div>
              <div className="town-split">
                <div className={`town-row${cls(r?.wind === 30, r?.wind === 15)}`}>
                  <div className="rose" role="radiogroup" aria-label={t('forecast.wind')}>
                    {ROSE.map((d, k) =>
                      d ? (
                        <button key={d} type="button" role="radio" aria-checked={g.wind === d} aria-label={t('q.fromDir', { dir: t(`compass.${d}`) })} className={g.wind === d ? 'is-on' : ''} disabled={sent} onClick={() => put(i, { wind: d })} data-testid={`wind-${i}-${d}`}>
                          <svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true">
                            <path d="M0 6V-6M-4-2L0-6l4 4" transform={`rotate(${TURN[d]})`} />
                          </svg>
                        </button>
                      ) : (
                        <span key={k} />
                      ),
                    )}
                  </div>
                  <span className="small">{g.wind ? t('q.fromDir', { dir: t(`compass.${g.wind}`) }) : t('forecast.wind')}</span>
                </div>
                <div className={`town-row${cls(r?.temp === 30)}`}>
                  <Seg label={t('forecast.temp')} value={g.temp ?? null} disabled={sent} onChange={(temp: Trend) => put(i, { temp })} testId={`temp-${i}`} options={TRENDS.map((v) => ({ v, label: t(`forecast.${v}`) }))} />
                  <span className="small">{t('forecast.temp')}</span>
                </div>
              </div>
              {over && (
                <p className="small town-why">
                  {t('forecast.why', { zone: t(`wx.zone.${x.then.zone}`), sky: t(`forecast.is.${x.sky}`), wind: f.from(x.windFrom), v: f.speed(x.windKt), d: `${x.change > 0 ? '+' : ''}${f.degC(x.change)}` })}
                </p>
              )}
            </Slip>
          );
        })}
        <p className="small">{t('forecast.hint')}</p>
        {!sent && (
          <div className="row actions">
            <button type="button" className="btn is-main is-wide" disabled={!full} onClick={() => setSent(true)} data-testid="go">
              {t('forecast.send')}
            </button>
          </div>
        )}
      </Panel>
    </div>
  );
}
