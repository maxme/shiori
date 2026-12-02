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

export function speak(text: string, rate = 0.85, onEnd?: () => void) {
  if (!ttsAvailable()) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP';
  u.rate = rate;
  const v = jaVoice();
  if (v) u.voice = v;
  if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
  speechSynthesis.speak(u);
}

export function stopSpeaking() { if (ttsAvailable()) speechSynthesis.cancel(); }

if (ttsAvailable()) speechSynthesis.onvoiceschanged = () => { voice = undefined; };
