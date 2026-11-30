// Measures background noise from the microphone. Calls onLevel(0..1) every frame.
// Returns false if the microphone is blocked (the app then works without it).
export async function startNoiseMeter(onLevel) {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) { const x = (v - 128) / 128; sum += x * x; }
      onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
      requestAnimationFrame(tick);
    };
    tick();
    return true;
  } catch {
    return false;
  }
}