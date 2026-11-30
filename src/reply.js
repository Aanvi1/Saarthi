// Step 1: turn a spoken reply into a clean message.
const NUMBER_WORDS = {
  "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पाँच": 5, "पांच": 5, "ಐದು": 5, "ஐந்து": 5, "நான்கு": 4, anju: 5, naalu: 4,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, fifteen: 15, twenty: 20,
  ek: 1, teen: 3, char: 4, paanch: 5, saat: 7, aath: 8, das: 10,
  ondu: 1, eradu: 2, mooru: 3, nalku: 4, aidu: 5, hattu: 10,
};

const REASONS = {
  signal:  ["சிக்னல்", "signal", "सिग्नल", "ಸಿಗ್ನಲ್"],
  traffic: ["போக்குவரத்து", "traffic", "jam", "ट्रैफिक", "ಟ್ರಾಫಿಕ್"],
  rain:    ["மழை", "rain", "baarish", "बारिश", "ಮಳೆ"],
  parking: ["பார்க்கிங்", "parking", "पार्किंग", "ಪಾರ್ಕಿಂಗ್"],
};

const PHRASES = {
  ta: {
    signal: "சிக்னலில் நிற்கிறேன்", traffic: "போக்குவரத்து நெரிசலில் இருக்கிறேன்",
    rain: "மழையால் தாமதமாகிறது", parking: "பார்க்கிங் தேடுகிறேன்",
    none: "வழியில் இருக்கிறேன்", eta: (n) => `${n} நிமிடத்தில் வருவேன்.`,
  },
  en: {
    signal: "I'm stuck at a signal", traffic: "I'm stuck in traffic",
    rain: "Heavy rain is slowing me down", parking: "I'm finding parking",
    none: "I'm on my way", eta: (n) => `Arriving in ${n} minutes.`,
  },
  hi: {
    signal: "मैं सिग्नल पर रुका हूँ", traffic: "मैं ट्रैफिक में फँसा हूँ",
    rain: "बारिश की वजह से देर हो रही है", parking: "मैं पार्किंग ढूँढ रहा हूँ",
    none: "मैं रास्ते में हूँ", eta: (n) => `${n} मिनट में पहुँच रहा हूँ।`,
  },
  kn: {
    signal: "ನಾನು ಸಿಗ್ನಲ್‌ನಲ್ಲಿ ನಿಂತಿದ್ದೇನೆ", traffic: "ನಾನು ಟ್ರಾಫಿಕ್‌ನಲ್ಲಿ ಸಿಲುಕಿದ್ದೇನೆ",
    rain: "ಮಳೆಯಿಂದ ತಡವಾಗುತ್ತಿದೆ", parking: "ನಾನು ಪಾರ್ಕಿಂಗ್ ಹುಡುಕುತ್ತಿದ್ದೇನೆ",
    none: "ನಾನು ದಾರಿಯಲ್ಲಿದ್ದೇನೆ", eta: (n) => `${n} ನಿಮಿಷದಲ್ಲಿ ಬರುತ್ತೇನೆ.`,
  },
};

export function extractEta(text) {
  const t = text.toLowerCase();
  let n = null;
  const normalized = t.replace(/[०-९೦-೯௦-௯]/g, (digit) => String(digit.charCodeAt(0) - (digit >= "೦" ? 0x0ce6 : digit >= "௦" ? 0x0be6 : 0x0966)));
  const digits = normalized.match(/(?:^|[^\p{L}\p{N}])(\d+)(?!\p{N})/u);
  if (digits) n = Number(digits[1]);
  else {
    const words = t.match(/[\p{L}\p{M}]+/gu) || [];
    const word = words.find((w, i) => (words.length === 1 || /^(min|मिनट|ನಿಮಿಷ|நிமிட)/u.test(words[i + 1] || "")) && Object.hasOwn(NUMBER_WORDS, w));
    if (word) n = NUMBER_WORDS[word];
  }
  return n !== null && n >= 1 && n <= 90 ? n : null;
}

export function extractReason(text) {
  const t = text.toLowerCase();
  for (const [reason, words] of Object.entries(REASONS)) {
    if (words.some((w) => t.includes(w))) return reason;
  }
  return "none";
}

// Unknown language codes fall back to English.
export function buildMessage(reason, eta, lang) {
  const p = PHRASES[lang] || PHRASES.en;
  return `${p[reason] || p.none}. ${p.eta(eta)}`;
}
