import { stripWakeWord, matchIntent, detectLanguage, isExactIntent, spokenChoice } from './commands.js';
import { buildMessage, extractEta, extractReason } from './reply.js';
import { rankLandmarks, isAmbiguous, distanceMetres } from './landmarks.js';
import { localized, phrase, languages } from './phrases.js';
import demo from './demo.json' with { type: 'json' };
import { createVoice, voiceSupported } from './voice.js';

const OUTBOX = 'saarthi-outbox';
const LANGUAGE = 'saarthi-language';
const languageNames = { english: 'en', hindi: 'hi', 'हिंदी': 'hi', 'हिन्दी': 'hi', kannada: 'kn', 'ಕನ್ನಡ': 'kn', tamil: 'ta', 'தமிழ்': 'ta' };
const readLocal = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const writeLocal = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
};

export function createSession(update) {
  const savedLang = readLocal(LANGUAGE, '');
  let lang = languages.includes(savedLang) ? savedLang : 'en';
  let setup = !languages.includes(savedLang);
  let customer = demo.customers[0], messageIndex = 0, failures = 0, follow = null;
  let wakeTimer, sendTimer, onMicReady, recognizerLocale, voiceRun = 0, lastMessage = '', pending = null, noisy = false;
  let queue = readLocal(OUTBOX, []);
  queue = Array.isArray(queue) ? queue.filter((m) => m && typeof m.text === 'string' && typeof m.name === 'string') : [];
  let view = {
    lang, setup, status: 'Ready', listening: false, riding: false, shift: false, level: 0, loud: false,
    card: setup ? 'Choose your language' : phrase('ready', lang), heard: '', interim: false, log: [],
    chat: queue.map((m) => ({ ...m, queued: true })), pending: null, pin: null, preview: null, call: null,
  };
  function set(patch) { view = { ...view, ...patch }; update(view); }
  function log(value) { set({ log: [value, ...view.log].slice(0, 30) }); }
  const p = (key) => phrase(key, lang);
  const t = (...values) => localized(lang, ...values);
  const currentLang = () => lang;
  const voice = createVoice({
    result: transcript,
    error(code) {
      if (code === 'no-speech' && (pending || !follow || ['command', 'menu'].includes(follow.kind))) return;
      log('Speech error · ' + code);
      if (code === 'no-transcript') {
        if (!pending && (follow || setup)) miss();
        else if (!pending) set({ status: 'Listening' });
        return;
      }
      if (code === 'no-speech') {
        return miss();
      }
      stop();
      say(t('Voice unavailable. Use Test input while parked.', 'आवाज़ उपलब्ध नहीं। रुककर टेस्ट इनपुट इस्तेमाल करें।', 'ಧ್ವನಿ ಲಭ್ಯವಿಲ್ಲ. ನಿಲ್ಲಿಸಿ ಟೆಸ್ಟ್ ಇನ್‌ಪುಟ್ ಬಳಸಿ.', 'குரல் கிடைக்கவில்லை. நிறுத்திய பின் சோதனை உள்ளீட்டைப் பயன்படுத்துங்கள்.'));
    },
    phase(status) { if (!pending) set({ status }); },
    preview(heard) { set({ heard, interim: true, status: pending ? 'Sending' : 'Hearing' }); },
    listening(locale) {
      recognizerLocale = locale;
      set({ status: pending ? 'Sending' : 'Listening' });
      const ready = onMicReady;
      onMicReady = null;
      ready?.();
    },
    level(value) {
      const level = view.level * 0.85 + value * 0.15;
      if (Math.abs(view.level - level) < 0.003) return;
      set({ level, loud: noisy || level > 0.35 });
    },
  });

  function say(text, { after, short = text, chime = false } = {}) {
    const spoken = view.loud ? short : text;
    set({ card: spoken, status: pending ? 'Sending' : (view.listening ? 'Speaking' : 'Heard') });
    const turn = ++voiceRun;
    voice.speak(spoken, lang, view.loud, (played) => {
      if (turn !== voiceRun) return;
      after?.(played);
      voice.resume(currentLang);
    }, chime);
  }

  function stop() {
    voiceRun++;
    clearTimeout(wakeTimer);
    clearTimeout(sendTimer);
    follow = pending = onMicReady = null;
    failures = 0;
    voice.stop();
    set({ listening: false, riding: false, level: 0, status: 'Ready', pending: null, preview: null, call: null, card: p('stop') });
  }

  function choose(code) {
    if (pending) return;
    lang = code;
    setup = false;
    failures = 0;
    follow = null;
    writeLocal(LANGUAGE, code);
    set({ lang, setup });
    say(p('ready'));
  }

  function start() {
    if (!voiceSupported) return say(t('Use Test input while parked.', 'रुककर टेस्ट इनपुट इस्तेमाल करें।', 'ನಿಲ್ಲಿಸಿ ಟೆಸ್ಟ್ ಇನ್‌ಪುಟ್ ಬಳಸಿ.', 'நிறுத்திய பின் சோதனை உள்ளீட்டைப் பயன்படுத்துங்கள்.'));
    set({ listening: true, status: 'Starting' });
    voice.start(currentLang);
    say(setup ? 'Say Kannada, Hindi, Tamil or English.' : p('ready'));
  }

  function miss() {
    if (++failures >= 3) { stop(); return say(p('stop')); }
    if (setup) return say('Say Kannada, Hindi, Tamil or English.');
    if (failures === 1) return say(p('missed'));
    follow = { kind: 'menu' };
    set({ preview: null });
    say(p('menu'));
  }

  function wakeWindow() {
    clearTimeout(wakeTimer);
    const command = { kind: 'command' };
    follow = command;
    say(p('wake'), { after() {
      whenListening(() => {
        wakeTimer = setTimeout(() => {
          if (follow !== command) return;
          follow = null;
          miss();
        }, 6000);
      });
    } });
  }

  function whenListening(ready) {
    if (view.listening) onMicReady = ready;
    else ready();
  }

  function incomingMessage() {
    if (pending) return;
    customer = demo.customers[messageIndex++ % demo.customers.length];
    follow = null;
    set({ preview: null, chat: [...view.chat, { name: customer.name, text: customer.text[lang], incoming: true }] });
    const selected = customer;
    lastMessage = t('Customer says: ', 'ग्राहक ने कहा: ', 'ಗ್ರಾಹಕರು ಹೇಳಿದರು: ', 'வாடிக்கையாளர் சொல்கிறார்: ') + selected.text[lang];
    say(lastMessage, {
      chime: true,
      after: () => propose(selected.text.en, false),
    });
  }

  function propose(text, retry) {
    const ranked = rankLandmarks(text, demo.landmarks);
    if (!ranked.length) {
      follow = retry ? { kind: 'nearest' } : null;
      if (retry) miss();
      return;
    }
    const first = ranked[0].landmark;
    if (isAmbiguous(ranked)) {
      const second = ranked[1].landmark;
      follow = { kind: 'choose-pin', options: [first, second] };
      say(t(`First, ${first.name}, or second, ${second.name}?`, `पहला, ${first.name}, या दूसरा, ${second.name}?`, `ಮೊದಲನೆಯದು, ${first.name}, ಅಥವಾ ಎರಡನೆಯದು, ${second.name}?`, `முதலாவது ${first.name}, அல்லது இரண்டாவது ${second.name}?`));
    } else confirmPin(first);
  }

  function confirmPin(pin) {
    follow = { kind: 'pin', pin };
    set({ preview: pin });
    say(t(`Is it ${pin.ask || 'near ' + pin.name}?`, `क्या यह ${pin.name} के पास है?`, `${pin.name} ಹತ್ತಿರವೇ?`, `${pin.name} அருகிலா?`));
  }

  function setPin(pin) {
    const n = distanceMetres(demo.rider, pin);
    set({ pin, preview: null });
    say(t(`Pin set. Navigation updated, ${n} metres.`, `पिन तय। दूरी ${n} मीटर।`, `ಪಿನ್ ಹಾಕಲಾಗಿದೆ. ದೂರ ${n} ಮೀಟರ್.`, `பின் அமைக்கப்பட்டது. தூரம் ${n} மீட்டர்.`));
  }

  function flush(announce = true) {
    if (!navigator.onLine || !queue.length) return;
    queue = [];
    writeLocal(OUTBOX, queue);
    set({ chat: view.chat.map((m) => m.queued ? { ...m, queued: false } : m) });
    if (announce && !pending && !follow) say(p('sent'));
  }

  function send() {
    if (!pending) return;
    const { text, name, translation, endCall } = pending;
    pending = null;
    const queued = !navigator.onLine;
    const message = { text, name, translation, queued };
    let saved = true;
    if (queued) {
      queue.push(message);
      saved = writeLocal(OUTBOX, queue);
    }
    set({ pending: null, chat: [...view.chat, message], call: endCall ? null : view.call });
    say(p(queued ? (saved ? 'saved' : 'storage') : 'sent'));
  }

  function cancel() {
    if (!pending) return;
    clearTimeout(sendTimer);
    pending = null;
    set({ pending: null });
    say(p('cancelled'));
  }

  function reply(raw, reason = extractReason(raw), endCall = false) {
    const eta = extractEta(raw);
    if (eta === null) {
      follow = { kind: 'eta', reason };
      return say(p('eta'));
    }
    const translation = endCall
      ? t(`I’m riding. Arriving in ${eta} minutes.`, `मैं गाड़ी चला रहा हूँ। ${eta} मिनट में पहुँचूँगा।`, `ನಾನು ಸವಾರಿ ಮಾಡುತ್ತಿದ್ದೇನೆ. ${eta} ನಿಮಿಷದಲ್ಲಿ ಬರುತ್ತೇನೆ.`, `ஓட்டிக்கொண்டிருக்கிறேன். ${eta} நிமிடத்தில் வருவேன்.`)
      : buildMessage(reason, eta, lang);
    const to = endCall ? view.call.name : customer.name;
    const toLang = endCall ? view.call.lang : customer.lang;
    const text = endCall ? localized(toLang, `I’m riding. Arriving in ${eta} minutes.`, `मैं गाड़ी चला रहा हूँ। ${eta} मिनट में पहुँचूँगा।`, `ನಾನು ಸವಾರಿ ಮಾಡುತ್ತಿದ್ದೇನೆ. ${eta} ನಿಮಿಷದಲ್ಲಿ ಬರುತ್ತೇನೆ.`, translation) : buildMessage(reason, eta, toLang);
    pending = { name: to, text, translation, endCall };
    set({ pending });
    const lead = t('Sending: ', 'भेज रहे हैं: ', 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ: ', 'அனுப்புகிறது: ');
    say(lead + translation + ' ' + p('cancelHint'), {
      short: translation + ' ' + p('cancelHint'),
      after(played) {
        if (!pending) return;
        if (view.listening && !played) {
          pending = null;
          set({ pending: null });
          say(t('Read-back unavailable. Message cancelled.', 'सुनाना संभव नहीं। संदेश रद्द हुआ।', 'ಓದಲು ಸಾಧ್ಯವಿಲ್ಲ. ಸಂದೇಶ ರದ್ದಾಯಿತು.', 'வாசிக்க முடியவில்லை. செய்தி ரத்தானது.'));
          return;
        }
        const draft = pending;
        whenListening(() => {
          if (pending === draft) sendTimer = setTimeout(send, 3000);
        });
      },
    });
  }

  function call(incoming) {
    if (pending) return;
    const { name, lang: customerLang } = customer;
    follow = null;
    set({ preview: null, call: { name, lang: customerLang, status: incoming ? 'Incoming' : 'Connected' } });
    if (incoming) {
      say(t(`${name} calling. Say answer or quick reply.`, `${name} का कॉल। कहें उठाओ या बाद में कॉल।`, `${name} ಕರೆ. ಸ್ವೀಕರಿಸಿ ಅಥವಾ ನಂತರ ಕರೆ ಎಂದು ಹೇಳಿ.`, `${name} அழைப்பு. ஏற்று அல்லது பிறகு அழை என்று சொல்லுங்கள்.`), { chime: true });
    } else say(t(`Calling ${name}.`, `${name} को कॉल कर रहे हैं।`, `${name} ಅವರಿಗೆ ಕರೆ ಮಾಡಲಾಗುತ್ತಿದೆ.`, `${name} அழைக்கப்படுகிறார்.`));
  }

  const actions = {
    start_shift() { set({ shift: true }); say(p('shift')); },
    message: reply,
    repeat() { say(lastMessage || p('repeat')); },
    call() { call(false); },
    demo_call() { call(true); },
    demo_message: incomingMessage,
    answer() {
      if (!view.call || view.call.status !== 'Incoming') return say(p('noCall'));
      set({ call: { ...view.call, status: 'Connected' } });
      say(p('answered'));
    },
    end_call() {
      if (pending) return;
      if (!view.call) return say(p('noCall'));
      set({ call: null });
      say(p('ended'));
    },
    defer() { if (view.call) reply('4', 'none', true); else say(p('noCall')); },
    summary() {
      const { orders, base, incentive } = demo.shift;
      const total = (base + incentive).toLocaleString('en-IN');
      say(t(`${orders} orders, ${total} rupees, including ${incentive} incentive.`, `${orders} ऑर्डर, ${total} रुपये, जिसमें ${incentive} प्रोत्साहन।`, `${orders} ಆರ್ಡರ್, ${total} ರೂಪಾಯಿ, ${incentive} ಪ್ರೋತ್ಸಾಹ ಸೇರಿ.`, `${orders} ஆர்டர்கள், ${total} ரூபாய், ${incentive} ஊக்கத்தொகை உட்பட.`));
    },
    riding() { set({ riding: true }); say(p('ride')); },
    stop_listening: stop,
    cancel,
  };

  const descriptions = {
    call: ['call the customer', 'ग्राहक को कॉल', 'ಗ್ರಾಹಕರಿಗೆ ಕರೆ', 'வாடிக்கையாளரை அழைக்க'],
    message: ['send a message', 'संदेश भेजना', 'ಸಂದೇಶ ಕಳುಹಿಸಲು', 'செய்தி அனுப்ப'],
    start_shift: ['start shift', 'शिफ्ट शुरू', 'ಶಿಫ್ಟ್ ಶುರು', 'ஷிப்ட் தொடங்கு'],
    repeat: ['repeat', 'दोहराना', 'ಮತ್ತೆ ಹೇಳಲು', 'மீண்டும் சொல்ல'],
    end_call: ['end the call', 'कॉल खत्म', 'ಕರೆ ಮುಗಿಸಲು', 'அழைப்பை முடிக்க'],
    answer: ['answer the call', 'कॉल उठाना', 'ಕರೆ ಸ್ವೀಕರಿಸಲು', 'அழைப்பை ஏற்க'],
    summary: ['hear earnings', 'कमाई सुनना', 'ಗಳಿಕೆ ಕೇಳಲು', 'வருமானம் கேட்க'],
    riding: ['start riding mode', 'राइडिंग मोड', 'ಸವಾರಿ ಮೋಡ್', 'சவாரி முறை'],
    defer: ['send a quick reply', 'छोटा जवाब भेजना', 'ತ್ವರಿತ ಉತ್ತರ ಕಳುಹಿಸಲು', 'விரைவான பதில் அனுப்ப'],
    demo_message: ['simulate a message', 'डेमो संदेश', 'ಡೆಮೊ ಸಂದೇಶ', 'டெமோ செய்தி'],
    demo_call: ['simulate a call', 'डेमो कॉल', 'ಡೆಮೊ ಕರೆ', 'டெமோ அழைப்பு'],
    stop_listening: ['stop listening', 'सुनना बंद', 'ಕೇಳುವುದನ್ನು ನಿಲ್ಲಿಸಲು', 'கேட்பதை நிறுத்த'],
    cancel: ['cancel', 'रद्द करना', 'ರದ್ದುಪಡಿಸಲು', 'ரத்து செய்ய'],
  };

  function transcript(raw, confidence = 1, alternatives = []) {
    let { heardWake, rest } = stripWakeWord(raw);
    let { intent, fuzzy } = matchIntent(rest);
    const primary = intent;
    const unknownConfidence = view.listening && confidence === 0;
    let recovered = '';
    // Recover missed commands only while waiting for a new command, never a follow-up answer.
    if (view.listening && !setup && !follow && !pending &&
        (!heardWake || (rest && (intent === 'unknown' || fuzzy)))) {
      const candidates = alternatives.filter((candidate) => candidate.confidence >= 0.6).flatMap((candidate) => {
        const match = stripWakeWord(candidate.transcript);
        const parsed = matchIntent(match.rest);
        if (!match.heardWake || parsed.fuzzy || !Object.hasOwn(actions, parsed.intent) || parsed.intent === 'cancel') return [];
        if (primary !== 'unknown' && !fuzzy && primary !== parsed.intent) return [];
        return [{ raw: candidate.transcript, rest: match.rest, intent: parsed.intent }];
      });
      if (candidates.length && candidates.every((candidate) => candidate.intent === candidates[0].intent)) {
        ({ raw: recovered, rest, intent } = candidates[0]);
        heardWake = true;
        fuzzy = true;
      }
    }
    const detected = detectLanguage(raw).join('+') || '—';
    set({ heard: raw, interim: false, status: pending ? 'Sending' : 'Heard' });
    const source = view.listening ? recognizerLocale || 'mic' : 'test';
    const details = alternatives.map((item) => `${item.transcript} (${item.confidence.toFixed(2)})`).join(' / ');
    const wake = heardWake ? 'wake heard' : 'no wake';
    log(`${source} · ${raw} · ${unknownConfidence ? 'unrated (0)' : confidence.toFixed(2)} · ${detected} · ${intent} · ${wake}${recovered ? ' · Confirm alternate: ' + recovered : ''}${details ? ' · Alternatives: ' + details : ''}`);

    if (pending) {
      if (isExactIntent(rest, 'cancel') && (unknownConfidence || confidence >= 0.6)) cancel();
      else if (heardWake && intent === 'stop_listening' && !fuzzy && confidence >= 0.8) stop();
      return;
    }
    if (follow?.kind === 'menu') {
      const choice = spokenChoice(rest);
      // Exact menu selections have context even when a short utterance scores poorly.
      if (choice >= 0) {
        follow = null;
        failures = 0;
        log(`Fallback · ${choice + 1} · ${['call', 'message', 'repeat'][choice]}`);
        return [actions.call, () => reply(''), actions.repeat][choice]();
      }
    }
    if (!recovered && !unknownConfidence && confidence < 0.6) {
      if (heardWake || follow || setup) return miss();
      if (view.listening) set({ status: 'Listening' });
      return;
    }
    const chosen = languageNames[rest.replace(/[.!।]$/u, '')];
    if (Object.hasOwn(languageNames, rest.replace(/[.!।]$/u, '')) && (setup || heardWake)) return choose(chosen);
    if (setup) return say('Say Kannada, Hindi, Tamil or English.');

    if (view.call?.status === 'Incoming' && ['answer', 'defer'].includes(intent) && !fuzzy) {
      if (confidence >= 0.8) return actions[intent]();
      return ask(intent, rest);
    }

    const turn = follow;
    if (!heardWake && !turn) {
      if (view.listening) set({ status: 'Listening' });
      return;
    }
    if (heardWake && !rest) return wakeWindow();
    clearTimeout(wakeTimer);
    follow = null;
    if (turn && !heardWake) {
      if (turn.kind === 'confirm' || turn.kind === 'pin') {
        if (isExactIntent(rest, 'yes')) {
          failures = 0;
          return turn.kind === 'pin' ? setPin(turn.pin) : actions[turn.intent](turn.rest);
        }
        if (isExactIntent(rest, 'no')) {
          if (turn.kind === 'confirm') return say(p('missed'));
          set({ preview: null });
          follow = { kind: 'nearest' };
          return say(p('nearest'));
        }
        follow = turn;
        return miss();
      }
      if (turn.kind === 'nearest') return propose(rest, true);
      if (turn.kind === 'eta') return reply(rest, turn.reason);
      if (turn.kind === 'menu' || turn.kind === 'choose-pin') {
        if (turn.kind === 'choose-pin') {
          const choice = spokenChoice(rest);
          if (choice >= 0 && choice < turn.options.length) return confirmPin(turn.options[choice]);
          if (isExactIntent(rest, 'no')) {
            follow = { kind: 'nearest' };
            return say(p('nearest'));
          }
        }
        follow = turn;
        return miss();
      }
    }
    if (!Object.hasOwn(actions, intent)) {
      if (turn?.kind === 'command') follow = null;
      return miss();
    }
    if (turn?.kind === 'pin' || turn?.kind === 'choose-pin') set({ preview: null });
    failures = 0;
    if (fuzzy || confidence < 0.8) return ask(intent, rest);
    actions[intent](rest);
  }

  function ask(intent, rest) {
    follow = { kind: 'confirm', intent, rest };
    const label = localized(lang, ...descriptions[intent]);
    say(t(`Did you say ${label}?`, `क्या आपने कहा ${label}?`, `ನೀವು ${label} ಎಂದಿರಾ?`, `${label} சொன்னீர்களா?`));
  }

  return {
    get view() { return view; }, start, stop, choose, transcript, flush,
    message: incomingMessage, incomingCall: actions.demo_call, cancel, endCall: actions.end_call,
    noise(value) { noisy = value; set({ loud: value || view.level > 0.35 }); },
    leave() { voiceRun++; clearTimeout(wakeTimer); clearTimeout(sendTimer); voice.stop(); },
  };
}
