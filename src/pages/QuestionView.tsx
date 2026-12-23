import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Chart, type ChartApi } from '../chart/Chart';
import type { Vec2 } from '../sim/geo';
import { chartBearing, scoreArrow, scoreBearing, scoreStroke } from '../game/questions/score';
import type { Question } from '../game/questions/types';
import { useStore } from '../game/store';
import { useT } from '../i18n';
import { useNarrow, useTheme } from '../ui/env';
import { useFormat, useText } from '../ui/format';
import { Icon } from '../ui/Icon';
import { BigPlot, Okta, Panel, usePanel } from '../ui/parts';
import { useSceneProps } from '../ui/sceneProps';

interface Answer {
  id: string;
  pick?: string;
  bearing?: number;
  tap?: Vec2;
  stroke?: Vec2[];
  points: number | null;
  /** degrees or km off, for the verdict line */
  off?: number;
}

const EMPTY_HOLES: never[] = [];

/** One question on the chart, from asking to explaining. The chart itself stays put between questions. */
export function QuestionView({ q, tag, header, onDone, nextLabel }: { q: Question; tag: ReactNode; header?: ReactNode; onDone: (points: number) => void; nextLabel?: string }) {
  const t = useT();
  const text = useText();
  const f = useFormat();
  const theme = useTheme();
  const record = useStore((s) => s.answer);
  const { ref, inset } = usePanel();
  const [state, setState] = useState<Answer>({ id: q.id, points: null });
  const a: Answer = state.id === q.id ? state : { id: q.id, points: null };
  const [tilt, setTilt] = useState(false);
  const done = a.points !== null;
  const scene = useSceneProps(q.scene);
  const hide = done ? {} : (q.hide ?? {});
  const nextBtn = useRef<HTMLButtonElement>(null);
  const narrow = useNarrow();
  // a crowd of reports needs smaller signs on a phone
  const stations = useMemo(() => (narrow && (q.stations?.length ?? 0) > 3 ? q.stations!.map((s) => ({ ...s, style: { ...s.style, scale: 0.82 } })) : q.stations), [q, narrow]);
  const frame = useMemo(() => ({ points: q.view, minKm: q.minKm, pad: 56 }), [q]);
  const frontStyle = useMemo(() => ({ blank: done ? null : q.blank, highlight: q.highlight ?? (done ? q.blank : null) }), [q, done]);

  const finish = (points: number, extra: Partial<Answer>) => {
    setState({ ...a, ...extra, points });
    record(q.skill, points);
  };
  const choose = (id: string) => {
    if (done || q.type !== 'choice') return;
    finish(id === q.answer ? 100 : 0, { pick: id });
  };
  const check = () => {
    if (done) return;
    if (q.type === 'arrow' && a.bearing !== undefined) {
      const r = scoreArrow(q, a.bearing);
      finish(r.points, { off: r.off });
    } else if (q.type === 'bearing' && a.tap) {
      const r = scoreBearing(q, a.tap);
      finish(r.points, { off: r.off });
    } else if (q.type === 'draw' && a.stroke) {
      const r = scoreStroke(q, a.stroke);
      finish(r.points, { off: r.meanKm });
    }
  };

  useEffect(() => {
    if (done) nextBtn.current?.focus({ preventScroll: true });
  }, [done]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (q.type !== 'choice' || done || e.metaKey || e.ctrlKey || e.altKey) return;
      const i = '1234'.indexOf(e.key);
      if (i >= 0 && q.options[i]) choose(q.options[i].id);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  const onTap = (p: Vec2) => {
    if (done) return;
    if (q.type === 'bearing') setState({ ...a, tap: p });
    if (q.type === 'arrow') setState({ ...a, bearing: chartBearing(q.at, p) });
  };

  const ready = q.type === 'arrow' ? a.bearing !== undefined : q.type === 'bearing' ? !!a.tap : q.type === 'draw' ? !!a.stroke : false;
  const pencilColor = q.type === 'draw' ? (q.frontId === 'cold' ? theme.blue : theme.red) : theme.ink;

  const overlay = (api: ChartApi) => (
    <>
      {q.marks?.map((m) => {
        const [x, y] = api.P(m.at);
        if (!m.label) return <Cross key={m.id} x={x} y={y} />;
        const right = done && q.type === 'choice' && q.answer === m.id;
        const mine = done && a.pick === m.id;
        return (
          <g
            key={m.id}
            className={`mark${right ? ' is-right' : ''}${mine && !right ? ' is-wrong' : ''}${done ? '' : ' is-live'}`}
            transform={`translate(${x},${y})`}
            role="button"
            tabIndex={done ? -1 : 0}
            aria-label={t('q.point', { l: m.label })}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => choose(m.id)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && choose(m.id)}
            data-testid={`mark-${m.id}`}
          >
            <circle r="24" className="mark-hit" />
            <circle r="15" className="mark-ring" />
            <text>{m.label}</text>
          </g>
        );
      })}
      {q.type === 'arrow' && <Dial api={api} at={q.at} bearing={a.bearing} onTurn={(b) => !done && setState({ ...a, bearing: b })} label={t('q.wind.dial')} arc={done ? q.arc : undefined} model={done ? q.model : undefined} />}
      {q.type === 'bearing' && a.tap && <Sight api={api} from={q.at} to={a.tap} truth={done ? q.target : undefined} />}
      {q.type === 'draw' && a.stroke && <path d={a.stroke.map((p, i) => `${i ? 'L' : 'M'}${api.P(p).join(',')}`).join('')} className={`pencil-line${done ? ' is-old' : ''}`} style={{ stroke: done ? theme.ink : pencilColor }} />}
    </>
  );

  const grade = a.points === null ? '' : a.points >= 90 ? 'full' : a.points >= 60 ? 'good' : a.points > 0 ? 'some' : 'none';

  return (
    <div className="play">
      <Chart
        {...scene}
        fronts={hide.fronts ? EMPTY_HOLES : scene.fronts}
        centres={hide.centres ? EMPTY_HOLES : scene.centres}
        isobars={!hide.isobars}
        streaks={!hide.wind}
        stations={stations}
        frontStyle={frontStyle}
        frame={frame}
        inset={inset}
        reveal={q.id}
        tilt={tilt}
        onTilt={hide.isobars ? undefined : setTilt}
        onTap={onTap}
        pencil={q.type === 'draw' && !done ? { color: pencilColor, onStroke: (stroke) => setState({ ...a, stroke }) } : null}
        testId="chart"
      >
        {overlay}
      </Chart>
      <Panel panelRef={ref} tag={tag}>
        {header}
        <h2 className="ask" data-testid="ask" data-type={q.type} data-skill={q.skill} data-answer={q.type === 'choice' ? q.answer : undefined}>
          {text(q.prompt)}
        </h2>
        {q.type === 'choice' && q.plot && <BigPlot obs={q.plot.obs} />}
        {q.type === 'choice' && (
          <div className={`choices${q.onChart ? ' is-row' : ''}`}>
            {q.options.map((o, i) => (
              <button
                key={o.id}
                type="button"
                className={`choice${done && o.id === q.answer ? ' is-right' : ''}${done && o.id === a.pick && o.id !== q.answer ? ' is-wrong' : ''}`}
                disabled={done}
                onClick={() => choose(o.id)}
                data-testid={`choice-${o.id}`}
              >
                {!q.onChart && <kbd>{i + 1}</kbd>}
                <span>{q.onChart ? o.id : text(o.label)}</span>
                {done && o.id === q.answer && <Icon name="check" />}
                {done && o.id === a.pick && o.id !== q.answer && <Icon name="cross" />}
              </button>
            ))}
          </div>
        )}
        {q.type !== 'choice' && !done && (
          <div className="row">
            <button type="button" className="btn is-main" onClick={check} disabled={!ready} data-testid="check">
              {t('common.check')}
            </button>
            {q.type === 'draw' && (
              <button type="button" className="btn is-quiet" onClick={() => finish(0, {})}>
                {t('q.draw.show')}
              </button>
            )}
          </div>
        )}
        {done && (
          <div className={`verdict is-${grade}`} data-testid="verdict" data-points={a.points} aria-live="polite">
            <p className="verdict-line">
              <Okta points={a.points!} size={34} />
              <b>{t(`verdict.${grade}`)}</b>
              <span>{t('common.points', { n: a.points! })}</span>
            </p>
            {a.off !== undefined && <p className="small">{q.type === 'draw' ? t('q.draw.off', { d: f.dist(a.off) }) : t('q.offDeg', { n: Math.round(a.off) })}</p>}
            {q.explain.map((e, i) => (
              <p key={i}>{text(e)}</p>
            ))}
            <button type="button" className="btn is-main" ref={nextBtn} onClick={() => onDone(a.points!)} data-testid="next">
              {nextLabel ?? t('common.next')}
              <Icon name="next" />
            </button>
          </div>
        )}
      </Panel>
    </div>
  );
}

