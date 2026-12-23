import { useMemo, useState } from 'react';
import { Chart, type ChartApi } from '../chart/Chart';
import { ALT_STEP, FLIGHT_MAX, flightProfile, flyFlight, makeFlight, type FlightResult } from '../game/missions/flight';
import { routeLength, sampleRoute, starsFor } from '../game/missions/route';
import { placeName } from '../game/places';
import { useCloudBaseMethod, useStore } from '../game/store';
import { useT } from '../i18n';
import { CrossSection } from '../ui/CrossSection';
import { useNarrow } from '../ui/env';
import { useFormat } from '../ui/format';
import { Icon } from '../ui/Icon';
import { Panel, Slider, Slip, Stars, usePanel, useTicker } from '../ui/parts';
import { useSceneProps } from '../ui/sceneProps';
import { useRoutePlan } from '../ui/useRoutePlan';
import { Loss } from './Voyage';

export function Flight({ seed, onNew }: { seed: number; onNew: () => void }) {
  const t = useT();
  const f = useFormat();
  const method = useCloudBaseMethod();
  const m = useMemo(() => makeFlight(seed), [seed]);
  const record = useStore((s) => s.finishMission);
  const narrow = useNarrow();
  const { ref, inset } = usePanel();
  const [alt, setAlt] = useState(Math.round((m.floor + m.ceiling) / 1000) * 500);
  const [km, setKm] = useState(0);
  const [trip, setTrip] = useState<{ result: FlightResult; over: boolean } | null>(null);
  const [showBest, setShowBest] = useState(false);
  const plan = useRoutePlan(m.a, m.b, [], !!trip);
  const props = useSceneProps(m.scene);
  const direct = routeLength([m.a, m.b]);
  /** heights in aviation are in feet, whoever is reading */
  const feet = (v: number) => t('units.ft', { v: f.num(v) });
  const key = plan.route.map((p) => p.map(Math.round).join()).join(';');
  const profile = useMemo(() => flightProfile(m, plan.route, method === 'mgm' ? 'mgm' : 'phak'), [m, key, method]);
  const live = useMemo(() => flyFlight(profile, alt, m.rules, direct), [profile, alt, m, direct]);
  const names: [string, string] = [placeName(m.from, f.lang), placeName(m.to, f.lang)];
  const frame = useMemo(() => ({ points: [m.a, m.b, ...m.cells.slice(0, 5).map((c) => [c.x, c.y] as [number, number])], pad: narrow ? 40 : 90, minKm: 700 }), [m, narrow]);
  // the section floats under the chart on a wide screen
  const room = useMemo(() => (narrow ? inset : { ...inset, bottom: 268 }), [inset, narrow]);

  /** a flight that meets a thunderstorm ends there */
  const end = trip ? (trip.result.cbKm ?? trip.result.km) : 0;
  useTicker(!!trip && !trip.over, (dt) => {
    const next = km + (dt * live.km) / 7;
    if (next >= end) {
      setKm(end);
      setTrip({ ...trip!, over: true });
      record('flight', trip!.result.score);
    } else setKm(next);
  });

  const fly = () => {
    setKm(0);
    setTrip({ result: live, over: false });
  };
  const again = () => {
    setTrip(null);
    setShowBest(false);
  };

  const plane = useMemo(() => {
    const s = sampleRoute(plan.route, 4);
    const i = Math.max(1, s.findIndex((p) => p.km >= km));
    const p = s[i] ?? s[s.length - 1];
    const q = s[i - 1];
    return { at: p.at, deg: (Math.atan2(p.at[0] - q.at[0], p.at[1] - q.at[1]) * 180) / Math.PI };
  }, [key, km]);

  const overlay = (api: ChartApi) => (
    <>
      {m.cells.map((c, i) => {
        const [x, y] = api.P([c.x, c.y]);
        const r = c.r / api.cam.k;
        return (
          <g key={i} className="cb" transform={`translate(${x},${y})`} data-testid={`cb-${i}`} data-r={r}>
            <circle r={r} />
            <path d="M-6 7V-7H5L0 0l6 7M2 6.500l4 .5V3" className="cb-sign" />
          </g>
        );
      })}
      {showBest && <path className="route-best" d={m.best.route.map((p, i) => `${i ? 'L' : 'M'}${api.P(p).join(',')}`).join('')} />}
      {plan.overlay(api, [m.from.id, m.to.id], false)}
      {trip && (
        <g className="vessel" transform={`translate(${api.P(plane.at).join(',')})`} data-testid="plane">
          <circle r="15" />
          <g transform={`rotate(${plane.deg - 90}) translate(-12,-12)`}>
            <Icon name="plane" size={24} />
          </g>
        </g>
      )}
    </>
  );

  const r = trip?.over ? trip.result : null;
  const section = <CrossSection samples={live.samples} alt={alt} floor={m.floor} ceiling={m.ceiling} onAlt={trip ? undefined : setAlt} reveal={!!r} at={trip ? km : undefined} names={[m.from.id, m.to.id]} width={narrow ? 400 : 720} />;

  return (
    <div className="play">
      <Chart {...props} frame={frame} inset={room} onTap={plan.add} reveal={seed} testId="chart">
        {overlay}
      </Chart>
      {!narrow && (
        <div className="under" style={{ right: inset.right + 4 }}>
          <Slip tag={t('flight.section')}>{section}</Slip>
        </div>
      )}
      <Panel panelRef={ref} tag={t('mission.tag', { name: t('flight.title'), n: seed })}>
        {!trip && (
          <>
            <p className="ask is-small">{t('flight.task', { from: names[0], to: names[1] })}</p>
            <p>{t(`flight.${m.rules}`)}</p>
            {narrow && section}
            <Slider label={t('flight.altitude')} value={alt} min={m.floor} max={m.ceiling} step={ALT_STEP} onChange={setAlt} valueText={feet(alt)} testId="alt" />
            <p className="small">{t('flight.limits', { a: feet(m.floor), b: feet(m.ceiling), d: f.dist(live.km) })}</p>
            <p className="small">{t('flight.cells')} {t('mission.routeHint')}</p>
            <div className="row actions">
              <button type="button" className="btn is-main" onClick={fly} data-testid="go">
                {t('flight.fly')}
              </button>
              <button type="button" className="btn is-quiet" onClick={plan.undo} disabled={!plan.wps.length} data-testid="undo">
                <Icon name="undo" />
                {t('mission.undo')}
              </button>
            </div>
          </>
        )}
        {trip && narrow && section}
        {trip && !trip.over && (
          <>
            <p className="gauge">
              <b>{f.dist(km)}</b>
              <span>{feet(alt)}</span>
            </p>
            <button type="button" className="btn is-quiet" onClick={() => setKm(end)} data-testid="skip">
              {t('mission.skip')}
            </button>
          </>
        )}
        {r && (
          <div className="verdict" data-testid="result" data-score={r.score}>
            <p className="big-score">
              {t('common.outOf', { n: r.score, max: FLIGHT_MAX })}
              <Stars n={starsFor(r.score, m.par)} />
            </p>
            {r.cbKm !== null ? (
              <p className="warn" data-testid="cb-hit">{t('flight.cbHit', { d: f.dist(r.cbKm) })}</p>
            ) : (
              <ul className="losses">
                {r.lost.ice > 0 && <Loss label={t('flight.lost.ice', { d: f.dist(r.iceKm) })} v={r.lost.ice} />}
                {r.lost.vfr > 0 && <Loss label={t('flight.lost.vfr', { d: f.dist(r.vfrKm) })} v={r.lost.vfr} />}
                {r.lost.tcu > 0 && <Loss label={t('flight.lost.tcu', { d: f.dist(r.tcuKm) })} v={r.lost.tcu} />}
                <Loss label={t('flight.lost.extra', { d: f.dist(Math.max(0, r.km - direct)) })} v={r.lost.extra} />
              </ul>
            )}
            <p>{t(`flight.tip.${r.cbKm !== null ? 'cb' : r.score >= m.par * 0.95 ? 'good' : r.lost.vfr > r.lost.ice ? 'vfr' : r.lost.ice > 0 ? 'ice' : 'way'}`)}</p>
            <p className="small">{t('flight.best', { n: m.par, a: feet(m.best.alt) })}</p>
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
