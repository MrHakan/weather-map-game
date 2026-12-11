import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChapterShell, type Tab } from '../ui/ChapterShell';
import { ChartSvg } from '../map2d/ChartSvg';
import { StationPlot } from '../map2d/StationPlot';
import { useFormat } from '../ui/format';
import { useStore } from '../game/store';
import { ageHours, findCentres, isStale, LIVE_NX, LIVE_NY, LIVE_STEP_KM, loadLive, metarPlots, upsample, type LiveData } from '../data/live';
import { sampleBilinear } from '../sim/pressureField';
import { MAP_H, MAP_W, trueBearing, vectorForBearing, type Vec2 } from '../sim/geo';

export const TODAY_MAX = 100;
const FIND_RADIUS_KM = 1500;
const NO_SYSTEMS: never[] = [];

type Status = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; data: LiveData; fromCache: boolean; metarError: boolean };

export default function Chapter5() {
  const { t } = useTranslation();
  const f = useFormat();
  const record = useStore((s) => s.recordScore);
  const [tab, setTab] = useState<Tab>('learn');
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [hover, setHover] = useState<Vec2 | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [showModelWind, setShowModelWind] = useState(true);
  const [guess, setGuess] = useState<Vec2 | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback((force = false) => {
    setStatus({ kind: 'loading' });
    loadLive(force)
      .then((r) => {
        setStatus({ kind: 'ready', ...r });
        setNow(Date.now());
      })
      .catch((e: unknown) => setStatus({ kind: 'error', message: String(e) }));
  }, []);
  useEffect(() => load(), [load]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const data = status.kind === 'ready' ? status.data : null;
  const grid = useMemo(() => (data ? upsample(data.grid.p, LIVE_NX, LIVE_NY, 6) : undefined), [data]);
  const centres = useMemo(() => (data ? findCentres(data.grid.p, LIVE_NX, LIVE_NY) : []), [data]);
  const plots = useMemo(() => (data ? metarPlots(data.metars) : []), [data]);
  const deepest = useMemo(() => centres.filter((c) => c.kind === 'L').sort((a, b) => a.p - b.p)[0] ?? null, [centres]);
  const result = useMemo(() => {
    if (!guess || !deepest) return null;
    const d = Math.hypot(guess[0] - deepest.at[0], guess[1] - deepest.at[1]);
    return { d, score: Math.max(0, Math.round(TODAY_MAX * (1 - d / FIND_RADIUS_KM))) };
  }, [guess, deepest]);

  const readout = useMemo(() => {
    if (!hover || !grid || !data) return null;
    const i = Math.round((hover[0] + MAP_W / 2) / LIVE_STEP_KM);
    const j = Math.round((MAP_H / 2 - hover[1]) / LIVE_STEP_KM);
    if (i < 0 || j < 0 || i >= LIVE_NX || j >= LIVE_NY) return null;
    const k = j * LIVE_NX + i;
    return { p: sampleBilinear(grid, hover[0], hover[1]), kt: data.grid.windKt[k], from: data.grid.windFrom[k], t: data.grid.t[k] };
  }, [hover, grid, data]);

  const sel = plots.find((p) => p.id === selected) ?? null;
  const age = data ? ageHours(data.grid.time, now) : 0;
  const stale = data ? isStale(data.grid.time, now) : false;

  const overlay = (k: number) => {
    if (!data) return null;
    const arrows = [];
    if (showModelWind) {
      for (let j = 1; j < LIVE_NY - 1; j += 2) {
        for (let i = 1; i < LIVE_NX - 1; i += 2) {
          const n = j * LIVE_NX + i;
          const kt = data.grid.windKt[n];
          if (kt < 3) continue;
          const x = -MAP_W / 2 + i * LIVE_STEP_KM;
          const y = MAP_H / 2 - j * LIVE_STEP_KM;
          // wind blows towards from + 180
          const [dx, dy] = vectorForBearing(x, y, (data.grid.windFrom[n] + 180) % 360, Math.min(28, 8 + kt) * k);
          arrows.push(<line key={n} x1={x - dx / 2} y1={-(y - dy / 2)} x2={x + dx / 2} y2={-(y + dy / 2)} className="model-wind" markerEnd="url(#mw-head)" />);
        }
      }
    }
    return (
      <g>
        <defs>
          <marker id="mw-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto">
            <path d="M0,0L10,5L0,10z" className="model-wind-head" />
          </marker>
        </defs>
        <g data-testid="model-wind">{arrows}</g>
        {centres.map((c, i) => (
          <g key={i} className={`live-centre live-${c.kind}`} transform={`translate(${c.at[0]},${-c.at[1]})`} data-testid={`centre-${c.kind}`}>
            <text fontSize={26 * k} dy={8 * k}>
              {t(c.kind === 'L' ? 'map.low' : 'map.high')}
            </text>
            <text fontSize={11 * k} dy={24 * k} className="live-centre-p">
              {Math.round(c.p)}
            </text>
          </g>
        ))}
        {plots.map((s) => (
          <StationPlot
            key={s.id}
            id={s.id}
            at={s.at}
            tempC={s.tempC}
            dewC={s.dewC}
            pressure={s.pressure}
            windKt={s.windKt}
            windFromDeg={s.windChartDeg}
            kmPerPx={k}
            selected={selected === s.id}
            onSelect={setSelected}
            label={s.id}
          />
        ))}
        {guess && (
          <g transform={`translate(${guess[0]},${-guess[1]})`} className="guess" data-testid="guess">
            <circle r={10 * k} />
          </g>
        )}
        {guess && deepest && (
          <g transform={`translate(${deepest.at[0]},${-deepest.at[1]})`} className="answer" data-testid="answer">
            <circle r={FIND_RADIUS_KM / 3} />
          </g>
        )}
      </g>
    );
  };

  const attribution = t('ch5.attribution');

  const stage = (
    <div className="stage">
      {status.kind === 'loading' && (
        <p className="muted" data-testid="live-loading">
          {t('ch5.loading')}
        </p>
      )}
      {status.kind === 'error' && (
        <div className="warn" data-testid="live-error">
          <p>{t('ch5.error')}</p>
          <button type="button" className="btn" onClick={() => load(true)}>
            {t('ch5.retry')}
          </button>
        </div>
      )}
      {data && (
        <>
          <div className={`live-bar${stale ? ' is-stale' : ''}`} data-testid="live-bar">
            <span>{t('ch5.dataTime', { time: data.grid.time.replace('T', ' '), age: f.num(Math.max(0, Math.round(age * 10) / 10)) })}</span>
            {stale && (
              <b className="stale" data-testid="stale">
                {t('ch5.stale', { h: 2 })}
              </b>
            )}
            {status.kind === 'ready' && status.metarError && <span className="warn-inline">{t('ch5.metarError')}</span>}
            <button type="button" className="btn btn-small" onClick={() => load(true)} data-testid="live-refresh">
              {t('ch5.refresh')}
            </button>
          </div>
          <ChartSvg
            systems={NO_SYSTEMS}
            grid={grid}
            showLabels={false}
            onHover={setHover}
            onPointerDownMap={(p) => {
              if (tab === 'play' && !guess) {
                setGuess(p);
                if (deepest) {
                  const d = Math.hypot(p[0] - deepest.at[0], p[1] - deepest.at[1]);
                  record('ch5', Math.max(0, Math.round(TODAY_MAX * (1 - d / FIND_RADIUS_KM))), TODAY_MAX);
                }
              }
            }}
            overlay={overlay}
            attribution={attribution}
            testId="chart-today"
          />
          <div className="readout">
            {readout ? (
              <>
                <span>
                  {t('map.pressure')}: <b>{f.hpa(readout.p, 1)}</b>
                </span>
                <span>
                  {t('ch5.modelWind')}: <b>{readout.kt < 1 ? t('map.calm') : `${f.speedKt(readout.kt)}, ${f.bearingText(readout.from)}`}</b>
                </span>
                <span>{f.degC(Math.round(readout.t))}</span>
              </>
            ) : (
              <span className="muted">{t('map.readoutHint')}</span>
            )}
            <label className="check">
              <input type="checkbox" checked={showModelWind} onChange={(e) => setShowModelWind(e.target.checked)} data-testid="toggle-model-wind" />
              {t('ch5.showModelWind')}
            </label>
          </div>
        </>
      )}
    </div>
  );

  const metarBox = sel && (
    <div className="metar-box" data-testid="metar-box">
      <h3>{sel.id}</h3>
      <code>{sel.raw}</code>
      <p className="muted small">
        {t('ch5.metarWind', { dir: f.bearingText(trueBearing(sel.windChartDeg, sel.at[0], sel.at[1])), v: f.speedKt(sel.windKt) })}
      </p>
    </div>
  );

  const panel =
    tab === 'learn' ? (
      <div className="learn">
        <p className="lead">{t('ch5.learn.lead')}</p>
        <ul className="facts">
          <li>{t('ch5.learn.b1')}</li>
          <li>{t('ch5.learn.b2')}</li>
          <li>{t('ch5.learn.b3')}</li>
          <li>{t('ch5.learn.b4')}</li>
        </ul>
        {metarBox}
        <p className="src">{t('common.source', { src: t('ch5.learn.src') })}</p>
        <button type="button" className="btn btn-primary" onClick={() => setTab('play')} data-testid="start-play" disabled={!data}>
          {t('common.startPlay')}
        </button>
      </div>
    ) : (
      <div className="learn">
        <p>{t('ch5.play.task')}</p>
        {!deepest && data && <p className="muted">{t('ch5.play.noLow')}</p>}
        {result && deepest && (
          <div className={`feedback grade-${result.score >= 70 ? 'good' : result.score >= 35 ? 'ok' : 'miss'}`} data-testid="today-result">
            <p className="big">{t('common.score', { score: result.score, max: TODAY_MAX })}</p>
            <p>{t('ch5.play.answer', { p: f.hpa(deepest.p), d: f.distKm(result.d) })}</p>
            <button type="button" className="btn btn-primary" onClick={() => setGuess(null)} data-testid="retry">
              {t('common.retry')}
            </button>
          </div>
        )}
        {metarBox}
        <button type="button" className="btn btn-ghost" onClick={() => setTab('learn')}>
          {t('common.toLearn')}
        </button>
      </div>
    );

  return <ChapterShell n={5} title={t('ch5.title')} tab={tab} onTab={setTab} stage={stage} panel={panel} />;
}
