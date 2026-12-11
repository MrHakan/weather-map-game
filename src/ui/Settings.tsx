import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore, useCloudBaseMethod, type Lang } from '../game/store';
import { ROLES } from '../game/roles';
import type { CloudBaseMethod } from '../sim/cloudBase';
import { cloudBase } from '../sim/cloudBase';
import { useFormat } from './format';

export function LangSwitch() {
  const { t } = useTranslation();
  const lang = useStore((s) => s.lang);
  const setLang = useStore((s) => s.setLang);
  const langs: Lang[] = ['tr', 'en'];
  return (
    <div className="seg seg-small" role="group" aria-label={t('common.language')}>
      {langs.map((l) => (
        <button key={l} type="button" className={lang === l ? 'is-on' : ''} aria-pressed={lang === l} onClick={() => setLang(l)} data-testid={`lang-${l}`}>
          {t(`lang.${l}`)}
        </button>
      ))}
    </div>
  );
}

export function CloudBaseCalc() {
  const { t } = useTranslation();
  const method = useCloudBaseMethod();
  const f = useFormat();
  const [temp, setTemp] = useState(18);
  const [dew, setDew] = useState(8);
  const r = cloudBase(temp, dew, method);
  return (
    <div className="calc">
      <h3>{t('settings.calc')}</h3>
      <div className="calc-row">
        <label>
          {t('settings.calcT')}
          <input type="number" value={temp} step={1} onChange={(e) => setTemp(Number(e.target.value))} data-testid="calc-t" />
        </label>
        <label>
          {t('settings.calcTd')}
          <input type="number" value={dew} step={1} onChange={(e) => setDew(Number(e.target.value))} data-testid="calc-td" />
        </label>
      </div>
      <dl className="calc-out" data-testid="calc-out">
        {r.phakFt !== undefined && (
          <>
            <dt>{t('ch2.learn.phak')}</dt>
            <dd>{f.heightFt(r.phakFt)}</dd>
          </>
        )}
        {r.mgmFt !== undefined && (
          <>
            <dt>{t('ch2.learn.mgm')}</dt>
            <dd>{f.heightFt(r.mgmFt)}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const role = useStore((s) => s.role);
  const setRole = useStore((s) => s.setRole);
  const cb = useStore((s) => s.cloudBase);
  const setCb = useStore((s) => s.setCloudBase);
  const reset = useStore((s) => s.resetProgress);
  const [cleared, setCleared] = useState(false);
  const options: { v: CloudBaseMethod | null; label: string }[] = [
    { v: null, label: t('settings.cbDefault') },
    { v: 'phak', label: t('settings.cbPhak') },
    { v: 'mgm', label: t('settings.cbMgm') },
    { v: 'both', label: t('settings.cbBoth') },
  ];
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()} data-testid="settings">
        <div className="modal-head">
          <h2 id="settings-title">{t('settings.title')}</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose} data-testid="settings-close">
            {t('common.close')}
          </button>
        </div>
        <section>
          <h3>{t('settings.role')}</h3>
          <div className="seg seg-wrap">
            {ROLES.map((r) => (
              <button key={r} type="button" className={role === r ? 'is-on' : ''} aria-pressed={role === r} onClick={() => setRole(r)} data-testid={`set-role-${r}`}>
                {t(`roles.${r}.name`)}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3>{t('settings.language')}</h3>
          <LangSwitch />
        </section>
        <section>
          <h3>{t('settings.cloudBase')}</h3>
          <div className="seg seg-wrap">
            {options.map((o) => (
              <button key={o.label} type="button" className={cb === o.v ? 'is-on' : ''} aria-pressed={cb === o.v} onClick={() => setCb(o.v)} data-testid={`cb-${o.v ?? 'default'}`}>
                {o.label}
              </button>
            ))}
          </div>
          <p className="muted">{t('settings.cbExplain')}</p>
          <p className="src">
            {t('common.source', { src: t('settings.cbSrcPhak') })} · {t('common.source', { src: t('settings.cbSrcMgm') })}
          </p>
          <CloudBaseCalc />
        </section>
        <section>
          <button
            type="button"
            className="btn"
            onClick={() => {
              reset();
              setCleared(true);
            }}
          >
            {t('settings.reset')}
          </button>
          {cleared && <span className="muted"> {t('settings.resetDone')}</span>}
        </section>
      </div>
    </div>
  );
}
