import { useState } from 'preact/hooks';
import type { Piece, Segment, Ruby } from '../lib/types';
import type { FuriganaMode } from '../lib/store';

/** `at` identifie l'occurrence touchée : seule celle-ci est surlignée, même si la fiche revient ailleurs */
export type Selection = { kind: 'vocab'; id: string; sentence: string; at: string } | { kind: 'grammar'; id: string; at: string };

interface Ctx { mode: FuriganaMode; known: Set<string> }

function showRt(r: Ruby, inVocab: boolean, { mode, known }: Ctx) {
  switch (mode) {
    case 'all': return true;
    case 'none': case 'hover': return false;
    case 'vocab': case 'vocab-hover': return inVocab;
    case 'unknown': return [...r.w].some(c => !known.has(c));
  }
}

/** Kanji avec furigana. Si les furigana sont masqués, un tap les affiche. */
function RubyEl({ r, show, tappable }: { r: Ruby; show: boolean; tappable: boolean }) {
  const [peek, setPeek] = useState(false);
  const visible = show || peek;
  return (
    <ruby
      class={!show && tappable ? 'peekable' : undefined}
      onClick={!show && tappable ? (e) => { e.stopPropagation(); setPeek(p => !p); } : undefined}
    >
      {r.w}<rt class={visible ? '' : 'hidden-rt'}>{r.r}</rt>
    </ruby>
  );
}

const renderPieces = (parts: Piece[], inVocab: boolean, ctx: Ctx, tappable: boolean) =>
  parts.map((p, i) => typeof p === 'string'
    ? <span key={i}>{p}</span>
    : <RubyEl key={i} r={p} show={showRt(p, inVocab, ctx)} tappable={tappable} />);

interface Props {
  segs: Segment[];
  mode: FuriganaMode;
  known: Set<string>;
  sentence?: string;
  onSelect?: (s: Selection) => void;
  active?: Selection | null;
  /** Préfixe unique de ce bloc de texte (paragraphe, titre…) */
  loc?: string;
}

export function JaText({ segs, mode, known, sentence = '', onSelect, active, loc = '' }: Props) {
  const ctx = { mode, known };
  return (
    <>
      {segs.map((s, i) => {
        if (typeof s === 'string') return <span key={i}>{s}</span>;
        if ('w' in s) return <RubyEl key={i} r={s} show={showRt(s, false, ctx)} tappable />;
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
              // phrase qui contient le mot (pour le contexte dans Anki)
              const word = s.parts.map(p => typeof p === 'string' ? p : p.w).join('');
              const sent = sentence.split(/(?<=[。！？])/).find(x => x.includes(word))?.trim() ?? sentence;
              onSelect?.({ kind: 'vocab', id: s.v, sentence: sent, at });
            }}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLElement).click(); }}
          >
            {renderPieces(s.parts, !!s.v, ctx, false)}
          </span>
        );
      })}
    </>
  );
}
