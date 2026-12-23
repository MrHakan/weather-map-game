import { useState } from 'react';
import { makeQuestion, pickSkills } from '../game/questions/make';
import { SKILLS, type Question, type Skill } from '../game/questions/types';
import { randomSeed, Rng } from '../sim/rng';
import { useStore } from '../game/store';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { Okta } from '../ui/parts';
import { Backdrop } from './Backdrop';
import { Round } from './Round';

const COUNT = 8;

function build(pool: readonly Skill[]): { id: number; skills: Skill[]; questions: (() => Question)[] } {
  const seed = randomSeed();
  const skills = pickSkills(new Rng(seed), COUNT, useStore.getState().skills, pool);
  return { id: seed, skills, questions: skills.map((s, i) => () => makeQuestion(s, seed * 10 + i)) };
}

export default function Practice() {
  const t = useT();
  const levels = useStore((s) => s.skills);
  const [run, setRun] = useState<ReturnType<typeof build> | null>(null);
  const [pool, setPool] = useState<readonly Skill[]>(SKILLS);
  const [result, setResult] = useState<number[] | null>(null);

  const start = (p: readonly Skill[]) => {
    setPool(p);
    setResult(null);
    setRun(build(p));
  };

  if (run && !result) return <Round key={run.id} questions={run.questions} tag={t(pool.length === 1 ? `skills.${pool[0]}` : 'practice.title')} onFinish={setResult} />;

  if (run && result) {
    const avg = Math.round(result.reduce((a, b) => a + b, 0) / result.length);
    return (
      <Backdrop seed={7} tag={t('practice.done')}>
        <p className="big-score" data-testid="round-score">
          <Okta points={avg} size={52} />
          {t('common.outOf', { n: avg, max: 100 })}
        </p>
        <ul className="marks">
          {result.map((p, i) => (
            <li key={i}>
              <Okta points={p} />
              <span>{t(`skills.${run.skills[i]}`)}</span>
              <b>{p}</b>
            </li>
          ))}
        </ul>
        <div className="row">
          <button type="button" className="btn is-main" onClick={() => start(pool)} data-testid="again">
            {t('practice.again')}
          </button>
          <button type="button" className="btn" onClick={() => setRun(null)}>
            {t('practice.pick')}
          </button>
        </div>
      </Backdrop>
    );
  }

  return (
    <Backdrop seed={3} tag={t('practice.title')}>
      <p>{t('practice.lead')}</p>
      <button type="button" className="btn is-main is-wide" onClick={() => start(SKILLS)} data-testid="start-mixed">
        {t('practice.mixed')}
        <Icon name="next" />
      </button>
      <h3>{t('practice.one')}</h3>
      <ul className="skills">
        {SKILLS.map((s) => (
          <li key={s}>
            <button type="button" onClick={() => start([s])} data-testid={`skill-${s}`}>
              <Okta points={(levels[s]?.level ?? 0) * 100} />
              <span>{t(`skills.${s}`)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="small">{t('practice.okta')}</p>
    </Backdrop>
  );
}
