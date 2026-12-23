import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Chart } from '../chart/Chart';
import { functionField } from '../chart/field';
import type { Front } from '../sim/fronts';
import type { Vec2 } from '../sim/geo';
import { curve } from '../sim/cyclone';
import { dayKey, dayNumber } from '../game/daily';
import { COURSE } from '../game/course';
import { useStore } from '../game/store';
import { useT } from '../i18n';
import { useNarrow } from '../ui/env';
import { href, type Page } from '../ui/router';
import { LangSwitch, RoleSwitch } from './Settings';
import { useViewport } from '../ui/viewport';

const ITEMS: Page[] = ['course', 'practice', 'mission', 'daily', 'live', 'sandbox'];

/**
 * The menu is the weather: the isobars round one deep low, and each line is a place to go. The
 * names break the lines exactly where a printed chart breaks them for the pressure value.
 */
export function Home() {
  const t = useT();
  const narrow = useNarrow();
  const { w, h } = useViewport();
  const lessons = useStore((s) => s.lessons);
  const daily = useStore((s) => s.daily);
  const today = dayKey();

  const title = useRef<HTMLDivElement>(null);
  const [under, setUnder] = useState(230);
  useLayoutEffect(() => {
    const read = () => title.current && setUnder(Math.round(title.current.getBoundingClientRect().bottom));
    read();
    void document.fonts.ready.then(read);
  }, [w, h, narrow, t]);

  const layout = useMemo(() => {
    const cx = narrow ? w / 2 : Math.max(w * 0.66, 620);
    const cy = h - (narrow ? 88 : 74);
    // on a phone the outermost ring has to clear the title above it
    const gap = Math.max(44, Math.min(narrow ? 72 : 84, narrow ? (cy - under - 36) / 6.7 : (h - 210) / 7.1));
    const k = narrow ? 3.1 : 3;
    // rings start at the second line round the centre; the first name sits on the outermost
    const radius = (i: number) => gap * (ITEMS.length + 0.7 - i);
    return { gap, cx, cy, k, radius };
  }, [w, h, narrow, under]);

  // the low sits over the western Mediterranean / Biscay; where exactly depends on the screen
  const centre: Vec2 = narrow ? [-120, -650] : [350, -900];
  const cam = { x: centre[0] - (layout.cx - w / 2) * layout.k, y: centre[1] + (layout.cy - h / 2) * layout.k };

  const field = useMemo(() => {
    const g = layout.gap * layout.k;
    return functionField((x, y) => {
      const dx = x - centre[0];
      const dy = y - centre[1];
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx) - Math.PI / 2;
      // round at the top, where the names are; loose and uneven everywhere else
      const loose = (1 - Math.cos(a)) / 2;
      const s = (r / g) * (1 - loose * (0.24 + 0.1 * Math.sin(3 * a + 0.8)));
      const far = Math.max(0, s - 6.9);
      return 968 + 4 * (0.3 + s - far * 0.62) + 3.2 * loose * Math.sin(x / 420 + 1) * Math.sin(y / 510);
    });
  }, [layout, centre[0], centre[1]]);

  const fronts: Front[] = useMemo(() => {
    const at = (p: [number, number][]) => curve(p.map(([x, y]) => [centre[0] + x * layout.k, centre[1] - y * layout.k] as Vec2));
    return narrow
      ? [
          { id: 'cold', type: 'cold', side: 1, points: at([[-26, 6], [-90, 26], [-170, 28], [-260, 20]]) },
          { id: 'warm', type: 'warm', side: 1, points: at([[26, -4], [90, -8], [160, 8], [250, 40]]) },
        ]
      : [
          { id: 'cold', type: 'cold', side: 1, points: at([[-30, 4], [-190, -8], [-400, 8], [-640, -30], [-900, -10]]) },
          { id: 'warm', type: 'warm', side: 1, points: at([[34, -14], [170, -78], [330, -96], [520, -70]]) },
        ];
  }, [layout, narrow, centre[0], centre[1]]);

  const note = (id: Page) => {
    if (id === 'daily') return daily[today] ? t('home.dailyDone', { n: dayNumber(today) }) : t('home.dailyNew', { n: dayNumber(today) });
    if (id === 'course') return t('home.lessonsDone', { n: Object.keys(lessons).length, total: COURSE.length });
    return t(`home.${id}Note`);
  };

  const boxes = ITEMS.map((id, i) => {
    const y = layout.cy - layout.radius(i);
    // rough text widths are enough: the gap only has to be a little wider than the words
    const bw = Math.min(narrow ? w - 40 : 380, Math.max(t(`home.${id}`).length * (narrow ? 13 : 16), note(id).length * (narrow ? 7 : 7.4)) + 30);
    return { id, y, bw };
  });
  const holes = useMemo(() => boxes.map((b) => [layout.cx - b.bw / 2, b.y - 26, b.bw, 52] as [number, number, number, number]), [layout, t, daily, lessons]);
  const centres = useMemo(() => [{ id: 'L', kind: 'L' as const, at: centre, p: 968 }], [centre[0], centre[1]]);
  const half = (w * layout.k) / 2;
  const frame = useMemo(() => ({ points: [[cam.x - half, cam.y], [cam.x + half, cam.y]] as Vec2[], pad: 0, minKm: 1 }), [cam.x, cam.y, half]);

  return (
    <div className="home">
      <Chart field={field} fronts={fronts} centres={centres} frame={frame} holes={holes} isobarLabels={false} isobarWeight={1.15} letterSize={narrow ? 46 : 60} fixed tools={false} reveal="home" testId="home-chart" />
      <div className="home-title" ref={title}>
        <h1>{t('app.name')}</h1>
        <p>{t('app.tagline')}</p>
        <div className="home-prefs">
          <RoleSwitch />
          <LangSwitch />
        </div>
      </div>
      <nav className="rings" aria-label={t('home.menu')}>
        {boxes.map((b) => (
          <a key={b.id} href={href(b.id)} style={{ left: layout.cx, top: b.y }} className={b.id === 'daily' && !daily[today] ? 'is-new' : ''} data-testid={`go-${b.id}`}>
            <b>{t(`home.${b.id}`)}</b>
            <small>{note(b.id)}</small>
          </a>
        ))}
      </nav>
    </div>
  );
}
