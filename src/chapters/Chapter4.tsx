import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChapterShell, type Tab } from '../ui/ChapterShell';
import { ChartSvg, fitView, sx } from '../map2d/ChartSvg';
import { CrossSection } from '../map2d/CrossSection';
import { useFormat } from '../ui/format';
import { WeatherReadout } from '../ui/WeatherReadout';
import { useRouteEditor } from '../ui/RouteEditor';
import { useCloudBaseMethod, useStore } from '../game/store';
import { ROLES, type Role } from '../game/roles';
import {
  ALT_MAX,
  ALT_MIN,
  ALT_STEP,
  BISCAY,
  BISCAY_SETUP,
  DEPART_MAX_H,
  DEPART_STEP_H,
  DIRS8,
  evaluateFlight,
  evaluateVoyage,
  FLIGHT_MAX,
  FORECAST_H,
  GALE_KT,
  mapOf,
  NEAR_GALE_KT,
  PILOT_CELLS,
  PILOT_FROM,
  PILOT_SETUP,
  PILOT_TO,
  scenarioAt,
  scoreForecast,
  SEA_FROM,
  SEA_TO,
  SHIP_KMH,
  SHIP_KT,
  TOWN_MAX,
  townTruth,
  TOWNS,
  TURKEY,
  TURKEY_SETUP,
  VOYAGE_MAX,
  windCells,
  type FlightResult,
  type FlightRules,
  type TownForecast,
  type VoyageResult,
} from '../game/missions';
import { lonLatToMap, type Vec2 } from '../sim/geo';
import { weatherAt } from '../sim/weather';
import { windAt } from '../sim/wind';
import { isLandAt } from '../sim/land';
import { pointAt } from '../sim/fronts';
import { beaufort } from '../sim/units';

export default function Chapter4() {
  const { t } = useTranslation();
  const role = useStore((s) => s.role) ?? 'public';
  const [mission, setMission] = useState<Role>(role);
  const [tab, setTab] = useState<Tab>('learn');
  const tools = (
    <div className="seg seg-small" role="tablist" aria-label={t('ch4.missionPick')}>
      {ROLES.map((r) => (
        <button
          key={r}
          type="button"
          role="tab"
          aria-selected={mission === r}
          className={mission === r ? 'is-on' : ''}
          onClick={() => {
            setMission(r);
            setTab('learn');
          }}
          data-testid={`mission-${r}`}
        >
          {t(`roles.${r}.name`)}
        </button>
      ))}
    </div>
  );
  const props = { tab, onTab: setTab, tools };
  if (mission === 'pilot') return <PilotMission key="pilot" {...props} />;
  if (mission === 'mariner') return <VoyageMission key="mariner" {...props} />;
  return <TownMission key="public" {...props} />;
}

interface MissionProps {
  tab: Tab;
  onTab: (t: Tab) => void;
  tools: ReactNode;
}

