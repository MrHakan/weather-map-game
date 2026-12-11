import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChapterShell, type Tab } from '../ui/ChapterShell';
import { ChartStage, ViewToggle, useViewMode } from '../ui/ChartStage';
import { ChartSvg, FULL_VIEW, fitView } from '../map2d/ChartSvg';
import { useNarrow } from '../ui/RouteEditor';
import { useFormat } from '../ui/format';
import { buildScenario, LAB_SPECS, WIND_ROUNDS } from '../game/scenarios';
import { lonLatToMap, trueBearing, type Vec2 } from '../sim/geo';
import { pressureAt, type PressureSystem } from '../sim/pressureField';
import { acceptedArc, distanceToArc, windAt } from '../sim/wind';
import { isLandAt } from '../sim/land';
import { windGrade, windPoints } from '../game/scoring';
import { useStore } from '../game/store';

export default function Chapter1() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('learn');
  const [mode, setMode] = useViewMode();
  const lab = useMemo(() => buildScenario(LAB_SPECS), []);
  const [systems, setSystems] = useState<PressureSystem[]>(lab.systems);

  return tab === 'learn' ? (
    <ChapterShell
      n={1}
      title={t('ch1.title')}
      tab={tab}
      onTab={setTab}
      tools={<ViewToggle mode={mode} onChange={setMode} />}
      stage={<LabStage systems={systems} setSystems={setSystems} mode={mode} />}
      panel={<LearnPanel onPlay={() => setTab('play')} />}
    />
  ) : (
    <WindQuiz onLearn={() => setTab('learn')} />
  );
}

function LabStage({ systems, setSystems, mode }: { systems: PressureSystem[]; setSystems: (s: PressureSystem[]) => void; mode: '2d' | '3d' }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [hover, setHover] = useState<Vec2 | null>(null);
  const [showWind, setShowWind] = useState(true);
  const narrow = useNarrow();
  // on a phone the whole chart is too small to drag the centres: frame the systems instead
  const [startSystems] = useState(systems);
  const view = useMemo(() => (narrow ? fitView(startSystems.map((s) => [s.x, s.y] as Vec2), 900, 3200) : FULL_VIEW), [narrow, startSystems]);
  const readout = useMemo(() => {
    if (!hover) return null;
    const land = isLandAt(hover[0], hover[1]);
    return { p: pressureAt(hover[0], hover[1], systems), w: windAt(hover[0], hover[1], systems, [], land), land };
  }, [hover, systems]);
  return (
    <ChartStage mode={mode} systems={systems}>
      <ChartSvg
        systems={systems}
        showWind={showWind}
        draggable
        onMoveSystem={(id, x, y) => setSystems(systems.map((s) => (s.id === id ? { ...s, x, y } : s)))}
        onHover={setHover}
        testId="chart-lab"
        view={view}
      />
      <div className="readout" data-testid="readout">
        {readout ? (
          <>
            <span>
              {t('map.pressure')}: <b>{f.hpa(readout.p, 1)}</b>
            </span>
            <span>
              {t('map.wind')}: <b>{f.windText(readout.w, hover ?? undefined)}</b>
            </span>
            <span className="muted">{t(readout.land ? 'map.land' : 'map.sea')}</span>
          </>
        ) : (
          <span className="muted">{t('map.readoutHint')}</span>
        )}
        <label className="check">
          <input type="checkbox" checked={showWind} onChange={(e) => setShowWind(e.target.checked)} data-testid="toggle-wind" />
          {t('ch1.learn.showWind')}
        </label>
      </div>
    </ChartStage>
  );
}

function LearnPanel({ onPlay }: { onPlay: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="learn">
      <p className="lead">{t('ch1.learn.lead')}</p>
      <ul className="facts">
        <li>{t('ch1.learn.b1')}</li>
        <li>{t('ch1.learn.b2')}</li>
        <li>{t('ch1.learn.b3')}</li>
        <li>{t('ch1.learn.b4')}</li>
      </ul>
      <p className="src">{t('common.source', { src: t('ch1.learn.src') })}</p>
      <p className="muted small">{t('ch1.learn.simplified')}</p>
      <button type="button" className="btn btn-primary" onClick={onPlay} data-testid="start-play">
        {t('common.startPlay')}
      </button>
    </div>
  );
}

