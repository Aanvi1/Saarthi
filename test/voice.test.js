import assert from 'node:assert/strict';
import { test } from 'node:test';

const sessions = [];
globalThis.window = {
  SpeechRecognition: class {
    start() { sessions.push(this); this.onaudiostart(); }
    abort() { this.onend(); }
    hear(transcript, confidence = 1, alternatives = []) {
      const entry = [{ transcript, confidence }, ...alternatives];
      entry.isFinal = true;
      this.onresult({ resultIndex: 0, results: [entry] });
    }
  },
};
globalThis.cancelAnimationFrame = () => {};
const { createSession } = await import('../src/session.js');

test('voice restarts with the selected locale and blocks sends without a spoken read-back', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const app = createSession(() => {});
  app.start();
  context.mock.timers.tick(120);
  assert.equal(sessions.at(-1).lang, 'en-IN');
  sessions.at(-1).hear('Kannada');
  context.mock.timers.tick(120);
  assert.equal(sessions.at(-1).lang, 'kn-IN');
  sessions.at(-1).hear('Saarthi, shift shuru');
  context.mock.timers.tick(120);
  assert.equal(app.view.shift, true);
  sessions.at(-1).hear('Saarthi, tell customer 5 minutes');
  context.mock.timers.tick(3000);
  assert.equal(app.view.pending, null);
  assert.equal(app.view.chat.length, 0);
  app.stop();
  const count = sessions.length;
  context.mock.timers.tick(6000);
  assert.equal(sessions.length, count);
});

test('continuous capture confirms an alternate command and ignores alternate confirmations', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const app = createSession(() => {});
  app.transcript('English');
  app.start();
  context.mock.timers.tick(120);
  const rec = sessions.at(-1);
  assert.equal(rec.continuous, true);
  assert.equal(rec.maxAlternatives, 3);
  rec.hear('ambient talk');
  context.mock.timers.tick(250);
  assert.equal(sessions.at(-1), rec);
  assert.equal(app.view.status, 'Listening');
  rec.hear('Sarti set shirt', 0.52, [{ transcript: 'Saar thi, start my shift', confidence: 0.73 }]);
  assert.match(app.view.card, /Did you say start shift/);
  assert.match(app.view.log[0], /en-IN.*0\.52.*Confirm alternate/);
  assert.equal(app.view.shift, false);
  context.mock.timers.tick(120);
  sessions.at(-1).hear('yes no', 0.95, [{ transcript: 'yes', confidence: 0.90 }]);
  assert.equal(app.view.shift, false);
  context.mock.timers.tick(120);
  sessions.at(-1).hear('yes.');
  assert.equal(app.view.shift, true);
  app.stop();
});

test('voice cancellation gets three seconds after the microphone reopens', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.SpeechSynthesisUtterance = class {};
  window.speechSynthesis = {
    cancel() {},
    speak(utterance) { utterance.onend(); },
  };
  try {
    const app = createSession(() => {});
    app.transcript('English');
    app.start();
    context.mock.timers.tick(120);
    sessions.at(-1).hear('Saarthi — tell customer 5 minutes.');
    assert.ok(app.view.pending);
    context.mock.timers.tick(120);
    context.mock.timers.tick(2999);
    sessions.at(-1).hear('Cancel.');
    context.mock.timers.tick(1);
    assert.equal(app.view.pending, null);
    assert.equal(app.view.chat.length, 0);
    assert.match(app.view.card, /Message cancelled/);
    app.stop();
  } finally {
    delete window.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
  }
});