function Learn({ id, onPlay, extra }: { id: Role; onPlay: () => void; extra?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const facts = Object.keys(i18n.getResource('en', 'translation', `ch4.${id}.learn`) as Record<string, string>).filter((k) => /^b\d+$/.test(k));
  return (
    <div className="learn">
      <p className="lead">{t(`ch4.${id}.learn.lead`)}</p>
      <ul className="facts">
        {facts.map((k) => (
          <li key={k}>{t(`ch4.${id}.learn.${k}`)}</li>
        ))}
      </ul>
      {extra}
      <p className="src">{t('common.source', { src: t(`ch4.${id}.learn.src`) })}</p>
      <p className="muted small">{t('ch4.simplified')}</p>
      <button type="button" className="btn btn-primary" onClick={onPlay} data-testid="start-play">
        {t('common.startPlay')}
      </button>
    </div>
  );
}

function Penalty({ label, v, testId }: { label: string; v: number; testId?: string }) {
  return (
    <li data-testid={testId}>
      <span>{label}</span>
      <b>{v > 0 ? `−${v}` : '0'}</b>
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// Pilot
// ---------------------------------------------------------------------------------------------

function PilotMission({ tab, onTab, tools }: MissionProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const method = useCloudBaseMethod();
  const record = useStore((s) => s.recordScore);
  const A = useMemo(() => mapOf(PILOT_FROM), []);
  const B = useMemo(() => mapOf(PILOT_TO), []);
  const sc = TURKEY.base;
  const [alt, setAlt] = useState(6500);
  const [rules, setRules] = useState<FlightRules>('vfr');
  const [result, setResult] = useState<FlightResult | null>(null);
  const [hover, setHover] = useState<Vec2 | null>(null);
  const editor = useRouteEditor(A, B, !!result || tab === 'learn');
  const live = useMemo(() => evaluateFlight(editor.route, alt, rules, method), [editor.route, alt, rules, method]);
  const view = useMemo(() => fitView([A, B, ...PILOT_CELLS.map((c) => [c.x, c.y] as Vec2), lonLatToMap(31.5, 43)], 250, 1400), [A, B]);
  const hoverWx = useMemo(() => (hover ? weatherAt(hover, sc.fronts, PILOT_SETUP, method) : null), [hover, sc, method]);

  const check = () => {
    setResult(live);
    record('ch4pilot', live.score, FLIGHT_MAX);
  };

  const overlay = (k: number) => (
    <g>
      {PILOT_CELLS.map((c, i) => (
        <g key={i} className="cb-cell" data-testid={`cb-${i}`}>
          <circle cx={c.x} cy={-c.y} r={c.r} />
          <text x={c.x} y={-c.y} fontSize={11 * k} dy={4 * k}>
            {t('ch4.pilot.cb')}
          </text>
        </g>
      ))}
      {editor.overlay(k, [PILOT_FROM.id, PILOT_TO.id])}
    </g>
  );

  const stage = (
    <div className="stage mission-stage">
      <ChartSvg systems={sc.systems} troughs={sc.troughs} fronts={sc.fronts} view={view} onHover={setHover} overlay={overlay} testId="chart-pilot" {...editor.handlers} />
      <div className="readout">
        {hoverWx ? <WeatherReadout w={hoverWx} method={method} testId="wx-readout" /> : <span className="muted">{t(tab === 'play' ? 'ch4.routeHint' : 'map.readoutHint')}</span>}
      </div>
      <CrossSection samples={live.samples} altFt={alt} reveal={!!result} />
    </div>
  );

  const controls = (
    <div className="mission-controls">
      <p>{t('ch4.pilot.task', { from: PILOT_FROM.id, to: PILOT_TO.id })}</p>
      <div className="seg seg-small" role="radiogroup" aria-label={t('ch4.pilot.rules')}>
        {(['vfr', 'ifr'] as const).map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={rules === r}
            className={rules === r ? 'is-on' : ''}
            onClick={() => setRules(r)}
            disabled={!!result}
            data-testid={`rules-${r}`}
          >
            {t(`ch4.pilot.${r}`)}
          </button>
        ))}
      </div>
      <label className="slider">
        <span className="eyebrow">{t('ch4.pilot.altitude', { alt: f.heightFt(alt) })}</span>
        <input type="range" min={ALT_MIN} max={ALT_MAX} step={ALT_STEP} value={alt} onChange={(e) => setAlt(Number(e.target.value))} disabled={!!result} data-testid="alt-slider" />
      </label>
      <p className="muted small">{t('ch4.distance', { d: f.distKm(live.distanceKm) })}</p>
      <div className="row">
        <button type="button" className="btn" onClick={editor.undo} disabled={!!result || !editor.waypoints.length} data-testid="route-undo">
          {t('ch4.undo')}
        </button>
        <button type="button" className="btn" onClick={editor.clear} disabled={!!result || !editor.waypoints.length} data-testid="route-clear">
          {t('ch4.clear')}
        </button>
      </div>
    </div>
  );

  const panel =
    tab === 'learn' ? (
      <Learn id="pilot" onPlay={() => onTab('play')} />
    ) : result ? (
      <div className={`result grade-${result.score >= 800 ? 'good' : result.score >= 500 ? 'ok' : 'miss'}`} data-testid="mission-result">
        <h2>{t('common.score', { score: result.score, max: FLIGHT_MAX })}</h2>
        {result.cbHit && (
          <p className="warn" data-testid="cb-hit">
            {t('ch4.pilot.cbHit', { d: f.distKm(result.cbKm ?? 0) })}
          </p>
        )}
        <ul className="penalties">
          <Penalty label={t('ch4.pilot.pIcing', { d: f.distKm(result.icingKm) })} v={result.penalties.icing} />
          <Penalty label={t('ch4.pilot.pVfr', { d: f.distKm(result.vfrKm) })} v={result.penalties.vfr} />
          <Penalty label={t('ch4.pilot.pTcu', { d: f.distKm(result.tcuKm) })} v={result.penalties.tcu} />
          <Penalty
            label={t('ch4.pDetour', {
              d: f.distKm(result.distanceKm - result.directKm),
            })}
            v={result.penalties.detour}
          />
        </ul>
        <p>{t(result.cbHit ? 'ch4.pilot.tipCb' : result.penalties.icing > 0 ? 'ch4.pilot.tipIce' : result.penalties.vfr > 0 ? 'ch4.pilot.tipVfr' : 'ch4.pilot.tipGood')}</p>
        <button type="button" className="btn btn-primary" onClick={() => setResult(null)} data-testid="retry">
          {t('ch4.replan')}
        </button>
      </div>
    ) : (
      <div className="learn">
        {controls}
        <button type="button" className="btn btn-primary" onClick={check} data-testid="check">
          {t('ch4.fly')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => onTab('learn')}>
          {t('common.toLearn')}
        </button>
      </div>
    );

  return <ChapterShell n={4} title={t('ch4.pilot.title')} tab={tab} onTab={onTab} tools={tools} stage={stage} panel={panel} />;
}

// ---------------------------------------------------------------------------------------------
// Mariner
// ---------------------------------------------------------------------------------------------

const BISCAY_BOX = (() => {
  const a = lonLatToMap(-22, 39);
  const b = lonLatToMap(2, 55);
  const x0 = Math.min(a[0], b[0], lonLatToMap(-22, 55)[0]);
  const x1 = Math.max(a[0], b[0], lonLatToMap(2, 39)[0]);
  return [x0, a[1], x1 - x0, b[1] - a[1]] as [number, number, number, number];
})();

function positionAt(route: Vec2[], km: number): Vec2 {
  return pointAt(route, km).at;
}

function VoyageMission({ tab, onTab, tools }: MissionProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const record = useStore((s) => s.recordScore);
  const S = useMemo(() => mapOf(SEA_FROM), []);
  const E = useMemo(() => mapOf(SEA_TO), []);
  const [depart, setDepart] = useState(0);
  const [chartH, setChartH] = useState(0);
  const [result, setResult] = useState<VoyageResult | null>(null);
  const [hover, setHover] = useState<Vec2 | null>(null);
  const editor = useRouteEditor(S, E, !!result || tab === 'learn');
  const sc = useMemo(() => scenarioAt(BISCAY, chartH), [chartH]);
  const cells = useMemo(() => windCells(sc, BISCAY_BOX, 100).filter((c) => c.kt >= NEAR_GALE_KT && !isLandAt(c.x, c.y)), [sc]);
  const fog = useMemo(() => {
    const out: Vec2[] = [];
    const [x0, y0, w, h] = BISCAY_BOX;
    for (let y = y0 + 50; y < y0 + h; y += 100)
      for (let x = x0 + 50; x < x0 + w; x += 100) if (!isLandAt(x, y) && weatherAt([x, y], sc.fronts, BISCAY_SETUP, 'phak', true).seaFog) out.push([x, y]);
    return out;
  }, [sc]);
  const lengthKm = useMemo(() => editor.route.slice(1).reduce((d, p, i) => d + Math.hypot(p[0] - editor.route[i][0], p[1] - editor.route[i][1]), 0), [editor.route]);
  const hours = lengthKm / SHIP_KMH;
  const shipKm = (chartH - depart) * SHIP_KMH;
  const ship = shipKm >= 0 && shipKm <= lengthKm ? positionAt(editor.route, shipKm) : null;
  const view = useMemo(() => fitView([S, E, lonLatToMap(-17, 50.5), lonLatToMap(-12, 43)], 250, 1500), [S, E]);
  const hoverInfo = useMemo(() => {
    if (!hover) return null;
    const land = isLandAt(hover[0], hover[1]);
    return {
      w: windAt(hover[0], hover[1], sc.systems, sc.troughs, land),
      wx: weatherAt(hover, sc.fronts, BISCAY_SETUP, 'phak', !land),
      land,
    };
  }, [hover, sc]);

  const check = () => {
    const r = evaluateVoyage(editor.route, depart);
    setResult(r);
    record('ch4mariner', r.score, VOYAGE_MAX);
  };

  const overlay = (k: number) => (
    <g>
      <g className="wind-cells" data-testid="gale-cells">
        {cells.map((c, i) => (
          <rect key={i} x={c.x - 50} y={-c.y - 50} width={100} height={100} className={c.kt >= GALE_KT ? 'cell-gale' : 'cell-near'} />
        ))}
      </g>
      <g className="fog-cells">
        {fog.map((p, i) => (
          <rect key={i} x={p[0] - 50} y={-p[1] - 50} width={100} height={100} className="cell-fog" />
        ))}
      </g>
      {editor.overlay(k, [t('ch4.mariner.brest'), t('ch4.mariner.coruna')])}
      {ship && (
        <g transform={`translate(${sx(ship)[0]},${sx(ship)[1]})`} className="ship" data-testid="ship">
          <circle r={7 * k} />
        </g>
      )}
    </g>
  );

  const stage = (
    <div className="stage mission-stage">
      <ChartSvg systems={sc.systems} troughs={sc.troughs} fronts={sc.fronts} view={view} onHover={setHover} overlay={overlay} testId="chart-mariner" {...editor.handlers} />
      <div className="readout">
        {hoverInfo ? (
          <>
            <span>
              {t('map.wind')}: <b>{f.windText(hoverInfo.w, hover ?? undefined)}</b>
            </span>
            {!hoverInfo.land && <WeatherReadout w={hoverInfo.wx} method="phak" />}
          </>
        ) : (
          <span className="muted">{t(tab === 'play' ? 'ch4.routeHint' : 'map.readoutHint')}</span>
        )}
      </div>
      <div className="legend-row muted small">
        <span className="lg lg-near">{t('ch4.mariner.legendNear')}</span>
        <span className="lg lg-gale">{t('ch4.mariner.legendGale')}</span>
        <span className="lg lg-fog">{t('ch4.mariner.legendFog')}</span>
      </div>
    </div>
  );

  const timeSlider = (
    <label className="slider">
      <span className="eyebrow">{t('ch4.mariner.chartTime', { h: chartH })}</span>
      <input type="range" min={0} max={60} step={3} value={chartH} onChange={(e) => setChartH(Number(e.target.value))} data-testid="chart-time" />
    </label>
  );

  const bft = (
    <table className="bft-table">
      <tbody>
        {[6, 7, 8, 9].map((n) => (
          <tr key={n}>
            <th>{t('units.bft', { n })}</th>
            <td>{t(`ch4.mariner.bft${n}`)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  const panel =
    tab === 'learn' ? (
      <Learn
        id="mariner"
        onPlay={() => onTab('play')}
        extra={
          <>
            {timeSlider}
            {bft}
          </>
        }
      />
    ) : result ? (
      <div className={`result grade-${result.score >= 750 ? 'good' : result.score >= 450 ? 'ok' : 'miss'}`} data-testid="mission-result">
        <h2>{t('common.score', { score: result.score, max: VOYAGE_MAX })}</h2>
        {result.landHit && <p className="warn">{t('ch4.mariner.land')}</p>}
        {result.galeAtH !== null && (
          <p className="warn" data-testid="gale-hit">
            {t('ch4.mariner.gale', {
              h: Math.round(result.galeAtH),
              bft: beaufort(result.maxWindKt),
            })}
          </p>
        )}
        <p>{t('ch4.mariner.maxWind', { v: f.speedKt(result.maxWindKt) })}</p>
        <ul className="penalties">
          <Penalty label={t('ch4.mariner.pNear', { d: f.distKm(result.nearGaleKm) })} v={result.penalties.nearGale} />
          <Penalty label={t('ch4.mariner.pFog', { d: f.distKm(result.fogKm) })} v={result.penalties.fog} />
          <Penalty label={t('ch4.mariner.pSquall', { n: result.frontCrossings })} v={result.penalties.squall} />
          <Penalty label={t('ch4.mariner.pDelay', { h: depart })} v={result.penalties.delay} />
          <Penalty
            label={t('ch4.pDetour', {
              d: f.distKm(result.distanceKm - result.directKm),
            })}
            v={result.penalties.detour}
          />
        </ul>
        <p>
          {t(result.landHit ? 'ch4.mariner.tipLand' : result.galeAtH !== null ? 'ch4.mariner.tipGale' : result.penalties.fog > 0 ? 'ch4.mariner.tipFog' : 'ch4.mariner.tipGood')}
        </p>
        {timeSlider}
        <button type="button" className="btn btn-primary" onClick={() => setResult(null)} data-testid="retry">
          {t('ch4.replan')}
        </button>
      </div>
    ) : (
      <div className="learn">
        <p>{t('ch4.mariner.task', { kt: SHIP_KT })}</p>
        <label className="slider">
          <span className="eyebrow">{t('ch4.mariner.depart', { h: depart })}</span>
          <input type="range" min={0} max={DEPART_MAX_H} step={DEPART_STEP_H} value={depart} onChange={(e) => setDepart(Number(e.target.value))} data-testid="depart-slider" />
        </label>
        <p className="muted small">
          {t('ch4.mariner.eta', {
            d: f.distKm(lengthKm),
            h: Math.round(hours),
            at: Math.round(depart + hours),
          })}
        </p>
        {timeSlider}
        <div className="row">
          <button type="button" className="btn" onClick={editor.undo} disabled={!editor.waypoints.length} data-testid="route-undo">
            {t('ch4.undo')}
          </button>
          <button type="button" className="btn" onClick={editor.clear} disabled={!editor.waypoints.length} data-testid="route-clear">
            {t('ch4.clear')}
          </button>
        </div>
        <button type="button" className="btn btn-primary" onClick={check} data-testid="check">
          {t('ch4.sail')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => onTab('learn')}>
          {t('common.toLearn')}
        </button>
      </div>
    );

  return <ChapterShell n={4} title={t('ch4.mariner.title')} tab={tab} onTab={onTab} tools={tools} stage={stage} panel={panel} />;
}

// ---------------------------------------------------------------------------------------------
// Curious: town forecast
// ---------------------------------------------------------------------------------------------

const EMPTY: TownForecast = {
  sky: 'partly',
  precip: 'none',
  windFrom: 'S',
  windStrength: 'light',
  temp: 'same',
};
const CHOICES = {
  sky: ['clear', 'partly', 'overcast'],
  precip: ['none', 'rain', 'showers'],
  windFrom: DIRS8 as unknown as string[],
  windStrength: ['light', 'moderate', 'strong'],
  temp: ['colder', 'same', 'warmer'],
} as const;
type Field = keyof TownForecast;
const FIELDS: Field[] = ['sky', 'precip', 'windFrom', 'windStrength', 'temp'];

function TownMission({ tab, onTab, tools }: MissionProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const record = useStore((s) => s.recordScore);
  const [guess, setGuess] = useState<Record<string, TownForecast>>(() => Object.fromEntries(TOWNS.map((x) => [x.id, { ...EMPTY }])));
  const [done, setDone] = useState(false);
  const [showTomorrow, setShowTomorrow] = useState(false);
  const truths = useMemo(() => Object.fromEntries(TOWNS.map((x) => [x.id, townTruth(x)])), []);
  const today = TURKEY.base;
  const tomorrow = useMemo(() => scenarioAt(TURKEY, FORECAST_H), []);
  const sc = done && showTomorrow ? tomorrow : today;
  const view = useMemo(() => fitView([...TOWNS.map(mapOf), lonLatToMap(31.5, 44.2), lonLatToMap(26, 36)], 300, 1600), []);
  const [hover, setHover] = useState<Vec2 | null>(null);
  const low = today.systems.find((s) => s.id === 'L1')!;
  const lowEnd = useMemo(() => {
    const s = tomorrow.systems.find((q) => q.id === 'L1')!;
    return [s.x, s.y] as Vec2;
  }, [tomorrow]);
  const scores = useMemo(() => Object.fromEntries(TOWNS.map((x) => [x.id, scoreForecast(guess[x.id], truths[x.id])])), [guess, truths]);
  const total = Object.values(scores).reduce((a, s) => a + s.total, 0);

  const check = () => {
    setDone(true);
    setShowTomorrow(true);
    record('ch4public', total, TOWN_MAX);
  };

  const overlay = (k: number) => (
    <g>
      <g className="motion-arrow" data-testid="low-motion">
        <line x1={low.x} y1={-low.y} x2={lowEnd[0]} y2={-lowEnd[1]} strokeWidth={3 * k} markerEnd="url(#arrowhead)" />
        <text x={(low.x + lowEnd[0]) / 2} y={-(low.y + lowEnd[1]) / 2 - 10 * k} fontSize={11 * k}>
          {t('ch4.public.motion', { h: FORECAST_H })}
        </text>
      </g>
      {TOWNS.map((x) => {
        const p = mapOf(x);
        return (
          <g key={x.id} transform={`translate(${p[0]},${-p[1]})`} className="town" data-testid={`town-${x.id}`}>
            <circle r={6 * k} />
            <text x={9 * k} y={4 * k} fontSize={13 * k}>
              {t(`ch4.public.towns.${x.id}`)}
            </text>
          </g>
        );
      })}
      <defs>
        <marker id="arrowhead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0L10,5L0,10z" className="arrowhead" />
        </marker>
      </defs>
    </g>
  );

  const hoverWx = hover ? weatherAt(hover, sc.fronts, TURKEY_SETUP) : null;
  const hoverWind = hover ? windAt(hover[0], hover[1], sc.systems, sc.troughs, isLandAt(hover[0], hover[1])) : null;

  const stage = (
    <div className="stage mission-stage">
      <ChartSvg systems={sc.systems} troughs={sc.troughs} fronts={sc.fronts} view={view} onHover={setHover} overlay={overlay} testId="chart-public" />
      <div className="readout">
        {hoverWx && hoverWind ? (
          <>
            <span>
              {t('map.wind')}: <b>{f.windText(hoverWind, hover ?? undefined)}</b>
            </span>
            <span>{t(`wx.zone.${hoverWx.zone}`)}</span>
          </>
        ) : (
          <span className="muted">{t('map.readoutHint')}</span>
        )}
        {done && (
          <div className="seg seg-small">
            <button type="button" className={!showTomorrow ? 'is-on' : ''} onClick={() => setShowTomorrow(false)} data-testid="show-today">
              {t('ch4.public.today')}
            </button>
            <button type="button" className={showTomorrow ? 'is-on' : ''} onClick={() => setShowTomorrow(true)} data-testid="show-tomorrow">
              {t('ch4.public.tomorrow')}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const label = (field: Field, v: string) => (field === 'windFrom' ? t(`compass.${v}`) : t(`ch4.public.opt.${field}.${v}`));

  const form = (
    <div className="town-forms">
      {TOWNS.map((x) => (
        <fieldset key={x.id} className="town-form" data-testid={`form-${x.id}`}>
          <legend>
            {t(`ch4.public.towns.${x.id}`)}
            {done && <span className="town-score"> {t('ch4.public.townScore', { n: scores[x.id].total })}</span>}
          </legend>
          {FIELDS.map((field) => {
            const truth = truths[x.id][field];
            const ok = scores[x.id].items[field];
            return (
              <label key={field} className={`town-field${done ? (ok ? ' is-right' : ' is-wrong') : ''}`}>
                <span>{t(`ch4.public.field.${field}`)}</span>
                <select
                  value={guess[x.id][field]}
                  disabled={done}
                  onChange={(e) =>
                    setGuess({
                      ...guess,
                      [x.id]: { ...guess[x.id], [field]: e.target.value },
                    })
                  }
                  data-testid={`sel-${x.id}-${field}`}
                >
                  {CHOICES[field].map((v) => (
                    <option key={v} value={v}>
                      {label(field, v)}
                    </option>
                  ))}
                </select>
                {done && !ok && <em className="truth">{label(field, truth)}</em>}
              </label>
            );
          })}
          {done && (
            <p className="muted small">
              {t('ch4.public.why', {
                now: t(`wx.zone.${truths[x.id].now.zone}`),
                then: t(`wx.zone.${truths[x.id].then.zone}`),
                wind: f.speedKt(truths[x.id].windKt),
                dt: f.num(Math.round(truths[x.id].tempChange)),
              })}
            </p>
          )}
        </fieldset>
      ))}
    </div>
  );

  const panel =
    tab === 'learn' ? (
      <Learn id="public" onPlay={() => onTab('play')} />
    ) : (
      <div className="learn">
        {done ? <h2 data-testid="mission-result">{t('common.score', { score: total, max: TOWN_MAX })}</h2> : <p>{t('ch4.public.task', { h: FORECAST_H })}</p>}
        {form}
        {done ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setDone(false);
              setShowTomorrow(false);
            }}
            data-testid="retry"
          >
            {t('common.retry')}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={check} data-testid="check">
            {t('ch4.public.submit')}
          </button>
        )}
      </div>
    );

  return <ChapterShell n={4} title={t('ch4.public.title')} tab={tab} onTab={onTab} tools={tools} stage={stage} panel={panel} />;
}
