import { lazy, Suspense, useLayoutEffect, useMemo, useState } from 'react';
import glossary from './i18n/glossary.json';
import { applyTheme, DAY, NIGHT } from './chart/theme';
import { forceOf, useStore, xpForForce } from './game/store';
import { useT } from './i18n';
import { ThemeContext, useMedia } from './ui/env';
import { Icon } from './ui/Icon';
import { href, useRoute } from './ui/router';
import { Home } from './pages/Home';
import { Settings } from './pages/Settings';

const Course = lazy(() => import('./pages/Course'));
const Practice = lazy(() => import('./pages/Practice'));
const Mission = lazy(() => import('./pages/Mission'));
const Daily = lazy(() => import('./pages/Daily'));
const Live = lazy(() => import('./pages/Live'));
const Sandbox = lazy(() => import('./pages/Sandbox'));
const Key = lazy(() => import('./pages/Key').then((m) => ({ default: m.Key })));

export default function App() {
  const t = useT();
  const { page, args } = useRoute();
  const pref = useStore((s) => s.theme);
  const xp = useStore((s) => s.xp);
  const lang = useStore((s) => s.lang);
  const dark = useMedia('(prefers-color-scheme: dark)');
  const theme = useMemo(() => (pref === 'night' || (pref === 'auto' && dark) ? NIGHT : DAY), [pref, dark]);
  const [open, setOpen] = useState<'key' | 'settings' | null>(null);

  useLayoutEffect(() => {
    applyTheme(theme, document.documentElement);
    document.documentElement.style.colorScheme = theme === NIGHT ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.sea);
  }, [theme]);

  const force = forceOf(xp);
  const need = xpForForce(force + 1);
  const rank = glossary.beaufort[force][lang];
  const up = page === 'course' && args[0] ? 'course' : page === 'mission' && args[0] ? 'mission' : 'home';

  return (
    <ThemeContext value={theme}>
      <div className="app" data-page={page}>
        <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>
          {t('app.skip')}
        </a>
        <main id="main" tabIndex={-1}>
          <Suspense fallback={<div className="wait" />}>
            {page === 'home' && <Home />}
            {page === 'course' && <Course lessonId={args[0]} />}
            {page === 'practice' && <Practice />}
            {page === 'mission' && <Mission id={args[0]} seedText={args[1]} />}
            {page === 'daily' && <Daily />}
            {page === 'live' && <Live />}
            {page === 'sandbox' && <Sandbox shared={args[0]} />}
          </Suspense>
        </main>
        <header className="bar">
          {page !== 'home' && (
            <a className="tool" href={href(up)} data-testid="back">
              <Icon name="back" />
              <span>{t(up === 'home' ? 'common.home' : `home.${up}`)}</span>
            </a>
          )}
          <span className="bar-gap" />
          <span className="rank" title={force < 12 ? t('rank.next', { n: need - xp, f: force + 1 }) : undefined} data-testid="rank" data-xp={xp}>
            <b>{t('units.force', { n: force })}</b>
            <span>{rank}</span>
          </span>
          <button type="button" className="tool" onClick={() => setOpen('key')} data-testid="open-key">
            <Icon name="key" />
            <span>{t('key.title')}</span>
          </button>
          <button type="button" className="tool" onClick={() => setOpen('settings')} aria-label={t('settings.title')} data-testid="open-settings">
            <Icon name="gear" />
          </button>
        </header>
        <p className="disclaimer" data-testid="disclaimer">
          {t('app.disclaimer')}
        </p>
        <Suspense fallback={null}>{open === 'key' && <Key onClose={() => setOpen(null)} />}</Suspense>
        {open === 'settings' && <Settings onClose={() => setOpen(null)} />}
      </div>
    </ThemeContext>
  );
}
