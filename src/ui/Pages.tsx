import { useTranslation } from 'react-i18next';
import { useStore, type ChapterId } from '../game/store';
import { ROLES } from '../game/roles';
import { href, type Route } from './router';
import { LangSwitch } from './Settings';

export function RoleSelect() {
  const { t } = useTranslation();
  const setRole = useStore((s) => s.setRole);
  return (
    <div className="roles-page">
      <div className="roles-top">
        <LangSwitch />
      </div>
      <h1 className="hero-title">{t('app.name')}</h1>
      <p className="hero-sub">{t('app.tagline')}</p>
      <h2>{t('roleSelect.title')}</h2>
      <p className="muted">{t('roleSelect.subtitle')}</p>
      <div className="role-grid">
        {ROLES.map((r) => (
          <button key={r} type="button" className={`role-card role-${r}`} onClick={() => setRole(r)} data-testid={`role-${r}`} aria-label={t('roleSelect.pick', { role: t(`roles.${r}.name`) })}>
            <span className="role-name">{t(`roles.${r}.name`)}</span>
            <span className="role-desc">{t(`roles.${r}.desc`)}</span>
            <span className="role-units">{t(`roles.${r}.units`)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const CHAPTERS: { id: ChapterId; route: Route; n: number }[] = [
  { id: 'ch1', route: 'ch1', n: 1 },
  { id: 'ch2', route: 'ch2', n: 2 },
  { id: 'ch3', route: 'ch3', n: 3 },
];

export function Home() {
  const { t } = useTranslation();
  const progress = useStore((s) => s.progress);
  const role = useStore((s) => s.role) ?? 'public';
  return (
    <div className="home">
      <h1 className="hero-title">{t('app.name')}</h1>
      <p className="hero-sub">{t('home.intro')}</p>
      <h2>{t('home.chapters')}</h2>
      <div className="card-grid">
        {CHAPTERS.map((c) => {
          const p = progress[c.id];
          return (
            <a key={c.id} className={`card card-${c.id}`} href={href(c.route)} data-testid={`open-${c.id}`}>
              <span className="eyebrow">{t('home.chapterN', { n: c.n })}</span>
              <span className="card-title">{t(`${c.id}.title`)}</span>
              <span className="card-desc">{t(`${c.id}.short`)}</span>
              <span className="card-meta">{p ? t('common.best', { best: p.best, max: p.max }) : t('common.notPlayed')}</span>
            </a>
          );
        })}
        <div className="card card-locked" aria-disabled="true">
          <span className="eyebrow">{t('home.chapterN', { n: 4 })}</span>
          <span className="card-title">{t('home.roleTask')}</span>
          <span className="card-desc">{t(`home.roleTaskDesc.${role}`)}</span>
          <span className="card-meta">{t('common.comingSoon')}</span>
        </div>
        <div className="card card-locked" aria-disabled="true">
          <span className="eyebrow">{t('home.chapterN', { n: 5 })}</span>
          <span className="card-title">{t('home.today')}</span>
          <span className="card-desc">{t('home.todayDesc')}</span>
          <span className="card-meta">{t('common.comingSoon')}</span>
        </div>
      </div>
    </div>
  );
}

const REPO_URL = 'https://github.com/MrHakan/weather-map-game';

export function Sources() {
  const { t } = useTranslation();
  const content = ['faaAwh', 'phak', 'mgmAviation', 'mgmGlossary', 'beaufort'];
  return (
    <div className="sources">
      <a className="btn btn-ghost" href={href('home')}>
        {t('common.back')}
      </a>
      <h1>{t('sources.title')}</h1>
      <p className="muted">{t('sources.lead')}</p>
      <h2>{t('sources.content')}</h2>
      <ul>
        {content.map((k) => (
          <li key={k}>{t(`sources.${k}`)}</li>
        ))}
      </ul>
      <h2>{t('sources.data')}</h2>
      <ul>
        <li>{t('sources.naturalEarth')}</li>
      </ul>
      <h2>{t('sources.code')}</h2>
      <p>{t('sources.license')}</p>
      <p>
        <a href={REPO_URL} rel="noopener" target="_blank">
          {t('sources.repo')}
        </a>
      </p>
    </div>
  );
}
