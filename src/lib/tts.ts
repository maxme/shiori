/** Lecture audio via la synthèse vocale du navigateur (voix japonaise) */
let voice: SpeechSynthesisVoice | null | undefined;

function jaVoice(): SpeechSynthesisVoice | null {
  if (voice !== undefined && voice !== null) return voice;
  const voices = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').startsWith('ja'));
  // privilégie une voix premium / enhanced / améliorée, sinon la première voix japonaise
  voice = voices.find(v => /premium|enhanced|améliorée/i.test(v.name)) ?? voices[0] ?? null;
  return voice;
}

export const ttsAvailable = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

// Énoncé en cours : les événements d'un énoncé annulé (stop, remplacement) sont ignorés
let current: SpeechSynthesisUtterance | null = null;
let interrupted: (() => void) | null = null;
const isFirefox = typeof navigator !== 'undefined' && /Firefox\//.test(navigator.userAgent);

/**
 * Les voix en ligne de Chrome se coupent au bout d'une quinzaine de secondes, sans prévenir :
 * pour elles, on envoie une phrase à la fois. Les voix de l'appareil gardent le texte entier.
 */
const phrases = (text: string) => text.match(/[^。！？]+[。！？]*[」』）]*/g) ?? [text];

/** onEnd(true) : lu jusqu'au bout ; onEnd(false) : erreur, ou autre lecture lancée. Rien après stopSpeaking(). */
export function speak(text: string, rate = 0.85, onEnd?: (ok: boolean) => void) {
  if (!ttsAvailable()) return;
  interrupted?.(); // prévient le bouton « lecture en cours » que celle-ci prend sa place
  const synth = speechSynthesis;
  synth.cancel();
  synth.resume(); // Chrome peut laisser la synthèse en pause après un cancel
  const v = jaVoice();
  const queue = (v && !v.localService ? phrases(text) : [text]).map(part => {
    const u = new SpeechSynthesisUtterance(part);
    u.lang = 'ja-JP';
    u.rate = rate;
    if (v) u.voice = v;
    return u;
  });
  const last = queue[queue.length - 1];
  current = last;
  const done = (ok: boolean) => { if (current === last) { current = null; interrupted = null; onEnd?.(ok); } };
  interrupted = () => done(false);
  last.onend = () => done(true);
  for (const u of queue) u.onerror = () => done(false);
  // Chrome ignore souvent un speak() lancé juste après cancel() : on laisse la file se vider.
  // Firefox (bug 1522074) abandonne l'énoncé s'il suit un cancel() de trop près : délai plus long + resume().
  setTimeout(() => {
    if (current !== last) return;
    for (const u of queue) synth.speak(u);
    if (isFirefox) synth.resume();
  }, isFirefox ? 500 : 60);
}

export function stopSpeaking() {
  if (!ttsAvailable()) return;
  current = null;
  interrupted = null;
  speechSynthesis.cancel();
}

if (ttsAvailable()) speechSynthesis.onvoiceschanged = () => { voice = undefined; };
