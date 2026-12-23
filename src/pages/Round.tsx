import { useMemo, useState, type ReactNode } from 'react';
import type { Question } from '../game/questions/types';
import { useT } from '../i18n';
import { Barb } from '../ui/parts';
import { QuestionView } from './QuestionView';

/** A run of questions with a wind barb that grows a feather for each answer. */
export function Round({ questions, tag, onFinish }: { questions: (() => Question)[]; tag: ReactNode; onFinish: (marks: number[]) => void }) {
  const t = useT();
  const [marks, setMarks] = useState<number[]>([]);
  const i = Math.min(marks.length, questions.length - 1);
  const q = useMemo(() => questions[i](), [questions, i]);
  const last = i === questions.length - 1;
  return (
    <QuestionView
      q={q}
      tag={tag}
      header={
        <div className="progress" data-testid="progress">
          <Barb total={questions.length} done={marks.length} label={t('common.progress', { n: i + 1, total: questions.length })} />
          <span>{t('common.progress', { n: i + 1, total: questions.length })}</span>
        </div>
      }
      nextLabel={last ? t('common.finish') : undefined}
      onDone={(p) => {
        const next = [...marks, p];
        if (last) onFinish(next);
        else setMarks(next);
      }}
    />
  );
}
