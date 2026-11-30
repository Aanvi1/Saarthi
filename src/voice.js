import { recognitionHints } from './commands.js';
import { createWhisper } from './whisper.js';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const locales = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN' };
export const usesWhisper = import.meta.env?.VITE_SAARTHI_STT === 'whisper';
export const voiceSupported = usesWhisper
  ? Boolean(navigator.mediaDevices?.getUserMedia && window.AudioContext && window.AudioWorkletNode)
  : Boolean(Recognition);

export function createVoice({ result, error, level, listening, phase, preview, noMatch }, mobile =
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) {
  const whisper = usesWhisper ? createWhisper({ result, error, level, listening, phase }) : null;
  let active = false, recognition, restart, speaking = false, generation = 0;
  let context, stream, frame, speechTurn = 0, chimeTimer, speechTimer, biasSupported = true;

  function resume(lang, fromTap = false) {
    if (whisper) { if (!speaking) whisper.resume(); return; }
    clearTimeout(restart);
    if (!active || speaking || recognition) return;
    const begin = () => {
      if (!active || speaking || recognition) return;
      const rec = new Recognition();
      recognition = rec;
      rec.lang = locales[lang()];
      rec.continuous = !mobile;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      const Phrase = window.SpeechRecognitionPhrase;
      if (!mobile && biasSupported && Phrase && rec.phrases) {
        try { rec.phrases.push(...recognitionHints.map((text) => new Phrase(text, 2))); }
        catch { biasSupported = false; }
      }
      let paused = false, heardSpeech = false, terminal = false, finalTimer;
      const current = () => active && !paused && !speaking && rec === recognition;
      rec.onaudiostart = () => { if (current()) listening(rec.lang); };
      rec.onspeechstart = () => {
        if (!current()) return;
        clearTimeout(finalTimer);
        heardSpeech = true;
        terminal = false;
        phase('Hearing');
      };
      rec.onspeechend = () => {
        if (!current() || terminal) return;
        phase('Processing');
        if (!mobile) return;
        clearTimeout(finalTimer);
        finalTimer = setTimeout(() => {
          if (!current() || terminal) return;
          rec.pauseForPrompt();
          error('no-transcript');
        }, 4500);
      };
      rec.onnomatch = (event) => {
        clearTimeout(finalTimer);
        if (!current() || terminal) return;
        terminal = true;
        const entry = event.results?.[event.resultIndex] ?? event.results?.[0];
        if (!entry || !noMatch(Array.from(entry))) error('no-transcript');
      };
      rec.onresult = (event) => {
        if (!active || speaking || paused || rec !== recognition) return;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const entry = event.results[i];
          if (!entry.length) continue;
          if (!entry.isFinal) {
            heardSpeech = true;
            terminal = false;
            preview(entry[0].transcript);
            continue;
          }
          clearTimeout(finalTimer);
          terminal = true;
          const candidates = Array.from(entry, (candidate) => ({
            transcript: candidate.transcript,
            confidence: Number.isFinite(candidate.confidence) ? candidate.confidence : 0,
          }));
          result(candidates[0].transcript, candidates[0].confidence, candidates.slice(1));
          if (paused || !active || rec !== recognition) break;
        }
      };
      rec.onerror = ({ error: code }) => {
        clearTimeout(finalTimer);
        if (!active || speaking || paused || rec !== recognition || code === 'aborted') return;
        terminal = true;
        if (code === 'phrases-not-supported' && biasSupported) {
          biasSupported = false;
          return;
        }
        error(code);
      };
      rec.onend = () => {
        clearTimeout(finalTimer);
        if (recognition !== rec) return;
        const missed = current() && heardSpeech && !terminal;
        recognition = null;
        if (missed) error('no-transcript');
        resume(lang);
      };
      rec.pauseForPrompt = () => {
        if (paused) return;
        paused = true;
        clearTimeout(finalTimer);
        rec.abort();
      };
      try { rec.start(); } catch (cause) {
        recognition = null;
        error(cause.name === 'NotAllowedError' ? 'not-allowed' : 'start-failed');
      }
    };
    if (fromTap) begin();
    else restart = setTimeout(begin, 120);
  }

  async function start(lang, ready) {
    if (!voiceSupported || active) return;
    if (whisper) return whisper.start(lang, ready);
    active = true;
    const token = ++generation;
    if (mobile) {
      // Browser recognition opens the mic directly from the Start voice tap.
      ready(false);
      resume(lang, true);
      return;
    }
    ready(true);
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
    clearTimeout(speechTimer);
    speaking = true;
    clearTimeout(restart);
    recognition?.pauseForPrompt();
    whisper?.pause();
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
        clearTimeout(speechTimer);
        speaking = false;
        done(played);
      };
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = locales[lang];
      utterance.rate = noisy ? 0.76 : 0.85;
      utterance.volume = noisy ? 1 : 0.85;
      const waitForSpeech = (limit) => {
        clearTimeout(speechTimer);
        speechTimer = setTimeout(() => {
          if (complete || turn !== speechTurn) return;
          complete = true;
          window.speechSynthesis.cancel();
          complete = false;
          finish(false);
        }, limit);
      };
      utterance.onstart = () => {
        if (!complete && turn === speechTurn) waitForSpeech(20000);
      };
      utterance.onend = () => finish(true);
      utterance.onerror = () => finish(false);
      waitForSpeech(4500);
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
    whisper?.stop();
    active = speaking = false;
    generation++;
    speechTurn++;
    clearTimeout(chimeTimer);
    clearTimeout(speechTimer);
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
