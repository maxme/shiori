import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Text } from './types';
import { loadText } from './text';
import { useValidated } from './store';
import { dayKey, useActivity } from './activity';
import { dueReviews } from './review';

/** Textes ayant au moins un paragraphe coché ; null pendant le chargement */
export function useValidatedTexts(): Text[] | null {
  const [validated] = useValidated();
  const [texts, setTexts] = useState<Text[] | null>(null);
  const key = Object.keys(validated).filter(id => validated[id]?.length).sort().join('|');
  useEffect(() => {
    let alive = true;
    void Promise.all((key ? key.split('|') : []).map(id => loadText(id).catch(() => null)))
      .then(list => { if (alive) setTexts(list.filter((t): t is Text => !!t)); });
    return () => { alive = false; };
  }, [key]);
  return texts;
}

/** Paragraphes à relire aujourd'hui ; null pendant le chargement */
export function useDueReviews() {
  const texts = useValidatedTexts();
  const [validated] = useValidated();
  const [activity] = useActivity();
  const due = useMemo(() => texts && dueReviews(texts, validated, activity, dayKey()), [texts, validated, activity]);
  return { texts, due };
}
