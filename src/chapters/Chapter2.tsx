import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChapterShell, type Tab } from '../ui/ChapterShell';
import { ChartStage, ViewToggle, useViewMode } from '../ui/ChartStage';
import { ChartSvg, fitView, type View } from '../map2d/ChartSvg';
import { StationPlot } from '../map2d/StationPlot';
import { useFormat } from '../ui/format';
import { buildScenario, REF_FRONTS, REF_SPECS, type Scenario } from '../game/scenarios';
import { useCloudBaseMethod, useStore } from '../game/store';
import { FRONT_COLORS, FRONT_SPEED_MPH, motionDirection, type FrontType } from '../sim/fronts';
import { pressureAt } from '../sim/pressureField';
import { directionFromDeg, speed, windAt } from '../sim/wind';
import { isLandAt } from '../sim/land';
import { cloudBase } from '../sim/cloudBase';
import { msToKt } from '../sim/units';
import { trueBearing, type Vec2 } from '../sim/geo';

type StationId = 'S1' | 'S2' | 'S3';

interface StationDef {
  id: StationId;
  offset: Vec2;
  tempC: number;
  dewC: number;
}

/** Synthetic reports: S1 warm sector, S2 cold air ahead of the warm front, S3 cold air behind the cold front. */
const STATIONS: StationDef[] = [
  { id: 'S1', offset: [760, -520], tempC: 13, dewC: 11 },
  { id: 'S2', offset: [1250, -150], tempC: 7, dewC: 6 },
  { id: 'S3', offset: [100, -520], tempC: 6, dewC: -1 },
];

interface StationState extends StationDef {
  at: Vec2;
  pressure: number;
  windKt: number;
  /** chart direction, for drawing the barb */
  windFrom: number;
  /** true direction, for the text */
  windFromTrue: number;
}

function useReference(): { sc: Scenario; stations: StationState[]; view: View } {
  return useMemo(() => {
    const sc = buildScenario(REF_SPECS, REF_FRONTS);
    const low = sc.systems.find((s) => s.id === 'L1')!;
    const stations = STATIONS.map((s) => {
      const at: Vec2 = [low.x + s.offset[0], low.y + s.offset[1]];
      const w = windAt(at[0], at[1], sc.systems, sc.troughs, isLandAt(at[0], at[1]));
      return { ...s, at, pressure: pressureAt(at[0], at[1], sc.systems, sc.troughs), windKt: msToKt(speed(w)), windFrom: directionFromDeg(w), windFromTrue: trueBearing(directionFromDeg(w), at[0], at[1]) };
    });
    const focus: Vec2[] = [...sc.systems.map((s) => [s.x, s.y] as Vec2), ...sc.fronts.flatMap((f) => f.points), ...stations.map((s) => s.at)];
    return { sc, stations, view: fitView(focus, 450) };
  }, []);
}

export default function Chapter2() {
  const [tab, setTab] = useState<Tab>('learn');
  const [mode, setMode] = useViewMode();
  const ref = useReference();
  return tab === 'learn' ? <Learn ref_={ref} mode={mode} setMode={setMode} onTab={setTab} /> : <Quiz ref_={ref} onLearn={() => setTab('learn')} />;
}

function FrontCard({ type }: { type: FrontType }) {
  const { t } = useTranslation();
  const f = useFormat();
  const mph = FRONT_SPEED_MPH[type];
  const vars = mph ? { a: f.mphText(mph[0]), b: f.mphText(mph[1]), c: f.mphText(60) } : {};
  return (
    <div className={`front-card front-card-${type}`} data-testid={`front-card-${type}`}>
      <h3>
        <FrontIcon type={type} /> {t(`fronts.${type}.name`)}
      </h3>
      <p className="muted small">{t(`fronts.${type}.symbol`)}</p>
      <p>{t(`fronts.${type}.body`, vars)}</p>
    </div>
  );
}

