import { stripWakeWord, matchIntent, detectLanguage, isExactIntent, spokenChoice, fallbackChoice } from './commands.js';
import { buildMessage, extractEta, extractReason } from './reply.js';
import { rankLandmarks, isAmbiguous, distanceMetres } from './landmarks.js';
import { localized, phrase, languages } from './phrases.js';
import demo from './demo.json' with { type: 'json' };
import { createVoice, voiceSupported, usesWhisper } from './voice.js';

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
  let wakeTimer, sendTimer, sendDeadline, onMicReady, recognizerLocale, voiceRun = 0, lastMessage = '', pending = null, noisy = false;
  let queue = readLocal(OUTBOX, []);
  queue = Array.isArray(queue) ? queue.filter((m) => m && typeof m.text === 'string' && typeof m.name === 'string') : [];
  let view = {
    lang, setup, status: 'Ready', listening: false, riding: false, shift: false, level: 0, loud: false,
    card: setup ? 'Choose your language' : phrase('ready', lang), heard: '', voiceError: '', interim: false, log: [],
    chat: queue.map((m) => ({ ...m, queued: true })), pending: null, pin: null, preview: null, call: null, choices: [],
  };
  function set(patch) { view = { ...view, ...patch }; update(view); }
  function log(value) { set({ log: [value, ...view.log].slice(0, 30) }); }
  const p = (key) => phrase(key, lang);
  const t = (...values) => localized(lang, ...values);
  const currentLang = () => lang;
  const voice = createVoice({
    result: transcript,
    noMatch(candidates) {
      if (follow?.kind !== 'menu') return false;
      const choice = alternateMenuChoice(candidates);
      if (choice < 0) return false;
      log('Speech no-match · ' + candidates.map((candidate) => candidate.transcript).join(' / '));
      selectOption(choice);
      return true;
    },
    error(code) {
      if (code === 'no-speech' && (promptOptions().length || pending || !follow || follow.kind === 'command')) return;
      log('Speech error · ' + code);
      if (code === 'no-transcript') {
        if (promptOptions().length) return retryChoice();
        if (!pending && (follow || setup)) miss();
        else if (!pending) set({ status: 'Listening' });
        return;
      }
      if (code === 'no-speech') {
        return miss();
      }
      stop();
      const guidance = {
        'not-allowed': 'Microphone access blocked. Allow it in this site’s browser settings, then tap Start voice.',
        'service-not-allowed': 'This browser blocked its speech recognition service. Check browser or device speech permissions.',
        'audio-capture': 'The browser could not open the microphone. Check the device or headset input.',
        'transcription-unavailable': 'Whisper did not respond. Tap Start voice to reconnect.',
        network: 'The speech recognition service was unreachable. Check your connection and try again.',
        'language-not-supported': 'This browser does not support speech recognition in the selected language. Try English.',
        'start-failed': 'The browser could not start speech recognition. Reload this page and tap Start voice.',
      };
      set({ card: guidance[code] || 'Speech recognition stopped. Tap Start voice to retry.', status: 'Voice error', voiceError: code });
    },
    phase(status) {
      if (!pending) set({ status });
      else if (usesWhisper && status === 'Hearing' && sendDeadline) {
        clearTimeout(sendTimer);
        const draft = pending;
        onMicReady = () => {
          if (pending === draft) sendTimer = setTimeout(send, Math.max(0, sendDeadline - performance.now()));
        };
      }
    },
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
    set({ card: spoken, choices: promptOptions(), status: pending ? 'Sending' : (view.listening ? 'Speaking' : 'Heard') });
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
    sendDeadline = 0;
    failures = 0;
    voice.stop();
    set({ listening: false, riding: false, level: 0, status: 'Ready', pending: null, preview: null, call: null, choices: [], card: p('stop') });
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
    const prompt = setup ? 'Say Kannada, Hindi, Tamil or English.' : p('ready');
    set({ listening: true, status: 'Starting', voiceError: '', card: prompt });
    voice.start(currentLang, (announce) => { if (announce) say(prompt); });
  }

  function miss() {
    if (++failures >= 3) { stop(); return say(p('stop')); }
    if (setup) return say('Say Kannada, Hindi, Tamil or English.');
    if (failures === 1) return say(p('missed'));
    showMenu();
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
    failures = 0;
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
      if (retry) {
        follow = { kind: 'nearest' };
        return miss();
      }
      follow = { kind: 'message-options' };
      return say(t('Say one to repeat the message, or two to reply.', 'संदेश दोहराने के लिए एक, जवाब देने के लिए दो कहें।', 'ಸಂದೇಶವನ್ನು ಮತ್ತೆ ಕೇಳಲು ಒಂದು, ಉತ್ತರಿಸಲು ಎರಡು ಹೇಳಿ.', 'செய்தியை மீண்டும் கேட்க ஒன்று, பதிலளிக்க இரண்டு சொல்லுங்கள்.'));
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
    say(t(`Is it ${pin.ask || 'near ' + pin.name}? One for yes, two for no.`, `क्या यह ${pin.name} के पास है? हाँ के लिए एक, ना के लिए दो।`, `${pin.name} ಹತ್ತಿರವೇ? ಹೌದಿಗೆ ಒಂದು, ಇಲ್ಲಕ್ಕೆ ಎರಡು.`, `${pin.name} அருகிலா? ஆம் என்றால் ஒன்று, இல்லை என்றால் இரண்டு.`));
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
    sendDeadline = 0;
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
    sendDeadline = 0;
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
          if (pending !== draft) return;
          sendDeadline = performance.now() + 3000;
          sendTimer = setTimeout(send, 3000);
        });
      },
    });
  }

  function call(incoming) {
    if (pending) return;
    failures = 0;
    const { name, lang: customerLang } = customer;
    follow = null;
    set({ preview: null, call: { name, lang: customerLang, status: incoming ? 'Incoming' : 'Connected' } });
    if (incoming) {
      say(t(`${name} calling. Say one to answer, two for quick reply, or three to decline.`, `${name} का कॉल। उठाने के लिए एक, जवाब के लिए दो, काटने के लिए तीन।`, `${name} ಕರೆ. ಸ್ವೀಕರಿಸಲು ಒಂದು, ಉತ್ತರಕ್ಕೆ ಎರಡು, ತಿರಸ್ಕರಿಸಲು ಮೂರು.`, `${name} அழைப்பு. ஏற்க ஒன்று, பதிலுக்கு இரண்டு, நிராகரிக்க மூன்று.`), { chime: true });
    } else say(t(`Calling ${name}.`, `${name} को कॉल कर रहे हैं।`, `${name} ಅವರಿಗೆ ಕರೆ ಮಾಡಲಾಗುತ್ತಿದೆ.`, `${name} அழைக்கப்படுகிறார்.`));
  }

  const actions = {
    help: showMenu,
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
    help: ['hear the options', 'विकल्प सुनना', 'ಆಯ್ಕೆಗಳನ್ನು ಕೇಳಲು', 'விருப்பங்களைக் கேட்க'],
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

  function showMenu() {
    if (pending) return;
    follow = { kind: 'menu' };
    set({ preview: null });
    say(p('menu'));
  }

  function alternateMenuChoice(candidates) {
    const choices = new Set(candidates.map((candidate) => fallbackChoice(stripWakeWord(candidate.transcript).rest)));
    choices.delete(-1);
    return choices.size === 1 ? choices.values().next().value : -1;
  }

  function promptOptions() {
    if (pending) return [];
    if (follow?.kind === 'pin') return ['Confirm pin', 'Reject pin'];
    if (follow?.kind === 'choose-pin') return follow.options.map((option) => option.name);
    if (follow?.kind === 'menu') return ['Call', 'Message', 'Repeat'];
    if (follow?.kind === 'message-options') return ['Repeat message', 'Reply with ETA'];
    if (!follow && view.call?.status === 'Incoming') return ['Answer', 'Quick reply', 'Decline'];
    return [];
  }

  function rejectPin() {
    set({ preview: null });
    follow = { kind: 'nearest' };
    say(p('nearest'));
  }

  function selectOption(choice) {
    const label = promptOptions()[choice];
    if (!label) return;
    const turn = follow;
    follow = null;
    failures = 0;
    log(`Prompt choice · ${choice + 1} · ${label}`);
    if (turn?.kind === 'pin') return choice === 0 ? setPin(turn.pin) : rejectPin();
    if (turn?.kind === 'choose-pin') return confirmPin(turn.options[choice]);
    if (turn?.kind === 'menu') return [actions.call, () => reply(''), actions.repeat][choice]();
    if (turn?.kind === 'message-options') return choice === 0 ? actions.repeat() : reply('');
    return [actions.answer, actions.defer, actions.end_call][choice]();
  }

  function retryChoice() {
    if (follow?.kind === 'menu' && !follow.retried) {
      follow.retried = true;
      return say(p('menu'));
    }
    if (follow?.kind === 'menu' || ++failures >= 3) {
      stop();
      return say(p('stop'));
    }
    say(view.card);
  }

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
    const options = promptOptions();
    if (options.length) {
      let choice = follow?.kind === 'menu' ? fallbackChoice(rest) : spokenChoice(rest);
      if (choice < 0 && follow?.kind === 'menu') choice = alternateMenuChoice(alternatives);
      if (choice >= 0 && choice < options.length) return selectOption(choice);
      if (follow?.kind === 'pin' || follow?.kind === 'choose-pin') {
        if (isExactIntent(rest, 'no')) return rejectPin();
        if (follow.kind === 'pin' && isExactIntent(rest, 'yes')) return selectOption(0);
      }
      if (!follow && ['answer', 'defer', 'end_call'].includes(intent) && !fuzzy) {
        if (confidence >= 0.8) return actions[intent]();
        return ask(intent, rest);
      }
      if (!heardWake || choice >= 0) return retryChoice();
    }
    if (!recovered && !unknownConfidence && confidence < 0.6) {
      if (heardWake || follow || setup) return miss();
      if (view.listening) set({ status: 'Listening' });
      return;
    }
    const chosen = languageNames[rest.replace(/[.!।]$/u, '')];
    if (Object.hasOwn(languageNames, rest.replace(/[.!।]$/u, '')) && (setup || heardWake)) return choose(chosen);
    if (setup && (!follow || follow.kind === 'command')) return say('Say Kannada, Hindi, Tamil or English.');

    const turn = follow;
    if (!heardWake && !turn) {
      if (view.listening) set({ status: 'Listening' });
      return;
    }
    if (heardWake && !rest) return wakeWindow();
    clearTimeout(wakeTimer);
    follow = null;
    if (turn && !heardWake) {
      if (turn.kind === 'confirm') {
        if (isExactIntent(rest, 'yes')) {
          failures = 0;
          return actions[turn.intent](turn.rest);
        }
        if (isExactIntent(rest, 'no')) return say(p('missed'));
        follow = turn;
        return miss();
      }
      if (turn.kind === 'nearest') return propose(rest, true);
      if (turn.kind === 'eta') return reply(rest, turn.reason);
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
    showMenu, message: incomingMessage, incomingCall: actions.demo_call, cancel, endCall: actions.end_call, selectOption,
    noise(value) { noisy = value; set({ loud: value || view.level > 0.35 }); },
    leave() { voiceRun++; clearTimeout(wakeTimer); clearTimeout(sendTimer); voice.stop(); },
  };
}