const MAX_PER_ROUND = 100;

function bearingOf(from: Vec2, to: Vec2): number {
  return ((Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / Math.PI + 360) % 360;
}

function WindQuiz({ onLearn }: { onLearn: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const record = useStore((s) => s.recordScore);
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [arrowTo, setArrowTo] = useState<Vec2 | null>(null);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<null | { err: number; pts: number; modelTo: number; arc: { from: number; to: number } }>(null);
  const [finished, setFinished] = useState(false);
  const [needArrow, setNeedArrow] = useState(false);

  const r = WIND_ROUNDS[Math.min(round, WIND_ROUNDS.length - 1)];
  const scenario = useMemo(() => buildScenario(r.specs), [r]);
  const probe = useMemo(() => lonLatToMap(r.probe.lon, r.probe.lat), [r]);
  const land = useMemo(() => isLandAt(probe[0], probe[1]), [probe]);
  const narrow = useNarrow();
  // keep the probe and the nearest centres big enough to aim at on a phone
  const view = useMemo(() => {
    if (!narrow) return FULL_VIEW;
    const near = scenario.systems.map((s) => [s.x, s.y] as Vec2).sort((a, b) => Math.hypot(a[0] - probe[0], a[1] - probe[1]) - Math.hypot(b[0] - probe[0], b[1] - probe[1]));
    return fitView([probe, ...near.slice(0, 2)], 500, 2400);
  }, [narrow, scenario, probe]);
  const nearestKind = useMemo(() => {
    let best = scenario.systems[0];
    let bd = Infinity;
    for (const s of scenario.systems) {
      const d = Math.hypot(s.x - probe[0], s.y - probe[1]) / s.sigma;
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best.kind;
  }, [scenario, probe]);

  const check = () => {
    if (!arrowTo) {
      setNeedArrow(true);
      return;
    }
    const bearing = bearingOf(probe, arrowTo);
    const arc = acceptedArc(probe[0], probe[1], scenario.systems, [], land);
    const err = distanceToArc(bearing, arc.from, arc.to);
    const w = windAt(probe[0], probe[1], scenario.systems, [], land);
    const modelTo = ((Math.atan2(w.u, w.v) * 180) / Math.PI + 360) % 360;
    const pts = windPoints(err);
    setScore((s) => s + pts);
    setResult({ err, pts, modelTo, arc });
  };

  const next = () => {
    if (round + 1 >= WIND_ROUNDS.length) {
      record('ch1', score, WIND_ROUNDS.length * MAX_PER_ROUND);
      setFinished(true);
      return;
    }
    setRound(round + 1);
    setArrowTo(null);
    setResult(null);
    setNeedArrow(false);
  };

  const restart = () => {
    setRound(0);
    setScore(0);
    setArrowTo(null);
    setResult(null);
    setFinished(false);
  };

  const overlay = (k: number) => {
    const [px, py] = probe;
    const items = [];
    if (result) {
      const L = 70 * k;
      const wedge = (deg: number) => [px + Math.sin((deg * Math.PI) / 180) * L, py + Math.cos((deg * Math.PI) / 180) * L];
      const span = (result.arc.to - result.arc.from + 360) % 360;
      if (span > 0) {
        const a = wedge(result.arc.from);
        const b = wedge(result.arc.to);
        items.push(<path key="arc" className="arc" d={`M${px},${-py}L${a[0]},${-a[1]}A${L},${L} 0 0 1 ${b[0]},${-b[1]}Z`} />);
      }
      const m = wedge(result.modelTo);
      items.push(<Arrow key="model" from={[px, py]} to={[m[0], m[1]]} k={k} className="arrow-model" />);
    }
    if (arrowTo) {
      const d = Math.hypot(arrowTo[0] - px, arrowTo[1] - py) || 1;
      const L = 70 * k;
      const tip: Vec2 = [px + ((arrowTo[0] - px) / d) * L, py + ((arrowTo[1] - py) / d) * L];
      items.push(<Arrow key="mine" from={[px, py]} to={tip} k={k} className="arrow-mine" />);
    }
    items.push(
      <g key="probe" transform={`translate(${px},${-py})`} className="probe" data-testid="probe">
        <circle r={9 * k} />
        <circle r={3 * k} className="probe-dot" />
      </g>,
    );
    return <g>{items}</g>;
  };

  const stage = (
    <div className="stage">
      <ChartSvg
        systems={scenario.systems}
        onPointerDownMap={(p) => {
          if (result || finished) return;
          setDragging(true);
          setArrowTo(p);
          setNeedArrow(false);
        }}
        onPointerMoveMap={(p) => {
          if (dragging && !result) setArrowTo(p);
        }}
        onPointerUpMap={() => setDragging(false)}
        overlay={overlay}
        testId="chart-quiz"
        view={view}
      />
    </div>
  );

  const myBearing = arrowTo ? bearingOf(probe, arrowTo) : null;
  /** chart 'blows towards' bearing -> true 'comes from' bearing at the probe */
  const fromTrue = (to: number) => trueBearing((to + 180) % 360, probe[0], probe[1]);

  const panel = finished ? (
    <div className="result" data-testid="ch1-done">
      <h2>{t('ch1.play.done')}</h2>
      <p className="big">{t('common.score', { score, max: WIND_ROUNDS.length * MAX_PER_ROUND })}</p>
      <button type="button" className="btn btn-primary" onClick={restart}>
        {t('common.retry')}
      </button>
      <button type="button" className="btn" onClick={onLearn}>
        {t('common.toLearn')}
      </button>
    </div>
  ) : (
    <div className="quiz">
      <p className="eyebrow">{t('common.round', { n: round + 1, total: WIND_ROUNDS.length })}</p>
      {round === 0 && !result && <p className="muted">{t('ch1.play.intro')}</p>}
      <p className="lead">{t('ch1.play.ask')}</p>
      <p className="tag">{t(land ? 'map.land' : 'map.sea')}</p>
      <p className="muted small">{t(nearestKind === 'L' ? 'ch1.play.hintLow' : 'ch1.play.hintHigh')}</p>
      {needArrow && <p className="warn">{t('ch1.play.noArrow')}</p>}
      {result ? (
        <div className={`feedback grade-${windGrade(result.err)}`} data-testid="ch1-feedback">
          <p className="big">{t(`ch1.play.${windGrade(result.err)}`)}</p>
          {myBearing !== null && <p>{t('ch1.play.yours', { dir: dirName(t, fromTrue(myBearing)), deg: Math.round(fromTrue(myBearing)) })}</p>}
          <p>{t('ch1.play.model', { dir: dirName(t, fromTrue(result.modelTo)), deg: Math.round(fromTrue(result.modelTo)) })}</p>
          <p>
            {t('ch1.play.off', { deg: Math.round(result.err) })} · {t('common.points', { n: result.pts })}
          </p>
          <p className="muted small">{t(land ? 'ch1.play.landRule' : 'ch1.play.seaRule')}</p>
          <p className="muted small">{f.windText(windAt(probe[0], probe[1], scenario.systems, [], land), probe)}</p>
          <button type="button" className="btn btn-primary" onClick={next} data-testid="next">
            {t('common.next')}
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-primary" onClick={check} data-testid="check">
          {t('common.check')}
        </button>
      )}
      <p className="score-line">{t('common.score', { score, max: WIND_ROUNDS.length * MAX_PER_ROUND })}</p>
    </div>
  );

  return <ChapterShell n={1} title={t('ch1.title')} tab="play" onTab={(x) => x === 'learn' && onLearn()} stage={stage} panel={panel} />;
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
function dirName(t: (k: string) => string, deg: number): string {
  return t(`compass.${COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16]}`);
}

function Arrow({ from, to, k, className }: { from: Vec2; to: Vec2; k: number; className: string }) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  const h = 14 * k;
  const l: Vec2 = [to[0] - ux * h - uy * h * 0.55, to[1] - uy * h + ux * h * 0.55];
  const r: Vec2 = [to[0] - ux * h + uy * h * 0.55, to[1] - uy * h - ux * h * 0.55];
  return (
    <g className={className}>
      <path d={`M${from[0]},${-from[1]}L${to[0]},${-to[1]}`} className="arrow-shaft" />
      <path d={`M${l[0]},${-l[1]}L${to[0]},${-to[1]}L${r[0]},${-r[1]}Z`} className="arrow-head" />
    </g>
  );
}