export function Cross({ x, y }: { x: number; y: number }) {
  return (
    <g className="cross" transform={`translate(${x},${y})`} data-testid="cross">
      <circle r="13" />
      <path d="M-20 0h12M8 0h12M0-20v12M0 8v12" />
      <circle r="2.6" className="cross-dot" />
    </g>
  );
}

const pol = (deg: number, r: number): Vec2 => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r];

function Arrow({ deg, r, className }: { deg: number; r: number; className: string }) {
  const tip = pol(deg, r);
  const l = pol(deg - 9, r - 17);
  const rr = pol(deg + 9, r - 17);
  return (
    <g className={className}>
      <path d={`M${pol(deg, 9).join(' ')}L${pol(deg, r - 12).join(' ')}`} />
      <path d={`M${l.join(' ')}L${tip.join(' ')}L${rr.join(' ')}z`} className="arrow-head" />
    </g>
  );
}

/** The wind dial: turn the arrow round the point, by dragging, tapping or with the arrow keys. */
function Dial({ api, at, bearing, onTurn, label, arc, model }: { api: ChartApi; at: Vec2; bearing?: number; onTurn: (b: number) => void; label: string; arc?: { from: number; to: number }; model?: number }) {
  const [x, y] = api.P(at);
  const drag = useRef(false);
  const R = 74;
  const turn = (e: { clientX: number; clientY: number }) => onTurn(chartBearing(at, api.M(e.clientX, e.clientY)));
  const span = arc ? (arc.to - arc.from + 360) % 360 : 0;
  const [from, to] = arc ? (span < 2 ? [arc.from - 6, arc.to + 6] : [arc.from, arc.to]) : [0, 0];
  return (
    <g transform={`translate(${x},${y})`}>
      {arc && <path className="dial-arc" d={`M0 0L${pol(from, R).join(' ')}A${R} ${R} 0 0 1 ${pol(to, R).join(' ')}z`} />}
      <g
        className="dial"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(bearing ?? 0)}
        data-testid="dial"
        onPointerDown={(e) => {
          e.stopPropagation();
          drag.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          turn(e);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          e.stopPropagation();
          turn(e);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          drag.current = false;
        }}
        onPointerCancel={() => {
          drag.current = false;
        }}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -5 : 0;
          if (!d) return;
          e.preventDefault();
          e.stopPropagation();
          onTurn(((bearing ?? 0) + d + 360) % 360);
        }}
      >
        <circle r={R + 14} className="dial-hit" />
        <circle r={R} className="dial-ring" />
      </g>
      {model !== undefined && <Arrow deg={model} r={R} className="arrow is-model" />}
      {bearing !== undefined && <Arrow deg={bearing} r={R} className={`arrow${model !== undefined ? ' is-old' : ''}`} />}
      <circle r="6" className="dial-dot" />
    </g>
  );
}

function Sight({ api, from, to, truth }: { api: ChartApi; from: Vec2; to: Vec2; truth?: Vec2 }) {
  const a = api.P(from);
  const b = api.P(to);
  const c = truth && api.P(truth);
  return (
    <g className="sight">
      <path d={`M${a.join(' ')}L${b.join(' ')}`} />
      <Cross x={b[0]} y={b[1]} />
      {c && <path d={`M${a.join(' ')}L${c.join(' ')}`} className="is-truth" />}
    </g>
  );
}
