import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from './game/store';
import { href, useRoute } from './ui/router';
import { Home, RoleSelect, Sources } from './ui/Pages';
import { SettingsDialog } from './ui/Settings';

const Chapter1 = lazy(() => import('./chapters/Chapter1'));
const Chapter2 = lazy(() => import('./chapters/Chapter2'));
const Chapter3 = lazy(() => import('./chapters/Chapter3'));
const Chapter4 = lazy(() => import('./chapters/Chapter4'));
const Chapter5 = lazy(() => import('./chapters/Chapter5'));
const Sandbox = lazy(() => import('./chapters/Sandbox'));

export default function App() {
  const { t } = useTranslation();
  const role = useStore((s) => s.role);
  const route = useRoute();
  const [settings, setSettings] = useState(false);

  let page;
  if (!role) page = <RoleSelect />;
  else if (route === 'ch1') page = <Chapter1 />;
  else if (route === 'ch2') page = <Chapter2 />;
  else if (route === 'ch3') page = <Chapter3 />;
  else if (route === 'ch4') page = <Chapter4 />;
  else if (route === 'ch5') page = <Chapter5 />;
  else if (route === 'sandbox') page = <Sandbox />;
  else if (route === 'sources') page = <Sources />;
  else page = <Home />;

  return (
    <div className="app">
      <a className="skip" href="#main">
        {t('app.skip')}
      </a>
      {role && (
        <header className="topbar">
          <a className="brand" href={href('home')}>
            {t('app.name')}
          </a>
          <span className="role-badge" data-testid="role-badge">
            {t(`roles.${role}.name`)}
          </span>
          <nav className="topnav">
            <a href={href('sources')}>{t('common.sources')}</a>
            <button type="button" className="btn btn-ghost" onClick={() => setSettings(true)} data-testid="open-settings">
              {t('common.settings')}
            </button>
          </nav>
        </header>
      )}
      <main id="main">
        <Suspense fallback={<div className="loading" />}>{page}</Suspense>
      </main>
      <footer className="footer">
        <p data-testid="disclaimer">{t('app.disclaimer')}</p>
      </footer>
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
    </div>
  );
}
