import { useEffect, useState } from 'preact/hooks';
import type { Question } from '../lib/types';
import { useQuizResults, type FuriganaMode } from '../lib/store';
import { JaText } from './JaText';
import { recordQuiz } from '../lib/activity';

/** Questions de compréhension en fin de texte : un choix par question, correction immédiate. */
export function Quiz({ textId, questions, mode, known }: {
  textId: string; questions: Question[]; mode: FuriganaMode; known: Set<string>;
}) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [results, setResults] = useQuizResults();
  useEffect(() => setAnswers(questions.map(() => null)), [textId]);

  const done = answers.every(a => a !== null);
  const score = answers.filter((a, i) => a === questions[i].answer).length;
  const last = results[textId];

  const choose = (qi: number, ci: number) => {
    if (answers[qi] !== null) return;
    const next = answers.map((a, i) => (i === qi ? ci : a));
    setAnswers(next);
    if (next.every(a => a !== null)) {
      const s = next.filter((a, i) => a === questions[i].answer).length;
      const at = Date.now();
      setResults({ ...results, [textId]: { score: s, total: questions.length, at } });
      recordQuiz({ textId, at, score: s, total: questions.length, answers: next.map((a, i) => a === questions[i].answer) });
    }
  };

  return (
    <section class="quiz" aria-labelledby="quiz-title">
      <h2 id="quiz-title"><span lang="ja" class="ja"><ruby>確認<rt>かくにん</rt></ruby>クイズ</span></h2>
      <p class="muted small">
        As-tu compris le texte ? Réponds sans la traduction.
        {last && !done && <> Dernier résultat : {last.score}/{last.total}.</>}
      </p>
      <ol class="quiz-list">
        {questions.map((q, qi) => {
          const a = answers[qi];
          return (
            <li key={`${textId}-${qi}`} class="quiz-q">
              <p lang="ja" class="ja quiz-question"><JaText segs={q.q} mode={mode} known={known} /></p>
              <div class="quiz-choices">
                {q.choices.map((c, ci) => {
                  const state = a === null ? '' : ci === q.answer ? 'right' : ci === a ? 'wrong' : 'dim';
                  return (
                    <button key={ci} class={`quiz-choice ${state}`} lang="ja" disabled={a !== null && state === 'dim'}
                      aria-pressed={a === ci} onClick={() => choose(qi, ci)}>
                      <span class="quiz-mark" aria-hidden="true">{state === 'right' ? '○' : state === 'wrong' ? '×' : ''}</span>
                      <span class="quiz-text"><JaText segs={c} mode={mode} known={known} /></span>
                    </button>
                  );
                })}
              </div>
              {a !== null && (
                <p class={`quiz-feedback ${a === q.answer ? 'ok' : 'ko'}`}>
                  <b>{a === q.answer ? 'Bonne réponse.' : 'Pas tout à fait.'}</b>{q.fr && <> {q.fr}</>}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {done && (
        <div class="quiz-score">
          <span><b>{score}/{questions.length}</b> {score === questions.length ? 'Parfait !' : 'bonnes réponses'}</span>
          <button class="btn" onClick={() => setAnswers(questions.map(() => null))}>Recommencer</button>
        </div>
      )}
    </section>
  );
}
