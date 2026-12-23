// ===== Format final des textes (public/texts/*.json) =====

/** Kanji (ou groupe de kanji) avec sa lecture → <ruby> */
export interface Ruby { w: string; r: string }

/** Morceau de phrase : texte brut ou kanji+lecture */
export type Piece = string | Ruby;

/** Groupe cliquable : lien vers une fiche de vocabulaire (v) et/ou de grammaire (g) */
export interface Link { v?: string; g?: string; parts: Piece[] }

export type Segment = Piece | Link;

/** Illustration d'un texte importé depuis une page web (optionnelle) */
export interface Illustration { src: string; alt: string; fr?: string }

export interface Paragraph { ja: Segment[]; fr: string; images?: Illustration[] }

export interface Section { heading: { ja: Segment[]; fr: string }; paragraphs: Paragraph[] }

export interface VocabEntry {
  word: string;        // forme du dictionnaire, ex. 飛び降りる
  reading: string;     // ex. とびおりる
  fr: string;
  jlpt?: string | null; // "N3", "N2"… ou null si hors JLPT
  note?: string;
}

export interface GrammarExample { ja: string; fr: string }

export interface GrammarEntry {
  pattern: string;     // ex. 〜と
  level?: string;      // ex. N4
  fr: string;          // explication
  examples?: GrammarExample[];
}

/** Question de compréhension (QCM), en japonais avec furigana */
export interface Question {
  q: Segment[];
  choices: Segment[][];
  answer: number;       // index de la bonne réponse dans choices
  fr?: string;          // traduction de la question et explication de la réponse
}

export interface Text {
  id: string;
  title: { ja: string; fr: string };
  level: string;
  description?: string;
  source?: { label: string; url: string };
  vocab: Record<string, VocabEntry>;
  grammar: Record<string, GrammarEntry>;
  sections: Section[];
  questions?: Question[];
  importedAt?: number;  // présent pour un texte importé dans le navigateur
}

export interface LibraryEntry {
  id: string;
  title: { ja: string; fr: string };
  level: string;
  description?: string;
  vocabCount: number;
  paragraphCount: number;
  questionCount?: number;
  kanji?: string;       // kanji distincts des paragraphes
  imported?: boolean;
}

export const isRuby = (s: Segment): s is Ruby => typeof s === 'object' && 'w' in s;
export const isLink = (s: Segment): s is Link => typeof s === 'object' && 'parts' in s;
