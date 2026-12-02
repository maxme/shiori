/** Polices japonaises proposées (Google Fonts), chargées à la demande */
export type JaFont = 'mincho' | 'gothic' | 'maru' | 'klee' | 'ud';

export interface FontDef { id: JaFont; label: string; desc: string; family: string; css: string; fallback: string }

const SERIF = '"Hiragino Mincho ProN", "Yu Mincho", serif';
const SANS = '"Hiragino Sans", "Yu Gothic", sans-serif';

export const FONTS: FontDef[] = [
  { id: 'mincho', label: '明朝 Mincho', desc: 'Style livre et roman, classique', family: 'Noto Serif JP', css: 'Noto+Serif+JP:wght@400;600', fallback: SERIF },
  { id: 'gothic', label: 'ゴシック Gothique', desc: 'Sans empattement, net, comme sur le web', family: 'Noto Sans JP', css: 'Noto+Sans+JP:wght@400;600', fallback: SANS },
  { id: 'maru', label: '丸ゴシック Arrondie', desc: 'Douce, très lisible sur écran', family: 'Zen Maru Gothic', css: 'Zen+Maru+Gothic:wght@400;500', fallback: SANS },
  { id: 'klee', label: '手書き Manuscrite', desc: 'Tracé à la main, montre bien la forme des kanji', family: 'Klee One', css: 'Klee+One:wght@400;600', fallback: SERIF },
  { id: 'ud', label: 'UD Lisibilité', desc: 'Conçue pour distinguer les caractères proches', family: 'BIZ UDPGothic', css: 'BIZ+UDPGothic:wght@400;700', fallback: SANS },
];

export const fontDef = (id: JaFont | undefined) => FONTS.find(f => f.id === id) ?? FONTS[0];
export const fontStack = (f: FontDef) => `"${f.family}", ${f.fallback}`;

function addLink(id: string, href: string) {
  if (document.getElementById(id)) return;
  const l = document.createElement('link');
  l.id = id; l.rel = 'stylesheet'; l.href = href;
  document.head.appendChild(l);
}

/** Serif latine éditoriale pour les titres (Newsreader) ; repli sur les serifs système hors ligne */
export function loadUiFonts() {
  addLink('font-ui-serif', 'https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400..700;1,6..72,400..600&display=swap');
}

/** Charge la police complète (sous-ensembles unicode-range : seuls les caractères affichés sont téléchargés) */
export function loadFont(f: FontDef) {
  addLink('font-' + f.id, `https://fonts.googleapis.com/css2?family=${f.css}&display=swap`);
}

/** Charge seulement les glyphes d'un échantillon, pour les aperçus des réglages */
export function loadPreview(f: FontDef, sample: string) {
  addLink('font-preview-' + f.id, `https://fonts.googleapis.com/css2?family=${f.css}&text=${encodeURIComponent(sample)}&display=swap`);
}
