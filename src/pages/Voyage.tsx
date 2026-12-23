import { useCallback, useMemo, useState } from 'react';
import { Chart, type ChartApi } from '../chart/Chart';
import type { ShadeSampler } from '../chart/shade';
import { windAt, speed } from '../sim/wind';
import { msToKt } from '../sim/units';
import { isLandFast } from '../sim/land';
import { weatherAt } from '../sim/weather';
import { DEPART_MAX_H, DEPART_STEP_H, makeVoyage, sailVoyage, SHIP_KMH, SHIP_KT, VOYAGE_MAX, type VoyageResult } from '../game/missions/voyage';
import { landOnRoute, routeLength, starsFor } from '../game/missions/route';
import { placeName } from '../game/places';
import { sceneAt, stormCentre } from '../game/world';
import { useStore } from '../game/store';
import { useT } from '../i18n';
import { useFormat } from '../ui/format';
import { Icon } from '../ui/Icon';
import { Panel, Slider, Stars, Trace, usePanel, useTicker } from '../ui/parts';
import { useSceneProps } from '../ui/sceneProps';
import { useRoutePlan } from '../ui/useRoutePlan';

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function Voyage({ seed, onNew }: { seed: number; onNew: () => void }) {
  const t = useT();
  const f = useFormat();
  const m = useMemo(() => makeVoyage(seed), [seed]);
  const record = useStore((s) => s.finishMission);
  const { ref, inset } = usePanel();
  const [time, setTime] = useState(0);
  const [depart, setDepart] = useState(0);
  const [play, setPlay] = useState(false);
  const [trip, setTrip] = useState<{ result: VoyageResult; route: [number, number][]; over: boolean } | null>(null);
  const [showBest, setShowBest] = useState(false);
  const plan = useRoutePlan(m.base[0], m.base[m.base.length - 1], m.base.slice(1, -1), !!trip);
  const land = useMemo(() => landOnRoute(plan.route), [plan.route.map((p) => p.map(Math.round).join()).join(';')]);
  const hours = routeLength(plan.route) / SHIP_KMH;
  const maxT = Math.max(72, Math.ceil(DEPART_MAX_H + hours));
  const names: [string, string] = [placeName(m.from, f.lang), placeName(m.to, f.lang)];

  // quarter hours: smooth enough to watch, few enough to draw
  const quarter = Math.round(time * 4) / 4;
  const scene = useMemo(() => sceneAt(m.world, quarter), [m, quarter]);
  const props = useSceneProps(scene);
  const shade = useCallback<ShadeSampler>(
    (x, y) => {
      if (isLandFast(x, y)) return {};
      const kt = msToKt(speed(windAt(x, y, scene.systems, scene.troughs, false)));
      const storm = smooth(32, 36, kt);
      return { storm, gale: storm > 0.5 ? 0 : smooth(25.5, 29.5, kt), fog: weatherAt([x, y], scene.fronts, scene.setup, 'phak', true).seaFog ? 1 : 0 };
    },
    [scene],
  );
  const frame = useMemo(() => {
    const c = stormCentre(m.world.storm, 8);
    const mid = m.base[Math.floor(m.base.length / 2)];
    // the route in full, and a good part of the way towards the storm
    return { points: [...m.base, [mid[0] + (c[0] - mid[0]) * 0.6, mid[1] + (c[1] - mid[1]) * 0.6] as [number, number]], pad: 70, minKm: 1500 };
  }, [m]);

  // planning: run the chart; under way: sail
  useTicker(play && !trip, (dt) => {
    setTime((h) => {
      if (h + dt * 9 >= maxT) {
        setPlay(false);
        return maxT;
      }
      return h + dt * 9;
    });
  });
  useTicker(!!trip && !trip.over, (dt) => {
    const end = depart + trip!.result.hours;
    const next = time + (dt * trip!.result.hours) / 9;
    if (next >= end) {
      setTime(end);
      setTrip({ ...trip!, over: true });
      record('voyage', trip!.result.score);
    } else setTime(next);
  });

  const sail = () => {
    setPlay(false);
    setTime(depart);
    setTrip({ result: sailVoyage(m, plan.route, depart), route: plan.route, over: false });
  };
  const again = () => {
    setTrip(null);
    setShowBest(false);
  };

  const run = trip ? trip.result : null;
  const now = run && run.samples.reduce((a, b) => (Math.abs(b.h - time) < Math.abs(a.h - time) ? b : a));
  /** where the ship is at chart time, once she has left */
  const shipAt = useMemo(() => {
    const km = (time - depart) * SHIP_KMH;
    if (km < 0) return plan.route[0];
    let left = km;
    for (let i = 1; i < plan.route.length; i++) {
      const [a, b] = [plan.route[i - 1], plan.route[i]];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (left <= L) return [a[0] + ((b[0] - a[0]) * left) / L, a[1] + ((b[1] - a[1]) * left) / L] as [number, number];
      left -= L;
    }
    return plan.route[plan.route.length - 1];
  }, [time, depart, plan.route]);

  const overlay = (api: ChartApi) => (
    <>
      {showBest && <path className="route-best" d={m.best.route.map((p, i) => `${i ? 'L' : 'M'}${api.P(p).join(',')}`).join('')} />}
      {plan.overlay(api, names, !!land)}
      <g className="vessel" transform={`translate(${api.P(shipAt).join(',')})`} data-testid="ship">
        <circle r="15" />
        <g transform="translate(-10,-10.500)">
          <Icon name="ship" />
        </g>
      </g>
    </>
  );

  const r = run && trip!.over ? run : null;
  return (
    <div className="play">
      <Chart {...props} shade={shade} frame={frame} inset={inset} moving={play || (!!trip && !trip.over)} onTap={plan.add} reveal={seed} testId="chart">
        {overlay}
      </Chart>
      <Panel panelRef={ref} tag={t('mission.tag', { name: t('voyage.title'), n: seed })}>
        {!trip && (
          <>
            <p className="ask is-small">{t('voyage.task', { from: names[0], to: names[1], v: f.speed(SHIP_KT) })}</p>
            <div className="time-row">
              <button type="button" className="tool is-round" onClick={() => { if (time >= maxT) setTime(0); setPlay(!play); }} aria-label={t(play ? 'common.pause' : 'common.play')} data-testid="run">
                <Icon name={play ? 'pause' : 'play'} />
              </button>
              <Slider label={t('voyage.chartTime')} value={time} min={0} max={maxT} step={1} onChange={(v) => { setPlay(false); setTime(v); }} valueText={t('common.plusH', { h: Math.round(time) })} testId="chart-time" />
            </div>
            <Slider label={t('voyage.depart')} value={depart} min={0} max={DEPART_MAX_H} step={DEPART_STEP_H} onChange={(v) => { setDepart(v); setPlay(false); setTime(v); }} valueText={t('common.plusH', { h: depart })} testId="depart" />
            <p className="small">{t('voyage.eta', { d: f.dist(routeLength(plan.route)), h: Math.round(hours), at: Math.round(depart + hours) })}</p>
            <ul className="legend">
              <li className="lg-gale">{t('voyage.near')}</li>
              <li className="lg-storm">{t('voyage.gale')}</li>
              <li className="lg-fog">{t('voyage.fog')}</li>
            </ul>
            <p className="small">{t('mission.routeHint')}</p>
            {land && <p className="warn" data-testid="land">{t('voyage.land')}</p>}
            <div className="row actions">
              <button type="button" className="btn is-main" onClick={sail} disabled={!!land} data-testid="go">
                {t('voyage.sail')}
              </button>
              <button type="button" className="btn is-quiet" onClick={plan.reset}>
                <Icon name="undo" />
                {t('mission.resetRoute')}
              </button>
            </div>
          </>
        )}
        {trip && now && (
          <>
            <p className="gauge" data-testid="gauge">
              <b>{f.force(now.windKt)}</b>
              <span>
                {f.speed(now.windKt)} · {t('common.plusH', { h: Math.round(time) })}
              </span>
            </p>
            <Trace points={run!.samples.map((s) => ({ x: s.h, y: s.windKt }))} at={time} bands={[{ y: 28, label: t('voyage.f', { n: 7 }) }, { y: 34, label: t('voyage.f', { n: 8 }) }]} unit={String} label={t('voyage.trace')} />
            {!trip.over && (
              <button type="button" className="btn is-quiet" onClick={() => { setTime(depart + run!.hours); }} data-testid="skip">
                {t('mission.skip')}
              </button>
            )}
          </>
        )}
        {r && (
          <div className="verdict" data-testid="result" data-score={r.score}>
            <p className="big-score">
              {t('common.outOf', { n: r.score, max: VOYAGE_MAX })}
              <Stars n={starsFor(r.score, m.par)} />
            </p>
            <ul className="losses">
              {(
                [
                  ['gale', r.galeH],
                  ['near', r.nearH],
                  ['fog', r.fogH],
                ] as const
              ).map(([k, h]) => h > 0 && <Loss key={k} label={t(`voyage.lost.${k}`, { h: Math.max(1, Math.round(h)) })} v={r.lost[k]} />)}
              {r.squalls > 0 && <Loss label={t('voyage.lost.squall', { n: r.squalls })} v={r.lost.squall} />}
              {depart > 0 && <Loss label={t('voyage.lost.wait', { h: depart })} v={r.lost.wait} />}
              {r.lost.extra > 0 && <Loss label={t('voyage.lost.extra')} v={r.lost.extra} />}
            </ul>
            <p>{t(`voyage.tip.${r.galeH > 0 ? 'gale' : r.fogH > 3 ? 'fog' : r.nearH > 3 ? 'near' : r.score >= m.par * 0.95 ? 'good' : 'wait'}`)}</p>
            <p className="small">{t('voyage.best', { n: m.par, h: m.best.depart })}</p>
            <div className="row">
              <button type="button" className="btn is-main" onClick={onNew} data-testid="new-mission">
                {t('mission.next')}
              </button>
              <button type="button" className="btn" onClick={again} data-testid="replan">
                {t('mission.replan')}
              </button>
              <button type="button" className="btn is-quiet" aria-pressed={showBest} onClick={() => setShowBest(!showBest)}>
                {t(showBest ? 'mission.hideBest' : 'mission.showBest')}
              </button>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}

export function Loss({ label, v }: { label: string; v: number }) {
  return (
    <li>
      <span>{label}</span>
      <b>{v > 0 ? `−${v}` : '0'}</b>
    </li>
  );
}
