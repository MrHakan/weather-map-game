import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { href } from './router';

export type Tab = 'learn' | 'play';

export interface ChapterShellProps {
  n: number;
  title: string;
  tab: Tab;
  onTab: (t: Tab) => void;
  tools?: ReactNode;
  stage: ReactNode;
  panel: ReactNode;
}

export function ChapterShell({ n, title, tab, onTab, tools, stage, panel }: ChapterShellProps) {
  const { t } = useTranslation();
  return (
    <div className="chapter">
      <div className="chapter-bar">
        <a className="btn btn-ghost" href={href('home')}>
          {t('common.back')}
        </a>
        <div className="chapter-title">
          <span className="eyebrow">{t('home.chapterN', { n })}</span>
          <h1>{title}</h1>
        </div>
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'learn'} className={tab === 'learn' ? 'is-on' : ''} onClick={() => onTab('learn')} data-testid="tab-learn">
            {t('common.learn')}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'play'} className={tab === 'play' ? 'is-on' : ''} onClick={() => onTab('play')} data-testid="tab-play">
            {t('common.play')}
          </button>
        </div>
        {tools}
      </div>
      <div className="chapter-body">
        <div className="chapter-stage">{stage}</div>
        <aside className="panel" aria-live="polite">
          {panel}
        </aside>
      </div>
    </div>
  );
}
