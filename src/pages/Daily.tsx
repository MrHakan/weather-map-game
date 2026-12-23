import { useMemo, useState } from 'react';
import { DAILY_COUNT, dailyQuestions, dayKey, dayNumber, markGlyph, streak } from '../game/daily';
import { hashSeed } from '../sim/rng';
import { useStore } from '../game/store';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { Okta } from '../ui/parts';
import { href } from '../ui/router';
import { Backdrop } from './Backdrop';
import { Round } from './Round';

export default function Daily() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const daily = useStore((s) => s.daily);
  const save = useStore((s) => s.finishDaily);
  const [key] = useState(() => dayKey());
  const [playing, setPlaying] = useState(false);
  const [copied, setCopied] = useState(false);
  const no = dayNumber(key);
  const marks = daily[key];
  const questions = useMemo(() => {
    let all: ReturnType<typeof dailyQuestions> | null = null;
    return Array.from({ length: DAILY_COUNT }, (_, i) => () => (all ??= dailyQuestions(key))[i]);
  }, [key]);
  const date = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${key}T12:00:00`));
  const tag = t('daily.tag', { n: no });

  if (playing && !marks) return <Round questions={questions} tag={tag} onFinish={(m) => save(key, m)} />;

  const total = marks?.reduce((a, b) => a + b, 0) ?? 0;
  const share = async () => {
    const text = `${t('app.name')} ${tag}\n${marks.map(markGlyph).join(' ')}  ${total}/${DAILY_COUNT * 100}\n${location.origin}${location.pathname}${href('daily')}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      }
    } catch {
      /* closed the share sheet, or no clipboard permission: nothing to do */
    }
  };

  return (
    <Backdrop seed={hashSeed('daily', key)} tag={tag}>
      <p className="soft">{date}</p>
      {marks ? (
        <>
          <p className="big-score" data-testid="daily-score">
            {t('common.outOf', { n: total, max: DAILY_COUNT * 100 })}
          </p>
          <p className="okta-row">
            {marks.map((m, i) => (
              <Okta key={i} points={m} size={40} />
            ))}
          </p>
          <p>{t('daily.done', { n: streak(daily) })}</p>
          <div className="row">
            <button type="button" className="btn is-main" onClick={() => void share()} data-testid="share">
              <Icon name="share" />
              {t(copied ? 'daily.copied' : 'daily.share')}
            </button>
            <a className="btn" href={href('practice')}>
              {t('practice.title')}
            </a>
          </div>
        </>
      ) : (
        <>
          <p>{t('daily.lead', { n: DAILY_COUNT })}</p>
          {streak(daily) > 0 && <p>{t('daily.streak', { n: streak(daily) })}</p>}
          <button type="button" className="btn is-main is-wide" onClick={() => setPlaying(true)} data-testid="start-daily">
            {t('daily.start')}
            <Icon name="next" />
          </button>
        </>
      )}
    </Backdrop>
  );
}
