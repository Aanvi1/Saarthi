import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWhisper } from '../src/whisper.js';

test('Whisper sends a voiced PCM clip and stays paused during the resulting prompt', async (context) => {
  const phases = [];
  const transcripts = [];
  let work;
  let released = false;
  let uploads = 0;
  let listening = 0;
  class AudioNode {
    connect(target) { return target; }
  }
  context.mock.method(globalThis, 'fetch', async (url, options) => {
    uploads++;
    assert.equal(url, '/api/transcribe?lang=en&rate=16000');
    assert.equal(options.headers['Content-Type'], 'application/octet-stream');
    assert.ok(options.body.byteLength > 3200);
    return { ok: true, json: async () => ({ text: 'Saarthi, start my shift.' }) };
  });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop() { released = true; } }] }) },
  });
  globalThis.AudioContext = class {
    sampleRate = 16000;
    audioWorklet = { addModule: async () => {} };
    destination = new AudioNode();
    resume = async () => {};
    close = async () => {};
    createMediaStreamSource() { return new AudioNode(); }
    createGain() { return Object.assign(new AudioNode(), { gain: { value: 1 } }); }
  };
  globalThis.AudioWorkletNode = class extends AudioNode {
    port = {};
    constructor() { super(); work = this; }
  };
  const whisper = createWhisper({
    result(text) { transcripts.push(text); whisper.pause(); },
    error(code) { assert.fail(code); },
    level() {},
    listening() { listening++; },
    phase(status) { phases.push(status); },
  });
  try {
    await whisper.start(() => 'en', () => {});
    const frame = (volume) => work.port.onmessage({ data: new Float32Array(2048).fill(volume) });
    for (let i = 0; i < 4; i++) frame(0);
    for (let i = 0; i < 5; i++) frame(0.08);
    for (let i = 0; i < 5; i++) frame(0);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(uploads, 1);
    assert.deepEqual(phases, ['Hearing', 'Processing']);
    assert.deepEqual(transcripts, ['Saarthi, start my shift.']);
    assert.equal(listening, 1);
    whisper.resume();
    assert.equal(listening, 2);
  } finally {
    whisper.stop();
    delete navigator.mediaDevices;
    delete globalThis.AudioContext;
    delete globalThis.AudioWorkletNode;
  }
  assert.equal(released, true);
});
