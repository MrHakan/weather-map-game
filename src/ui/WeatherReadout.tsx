import { useTranslation } from 'react-i18next';
import { useFormat } from './format';
import { cloudBase, type CloudBaseMethod } from '../sim/cloudBase';
import type { PointWeather } from '../sim/weather';

/** Point weather in words: air mass, cloud base, cloud layers, precipitation, visibility. */
export function WeatherReadout({ w, method, testId }: { w: PointWeather; method: CloudBaseMethod; testId?: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const cb = cloudBase(w.tempC, w.dewC, method);
  return (
    <div className="wx-readout" data-testid={testId}>
      <b>{t(`wx.zone.${w.zone}`)}</b>
      <span>
        {t('wx.tempDew', { t: f.degC(w.tempC), td: f.degC(w.dewC) })}
        {cb.phakFt !== undefined && ` · ${t('wx.basePhak', { h: f.heightFt(cb.phakFt) })}`}
        {cb.mgmFt !== undefined && ` · ${t('wx.baseMgm', { h: f.heightFt(cb.mgmFt) })}`}
      </span>
      <span>
        {w.clouds.length
          ? w.clouds.map((c) => t('wx.layer', { type: t(`wx.cloud.${c.type}`), cover: t(`wx.cover.${c.cover}`), base: f.heightFt(c.base), top: f.heightFt(c.top) })).join('; ')
          : t('wx.noCloud')}
      </span>
      <span>
        {t(`wx.precip.${w.precip}`)} · {t('wx.vis', { v: w.visKm >= 10 ? t('wx.visGood') : f.distKmExact(w.visKm) })}
        {w.seaFog && ` · ${t('wx.seaFog')}`}
      </span>
    </div>
  );
}
