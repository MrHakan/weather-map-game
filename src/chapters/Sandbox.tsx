import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChartStage, ViewToggle, useViewMode } from '../ui/ChartStage';
import { ChartSvg } from '../map2d/ChartSvg';
import { useFormat } from '../ui/format';
import { WeatherReadout } from '../ui/WeatherReadout';
import { href } from '../ui/router';
import { buildScenario, LAB_SPECS, troughsFor } from '../game/scenarios';
import { useCloudBaseMethod } from '../game/store';
import { clampToMap, vectorForBearing, type Vec2 } from '../sim/geo';
import { pressureAt, type PressureSystem } from '../sim/pressureField';
import { windAt } from '../sim/wind';
import { isLandAt } from '../sim/land';
import type { Front } from '../sim/fronts';
import { weatherAt, type WeatherSetup } from '../sim/weather';

/** Fronts of an open wave, km from the low's centre; the warm front east, the cold front south-west. */
const WARM_OFFSETS: Vec2[] = [[0, 0], [300, -90], [600, -280], [820, -540]];
const COLD_OFFSETS: Vec2[] = [[0, 0], [-40, -330], [-170, -660], [-380, -960], [-640, -1220]];
const SANDBOX_SETUP: WeatherSetup = { cold: { t: 8, td: 2 }, warm: { t: 14, td: 12 }, refLat: 50 };
/** Lows drift east-north-east with the westerlies. */
export const DRIFT_BEARING = 70;
export const DRIFT_KMH = 35;
export const DEPTH_RANGE: [number, number] = [4, 45];
export const SIGMA_RANGE: [number, number] = [300, 1500];
const STEP_H = 3;
const MAX_SYSTEMS = 8;

export function frontsForLow(low: PressureSystem): Front[] {
  const at = (o: Vec2[]): Vec2[] => o.map(([dx, dy]) => [low.x + dx, low.y + dy]);
  return [
    { id: `${low.id}-warm`, type: 'warm', side: 1, points: at(WARM_OFFSETS) },
    { id: `${low.id}-cold`, type: 'cold', side: 1, points: at(COLD_OFFSETS) },
  ];
}

export function nextId(systems: PressureSystem[], kind: 'L' | 'H'): string {
  let n = 1;
  while (systems.some((s) => s.id === `${kind}${n}`)) n++;
  return `${kind}${n}`;
}

/** Move every low `hours` along the drift; highs stay. Lows that reach the edge stop there. */
export function drift(systems: PressureSystem[], hours: number): PressureSystem[] {
  return systems.map((s) => {
    if (s.kind !== 'L') return s;
    const [dx, dy] = vectorForBearing(s.x, s.y, DRIFT_BEARING, DRIFT_KMH * hours);
    const [x, y] = clampToMap(s.x + dx, s.y + dy, 250);
    return { ...s, x, y };
  });
}

function initial(): { systems: PressureSystem[]; withFronts: string[] } {
  const sc = buildScenario(LAB_SPECS);
  return { systems: sc.systems, withFronts: sc.systems.filter((s) => s.kind === 'L').map((s) => s.id) };
}