test('mobile captures one utterance, shows interim words and confirms unrated commands', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const ua = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
  Object.defineProperty(navigator, 'userAgent', { value: 'iPhone', configurable: true });
  const app = createSession(() => {});
  try {
    app.start();
    context.mock.timers.tick(120);
    assert.equal(sessions.at(-1).continuous, false);
    sessions.at(-1).hear('English', 0);
    assert.equal(app.view.setup, false);
    context.mock.timers.tick(120);
    const rec = sessions.at(-1);
    rec.onspeechstart();
    rec.onresult({ resultIndex: 0, results: [[{ transcript: 'Saarthi, shift shuru' }]] });
    assert.equal(app.view.heard, 'Saarthi, shift shuru');
    assert.equal(app.view.shift, false);
    rec.onspeechend();
    assert.equal(app.view.status, 'Processing');
    rec.hear('Saarthi, shift shuru', 0);
    assert.match(app.view.card, /Did you say start shift/);
    context.mock.timers.tick(120);
    sessions.at(-1).hear('yes', 0);
    assert.equal(app.view.shift, true);

    context.mock.timers.tick(120);
    const stalled = sessions.at(-1);
    stalled.onspeechstart();
    stalled.onspeechend();
    context.mock.timers.tick(4500);
    assert.match(app.view.log[0], /no-transcript/);
    context.mock.timers.tick(120);
    assert.notEqual(sessions.at(-1), stalled);
  } finally {
    app.stop();
    if (ua) Object.defineProperty(navigator, 'userAgent', ua);
    else delete navigator.userAgent;
  }
});

test('a stalled spoken prompt releases recognition instead of leaving the app speaking', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.SpeechSynthesisUtterance = class {};
  window.speechSynthesis = { cancel() {}, speak() {} };
  const app = createSession(() => {});
  try {
    const count = sessions.length;
    app.start();
    assert.equal(app.view.status, 'Speaking');
    context.mock.timers.tick(4500);
    context.mock.timers.tick(120);
    assert.equal(sessions.length, count + 1);
    assert.equal(app.view.status, 'Listening');
  } finally {
    app.stop();
    delete window.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
  }
});

test('silent recognition cycles keep the incoming or landmark prompt available', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const app = createSession(() => {});
  app.transcript('English');
  app.start();
  context.mock.timers.tick(120);
  app.message();
  context.mock.timers.tick(120);
  for (let i = 0; i < 4; i++) {
    const rec = sessions.at(-1);
    rec.onerror({ error: 'no-speech' });
    rec.onend();
    context.mock.timers.tick(120);
  }
  assert.deepEqual(app.view.choices, ['Confirm pin', 'Reject pin']);
  sessions.at(-1).hear('one', 0.4);
  assert.equal(app.view.pin.name, 'Maruthi Temple');
  app.stop();
});

test('a browser no-match can supply a number for the generic fallback', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const app = createSession(() => {});
  app.transcript('English');
  app.start();
  context.mock.timers.tick(120);
  app.showMenu();
  context.mock.timers.tick(120);
  sessions.at(-1).onnomatch({});
  assert.deepEqual(app.view.choices, ['Call', 'Message', 'Repeat']);
  context.mock.timers.tick(120);
  sessions.at(-1).onnomatch({ resultIndex: 0, results: [[{ transcript: 'won', confidence: 0.25 }]] });
  assert.equal(app.view.call.status, 'Connected');
  assert.match(app.view.log.at(1), /Speech no-match.*won/);
  app.stop();
});

test('mobile requests the microphone on Start voice and releases it before recognition', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const originalUA = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
  const originalMedia = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  let grant;
  let stopped = false;
  Object.defineProperty(navigator, 'userAgent', { value: 'iPhone', configurable: true });
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: () => new Promise((resolve) => { grant = resolve; }) },
    configurable: true,
  });
  const app = createSession(() => {});
  try {
    const count = sessions.length;
    app.start();
    assert.equal(typeof grant, 'function');
    context.mock.timers.tick(120);
    assert.equal(sessions.length, count);
    grant({ getTracks: () => [{ stop() { stopped = true; } }] });
    await Promise.resolve();
    assert.equal(stopped, true);
    context.mock.timers.tick(120);
    assert.equal(sessions.length, count + 1);
    assert.equal(app.view.status, 'Listening');
  } finally {
    app.stop();
    if (originalUA) Object.defineProperty(navigator, 'userAgent', originalUA);
    else delete navigator.userAgent;
    if (originalMedia) Object.defineProperty(navigator, 'mediaDevices', originalMedia);
    else delete navigator.mediaDevices;
  }
});
