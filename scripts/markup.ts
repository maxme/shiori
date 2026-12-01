/**
 * Mini-langage de balisage pour écrire les textes rapidement.
 *
 *   漢字[よみ]         → furigana. La lecture s'applique à la suite de kanji
 *                        juste avant le crochet : 細[ほそ]い道[みち] → 細 + い + 道
 *   {…#id}             → groupe cliquable vers la fiche de vocabulaire « id »
 *   {…@id}             → groupe cliquable vers le point de grammaire « id »
 *   {…#vid@gid}        → les deux
 *
 * Exemple : {隊長[たいちょう]#taichou}と話[はな]す{と@to-cond}、
 */
import type { Piece, Segment } from '../src/lib/types.ts';

export const KANJI = /[㐀-䶿一-鿿豈-﫿々〆ヶ]/;

function parsePieces(src: string, ctx: string): Piece[] {
  const out: Piece[] = [];
  let buf = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '[') {
      const end = src.indexOf(']', i);
      if (end < 0) throw new Error(`« [ » non fermé dans : ${ctx}`);
      const reading = src.slice(i + 1, end);
      // suite de kanji en fin de buffer
      let j = buf.length;
      while (j > 0 && KANJI.test(buf[j - 1])) j--;
      const base = buf.slice(j);
      if (!base) throw new Error(`Lecture [${reading}] sans kanji avant, dans : ${ctx}`);
      if (j > 0) out.push(buf.slice(0, j));
      out.push({ w: base, r: reading });
      buf = '';
      i = end + 1;
    } else {
      buf += c;
      i++;
    }
  }
  if (buf) out.push(buf);
  return out;
}

export function parseMarkup(src: string): Segment[] {
  const out: Segment[] = [];
  let i = 0;
  let plain = '';
  const flush = () => { if (plain) { out.push(...parsePieces(plain, src)); plain = ''; } };
  while (i < src.length) {
    if (src[i] === '{') {
      const end = src.indexOf('}', i);
      if (end < 0) throw new Error(`« { » non fermé dans : ${src}`);
      flush();
      const inner = src.slice(i + 1, end);
      const m = inner.match(/^(.*?)((?:[#@][\w-]+)+)$/s);
      if (!m) throw new Error(`Groupe {${inner}} sans #id ni @id dans : ${src}`);
      const link: { v?: string; g?: string; parts: Piece[] } = { parts: parsePieces(m[1], src) };
      for (const tag of m[2].match(/[#@][\w-]+/g)!) {
        if (tag[0] === '#') link.v = tag.slice(1); else link.g = tag.slice(1);
      }
      out.push(link);
      i = end + 1;
    } else {
      plain += src[i++];
    }
  }
  flush();
  return out;
}

/** Texte japonais brut (sans furigana) — pour l'audio et les vérifications */
export function plainText(segs: Segment[]): string {
  return segs.map(s => typeof s === 'string' ? s : 'parts' in s
    ? s.parts.map(p => typeof p === 'string' ? p : p.w).join('')
    : s.w).join('');
}
