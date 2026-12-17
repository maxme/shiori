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
const isFirefox = typeof navigator !== 'undefined' && /Firefox\//.test(navigator.userAgent);

export function speak(text: string, rate = 0.85, onEnd?: () => void) {
  if (!ttsAvailable()) return;
  const synth = speechSynthesis;
  synth.cancel();
  synth.resume(); // Chrome peut laisser la synthèse en pause après un cancel
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP';
  u.rate = rate;
  const v = jaVoice();
  if (v) u.voice = v;
  current = u;
  const done = () => { if (current === u) { current = null; onEnd?.(); } };
  u.onend = done;
  u.onerror = done;
  // Chrome ignore souvent un speak() lancé juste après cancel() : on laisse la file se vider.
  // Firefox (bug 1522074) abandonne l'énoncé s'il suit un cancel() de trop près : délai plus long + resume().
  setTimeout(() => {
    if (current !== u) return;
    synth.speak(u);
    if (isFirefox) synth.resume();
  }, isFirefox ? 500 : 60);
}

export function stopSpeaking() {
  if (!ttsAvailable()) return;
  current = null;
  speechSynthesis.cancel();
}

if (ttsAvailable()) speechSynthesis.onvoiceschanged = () => { voice = undefined; };
