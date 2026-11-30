const worklet = new URL('./pcm-worklet.js?no-inline', import.meta.url);

export function createWhisper({ result, error, level, listening, phase }) {
  let context, stream, work, lang, request;
  let active = false, enabled = false, suspended = false, generation = 0;
  let floor, recent, frames, voiced, quiet, samples;
  let calibration;

  function reset() {
    recent = [];
    frames = [];
    voiced = quiet = samples = 0;
  }

  function pause() {
    enabled = false;
    suspended = true;
    reset();
  }

  function arm() {
    if (!active || !work || enabled || suspended || request) return;
    reset();
    enabled = true;
    listening('Whisper · ' + lang());
  }

  function resume() {
    suspended = false;
    arm();
  }

  async function transcribe() {
    const pcm = new DataView(new ArrayBuffer(samples * 2));
    let offset = 0;
    for (const frame of frames) {
      for (const sample of frame) {
        pcm.setInt16(offset, Math.max(-1, Math.min(1, sample)) * 32767, true);
        offset += 2;
      }
    }
    enabled = false;
    reset();
    const pending = new AbortController();
    request = pending;
    const timeout = setTimeout(() => pending.abort(), 15000);
    phase('Processing');
    const query = new URLSearchParams({ lang: lang(), rate: context.sampleRate });
    try {
      const response = await fetch('/api/transcribe?' + query, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: pcm.buffer,
        signal: pending.signal,
      });
      if (!response.ok) throw new Error('Whisper HTTP ' + response.status);
      const { text } = await response.json();
      if (!active || request !== pending) return;
      if (text) result(text, 0);
      else error('no-transcript');
    } catch {
      if (active && request === pending) error('transcription-unavailable');
    } finally {
      clearTimeout(timeout);
      if (request === pending) {
        request = null;
        arm();
      }
    }
  }

  function capture({ data }) {
    if (!enabled) return;
    const rate = context.sampleRate;
    const time = data.length / rate;
    let total = 0;
    for (const sample of data) total += sample * sample;
    const volume = Math.sqrt(total / data.length);
    level(Math.min(1, volume * 4));
    if (calibration > 0) {
      calibration -= time;
      floor = Math.min(0.035, Math.max(floor, volume));
    }
    const audible = volume > Math.max(0.013, floor * 2.3);
    if (!frames.length && !audible) {
      floor = floor * 0.96 + volume * 0.04;
      recent.push(data);
      if (recent.length > Math.ceil(0.28 / time)) recent.shift();
      return;
    }
    if (!frames.length) {
      frames = recent;
      samples = frames.reduce((total, frame) => total + frame.length, 0);
    }
    frames.push(data);
    samples += data.length;
    if (audible) {
      quiet = 0;
      voiced += time;
      if (voiced >= 0.13 && voiced - time < 0.13) phase('Hearing');
    } else {
      quiet += time;
    }
    if (quiet < 0.55 && samples < rate * 7.5) return;
    if (voiced >= 0.13) transcribe();
    else reset();
  }

  async function start(locale, ready) {
    if (active) return;
    active = true;
    suspended = false;
    lang = locale;
    floor = 0.004;
    calibration = 0.12;
    const turn = ++generation;
    try {
      context = new AudioContext({ sampleRate: 16000 });
      context.resume().catch(() => {});
      const audio = context;
      const input = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!active || turn !== generation) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = input;
      await audio.audioWorklet.addModule(worklet);
      if (!active || turn !== generation) return;
      await audio.resume();
      if (!active || turn !== generation) return;
      work = new AudioWorkletNode(audio, 'saarthi-pcm');
      const muted = audio.createGain();
      muted.gain.value = 0;
      audio.createMediaStreamSource(stream).connect(work).connect(muted).connect(audio.destination);
      work.port.onmessage = capture;
      ready(false);
      arm();
    } catch (cause) {
      if (active && turn === generation) error(cause.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture');
    }
  }

  function stop() {
    active = false;
    generation++;
    pause();
    request?.abort();
    request = null;
    if (work) work.port.onmessage = null;
    work = null;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    context?.close().catch(() => {});
    context = null;
  }

  return { start, resume, pause, stop };
}
