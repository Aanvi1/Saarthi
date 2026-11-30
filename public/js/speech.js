const CODES = { en: "en-IN", hi: "hi-IN", kn: "kn-IN", ta: "ta-IN" };
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

export const speechSupported = () => Boolean(SR);

// onEnd runs when speaking finishes (or at once if speech is unavailable).
// opts: { rate, volume } so the app can speak louder and slower in noise.
export function speak(text, lang = "en", onEnd = () => {}, opts = {}) {
  if (!("speechSynthesis" in window)) return onEnd();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = CODES[lang];
  u.rate = opts.rate ?? 0.9;
  u.volume = opts.volume ?? 0.8;
  u.onend = onEnd;
  u.onerror = onEnd;
  speechSynthesis.speak(u);
}

// Listens once. Calls onResult(transcript, confidence).
export function listen(lang, { onResult, onError, onEnd }) {
  const rec = new SR();
  rec.lang = CODES[lang];
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (e) => {
    const best = e.results[0][0];
    onResult(best.transcript, best.confidence);
  };
  rec.onerror = (e) => onError(e.error);
  rec.onend = onEnd;
  rec.start();
  return rec;
}