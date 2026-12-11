import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { PressureSystem, Trough } from '../sim/pressureField';
import type { Front } from '../sim/fronts';

const Chart3D = lazy(() => import('../scene3d/Chart3D'));

export type ViewMode = '2d' | '3d';

export function ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (m: ViewMode) => void }) {
  const { t } = useTranslation();
  return (
    <div className="seg" role="group" aria-label={t('view.tilt')}>
      <button type="button" className={mode === '2d' ? 'is-on' : ''} aria-pressed={mode === '2d'} onClick={() => onChange('2d')} data-testid="view-2d">
        {t('view.flat')}
      </button>
      <button type="button" className={mode === '3d' ? 'is-on' : ''} aria-pressed={mode === '3d'} onClick={() => onChange('3d')} data-testid="view-3d">
        {t('view.tilt')}
      </button>
    </div>
  );
}

export interface ChartStageProps {
  mode: ViewMode;
  systems: PressureSystem[];
  troughs?: Trough[];
  fronts?: Front[];
  /** the 2D chart */
  children: ReactNode;
}

export function ChartStage({ mode, systems, troughs, fronts, children }: ChartStageProps) {
  const { t } = useTranslation();
  return (
    <div className="stage">
      {mode === '2d' ? (
        children
      ) : (
        <Suspense fallback={<div className="chart3d-fallback">{t('view.loading')}</div>}>
          <Chart3D systems={systems} troughs={troughs} fronts={fronts} />
        </Suspense>
      )}
    </div>
  );
}

export function useViewMode(): [ViewMode, (m: ViewMode) => void] {
  return useState<ViewMode>('2d');
}