export default function Sandbox() {
  const { t } = useTranslation();
  const f = useFormat();
  const method = useCloudBaseMethod();
  const [mode, setMode] = useViewMode();
  const [systems, setSystems] = useState<PressureSystem[]>(() => initial().systems);
  const [withFronts, setWithFronts] = useState<string[]>(() => initial().withFronts);
  const [selected, setSelected] = useState<string | null>(() => initial().systems[0]?.id ?? null);
  const [hover, setHover] = useState<Vec2 | null>(null);
  const [showWind, setShowWind] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [hours, setHours] = useState(0);

  const fronts = useMemo(() => systems.filter((s) => s.kind === 'L' && withFronts.includes(s.id)).flatMap(frontsForLow), [systems, withFronts]);
  const troughs = useMemo(() => troughsFor(fronts), [fronts]);
  const sel = systems.find((s) => s.id === selected) ?? null;

  const step = (h: number) => {
    setSystems((s) => drift(s, h));
    setHours((v) => v + h);
  };
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => step(STEP_H), 400);
    return () => window.clearInterval(id);
  }, [playing]);

  const add = (kind: 'L' | 'H') => {
    if (systems.length >= MAX_SYSTEMS) return;
    const id = nextId(systems, kind);
    const n = systems.length;
    const s: PressureSystem = { id, kind, x: ((n % 3) - 1) * 900, y: (Math.floor(n / 3) % 2 ? -1 : 1) * 500, depth: kind === 'L' ? 20 : 15, sigma: 800 };
    setSystems([...systems, s]);
    setSelected(id);
  };
  const remove = () => {
    if (!sel) return;
    setSystems(systems.filter((s) => s.id !== sel.id));
    setWithFronts(withFronts.filter((id) => id !== sel.id));
    setSelected(null);
  };
  const reset = () => {
    const i = initial();
    setSystems(i.systems);
    setWithFronts(i.withFronts);
    setSelected(i.systems[0]?.id ?? null);
    setHours(0);
    setPlaying(false);
  };
  const update = (patch: Partial<PressureSystem>) => sel && setSystems(systems.map((s) => (s.id === sel.id ? { ...s, ...patch } : s)));

  const readout = useMemo(() => {
    if (!hover) return null;
    const land = isLandAt(hover[0], hover[1]);
    return {
      p: pressureAt(hover[0], hover[1], systems, troughs),
      w: windAt(hover[0], hover[1], systems, troughs, land),
      wx: fronts.length ? weatherAt(hover, fronts, SANDBOX_SETUP, method, !land) : null,
    };
  }, [hover, systems, troughs, fronts, method]);

  const centreP = (s: PressureSystem) => pressureAt(s.x, s.y, systems, troughs);

  return (
    <div className="chapter">
      <div className="chapter-bar">
        <a className="btn btn-ghost" href={href('home')}>
          {t('common.back')}
        </a>
        <div className="chapter-title">
          <span className="eyebrow">{t('sandbox.eyebrow')}</span>
          <h1>{t('sandbox.title')}</h1>
        </div>
        <ViewToggle mode={mode} onChange={setMode} />
      </div>
      <div className="chapter-body">
        <div className="chapter-stage">
          <ChartStage mode={mode} systems={systems} troughs={troughs} fronts={fronts}>
            <ChartSvg
              systems={systems}
              troughs={troughs}
              fronts={fronts}
              showWind={showWind}
              draggable
              onMoveSystem={(id, x, y) => {
                setSelected(id);
                setSystems(systems.map((s) => (s.id === id ? { ...s, x, y } : s)));
              }}
              onHover={setHover}
              testId="chart-sandbox"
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
                  {readout.wx && <WeatherReadout w={readout.wx} method={method} />}
                </>
              ) : (
                <span className="muted">{t('sandbox.hint')}</span>
              )}
            </div>
          </ChartStage>
        </div>
        <aside className="panel" aria-live="polite">
          <div className="learn">
            <p className="lead">{t('sandbox.lead')}</p>
            <div className="row">
              <button type="button" className="btn" onClick={() => add('L')} disabled={systems.length >= MAX_SYSTEMS} data-testid="add-low">
                {t('sandbox.addLow')}
              </button>
              <button type="button" className="btn" onClick={() => add('H')} disabled={systems.length >= MAX_SYSTEMS} data-testid="add-high">
                {t('sandbox.addHigh')}
              </button>
            </div>
            <div className="system-list" role="listbox" aria-label={t('sandbox.systems')}>
              {systems.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="option"
                  aria-selected={s.id === selected}
                  className={`chip chip-${s.kind}${s.id === selected ? ' is-on' : ''}`}
                  onClick={() => setSelected(s.id)}
                  data-testid={`sys-${s.id}`}
                >
                  {t(s.kind === 'L' ? 'map.low' : 'map.high')} {f.hpa(centreP(s))}
                </button>
              ))}
            </div>
            {sel ? (
              <div className="sys-edit" data-testid="sys-edit">
                <label className="slider">
                  <span className="eyebrow">{t('sandbox.strength', { p: f.hpa(centreP(sel)) })}</span>
                  <input type="range" min={DEPTH_RANGE[0]} max={DEPTH_RANGE[1]} step={1} value={sel.depth} onChange={(e) => update({ depth: Number(e.target.value) })} data-testid="depth-slider" />
                </label>
                <label className="slider">
                  <span className="eyebrow">{t('sandbox.size', { d: f.distKm(sel.sigma * 2) })}</span>
                  <input type="range" min={SIGMA_RANGE[0]} max={SIGMA_RANGE[1]} step={50} value={sel.sigma} onChange={(e) => update({ sigma: Number(e.target.value) })} data-testid="size-slider" />
                </label>
                {sel.kind === 'L' && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={withFronts.includes(sel.id)}
                      onChange={(e) => setWithFronts(e.target.checked ? [...withFronts, sel.id] : withFronts.filter((id) => id !== sel.id))}
                      data-testid="toggle-fronts"
                    />
                    {t('sandbox.fronts')}
                  </label>
                )}
                <button type="button" className="btn btn-ghost" onClick={remove} data-testid="remove-system">
                  {t('sandbox.remove')}
                </button>
              </div>
            ) : (
              <p className="muted small">{t('sandbox.pick')}</p>
            )}
            <h3>{t('sandbox.time', { h: hours })}</h3>
            <p className="muted small">{t('sandbox.timeHint', { v: f.mphText(DRIFT_KMH / 1.609344) })}</p>
            <div className="row">
              <button type="button" className="btn" onClick={() => setPlaying((p) => !p)} data-testid="sandbox-play">
                {playing ? t('sandbox.pause') : t('sandbox.play')}
              </button>
              <button type="button" className="btn" onClick={() => step(6)} disabled={playing} data-testid="sandbox-step">
                {t('sandbox.step', { h: 6 })}
              </button>
            </div>
            <label className="check">
              <input type="checkbox" checked={showWind} onChange={(e) => setShowWind(e.target.checked)} data-testid="toggle-wind" />
              {t('ch1.learn.showWind')}
            </label>
            <button type="button" className="btn btn-ghost" onClick={reset} data-testid="sandbox-reset">
              {t('sandbox.reset')}
            </button>
            <p className="muted small">{t('sandbox.note')}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
