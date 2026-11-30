import { recognitionHints } from './commands.js';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const locales = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN' };
export const voiceSupported = Boolean(Recognition);

export function createVoice({ result, error, level, listening }) {
  let active = false, recognition, restart, speaking = false, generation = 0;
  let context, stream, frame, speechTurn = 0, chimeTimer, biasSupported = true;

  function resume(lang) {
    clearTimeout(restart);
    if (!active || speaking || recognition) return;
    restart = setTimeout(() => {
      if (!active || speaking || recognition) return;
      const rec = new Recognition();
      recognition = rec;
      rec.lang = locales[lang()];
      rec.continuous = true;
      rec.maxAlternatives = 3;
      const Phrase = window.SpeechRecognitionPhrase;
      if (biasSupported && Phrase && rec.phrases) {
        try { rec.phrases.push(...recognitionHints.map((text) => new Phrase(text, 2))); }
        catch { biasSupported = false; }
      }
      let paused = false;
      rec.onaudiostart = () => { if (active && !paused && rec === recognition) listening(rec.lang); };
      rec.onresult = (event) => {
        if (!active || speaking || paused || rec !== recognition) return;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const entry = event.results[i];
          if (!entry.isFinal || !entry.length) continue;
          const candidates = Array.from(entry);
          result(candidates[0].transcript, candidates[0].confidence, candidates.slice(1));
          if (paused || !active || rec !== recognition) break;
        }
      };
      rec.onerror = ({ error: code }) => {
        if (!active || speaking || paused || rec !== recognition || code === 'aborted') return;
        if (code === 'phrases-not-supported' && biasSupported) {
          biasSupported = false;
          return;
        }
        error(code);
      };
      rec.onend = () => {
        if (recognition !== rec) return;
        recognition = null;
        resume(lang);
      };
      rec.pauseForPrompt = () => {
        if (paused) return;
        paused = true;
        rec.abort();
      };
      try { rec.start(); } catch {
        recognition = null;
        error('audio-capture');
      }
    }, 120);
  }

  async function start(lang) {
    if (!voiceSupported || active) return;
    active = true;
    const token = ++generation;
    resume(lang);
    if (!navigator.mediaDevices || !window.AudioContext) return;
    if (!context) context = new AudioContext();
    const audio = context;
    audio.resume().catch(() => {});
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active || token !== generation) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = input;
      const analyser = audio.createAnalyser();
      analyser.fftSize = 512;
      audio.createMediaStreamSource(stream).connect(analyser);
      const buffer = new Uint8Array(analyser.fftSize);
      const sample = () => {
        analyser.getByteTimeDomainData(buffer);
        const sum = buffer.reduce((total, v) => total + ((v - 128) / 128) ** 2, 0);
        level(Math.min(1, Math.sqrt(sum / buffer.length) * 4));
        frame = requestAnimationFrame(sample);
      };
      sample();
    } catch {
      // Recognition may still work without the optional noise meter.
    }
  }

  function speak(text, lang, noisy, done, playChime) {
    const turn = ++speechTurn;
    clearTimeout(chimeTimer);
    speaking = true;
    clearTimeout(restart);
    recognition?.pauseForPrompt();
    window.speechSynthesis?.cancel();
    const delay = playChime ? chime() : 0;
    const begin = () => {
      if (!window.speechSynthesis) {
        speaking = false;
        done(false);
        return;
      }
      let complete = false;
      const finish = (played) => {
        if (complete || turn !== speechTurn) return;
        complete = true;
        speaking = false;
        done(played);
      };
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = locales[lang];
      utterance.rate = noisy ? 0.76 : 0.85;
      utterance.volume = noisy ? 1 : 0.85;
      utterance.onend = () => finish(true);
      utterance.onerror = () => finish(false);
      window.speechSynthesis.speak(utterance);
    };
    if (delay) chimeTimer = setTimeout(begin, delay);
    else begin();
  }

  function chime() {
    if (!window.AudioContext) return 0;
    context ||= new AudioContext();
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.frequency.value = 740;
    gain.gain.value = 0.12;
    osc.connect(gain).connect(context.destination);
    osc.start();
    osc.stop(context.currentTime + 0.11);
    context.resume().catch(() => {});
    return 125;
  }

  function stop() {
    active = speaking = false;
    generation++;
    speechTurn++;
    clearTimeout(chimeTimer);
    clearTimeout(restart);
    recognition?.pauseForPrompt();
    window.speechSynthesis?.cancel();
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    context?.close().catch(() => {});
    context = null;
  }
  return { start, resume, speak, stop };
}
