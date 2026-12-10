import type { Piece, Segment, Ruby } from '../lib/types';
import type { FuriganaMode } from '../lib/store';

/** `at` identifie l'occurrence touchée : seule celle-ci est surlignée, même si la fiche revient ailleurs */
export type Selection =
  | { kind: 'vocab'; id: string; at: string }
  | { kind: 'grammar'; id: string; at: string }
  | { kind: 'kanji'; id: string; at: string };

interface Ctx { mode: FuriganaMode; known: Set<string> }

/** Caractères à fiche kanji (les kana et la ponctuation n'en ont pas) */
const IS_KANJI = /[㐀-䶿一-鿿々]/;

/** Contexte de sélection : fiche kanji ouverte au toucher, et occurrence active */
interface Pick { onKanji?: (s: Selection) => void; active?: Selection | null }

function showRt(r: Ruby, inVocab: boolean, { mode, known }: Ctx) {
  switch (mode) {
    case 'all': return true;
    case 'none': case 'hover': return false;
    case 'vocab': case 'vocab-hover': return inVocab;
    case 'unknown': return [...r.w].some(c => !known.has(c));
  }
}

/** Kanji avec furigana. Toucher un kanji ouvre sa fiche ; la lecture reste affichée ou masquée selon le réglage. */
function RubyEl({ r, show, at, pick }: { r: Ruby; show: boolean; at: string; pick: Pick }) {
  return (
    <ruby>
      {[...r.w].map((c, k) => {
        if (!IS_KANJI.test(c) || !pick.onKanji) return <span key={k}>{c}</span>;
        const key = `${at}:${k}`;
        const open = (e: Event) => { e.stopPropagation(); pick.onKanji!({ kind: 'kanji', id: c, at: key }); };
        return (
          <span key={k} class={`kj ${pick.active?.at === key ? 'active' : ''}`} role="button" tabIndex={0}
            aria-label={`Fiche du kanji ${c}`} data-kanji={c}
            onClick={open}
            onKeyDown={(e) => { if (e.key === 'Enter') open(e); }}>{c}</span>
        );
      })}
      <rt class={show ? '' : 'hidden-rt'}>{r.r}</rt>
    </ruby>
  );
}

const renderPieces = (parts: Piece[], inVocab: boolean, ctx: Ctx, base: string, pick: Pick) =>
  parts.map((p, j) => typeof p === 'string'
    ? <span key={j}>{p}</span>
    : <RubyEl key={j} r={p} show={showRt(p, inVocab, ctx)} at={`${base}:${j}`} pick={pick} />);

interface Props {
  segs: Segment[];
  mode: FuriganaMode;
  known: Set<string>;
  onSelect?: (s: Selection) => void;
  active?: Selection | null;
  /** Préfixe unique de ce bloc de texte (paragraphe, titre…) */
  loc?: string;
}

export function JaText({ segs, mode, known, onSelect, active, loc = '' }: Props) {
  const ctx = { mode, known };
  const pick: Pick = { onKanji: onSelect, active };
  return (
    <>
      {segs.map((s, i) => {
        if (typeof s === 'string') return <span key={i}>{s}</span>;
        if ('w' in s) return <RubyEl key={i} r={s} show={showRt(s, false, ctx)} at={`${loc}:${i}`} pick={pick} />;
        const at = `${loc}:${i}`;
        const cls = ['link', s.v && 'vocab', s.g && 'grammar', active?.at === at && 'active',
        ].filter(Boolean).join(' ');
        return (
          <span
            key={i}
            class={cls}
            role="button"
            tabIndex={0}
            onClick={() => {
              if (!s.v) return onSelect?.({ kind: 'grammar', id: s.g!, at });
              onSelect?.({ kind: 'vocab', id: s.v, at });
            }}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLElement).click(); }}
          >
            {renderPieces(s.parts, !!s.v, ctx, at, pick)}
          </span>
        );
      })}
    </>
  );
}
