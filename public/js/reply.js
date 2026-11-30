// Step 1: turn a spoken reply into a clean message.
const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, fifteen: 15, twenty: 20,
  ek: 1, teen: 3, char: 4, paanch: 5, saat: 7, aath: 8, das: 10,
  ondu: 1, eradu: 2, mooru: 3, nalku: 4, aidu: 5, hattu: 10,
};

const REASONS = {
  signal:  ["signal", "सिग्नल", "ಸಿಗ್ನಲ್"],
  traffic: ["traffic", "jam", "ट्रैफिक", "ಟ್ರಾಫಿಕ್"],
  rain:    ["rain", "baarish", "बारिश", "ಮಳೆ"],
  parking: ["parking", "पार्किंग", "ಪಾರ್ಕಿಂಗ್"],
};

const PHRASES = {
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
  const digits = t.match(/(\d{1,3})/);
  if (digits) n = Number(digits[1]);
  else {
    for (const m of t.matchAll(/(\w+)\s+min\w*/g)) {
      if (NUMBER_WORDS[m[1]]) { n = NUMBER_WORDS[m[1]]; break; }
    }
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

// lang: "en" | "hi" | "kn". Anything else falls back to English.
export function buildMessage(reason, eta, lang) {
  const p = PHRASES[lang] || PHRASES.en;
  return `${p[reason] || p.none}. ${p.eta(eta)}`;
}