export function FrontIcon({ type }: { type: FrontType }) {
  const c = type === 'stationary' ? FRONT_COLORS.cold : FRONT_COLORS[type];
  const tri = (x: number, color: string, up = true) => <path d={up ? `M${x - 5},12L${x},4L${x + 5},12Z` : `M${x - 5},12L${x},20L${x + 5},12Z`} fill={color} />;
  const semi = (x: number, color: string, up = true) => <path d={up ? `M${x - 5},12A5,5 0 0 1 ${x + 5},12Z` : `M${x - 5},12A5,5 0 0 0 ${x + 5},12Z`} fill={color} />;
  return (
    <svg className="front-icon" viewBox="0 0 48 24" width="48" height="24" aria-hidden="true">
      {type === 'stationary' ? (
        <>
          <path d="M2,12H24" stroke={FRONT_COLORS.cold} strokeWidth="2.5" />
          <path d="M24,12H46" stroke={FRONT_COLORS.warm} strokeWidth="2.5" />
          {tri(13, FRONT_COLORS.cold)}
          {semi(35, FRONT_COLORS.warm, false)}
        </>
      ) : (
        <>
          <path d="M2,12H46" stroke={c} strokeWidth="2.5" />
          {type === 'cold' && (
            <>
              {tri(13, c)}
              {tri(35, c)}
            </>
          )}
          {type === 'warm' && (
            <>
              {semi(13, c)}
              {semi(35, c)}
            </>
          )}
          {type === 'occluded' && (
            <>
              {tri(13, c)}
              {semi(35, c)}
            </>
          )}
        </>
      )}
    </svg>
  );
}

function StationCard({ s }: { s: StationState }) {
  const { t } = useTranslation();
  const f = useFormat();
  const method = useCloudBaseMethod();
  const cb = cloudBase(s.tempC, s.dewC, method);
  return (
    <div className="station-card" data-testid={`station-card-${s.id}`}>
      <h3>{t('ch2.learn.stationName', { id: s.id })}</h3>
      <dl className="kv">
        <dt>{t('ch2.learn.temp')}</dt>
        <dd>{f.degC(s.tempC)}</dd>
        <dt>{t('ch2.learn.dew')}</dt>
        <dd>{f.degC(s.dewC)}</dd>
        <dt>{t('ch2.learn.spread')}</dt>
        <dd>{f.degC(s.tempC - s.dewC)}</dd>
        <dt>{t('map.pressure')}</dt>
        <dd>{f.hpa(s.pressure, 1)}</dd>
        <dt>{t('map.wind')}</dt>
        <dd>{`${f.speedKt(s.windKt)}, ${f.bearingText(s.windFromTrue)}`}</dd>
      </dl>
      <h4>{t('ch2.learn.cloudBase')}</h4>
      <dl className="kv">
        {cb.phakFt !== undefined && (
          <>
            <dt>{t('ch2.learn.phak')}</dt>
            <dd data-testid="cb-phak">{f.heightFt(cb.phakFt)}</dd>
          </>
        )}
        {cb.mgmFt !== undefined && (
          <>
            <dt>{t('ch2.learn.mgm')}</dt>
            <dd data-testid="cb-mgm">{f.heightFt(cb.mgmFt)}</dd>
          </>
        )}
      </dl>
      {cb.phakFt !== undefined && cb.mgmFt !== undefined && <p className="muted small">{t('ch2.learn.cloudBaseDiff', { v: f.heightFt(cb.phakFt - cb.mgmFt) })}</p>}
      <p className="src">
        {t('common.source', { src: t('settings.cbSrcPhak') })} · {t('common.source', { src: t('settings.cbSrcMgm') })}
      </p>
    </div>
  );
}

