import { useEffect, useMemo, useRef, useState } from 'react';
import glossary from '../i18n/glossary.json';
import { drawFronts, drawWeatherSymbol } from '../chart/draw';
import type { FrontType } from '../sim/fronts';
import type { WxMark } from '../sim/observe';
import { cloudBaseMgmFt, cloudBasePhakFt } from '../sim/cloudBase';
import { barbParts } from '../sim/observe';
import { useStore } from '../game/store';
import { useT } from '../i18n';
import { Drawer } from '../ui/Drawer';
import { useTheme } from '../ui/env';
import { useFormat } from '../ui/format';
import { Okta, Slider } from '../ui/parts';

const FRONTS: FrontType[] = ['cold', 'warm', 'occluded', 'stationary'];
const MARKS: Exclude<WxMark, 'none'>[] = ['rain', 'drizzle', 'showers', 'thunder', 'fog', 'snow'];
const BARBS = [5, 10, 15, 25, 50, 65];
const SOURCES = ['faaAwh', 'phak', 'mgmAviation', 'mgmGlossary', 'beaufort', 'bowditch', 'sera', 'naturalEarth', 'openMeteo', 'awc'];

function Mini({ w, h, draw }: { w: number; h: number; draw: (g: CanvasRenderingContext2D) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  useEffect(() => {
    const c = ref.current!;
    const k = Math.min(2, window.devicePixelRatio || 1);
    c.width = w * k;
    c.height = h * k;
    const g = c.getContext('2d')!;
    g.setTransform(k, 0, 0, k, 0, 0);
    draw(g);
  }, [theme, w, h, draw]);
  return <canvas ref={ref} style={{ width: w, height: h }} aria-hidden="true" />;
}

function FrontLine({ type }: { type: FrontType }) {
  const theme = useTheme();
  const draw = useMemo(
    () => (g: CanvasRenderingContext2D) => drawFronts(g, [{ id: type, type, side: 1, points: Array.from({ length: 13 }, (_, i) => [-60 + i * 10, -7 + Math.sin(i / 3.6) * 4] as [number, number]) }], { x: 0, y: 0, k: 1 }, { w: 132, h: 36 }, theme, { size: 14 }),
    [type, theme],
  );
  return <Mini w={132} h={36} draw={draw} />;
}

function Wx({ mark }: { mark: WxMark }) {
  const theme = useTheme();
  const draw = useMemo(
    () => (g: CanvasRenderingContext2D) => {
      g.translate(18, 18);
      drawWeatherSymbol(g, mark, 1.5, mark === 'fog' ? theme.yellow : mark === 'thunder' ? theme.red : mark === 'snow' ? theme.ink : theme.green);
    },
    [mark, theme],
  );
  return <Mini w={36} h={36} draw={draw} />;
}

function BarbSign({ kt }: { kt: number }) {
  const { pennants, full, half } = barbParts(kt);
  let x = 50;
  const parts: string[] = [];
  for (let i = 0; i < pennants; i++, x -= 11) parts.push(`M${x} 22l0 -13l-9 13z`);
  for (let i = 0; i < full; i++, x -= 6.5) parts.push(`M${x} 22l5 -13`);
  if (half) parts.push(`M${x - (pennants + full ? 0 : 6.500)} 22l2.500 -6.500`);
  return (
    <svg width="60" height="32" viewBox="0 0 60 32" className="barb-sign" aria-hidden="true">
      <circle cx="7" cy="22" r="4.500" />
      <path d={`M11.500 22H50${parts.join('')}`} className={pennants ? 'has-flag' : ''} />
    </svg>
  );
}

/** Everything the symbols mean, with sources: the legend in the corner of a printed chart. */
export function Key({ onClose }: { onClose: () => void }) {
  const t = useT();
  const f = useFormat();
  const lang = useStore((s) => s.lang);
  const [temp, setTemp] = useState(18);
  const [spread, setSpread] = useState(10);
  return (
    <Drawer title={t('key.title')} onClose={onClose} testId="key">
      <section>
        <h3>{t('key.fronts')}</h3>
        <ul className="key-list">
          {FRONTS.map((x) => (
            <li key={x}>
              <FrontLine type={x} />
              <div>
                <b>{t(`fronts.${x}.name`)}</b>
                <p>{t(`fronts.${x}.symbol`)}</p>
                <p>{t(`fronts.${x}.body`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>{t('key.barbs')}</h3>
        <p>{t('key.barbText')}</p>
        <ul className="key-grid">
          {BARBS.map((k) => (
            <li key={k}>
              <BarbSign kt={k} />
              <span>{t('units.kt', { v: k })}</span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>{t('key.sky')}</h3>
        <ul className="key-grid">
          {[0, 2, 4, 6, 8].map((o) => (
            <li key={o}>
              <Okta points={(o / 8) * 100} size={30} />
              <span>{t(`key.okta${o}`)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>{t('key.weather')}</h3>
        <ul className="key-grid">
          {MARKS.map((m) => (
            <li key={m}>
              <Wx mark={m} />
              <span>{t(`wx.sym.${m}`)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>{t('key.pressure')}</h3>
        <p>{t('key.pressureText')}</p>
      </section>
      <section>
        <h3>{t('key.beaufort')}</h3>
        <table className="bft">
          <thead>
            <tr>
              <th>{t('key.bftForce')}</th>
              <th>{t('key.bftName')}</th>
              <th>{t('key.bftKt')}</th>
              <th>{t('key.bftWave')}</th>
            </tr>
          </thead>
          <tbody>
            {glossary.beaufort.map((b) => (
              <tr key={b.force} className={b.force >= 8 ? 'is-gale' : ''}>
                <td>{b.force}</td>
                <td>{b[lang]}</td>
                <td>{b.kt}</td>
                <td>{b.waveM === null ? '–' : t('units.m', { v: f.num(b.waveM, b.waveM % 1 ? 1 : 0) })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h3>{t('key.cloudBase')}</h3>
        <p>{t('key.cloudText')}</p>
        <Slider label={t('station.t')} value={temp} min={-10} max={40} step={1} onChange={setTemp} valueText={f.degC(temp)} testId="calc-t" />
        <Slider label={t('key.spread')} value={spread} min={0} max={25} step={1} onChange={setSpread} valueText={f.degC(spread)} testId="calc-spread" />
        <dl className="calc" data-testid="calc">
          <dt>{t('settings.cb_phak')}</dt>
          <dd>{f.height(cloudBasePhakFt(temp, temp - spread))}</dd>
          <dt>{t('settings.cb_mgm')}</dt>
          <dd>{f.height(cloudBaseMgmFt(temp, temp - spread))}</dd>
        </dl>
      </section>
      <section>
        <h3>{t('key.sources')}</h3>
        <p>{t('key.sourcesLead')}</p>
        <ul className="sources">
          {SOURCES.map((k) => (
            <li key={k}>{t(`sources.${k}`)}</li>
          ))}
        </ul>
        <p>
          <a href="https://github.com/MrHakan/weather-map-game" target="_blank" rel="noopener">
            {t('sources.repo')}
          </a>{' '}
          · {t('sources.license')}
        </p>
      </section>
    </Drawer>
  );
}
