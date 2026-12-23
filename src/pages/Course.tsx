import { useEffect, useMemo, useState } from 'react';
import { Chart, Handle, type ChartApi } from '../chart/Chart';
import { COURSE, windAtPoint, type Lesson, type TaskStep } from '../game/course';
import { makeQuestion } from '../game/questions/make';
import { pressureAt } from '../sim/pressureField';
import { tuneDepths } from '../sim/cyclone';
import { stageOf } from '../sim/cyclone';
import { clampToMap, type Vec2 } from '../sim/geo';
import { observe, type Observation, type Scene } from '../sim/observe';
import { useStore } from '../game/store';
import { useT } from '../i18n';
import { useFormat } from '../ui/format';
import { Icon } from '../ui/Icon';
import { Barb, BigPlot, Okta, Panel, Slider, Trace, usePanel, useTicker } from '../ui/parts';
import { useSceneProps } from '../ui/sceneProps';
import { go, href } from '../ui/router';
import { Backdrop } from './Backdrop';
import { Cross, QuestionView } from './QuestionView';

export default function Course({ lessonId }: { lessonId?: string }) {
  const t = useT();
  const best = useStore((s) => s.lessons);
  const lesson = COURSE.find((l) => l.id === lessonId);
  if (lesson) return <LessonView key={lesson.id} lesson={lesson} />;
  return (
    <Backdrop seed={11} tag={t('course.title')}>
      <p>{t('course.lead')}</p>
      <ol className="lessons">
        {COURSE.map((l) => (
          <li key={l.id}>
            <a href={href('course', l.id)} data-testid={`lesson-${l.id}`}>
              <Okta points={best[l.id] ?? 0} size={30} />
              <span>
                <b>{t(`course.${l.id}.title`)}</b>
                <small>{t(`course.${l.id}.short`)}</small>
              </span>
              <Icon name="next" />
            </a>
          </li>
        ))}
      </ol>
    </Backdrop>
  );
}