function Learn({ ref_, mode, setMode, onTab }: { ref_: ReturnType<typeof useReference>; mode: '2d' | '3d'; setMode: (m: '2d' | '3d') => void; onTab: (t: Tab) => void }) {
  const { t } = useTranslation();
  const { sc, stations } = ref_;
  const [sel, setSel] = useState<{ kind: 'front'; id: string } | { kind: 'station'; id: StationId } | null>(null);
  const selFront = sel?.kind === 'front' ? sc.fronts.find((f) => f.id === sel.id) : undefined;
  const selStation = sel?.kind === 'station' ? stations.find((s) => s.id === sel.id) : undefined;
  const stage = (
    <ChartStage mode={mode} systems={sc.systems} troughs={sc.troughs} fronts={sc.fronts}>
      <ChartSvg
        systems={sc.systems}
        troughs={sc.troughs}
        fronts={sc.fronts}
        highlightFront={selFront?.id ?? null}
        onFront={(id) => setSel({ kind: 'front', id })}
        overlay={(k) => (
          <g>
            {stations.map((s) => (
              <StationPlot
                key={s.id}
                id={s.id}
                label={s.id}
                at={s.at}
                tempC={s.tempC}
                dewC={s.dewC}
                pressure={s.pressure}
                windKt={s.windKt}
                windFromDeg={s.windFrom}
                kmPerPx={k}
                selected={selStation?.id === s.id}
                onSelect={(id) => setSel({ kind: 'station', id: id as StationId })}
              />
            ))}
          </g>
        )}
        testId="chart-ref"
        view={ref_.view}
      />
    </ChartStage>
  );
  const panel = (
    <div className="learn">
      <p className="lead">{t('ch2.learn.lead')}</p>
      <p>{t('fronts.general')}</p>
      {selFront && <FrontCard type={selFront.type} />}
      {selStation && <StationCard s={selStation} />}
      {!sel && <p className="tag">{t('ch2.learn.tapHint')}</p>}
      <h3>{t('ch2.learn.legend')}</h3>
      <ul className="legend">
        {(['cold', 'warm', 'stationary', 'occluded'] as FrontType[]).map((ty) => (
          <li key={ty}>
            <FrontIcon type={ty} /> {t(`fronts.${ty}.name`)}
          </li>
        ))}
      </ul>
      <p className="src">{t('common.source', { src: t('fronts.src') })}</p>
      <h3>{t('ch2.learn.stations')}</h3>
      <p className="small">{t('ch2.learn.stationHelp')}</p>
      <p className="src">{t('common.source', { src: t('ch2.learn.stationSrc') })}</p>
      <p className="muted small">{t('ch2.learn.simplified')}</p>
      <button type="button" className="btn btn-primary" onClick={() => onTab('play')} data-testid="start-play">
        {t('common.startPlay')}
      </button>
    </div>
  );
  return <ChapterShell n={2} title={t('ch2.title')} tab="learn" onTab={onTab} tools={<ViewToggle mode={mode} onChange={setMode} />} stage={stage} panel={panel} />;
}

interface Question {
  key: string;
  highlight?: string;
  stationsHighlight?: StationId[];
  prompt: string;
  choices: { id: string; label: string; icon?: FrontType }[];
  correct: string;
  /** partial credit for answers next to the correct one (compass) */
  near?: string[];
  explain: string;
  compass?: boolean;
}

