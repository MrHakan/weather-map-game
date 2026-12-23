import { useState } from 'react';
import { useStore, type Lang, type MotionPref, type ThemePref } from '../game/store';
import { ROLES } from '../game/roles';
import { useT } from '../i18n';
import { Drawer } from '../ui/Drawer';
import { Seg } from '../ui/parts';

export function LangSwitch() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const set = useStore((s) => s.set);
  return <Seg label={t('settings.language')} value={lang} onChange={(l: Lang) => set({ lang: l })} testId="lang" options={[{ v: 'tr', label: t('lang.tr') }, { v: 'en', label: t('lang.en') }]} />;
}

export function RoleSwitch() {
  const t = useT();
  const role = useStore((s) => s.role);
  const set = useStore((s) => s.set);
  return <Seg label={t('settings.role')} value={role} onChange={(r) => set({ role: r })} testId="role" options={ROLES.map((r) => ({ v: r, label: t(`roles.${r}.name`) }))} />;
}

export function Settings({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const [ask, setAsk] = useState(false);
  const cb = s.cloudBase ?? 'auto';
  return (
    <Drawer title={t('settings.title')} onClose={onClose} testId="settings">
      <section>
        <h3>{t('settings.role')}</h3>
        <RoleSwitch />
        <p className="small">{t(`roles.${s.role ?? 'public'}.units`)}</p>
      </section>
      <section>
        <h3>{t('settings.language')}</h3>
        <LangSwitch />
      </section>
      <section>
        <h3>{t('settings.theme')}</h3>
        <Seg label={t('settings.theme')} value={s.theme} onChange={(theme: ThemePref) => s.set({ theme })} testId="theme" options={(['auto', 'day', 'night'] as const).map((v) => ({ v, label: t(`settings.theme_${v}`) }))} />
      </section>
      <section>
        <h3>{t('settings.motion')}</h3>
        <Seg label={t('settings.motion')} value={s.motion} onChange={(motion: MotionPref) => s.set({ motion })} testId="motion" options={(['auto', 'on', 'off'] as const).map((v) => ({ v, label: t(`settings.motion_${v}`) }))} />
        <p className="small">{t('settings.motionHint')}</p>
      </section>
      <section>
        <h3>{t('settings.cloudBase')}</h3>
        <Seg label={t('settings.cloudBase')} value={cb} onChange={(v: 'auto' | 'phak' | 'mgm' | 'both') => s.set({ cloudBase: v === 'auto' ? null : v })} testId="cb" options={(['auto', 'phak', 'mgm', 'both'] as const).map((v) => ({ v, label: t(`settings.cb_${v}`) }))} />
        <p className="small">{t('settings.cbHint')}</p>
      </section>
      <section>
        <h3>{t('settings.progress')}</h3>
        {ask ? (
          <div className="row">
            <button type="button" className="btn is-main" onClick={() => { s.reset(); setAsk(false); }} data-testid="reset-yes">
              {t('settings.resetYes')}
            </button>
            <button type="button" className="btn" onClick={() => setAsk(false)}>
              {t('settings.resetNo')}
            </button>
          </div>
        ) : (
          <button type="button" className="btn" onClick={() => setAsk(true)} data-testid="reset-progress">
            {t('settings.reset')}
          </button>
        )}
      </section>
    </Drawer>
  );
}
