import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chart, type ChartApi } from '../chart/Chart';
import { gridField } from '../chart/field';
import type { Extent } from '../chart/camera';
import type { Centre } from '../chart/draw';
import { ageHours, CACHE_MINUTES, findCentres, FORECAST_HOURS, isStale, LIVE_NX, LIVE_NY, loadLive, metarPlots, plotToObs, pressureAtHour, STALE_HOURS, upsample, type LiveData } from '../data/live';
import { strokeToFront } from '../game/fronts';
import type { Front, FrontType } from '../sim/fronts';
import { MAP_H, MAP_W, type Vec2 } from '../sim/geo';
import { useStore } from '../game/store';
import { useT } from '../i18n';
import { useNarrow, useTheme } from '../ui/env';
import { useFormat } from '../ui/format';
import { Icon } from '../ui/Icon';
import { Okta, Panel, Seg, Slider, usePanel, useTicker } from '../ui/parts';
import { Cross } from './QuestionView';

const TYPES: FrontType[] = ['cold', 'warm', 'occluded'];

/** the pressure grid ends here */
const DATA: Extent = [MAP_W, MAP_H];

export default function Live() {
  const t = useT();
  const f = useFormat();
  const theme = useTheme();
  const narrow = useNarrow();
  const record = useStore((s) => s.answer);
  const { ref, inset } = usePanel();
  const [data, setData] = useState<LiveData | null>(null);
  const [state, setState] = useState<'loading' | 'error' | 'ok'>('loading');
  const [metarError, setMetarError] = useState(false);
  const [hour, setHour] = useState(0);
  const [run, setRun] = useState(false);
  const [tilt, setTilt] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [mode, setMode] = useState<'look' | 'draw' | 'hunt'>('look');
  const [type, setType] = useState<FrontType>('cold');
  const [mine, setMine] = useState<Front[]>([]);
  const [tap, setTap] = useState<Vec2 | null>(null);
  const [hunted, setHunted] = useState<{ points: number; km: number; at: Vec2 } | null>(null);

  const load = useCallback((force: boolean) => {
    setState((s) => (s === 'ok' ? s : 'loading'));
    loadLive(force)
      .then((r) => {
        setData(r.data);
        setMetarError(r.metarError);
        setState('ok');
      })
      .catch(() => setState('error'));
  }, []);
  useEffect(() => load(false), [load]);

  const step = Math.round(hour * 2) / 2;
  const values = useMemo(() => (data ? pressureAtHour(data.grid, step) : null), [data, step]);
  const field = useMemo(() => gridField(upsample(values ?? new Array(LIVE_NX * LIVE_NY).fill(1013), LIVE_NX, LIVE_NY, 6)), [values]);
  const centres: Centre[] = useMemo(() => (values ? findCentres(values, LIVE_NX, LIVE_NY).map((c, i) => ({ id: `c${i}`, kind: c.kind, at: c.at, p: c.p })) : []), [values]);
  const deepest = useMemo(() => centres.filter((c) => c.kind === 'L').sort((a, b) => a.p - b.p)[0], [centres]);
  const plots = useMemo(() => (data ? metarPlots(data.metars) : []), [data]);
  const stations = useMemo(() => {
    if (step > 0 || mode === 'hunt') return [];
    // on a phone every second report is enough
    return plots
      .filter((p, i) => !narrow || i % 2 === 0 || p.id === picked)
      .map((p) => ({ id: p.id, obs: plotToObs(p), style: { scale: 0.86, selected: p.id === picked, label: p.id === picked ? p.id : undefined } }));
  }, [plots, step, picked, narrow, mode]);
  const frame = useMemo(() => ({ points: (narrow ? [[-1300, -1700], [1500, 1700]] : [[-MAP_W / 2, -MAP_H / 2], [MAP_W / 2, MAP_H / 2]]) as Vec2[], pad: 0 }), [narrow]);
  const room = useMemo(() => (narrow ? inset : { ...inset, right: 0 }), [narrow, inset]);
  const lastHour = data?.grid.steps.at(-1)?.h ?? 0;
  useTicker(run, (dt) => {
    const n = hour + dt * 6;
    if (n >= lastHour) setRun(false);
    setHour(Math.min(lastHour, n));
  });

  const onTap = (p: Vec2) => {
    if (mode === 'hunt') {
      if (!hunted) setTap(p);
      return;
    }
    const near = plots.map((s) => ({ s, d: Math.hypot(s.at[0] - p[0], s.at[1] - p[1]) })).sort((a, b) => a.d - b.d)[0];
    setPicked(near && near.d < 190 ? near.s.id : null);
  };
  const hunt = () => {
    if (!tap || !deepest) return;
    const km = Math.hypot(tap[0] - deepest.at[0], tap[1] - deepest.at[1]);
    const points = Math.round(100 * Math.max(0, Math.min(1, (900 - km) / 700)));
    setHunted({ points, km, at: deepest.at });
    record('pressure', points);
  };
  const metar = data?.metars.find((m) => m.id === picked);
  const hiding = mode === 'hunt' && !hunted;
  const time = data && new Intl.DateTimeFormat(f.lang === 'en' ? 'en-GB' : f.lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }).format(new Date(Date.parse(`${data.grid.time.replace(/Z$/, '')}Z`) + step * 3600_000));

  const overlay = (api: ChartApi) => (
    <>
      {tap && mode === 'hunt' && <Cross x={api.P(tap)[0]} y={api.P(tap)[1]} />}
      {hunted && tap && <path className="sight-line" d={`M${api.P(tap).join(' ')}L${api.P(hunted.at).join(' ')}`} />}
    </>
  );

  return (
    <div className="play">
      <Chart
        field={field}
        isobars={state === 'ok'}
        streaks={state === 'ok'}
        centres={hiding ? [] : centres}
        fronts={mine}
        stations={stations}
        frame={frame}
        inset={room}
        extent={DATA}
        moving={run}
        tilt={tilt}
        onTilt={state === 'ok' ? setTilt : undefined}
        onTap={onTap}
        reveal={data ? data.grid.time : undefined}
        pencil={mode === 'draw' ? { color: type === 'cold' ? theme.blue : type === 'warm' ? theme.red : theme.violet, onStroke: (s) => setMine((v) => [...v, strokeToFront(s, type, `m${v.length}`)]) } : null}
        testId="chart"
      >
        {overlay}
      </Chart>
      <Panel panelRef={ref} tag={t('live.title')}>
        {state === 'loading' && <p data-testid="live-loading">{t('live.loading')}</p>}
        {state === 'error' && (
          <div data-testid="live-error">
            <p>{t('live.error')}</p>
            <button type="button" className="btn is-main" onClick={() => load(true)}>
              {t('live.retry')}
            </button>
          </div>
        )}
        {state === 'ok' && data && (
          <>
            <p className="gauge" data-testid="live-time">
              <b>{t('live.utc', { time: time! })}</b>
              <span>{step ? t('live.forecast', { h: Math.round(step) }) : t('live.analysis', { h: Math.max(0, Math.round(ageHours(data.grid.time))) })}</span>
            </p>
            {isStale(data.grid.time) && (
              <p className="warn" data-testid="stale">
                {t('live.stale', { h: STALE_HOURS })}{' '}
                <button type="button" className="link" onClick={() => load(true)} data-testid="refresh">
                  {t('live.refresh')}
                </button>
              </p>
            )}
            {lastHour > 0 && mode !== 'hunt' && (
              <div className="time-row">
                <button type="button" className="tool is-round" onClick={() => { if (hour >= lastHour) setHour(0); setRun(!run); }} aria-label={t(run ? 'common.pause' : 'common.play')} data-testid="run">
                  <Icon name={run ? 'pause' : 'play'} />
                </button>
                <Slider label={t('common.time')} value={hour} min={0} max={lastHour} step={1} onChange={(v) => { setRun(false); setHour(v); }} valueText={t('common.plusH', { h: Math.round(hour) })} testId="live-slider" />
              </div>
            )}
            <Seg label={t('live.mode')} value={mode} onChange={(m: 'look' | 'draw' | 'hunt') => { setMode(m); setTap(null); setHunted(null); if (m === 'hunt') { setRun(false); setHour(0); } }} testId="mode" options={[{ v: 'look', label: t('live.look') }, { v: 'draw', label: t('live.draw') }, { v: 'hunt', label: t('live.hunt') }]} />
            {mode === 'look' && (
              <>
                {metar ? (
                  <div className="metar" data-testid="metar">
                    <b>{metar.name}</b>
                    <code>{metar.raw}</code>
                    <span>{metar.wspd !== null && metar.wdir !== null ? `${f.from(metar.wdir)}, ${f.wind(metar.wspd)}` : ''}</span>
                  </div>
                ) : (
                  <p>{t(metarError || !data.metars.length ? 'live.metarError' : 'live.tapStation')}</p>
                )}
                <p className="small">{t('live.about', { n: CACHE_MINUTES, h: FORECAST_HOURS })}</p>
              </>
            )}
            {mode === 'draw' && (
              <>
                <p>{t('live.drawHelp')}</p>
                <Seg label={t('live.pencil')} value={type} onChange={setType} testId="pencil" options={TYPES.map((x) => ({ v: x, label: <span className={`swatch is-${x}`}>{t(`fronts.${x}.name`)}</span> }))} />
                <div className="row">
                  <button type="button" className="btn" disabled={!mine.length} onClick={() => setMine((v) => v.map((q, i) => (i === v.length - 1 ? { ...q, side: q.side === 1 ? -1 : 1 } : q)))} data-testid="flip">
                    {t('live.flip')}
                  </button>
                  <button type="button" className="btn is-quiet" disabled={!mine.length} onClick={() => setMine((v) => v.slice(0, -1))}>
                    <Icon name="undo" />
                    {t('live.undo')}
                  </button>
                </div>
              </>
            )}
            {mode === 'hunt' &&
              (deepest ? (
                <>
                  <p>{t('live.huntAsk')}</p>
                  {hunted ? (
                    <div className="verdict" data-testid="verdict" data-points={hunted.points}>
                      <p className="verdict-line">
                        <Okta points={hunted.points} size={34} />
                        <span>{t('live.huntDone', { p: f.hpa(deepest.p), d: f.dist(hunted.km) })}</span>
                      </p>
                    </div>
                  ) : (
                    <button type="button" className="btn is-main" disabled={!tap} onClick={hunt} data-testid="check">
                      {t('common.check')}
                    </button>
                  )}
                </>
              ) : (
                <p>{t('live.noLow')}</p>
              ))}
          </>
        )}
        <p className="small">{t('live.credit')}</p>
      </Panel>
    </div>
  );
}