const COMPASS8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function compass8(deg: number): string {
  return COMPASS8[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function Quiz({ ref_, onLearn }: { ref_: ReturnType<typeof useReference>; onLearn: () => void }) {
  const { t } = useTranslation();
  const { sc, stations } = ref_;
  const record = useStore((s) => s.recordScore);
  const questions = useMemo<Question[]>(() => {
    const typeChoices = (['warm', 'cold', 'stationary', 'occluded'] as FrontType[]).map((ty) => ({ id: ty, label: t(`fronts.${ty}.name`), icon: ty }));
    const cold = sc.fronts.find((f) => f.type === 'cold')!;
    const [mx, my] = motionDirection(cold);
    const moveDeg = ((Math.atan2(mx, my) * 180) / Math.PI + 360) % 360;
    const right = compass8(moveDeg);
    const ri = COMPASS8.indexOf(right);
    return [
      { key: 'q1', highlight: 'cold', prompt: t('ch2.play.qType'), choices: typeChoices, correct: 'cold', explain: t('fronts.cold.symbol') },
      { key: 'q2', highlight: 'warm', prompt: t('ch2.play.qType'), choices: typeChoices, correct: 'warm', explain: t('fronts.warm.symbol') },
      { key: 'q3', highlight: 'occ', prompt: t('ch2.play.qType'), choices: typeChoices, correct: 'occluded', explain: t('fronts.occluded.symbol') },
      {
        key: 'q4',
        highlight: 'cold',
        prompt: t('ch2.play.qMove'),
        choices: COMPASS8.map((c) => ({ id: c, label: t(`compass.${c}`) })),
        correct: right,
        near: [COMPASS8[(ri + 1) % 8], COMPASS8[(ri + 7) % 8]],
        explain: t('ch2.play.explainMove'),
        compass: true,
      },
      {
        key: 'q5',
        highlight: 'cold',
        stationsHighlight: ['S1'],
        prompt: t('ch2.play.qPressure', { id: 'S1' }),
        choices: [
          { id: 'falls', label: t('ch2.play.pFalls') },
          { id: 'rises', label: t('ch2.play.pRises') },
          { id: 'steady', label: t('ch2.play.pSteady') },
        ],
        correct: 'falls',
        explain: t('ch2.play.explainPressure'),
      },
      {
        key: 'q6',
        highlight: 'warm',
        stationsHighlight: ['S2'],
        prompt: t('ch2.play.qWeather', { id: 'S2' }),
        choices: [
          { id: 'showers', label: t('ch2.play.wShowers') },
          { id: 'stratus', label: t('ch2.play.wStratus') },
          { id: 'clear', label: t('ch2.play.wClear') },
        ],
        correct: 'stratus',
        explain: t('ch2.play.explainWeather'),
      },
      {
        key: 'q7',
        stationsHighlight: ['S1', 'S2', 'S3'],
        prompt: t('ch2.play.qSector'),
        choices: stations.map((s) => ({ id: s.id, label: t('ch2.learn.stationName', { id: s.id }) })),
        correct: 'S1',
        explain: t('ch2.play.explainSector'),
      },
    ];
  }, [sc, stations, t]);

  const [qi, setQi] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const q = questions[qi];
  const max = questions.length * 100;

  const answer = (id: string) => {
    if (picked) return;
    setPicked(id);
    const pts = id === q.correct ? 100 : q.near?.includes(id) ? 50 : 0;
    setScore((s) => s + pts);
  };
  const next = () => {
    if (qi + 1 >= questions.length) {
      record('ch2', score, max);
      setDone(true);
      return;
    }
    setQi(qi + 1);
    setPicked(null);
  };
  const restart = () => {
    setQi(0);
    setPicked(null);
    setScore(0);
    setDone(false);
  };

  const stage = (
    <div className="stage">
      <ChartSvg
        systems={sc.systems}
        troughs={sc.troughs}
        fronts={sc.fronts}
        highlightFront={done ? null : q.highlight ?? null}
        overlay={(k) => (
          <g>
            {stations.map((s) => (
              <StationPlot
                key={s.id}
                id={s.id}
                label={s.id}
                at={s.at}
                tempC={s.tempC}
                dewC={s.dewC}
                pressure={s.pressure}
                windKt={s.windKt}
                windFromDeg={s.windFrom}
                kmPerPx={k}
                selected={!done && !!q.stationsHighlight?.includes(s.id)}
              />
            ))}
          </g>
        )}
        testId="chart-ch2-quiz"
        view={ref_.view}
      />
    </div>
  );

  const panel = done ? (
    <div className="result" data-testid="ch2-done">
      <h2>{t('ch1.play.done')}</h2>
      <p className="big">{t('common.score', { score, max })}</p>
      <button type="button" className="btn btn-primary" onClick={restart}>
        {t('common.retry')}
      </button>
      <button type="button" className="btn" onClick={onLearn}>
        {t('common.toLearn')}
      </button>
    </div>
  ) : (
    <div className="quiz">
      <p className="eyebrow">{t('common.round', { n: qi + 1, total: questions.length })}</p>
      {qi === 0 && !picked && <p className="muted">{t('ch2.play.intro')}</p>}
      <p className="lead">{q.prompt}</p>
      <div className={q.compass ? 'choices choices-compass' : 'choices'}>
        {q.choices.map((c) => {
          const state = picked ? (c.id === q.correct ? 'is-correct' : c.id === picked ? 'is-wrong' : '') : '';
          return (
            <button key={c.id} type="button" className={`choice ${state}`} disabled={!!picked} onClick={() => answer(c.id)} data-testid={`choice-${c.id}`}>
              {c.icon && <FrontIcon type={c.icon} />} {c.label}
            </button>
          );
        })}
      </div>
      {picked && (
        <div className={`feedback ${picked === q.correct ? 'grade-perfect' : q.near?.includes(picked) ? 'grade-good' : 'grade-miss'}`} data-testid="ch2-feedback">
          <p className="big">{picked === q.correct ? t('common.correct') : t('common.wrong')}</p>
          <p>{q.explain}</p>
          <p className="src">{t('common.source', { src: t('fronts.src') })}</p>
          <button type="button" className="btn btn-primary" onClick={next} data-testid="next">
            {t('common.next')}
          </button>
        </div>
      )}
      <p className="score-line">{t('common.score', { score, max })}</p>
    </div>
  );

  return <ChapterShell n={2} title={t('ch2.title')} tab="play" onTab={(x) => x === 'learn' && onLearn()} stage={stage} panel={panel} />;
}
