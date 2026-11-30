const WAKE_WORDS = ["saarthi", "sarthi", "saarti"];

// Order matters: first match wins. "message" comes before "call".
const INTENTS = {
  start_shift: ["shift shuru", "start shift", "shift start"],
  message:     ["tell customer", "tell the customer", "message", "bolo", "heli", "sollu"],
  call:        ["call", "phone", "kar", "kare", "maadu"],
  repeat:      ["repeat", "again", "phir se", "matte", "thirumba"],
  cancel:      ["cancel", "stop", "ruko", "बंद", "ನಿಲ್ಲಿಸು"],
  yes:         ["yes", "haan", "houdu", "aam"],
  no:          ["no", "nahin", "illa", "illai"],
};

// Latin words must match whole words ("no" must not match "know").
const hasWord = (text, w) =>
  /^[a-z ]+$/.test(w) ? new RegExp(`\\b${w}\\b`).test(text) : text.includes(w);

export function stripWakeWord(text) {
  const t = text.toLowerCase().trim();
  const w = WAKE_WORDS.find((w) => t.startsWith(w));
  return { heardWake: Boolean(w), rest: w ? t.slice(w.length).replace(/^[,\s]+/, "") : t };
}

export function parseIntent(text) {
  for (const [intent, words] of Object.entries(INTENTS)) {
    if (words.some((w) => hasWord(text, w))) return intent;
  }
  return "unknown"; // TODO (Step 3): fuzzy matching
}
