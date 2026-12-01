/**
 * Nettoyage d'une page web copiée (HTML) avant de l'envoyer à un LLM :
 * on garde le texte de l'article, ses titres et ses images (URL https absolue),
 * et on retire le reste (scripts, menus, publicités, liens liés, partages, pieds de page…).
 * Sortie : une forme texte compacte, proche du Markdown (titres en « ## », images « ![alt](url) »).
 * Tourne dans le navigateur (DOMParser).
 */

const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME', 'OBJECT', 'EMBED', 'CANVAS', 'VIDEO', 'AUDIO',
  'NAV', 'ASIDE', 'FOOTER', 'HEADER', 'FORM', 'BUTTON', 'SELECT', 'INPUT', 'TEXTAREA', 'LINK', 'META', 'SOURCE',
]);

/** Fragments de class/id qui signalent du contenu annexe (pub, affiliation, partage, articles liés…) */
const JUNK = [
  'adcontent', 'adcontainer', 'adslot', 'banner', 'affiliate', 'commonparts', 'share', 'sns', 'related',
  'recommend', 'ranking', 'profile', 'breadcrumb', 'comment', 'cookie', 'newsletter', 'sidebar', 'popular',
  'ftc_', 'taglist', 'pagination', 'footer',
];

const BLOCK = new Set(['DIV', 'P', 'SECTION', 'ARTICLE', 'MAIN', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'FIGURE', 'FIGCAPTION', 'TABLE', 'TR', 'TD', 'TH', 'DL', 'DT', 'DD']);
const HEADING = /^H[1-6]$/;

export interface CleanResult { text: string; before: number; after: number; images: number }

export function cleanHtml(html: string): CleanResult {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines: string[] = [];
  const seenImg = new Set<string>();
  let cur = '';
  let images = 0;

  const flush = () => {
    for (const l of cur.split('\n')) {
      const t = l.replace(/\s+/g, ' ').trim();
      if (t) lines.push(t);
    }
    cur = '';
  };
  const isJunk = (el: Element) => {
    const k = `${el.getAttribute('class') ?? ''} ${el.id ?? ''}`.toLowerCase();
    return JUNK.some(j => k.includes(j));
  };

  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) { cur += (node.textContent ?? '').replace(/\s+/g, ' '); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName;
    if (SKIP_TAGS.has(tag) || isJunk(el)) return;

    if (tag === 'IMG') {
      const src = el.getAttribute('src') ?? '';
      const alt = (el.getAttribute('alt') ?? '').replace(/\s+/g, ' ').trim();
      // seule une URL https absolue est gardée ; les images relatives ou data: sont omises
      if (/^https:\/\/\S+$/.test(src) && !seenImg.has(src)) {
        seenImg.add(src);
        images++;
        flush();
        lines.push(`![${alt}](${src})`);
      }
      return;
    }
    if (tag === 'BR') { cur += '\n'; return; }

    if (HEADING.test(tag)) {
      flush();
      const start = lines.length;
      el.childNodes.forEach(walk);
      flush();
      if (lines.length > start) lines[start] = `## ${lines[start]}`;
      return;
    }

    const block = BLOCK.has(tag);
    if (block) flush();
    el.childNodes.forEach(walk);
    if (block) flush();
  };

  doc.body.childNodes.forEach(walk);
  flush();
  const text = lines.join('\n');
  return { text, before: html.length, after: text.length, images };
}
