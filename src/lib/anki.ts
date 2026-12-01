import type { SavedWord } from './store';

const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ').trim();

/**
 * Fichier texte importable dans Anki (Fichier → Importer).
 * Colonnes : Mot · Lecture · Français · Phrase · Source  — les en-têtes « # » configurent l'import.
 */
export function ankiTsv(words: SavedWord[]): string {
  const lines = [
    '#separator:tab',
    '#html:false',
    '#columns:Mot\tLecture\tFrançais\tPhrase\tSource\tTags',
    '#tags column:6',
    ...words.map(w => [w.word, w.reading, w.fr, w.sentence ?? '', w.textTitle, `jp-reader ${w.textId}`].map(clean).join('\t')),
  ];
  return lines.join('\n') + '\n';
}

export function download(filename: string, content: string, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
