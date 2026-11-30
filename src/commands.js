import { tokens, lev } from "./landmarks.js";

const WAKE_WORDS = ["saarthi", "sarthi", "saarti", "sarathi", "saar thi", "sar thi", "saarati", "सारथि", "सारथी", "ಸಾರಥಿ", "ಸಾರತಿ", "சாரதி", "சார்த்தி"];

// Order matters: first match wins. Includes Hindi, Kannada and Tamil words.
const INTENTS = {
  help: ["help", "show options", "मदद", "ಸಹಾಯ", "உதவி"],
  end_call: ["end call", "hang up", "कॉल काटो", "ಕರೆ ಮುಗಿಸು", "அழைப்பை முடி"],
  answer: ["answer", "pick up", "कॉल उठाओ", "उठाओ", "ಕರೆ ಸ್ವೀಕರಿಸು", "ಸ್ವೀಕರಿಸಿ", "அழைப்பை ஏற்று", "ஏற்று"],
  defer: ["quick reply", "i'm riding", "im riding", "बाद में कॉल", "ನಂತರ ಕರೆ", "பிறகு அழை"],
  summary: ["how many orders", "shift summary", "earnings", "कमाई", "ಗಳಿಕೆ", "வருமானம்"],
  riding: ["riding mode", "राइडिंग मोड", "ಸವಾರಿ ಮೋಡ್", "சவாரி முறை"],
  stop_listening: ["stop listening", "सुनना बंद", "ಕೇಳುವುದನ್ನು ನಿಲ್ಲಿಸು", "கேட்பதை நிறுத்து"],
  demo_message: ["simulate customer message", "demo message", "डेमो संदेश", "ಡೆಮೊ ಸಂದೇಶ", "டெமோ செய்தி"],
  demo_call: ["simulate incoming call", "demo call", "डेमो कॉल", "ಡೆಮೊ ಕರೆ", "டெமோ அழைப்பு"],
  start_shift: ["shift shuru", "शिफ्ट चालू", "ಶಿಫ್ಟ್ ಪ್ರಾರಂಭಿಸಿ", "ஷிப்ட் ஆரம்பி", "start shift", "start my shift", "start the shift", "shift start", "शिफ्ट शुरू", "ಶಿಫ್ಟ್ ಶುರು", "ஷிப்ட் தொடங்கு"],
  message:     ["tell customer", "tell the customer", "message", "bolo", "heli", "sollu",
                "बोलो", "मैसेज", "ಹೇಳು", "ಮೆಸೇಜ್", "சொல்லு"],
  call:        ["call", "phone", "kar", "kare", "maadu", "कॉल", "फोन", "ಕರೆ", "ಫೋನ್", "கால்"],
  repeat:      ["repeat", "again", "phir se", "matte", "thirumba", "फिर से", "ಮತ್ತೆ", "மறுபடி"],
  cancel:      ["cancel", "stop", "ruko", "रुको", "कैंसल", "बंद", "ನಿಲ್ಲಿಸು", "ಕ್ಯಾನ್ಸಲ್", "நிறுத்து", "கேன்சல்"],
  yes:         ["yes", "haan", "houdu", "aam", "हाँ", "हां", "ಹೌದು", "ஆம்", "ok", "okay", "हाँ जी", "ಹೌದು ಸರಿ", "ஆமாம்"],
  no:          ["no", "nahin", "nahi", "illa", "illai", "नहीं", "ಇಲ್ಲ", "இல்லை"],
};

// normalizeSpeech removes punctuation before matching, so phrase boundaries are spaces.
const hasWord = (paddedText, word) => paddedText.includes(` ${word} `);

export const normalizeSpeech = (text) => text.normalize('NFKC').toLowerCase()
  .replace(/[’‘]/gu, "'")
  .replace(/[^\p{L}\p{M}\p{N}'\u200c\u200d]+/gu, ' ')
  .trim();

export function stripWakeWord(text) {
  const t = normalizeSpeech(text);
  const w = WAKE_WORDS.find((w) => t === w || t.startsWith(w + " "));
  return { heardWake: Boolean(w), rest: w ? t.slice(w.length).trimStart() : t };
}

// Exact keyword first. Then a close spelling (accent or misrecognition) counts as a "fuzzy" match.
export function matchIntent(text) {
  const padded = ` ${text} `;
  for (const [intent, words] of Object.entries(INTENTS)) {
    if (words.some((w) => hasWord(padded, w))) return { intent, fuzzy: false };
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

export const isExactIntent = (text, intent) => INTENTS[intent].includes(text);

const choices = [
  ['1', '१', '೧', '௧', 'one', 'first', 'ek', 'ondu', 'onnu', 'एक', 'पहला', 'ಒಂದು', 'ಮೊದಲನೆಯದು', 'ஒன்று', 'முதலாவது'],
  ['2', '२', '೨', '௨', 'two', 'second', 'do', 'eradu', 'rendu', 'दो', 'दूसरा', 'ಎರಡು', 'ಎರಡನೆಯದು', 'இரண்டு', 'இரண்டாவது'],
  ['3', '३', '೩', '௩', 'three', 'third', 'teen', 'mooru', 'moonu', 'तीन', 'तीसरा', 'ಮೂರು', 'மூன்று'],
];

export function spokenChoice(text) {
  const answer = text.replace(/^(?:option|number|विकल्प|ಆಯ್ಕೆ|விருப்பம்) /u, '');
  return choices.findIndex((words) => words.includes(answer));
}

const menuHomophones = { won: 0, to: 1, too: 1, tree: 2 };
export function fallbackChoice(text) {
  if (Object.hasOwn(menuHomophones, text)) return menuHomophones[text];
  return spokenChoice(text);
}

export const recognitionHints = [
  'Saarthi', 'सारथी', 'ಸಾರಥಿ', 'சாரதி', 'shift shuru', 'call the customer',
  'tell customer', 'five minutes', 'cancel', 'repeat', 'Kannada', 'Hindi', 'Tamil', 'English',
];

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
