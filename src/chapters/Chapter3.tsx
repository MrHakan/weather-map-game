import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChapterShell, type Tab } from '../ui/ChapterShell';
import { ChartStage, ViewToggle, useViewMode } from '../ui/ChartStage';
import { ChartSvg } from '../map2d/ChartSvg';
import { cycloneStage, CYCLONE_STAGES } from '../game/scenarios';
import { orderScore, seededShuffle } from '../game/scoring';
import { useStore } from '../game/store';

const N = CYCLONE_STAGES.length;

export default function Chapter3() {
  const [tab, setTab] = useState<Tab>('learn');
  return tab === 'learn' ? <Learn onTab={setTab} /> : <OrderGame onLearn={() => setTab('learn')} />;
}

function Learn({ onTab }: { onTab: (t: Tab) => void }) {
  const { t } = useTranslation();
  const [mode, setMode] = useViewMode();
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const sc = useMemo(() => cycloneStage(i), [i]);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setI((v) => (v + 1) % N), 2600);
    return () => window.clearInterval(id);
  }, [playing]);
  const key = `s${i + 1}`;
  const stage = (
    <ChartStage mode={mode} systems={sc.systems} troughs={sc.troughs} fronts={sc.fronts}>
      <ChartSvg systems={sc.systems} troughs={sc.troughs} fronts={sc.fronts} testId="chart-cyclone" />
    </ChartStage>
  );
  const panel = (
    <div className="learn">
      <p className="lead">{t('ch3.learn.lead')}</p>
      <label className="slider">
        <span className="eyebrow">{t('ch3.learn.stage', { n: i + 1 })}</span>
        <input type="range" min={0} max={N - 1} step={1} value={i} onChange={(e) => setI(Number(e.target.value))} data-testid="stage-slider" />
      </label>
      <button type="button" className="btn" onClick={() => setPlaying((p) => !p)} data-testid="stage-play">
        {playing ? t('ch3.learn.pause') : t('ch3.learn.play')}
      </button>
      <h3 data-testid="stage-name">{t(`ch3.stages.${key}.name`)}</h3>
      <p>{t(`ch3.stages.${key}.body`)}</p>
      <p className="src">{t('common.source', { src: t('ch3.learn.src') })}</p>
      <button type="button" className="btn btn-primary" onClick={() => onTab('play')} data-testid="start-play">
        {t('common.startPlay')}
      </button>
    </div>
  );
  return <ChapterShell n={3} title={t('ch3.title')} tab="learn" onTab={onTab} tools={<ViewToggle mode={mode} onChange={setMode} />} stage={stage} panel={panel} />;
}

function OrderGame({ onLearn }: { onLearn: () => void }) {
  const { t } = useTranslation();
  const record = useStore((s) => s.recordScore);
  const [seed, setSeed] = useState(() => 1 + Math.floor(Math.random() * 1e6));
  const shuffled = useMemo(() => {
    let s = seededShuffle([0, 1, 2, 3, 4], seed);
    // never start already solved
    if (s.every((v, i) => v === i)) s = [1, 0, 2, 4, 3];
    return s;
  }, [seed]);
  const scenarios = useMemo(() => CYCLONE_STAGES.map((_, i) => cycloneStage(i)), []);
  const [picked, setPicked] = useState<number[]>([]);
  const done = picked.length === N;
  const right = done ? orderScore(picked) : 0;

  useEffect(() => {
    if (done) record('ch3', right * 100, N * 100);
  }, [done, right, record]);

  const stage = (
    <div className="stage stage-grid" data-testid="order-grid">
      {shuffled.map((stageIdx, pos) => {
        const order = picked.indexOf(stageIdx);
        const sc = scenarios[stageIdx];
        const state = done ? (picked[order] === order ? 'is-correct' : 'is-wrong') : order >= 0 ? 'is-picked' : '';
        return (
          <button
            key={stageIdx}
            type="button"
            className={`thumb ${state}`}
            disabled={order >= 0 || done}
            onClick={() => setPicked((p) => [...p, stageIdx])}
            data-testid={`thumb-${pos}`}
            data-stage={stageIdx}
          >
            <ChartSvg systems={sc.systems} troughs={sc.troughs} fronts={sc.fronts} compact />
            {order >= 0 && <span className="thumb-badge">{order + 1}</span>}
            {done && <span className="thumb-name">{t(`ch3.stages.s${stageIdx + 1}.name`)}</span>}
          </button>
        );
      })}
    </div>
  );

  const panel = done ? (
    <div className="result" data-testid="ch3-done">
      <h2>{t('ch1.play.done')}</h2>
      <p className="big">{t('ch3.play.result', { n: right })}</p>
      <p>{t('common.score', { score: right * 100, max: N * 100 })}</p>
      <h3>{t('ch3.play.correctOrder')}</h3>
      <ol>
        {CYCLONE_STAGES.map((_, i) => (
          <li key={i}>{t(`ch3.stages.s${i + 1}.name`)}</li>
        ))}
      </ol>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          setPicked([]);
          setSeed((s) => s + 7);
        }}
      >
        {t('common.retry')}
      </button>
      <button type="button" className="btn" onClick={onLearn}>
        {t('common.toLearn')}
      </button>
    </div>
  ) : (
    <div className="quiz">
      <p className="lead">{t('ch3.play.intro')}</p>
      <p className="eyebrow">{t('ch3.play.picked', { n: picked.length })}</p>
      <button type="button" className="btn" disabled={!picked.length} onClick={() => setPicked((p) => p.slice(0, -1))}>
        {t('ch3.play.undo')}
      </button>
    </div>
  );

  return <ChapterShell n={3} title={t('ch3.title')} tab="play" onTab={(x) => x === 'learn' && onLearn()} stage={stage} panel={panel} />;
}