function LessonView({ lesson }: { lesson: Lesson }) {
  const t = useT();
  const finish = useStore((s) => s.finishLesson);
  const [i, setI] = useState(-1);
  const [marks, setMarks] = useState<number[]>([]);
  const step = lesson.steps[i];
  const q = useMemo(() => (step?.kind === 'ask' ? makeQuestion(step.skill, step.seed) : null), [step]);
  const tag = t(`course.${lesson.id}.title`);
  const next = (points?: number) => {
    const m = points === undefined ? marks : [...marks, points];
    setMarks(m);
    if (i + 1 >= lesson.steps.length) finish(lesson.id, Math.round(m.reduce((a, b) => a + b, 0) / Math.max(1, m.length)));
    setI(i + 1);
  };

  if (i < 0) {
    const facts = [1, 2, 3].map((n) => t(`course.${lesson.id}.f${n}`));
    return (
      <Backdrop seed={11} tag={tag}>
        <ul className="facts">
          {facts.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        {lesson.id === 'stations' && <StationSample />}
        <p className="small">{t('common.source', { src: t(`course.${lesson.id}.src`) })}</p>
        <button type="button" className="btn is-main is-wide" onClick={() => setI(0)} data-testid="start-lesson">
          {t('course.start')}
          <Icon name="next" />
        </button>
      </Backdrop>
    );
  }

  if (!step) {
    const avg = Math.round(marks.reduce((a, b) => a + b, 0) / Math.max(1, marks.length));
    const at = COURSE.indexOf(lesson);
    const after = COURSE[at + 1];
    return (
      <Backdrop seed={11} tag={tag}>
        <p className="big-score" data-testid="lesson-score">
          <Okta points={avg} size={52} />
          {t('common.outOf', { n: avg, max: 100 })}
        </p>
        <p>{t(avg >= 80 ? 'course.good' : 'course.again')}</p>
        <div className="row">
          {after && (
            <button type="button" className="btn is-main" onClick={() => go('course', after.id)} data-testid="next-lesson">
              {t(`course.${after.id}.title`)}
              <Icon name="next" />
            </button>
          )}
          <button type="button" className="btn" onClick={() => { setMarks([]); setI(0); }}>
            {t('course.repeat')}
          </button>
          <a className="btn is-quiet" href={href('course')}>
            {t('course.all')}
          </a>
        </div>
      </Backdrop>
    );
  }

  const label = t('common.step', { n: i + 1, total: lesson.steps.length });
  const header = (
    <div className="progress" data-testid="progress">
      <Barb total={lesson.steps.length} done={i} label={label} />
      <span>{label}</span>
    </div>
  );
  if (step.kind === 'ask') return <QuestionView q={q!} tag={tag} header={header} onDone={next} />;
  return <TaskView key={step.id} step={step} lesson={lesson.id} tag={tag} header={header} onDone={() => next()} />;
}

/** A made-up report whose parts do not overlap: 14 °C, dew point 11 °C, 1004.2 hPa, rain, south-east 25 kt. */
const SAMPLE: Observation = {
  at: [0, 0], land: true, tempC: 14, dewC: 11, pressure: 1004.2, windKt: 25, fromChart: 142, fromTrue: 142, okta: 6, mark: 'rain',
  wx: { zone: 'fair', tempC: 14, dewC: 11, clouds: [], precip: 'rain', sky: 'overcast', visKm: 5, cb: false, seaFog: false },
};

function StationSample() {
  const t = useT();
  return (
    <figure className="sample">
      <BigPlot obs={SAMPLE} />
      <figcaption>
        <span>{t('station.t')}</span>
        <span>{t('station.p')}</span>
        <span>{t('station.td')}</span>
        <span>{t('station.barb')}</span>
      </figcaption>
    </figure>
  );
}

/** A task done with the hands: the chart reacts at once, and the step ends when the goal is met. */
function TaskView({ step, lesson, tag, header, onDone }: { step: TaskStep; lesson: string; tag: string; header: React.ReactNode; onDone: () => void }) {
  const t = useT();
  const f = useFormat();
  const { ref, inset } = usePanel();
  const [slider, setSlider] = useState(step.slider?.start ?? 0);
  const base = useMemo(() => step.scene(slider), [step, slider]);
  const [moved, setMoved] = useState<Record<string, Vec2>>({});
  const [tilt, setTilt] = useState(false);
  const [tap, setTap] = useState<Vec2 | null>(null);
  const [won, setWon] = useState(false);
  const [run, setRun] = useState(false);

  const scene: Scene = useMemo(() => {
    if (!Object.keys(moved).length) return base;
    const targets = base.systems.map((s) => pressureAt(s.x, s.y, base.systems, base.troughs));
    const systems = base.systems.map((s) => (moved[s.id] ? { ...s, x: moved[s.id][0], y: moved[s.id][1] } : s));
    return { ...base, systems: tuneDepths(systems, targets, base.troughs, pressureAt) };
  }, [base, moved]);
  const props = useSceneProps(scene);
  const frame = useMemo(() => ({ points: step.view, minKm: step.minKm, pad: 60 }), [step]);

  useEffect(() => {
    if (!won && step.goal({ scene, tilt, slider, tap })) {
      setWon(true);
      setRun(false);
    }
  }, [scene, tilt, slider, tap, won, step]);

  useTicker(run, (dt) => {
    const s = step.slider!;
    setSlider((v) => {
      const n = v + ((s.max - s.min) / 9) * dt;
      if (n >= s.max) {
        setRun(false);
        return s.max;
      }
      return n;
    });
  });

  const trace = useMemo(() => {
    if (step.gauge !== 'barograph') return [];
    const s = step.slider!;
    return Array.from({ length: s.max + 1 }, (_, h) => {
      const sc = step.scene(h);
      return { x: h, y: pressureAt(step.ship![0], step.ship![1], sc.systems, sc.troughs) };
    });
  }, [step]);

  const wind = step.ship ? windAtPoint(step.ship, scene) : null;
  const stations = useMemo(() => (step.ship ? [{ id: 'ship', obs: observe(step.ship, scene), style: { selected: true, scale: 1.15 } }] : undefined), [step, scene]);
  const low = scene.systems[0];

  const overlay = (api: ChartApi) => {
    const ring = step.ring;
    return (
      <>
        {ring && (
          <g transform={`translate(${api.P(ring.at).join(',')})`} className={`goal-ring${won ? ' is-won' : ''}`}>
            <circle r={ring.km / api.cam.k} />
          </g>
        )}
        {step.drag?.map((id) => {
          const s = scene.systems.find((x) => x.id === id)!;
          return (
            <Handle key={id} api={api} at={[s.x, s.y]} label={t(s.kind === 'L' ? 'map.dragLow' : 'map.dragHigh')} onMove={(p) => setMoved((m) => ({ ...m, [id]: clampToMap(p[0], p[1], 150) }))} testId={`drag-${id}`} r={34}>
              <circle r="34" className="handle-ring" />
            </Handle>
          );
        })}
        {tap && <Cross x={api.P(tap)[0]} y={api.P(tap)[1]} />}
      </>
    );
  };

  const s = step.slider;
  return (
    <div className="play">
      <Chart
        {...props}
        stations={stations}
        frame={frame}
        inset={inset}
        moving={run}
        tilt={tilt}
        onTilt={step.tilt || won ? setTilt : undefined}
        onTap={step.tap ? setTap : undefined}
        reveal={step.id}
        testId="chart"
      >
        {overlay}
      </Chart>
      <Panel panelRef={ref} tag={tag}>
        {header}
        <h2 className="ask" data-testid="task">
          {t(`course.${lesson}.${step.id}.do`)}
        </h2>
        {step.tilt && !tilt && (
          <button type="button" className="btn" onClick={() => setTilt(true)} data-testid="task-tilt">
            <Icon name="tilt" />
            {t('view.tilt')}
          </button>
        )}
        {step.gauge === 'force' && wind && (
          <p className="gauge" data-testid="gauge">
            <b>{f.force(wind.kt)}</b>
            <span>{f.speed(wind.kt)}</span>
          </p>
        )}
        {step.gauge === 'from' && wind && (
          <p className="gauge" data-testid="gauge">
            <b>{f.from(wind.from)}</b>
            <span>{f.speed(wind.kt)}</span>
          </p>
        )}
        {step.gauge === 'depth' && (
          <p className="gauge" data-testid="gauge">
            <b>{f.hpa(pressureAt(low.x, low.y, scene.systems, scene.troughs))}</b>
            <span>{t(`stages.${stageOf(slider)}.name`)}</span>
          </p>
        )}
        {step.gauge === 'barograph' && <Trace points={trace} at={slider} unit={(y) => String(Math.round(y))} label={t('course.barograph')} />}
        {s && (
          <div className="time-row">
            <button type="button" className="tool is-round" onClick={() => { if (slider >= s.max) setSlider(s.min); setRun(!run); }} aria-label={t(run ? 'common.pause' : 'common.play')} data-testid="run">
              <Icon name={run ? 'pause' : 'play'} />
            </button>
            <Slider
              label={t(s.unit === 'hours' ? 'common.time' : 'course.age')}
              value={slider}
              min={s.min}
              max={s.max}
              step={s.step}
              onChange={(v) => { setRun(false); setSlider(v); }}
              testId="task-slider"
              valueText={s.unit === 'hours' ? t('common.plusH', { h: Math.round(slider) }) : t(`stages.${stageOf(slider)}.name`)}
            />
          </div>
        )}
        {won && (
          <div className="verdict is-full" data-testid="task-done" aria-live="polite">
            <p className="verdict-line">
              <Okta points={100} size={34} />
              <b>{t('course.done')}</b>
            </p>
            <p>{t(`course.${lesson}.${step.id}.done`)}</p>
            <button type="button" className="btn is-main" onClick={onDone} data-testid="next">
              {t('common.next')}
              <Icon name="next" />
            </button>
          </div>
        )}
      </Panel>
    </div>
  );
}
