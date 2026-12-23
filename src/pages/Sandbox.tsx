import { useCallback, useMemo, useState } from 'react';
import { Chart, Handle, type ChartApi } from '../chart/Chart';
import type { ShadeSampler } from '../chart/shade';
import { decode, DRIFT, drifted, encode, MAX_ITEMS, sandboxScene, START, type Item } from '../game/sandbox';
import { stageOf } from '../sim/cyclone';
import { clampToMap, vectorForBearing, type Vec2 } from '../sim/geo';
import { isLandFast } from '../sim/land';
import { observe } from '../sim/observe';
import { useT } from '../i18n';
import { useNarrow } from '../ui/env';
import { useFormat } from '../ui/format';
import { Icon } from '../ui/Icon';
import { Panel, Slider, Slip, usePanel, useTicker } from '../ui/parts';
import { useSceneProps } from '../ui/sceneProps';
import { href } from '../ui/router';

const MAX_H = 72;

export default function Sandbox({ shared }: { shared?: string }) {
  const t = useT();
  const f = useFormat();
  const narrow = useNarrow();
  const { ref, inset } = usePanel();
  const [items, setItems] = useState<Item[]>(() => decode(shared) ?? START);
  const [sel, setSel] = useState<string | null>(items[0]?.id ?? null);
  const [hours, setHours] = useState(0);
  const [run, setRun] = useState(false);
  const [tilt, setTilt] = useState(false);
  const [wx, setWx] = useState(true);
  const [probe, setProbe] = useState<Vec2 | null>(null);
  const [copied, setCopied] = useState(false);

  const h = Math.round(hours * 4) / 4;
  const scene = useMemo(() => sandboxScene(items, h), [items, h]);
  const props = useSceneProps(scene);
  const shade = useCallback<ShadeSampler>(
    (x, y) => {
      const w = scene.weather([x, y], !isLandFast(x, y));
      return { rain: w.precip === 'rain' || w.precip === 'thunder' ? 1 : 0, drizzle: w.precip === 'drizzle' ? 1 : 0, showers: w.precip === 'showers' ? 1 : 0, fog: w.seaFog ? 1 : 0 };
    },
    [scene],
  );
  const hasFronts = scene.fronts.length > 0;
  const frame = useMemo(() => ({ points: (narrow ? [[-1700, -900], [1200, 1300]] : [[-2600, -1700], [2200, 1900]]) as Vec2[], pad: 20 }), [narrow]);
  useTicker(run, (dt) => {
    const n = hours + dt * 8;
    if (n >= MAX_H) setRun(false);
    setHours(Math.min(MAX_H, n));
  });

  const edit = (id: string, p: Partial<Item>) => {
    setCopied(false);
    setItems((v) => v.map((i) => (i.id === id ? { ...i, ...p } : i)));
  };
  /** a drag at hour h moves the starting point by the same amount */
  const move = (i: Item, p: Vec2) => {
    const q = clampToMap(p[0], p[1], 150);
    const back = i.kind === 'L' && hours ? vectorForBearing(i.x, i.y, DRIFT.bearing, DRIFT.kmh * h) : [0, 0];
    edit(i.id, { x: q[0] - back[0], y: q[1] - back[1] });
  };
  const add = (kind: 'L' | 'H') => {
    const id = 'abcdefghijkl'.split('').find((c) => !items.some((i) => i.id === c))!;
    const n = items.length;
    const spot = clampToMap(-300 + ((n * 700) % 2100) - 700, 300 - ((n * 530) % 1500) + 400, 300);
    setItems([...items, { id, kind, x: spot[0], y: spot[1], p: kind === 'L' ? 990 : 1028, sigma: kind === 'L' ? 600 : 850, life: null }]);
    setSel(id);
    setCopied(false);
  };
  const cur = items.find((i) => i.id === sel);
  const obs = useMemo(() => {
    if (!probe) return null;
    const o = observe(probe, scene);
    return { ...o, wx: scene.weather(probe, !o.land) };
  }, [probe, scene]);
  const stations = useMemo(() => (obs ? [{ id: 'probe', obs: { ...obs, tempC: obs.wx.tempC, dewC: obs.wx.dewC }, style: { selected: true } }] : undefined), [obs]);

  const share = async () => {
    const url = `${location.origin}${location.pathname}${href('sandbox', encodeURIComponent(encode(items)))}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt(t('sandbox.link'), url);
    }
  };

  const overlay = (api: ChartApi) =>
    items.map((i) => {
      const d = drifted(i, h);
      return (
        <Handle key={i.id} api={api} at={[d.x, d.y]} label={t(i.kind === 'L' ? 'map.dragLow' : 'map.dragHigh')} onMove={(p) => { setSel(i.id); move(i, p); }} onEnd={() => setSel(i.id)} testId={`item-${i.id}`} r={32}>
          <circle r="32" className={`handle-ring${sel === i.id ? ' is-on' : ''}`} />
        </Handle>
      );
    });

  return (
    <div className="play">
      <Chart {...props} shade={wx && hasFronts ? shade : null} stations={stations} frame={frame} inset={inset} moving={run} tilt={tilt} onTilt={setTilt} onTap={setProbe} testId="chart">
        {overlay}
      </Chart>
      <Panel panelRef={ref} tag={t('sandbox.title')}>
        <p>{t('sandbox.lead')}</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => add('L')} disabled={items.length >= MAX_ITEMS} data-testid="add-low">
            <b className="letter is-low">{t('map.low')}</b>
            {t('sandbox.addLow')}
          </button>
          <button type="button" className="btn" onClick={() => add('H')} disabled={items.length >= MAX_ITEMS} data-testid="add-high">
            <b className="letter is-high">{t('map.high')}</b>
            {t('sandbox.addHigh')}
          </button>
        </div>
        {cur && (
          <Slip tag={t(cur.kind === 'L' ? 'map.lowName' : 'map.highName')} testId="editor">
            <Slider label={t('sandbox.centre')} value={cur.p} min={cur.kind === 'L' ? 945 : 1016} max={cur.kind === 'L' ? 1010 : 1050} step={1} onChange={(p) => edit(cur.id, { p })} valueText={f.hpa(cur.p)} testId="depth" />
            <Slider label={t('sandbox.size')} value={cur.sigma} min={300} max={1300} step={20} onChange={(sigma) => edit(cur.id, { sigma })} valueText={f.dist(cur.sigma * 2)} testId="size" />
            {cur.kind === 'L' && (
              <>
                <label className="check">
                  <input type="checkbox" checked={cur.life !== null} onChange={(e) => edit(cur.id, { life: e.target.checked ? 0.5 : null })} data-testid="fronts" />
                  {t('sandbox.fronts')}
                </label>
                {cur.life !== null && <Slider label={t('course.age')} value={cur.life} min={0.1} max={1} step={0.01} onChange={(life) => edit(cur.id, { life })} valueText={t(`stages.${stageOf(cur.life)}.name`)} testId="life" />}
              </>
            )}
            <button type="button" className="btn is-quiet" onClick={() => { setItems(items.filter((i) => i.id !== cur.id)); setSel(null); }} data-testid="remove">
              <Icon name="trash" />
              {t('sandbox.remove')}
            </button>
          </Slip>
        )}
        <div className="time-row">
          <button type="button" className="tool is-round" onClick={() => { if (hours >= MAX_H) setHours(0); setRun(!run); }} aria-label={t(run ? 'common.pause' : 'common.play')} data-testid="run">
            <Icon name={run ? 'pause' : 'play'} />
          </button>
          <Slider label={t('common.time')} value={hours} min={0} max={MAX_H} step={1} onChange={(v) => { setRun(false); setHours(v); }} valueText={t('common.plusH', { h: Math.round(hours) })} testId="time" />
        </div>
        {hasFronts && (
          <label className="check">
            <input type="checkbox" checked={wx} onChange={(e) => setWx(e.target.checked)} />
            {t('sandbox.weather')}
          </label>
        )}
        {obs ? (
          <div className="metar" data-testid="probe">
            <b>{f.hpa(obs.pressure, 1)}</b>
            <span>
              {f.from(obs.fromTrue)}, {f.wind(obs.windKt)}
            </span>
            <span>
              {t(`wx.zone.${obs.wx.zone}`)} · {t(`wx.precip.${obs.wx.precip}`)}
            </span>
          </div>
        ) : (
          <p className="small">{t('sandbox.probe')}</p>
        )}
        <div className="row">
          <button type="button" className="btn" onClick={() => void share()} disabled={!items.length} data-testid="share">
            <Icon name="share" />
            {t(copied ? 'sandbox.copied' : 'sandbox.share')}
          </button>
          <button type="button" className="btn is-quiet" onClick={() => { setItems(START); setSel(START[0].id); setHours(0); setRun(false); setProbe(null); }} data-testid="reset">
            {t('sandbox.reset')}
          </button>
        </div>
      </Panel>
    </div>
  );
}
