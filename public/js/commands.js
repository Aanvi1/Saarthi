import { tokens, lev } from "./landmarks.js";

const WAKE_WORDS = ["saarthi", "sarthi", "saarti", "sarathi", "सारथी", "ಸಾರಥಿ", "சாரதி"];

// Order matters: first match wins. Includes Hindi, Kannada and Tamil words.
const INTENTS = {
  start_shift: ["shift shuru", "start shift", "shift start", "शिफ्ट शुरू", "ಶಿಫ್ಟ್ ಶುರು"],
  message:     ["tell customer", "tell the customer", "message", "bolo", "heli", "sollu",
                "बोलो", "मैसेज", "ಹೇಳು", "ಮೆಸೇಜ್", "சொல்லு"],
  call:        ["call", "phone", "kar", "kare", "maadu", "कॉल", "फोन", "ಕರೆ", "ಫೋನ್", "கால்"],
  repeat:      ["repeat", "again", "phir se", "matte", "thirumba", "फिर से", "ಮತ್ತೆ", "மறுபடி"],
  cancel:      ["cancel", "stop", "ruko", "रुको", "बंद", "ನಿಲ್ಲಿಸು", "நிறுத்து"],
  yes:         ["yes", "haan", "houdu", "aam", "हाँ", "हां", "ಹೌದು", "ஆம்"],
  no:          ["no", "nahin", "nahi", "illa", "illai", "नहीं", "ಇಲ್ಲ", "இல்லை"],
};

// Latin words must match whole words ("no" must not match "know").
const hasWord = (text, w) =>
  /^[a-z ]+$/.test(w) ? new RegExp(`\\b${w}\\b`).test(text) : text.includes(w);

export function stripWakeWord(text) {
  const t = text.toLowerCase().trim();
  const w = WAKE_WORDS.find((w) => t.startsWith(w));
  return { heardWake: Boolean(w), rest: w ? t.slice(w.length).replace(/^[,\s]+/, "") : t };
}

// Exact keyword first. Then a close spelling (accent or misrecognition) counts as a "fuzzy" match.
export function matchIntent(text) {
  for (const [intent, words] of Object.entries(INTENTS)) {
    if (words.some((w) => hasWord(text, w))) return { intent, fuzzy: false };
  }
  const toks = tokens(text).filter((t) => t.length >= 4);
  for (const [intent, words] of Object.entries(INTENTS)) {
    const singles = words.filter((w) => /^[a-z]{4,}$/.test(w));
    if (toks.some((t) => singles.some((w) => lev(t, w) <= (w.length >= 7 ? 2 : 1)))) {
      return { intent, fuzzy: true };
    }
  }
  return { intent: "unknown", fuzzy: false };
}

export const parseIntent = (text) => matchIntent(text).intent;

// Which languages appear in this utterance? More than one means mixed speech.
const SCRIPTS = [["hi", /[\u0900-\u097F]/], ["kn", /[\u0C80-\u0CFF]/], ["ta", /[\u0B80-\u0BFF]/]];
const ROMAN = {
  hi: ["ko", "bolo", "hai", "mein", "karo", "paanch", "nahin", "haan", "phir"],
  kn: ["maadu", "heli", "ide", "alli", "nanu", "houdu", "illa", "matte"],
  ta: ["sollu", "irukku", "naan", "aam", "illai", "thirumba"],
};
const ENGLISH = ["tell", "customer", "signal", "call", "the", "minutes", "minute", "stuck", "traffic", "parking", "rain", "reaching", "gate"];

export function detectLanguage(text) {
  const toks = tokens(text);
  const found = new Set();
  for (const [lang, re] of SCRIPTS) if (re.test(text)) found.add(lang);
  for (const [lang, words] of Object.entries(ROMAN)) if (words.some((w) => toks.includes(w))) found.add(lang);
  if (ENGLISH.some((w) => toks.includes(w))) found.add("en");
  return [...found];
}