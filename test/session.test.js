import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { extractEta } from '../src/reply.js';
import { stripWakeWord } from '../src/commands.js';

globalThis.window = {};
globalThis.cancelAnimationFrame = () => {};
const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key),
  setItem: (key, value) => storage.set(key, value),
};
let online = true;
Object.defineProperty(globalThis.navigator, 'onLine', { get: () => online });
const { createSession } = await import('../src/session.js');

beforeEach(() => {
  storage.clear();
  online = true;
});

function setup(lang = 'English') {
  const session = createSession(() => {});
  session.transcript(lang);
  return session;
}

test('language, wake gate, split command and summary', () => {
  const session = setup('Kannada');
  assert.equal(session.view.lang, 'kn');
  session.transcript('shift shuru');
  assert.equal(session.view.shift, false);
  session.transcript('Saarthi');
  session.transcript('shift shuru');
  assert.equal(session.view.shift, true);
  session.transcript('Saarthi, how many orders and how much did I earn?');
  assert.match(session.view.card, /14.*1,120.*180/);
  assert.equal(stripWakeWord('saarthiprogram').heardWake, false);
});

test('customer messages propose a pin and ask again after rejection', () => {
  const session = setup();
  session.message();
  session.transcript('no');
  session.transcript('Raju');
  assert.match(session.view.card, /First, Raju Tailors, or second, Raju Tiffins/);
  session.transcript('first');
  assert.equal(session.view.pin, null);
  assert.equal(session.view.preview.name, 'Raju Tailors');
  session.transcript('houdu');
  assert.equal(session.view.pin.name, 'Raju Tailors');
  assert.match(session.view.card, /300 metres/);
});

test('medium confidence requires confirmation and incoming call can be answered', () => {
  const session = setup();
  session.transcript('Saarthi, phone maadu', 0.7);
  assert.equal(session.view.call, null);
  session.transcript('yes');
  assert.equal(session.view.call.status, 'Connected');
  session.transcript('Saarthi, end call');
  session.incomingCall();
  session.transcript('answer');
  assert.equal(session.view.call.status, 'Connected');
  session.endCall();
  assert.equal(session.view.call, null);
});

test('reads back customer translation, cancels, and preserves offline queue on reload', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  online = false;
  const session = setup();
  session.message();
  session.message();
  session.transcript('yes');
  session.transcript("Saarthi, tell customer I'm at a signal");
  session.transcript('five');
  assert.match(session.view.pending.text, /ನಿಮಿಷ/);
  assert.match(session.view.pending.translation, /signal/);
  session.transcript('cancel');
  context.mock.timers.tick(3000);
  assert.equal(session.view.chat.length, 2);

  session.transcript('Saarthi, tell customer 5 minutes');
  context.mock.timers.tick(2999);
  assert.ok(session.view.pending);
  context.mock.timers.tick(1);
  assert.ok(session.view.chat.at(-1).queued);
  const reloaded = createSession(() => {});
  assert.ok(reloaded.view.chat[0].queued);
  online = true;
  reloaded.flush();
  assert.equal(reloaded.view.chat[0].queued, false);
  assert.equal(createSession(() => {}).view.chat.length, 0);
});

test('fallback, Tamil digits and stop during a pending quick reply', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(extractEta('ஐந்து நிமிடம்'), 5);
  assert.equal(extractEta('೫'), 5);
  assert.equal(extractEta('५१'), 51);
  assert.equal(extractEta('1000'), null);
  const session = setup('Tamil');
  session.transcript('Saarthi, noise', 0.4);
  session.transcript('Saarthi, noise', 0.4);
  session.transcript('two');
  session.transcript('five');
  assert.match(session.view.pending.translation, /நிமிடத்தில்/);
  session.transcript('cancel');
  session.incomingCall();
  session.transcript('quick reply');
  assert.match(session.view.pending.text, /4 minutes/);
  session.transcript('Saarthi, stop listening');
  context.mock.timers.tick(3000);
  assert.equal(session.view.pending, null);
  assert.equal(session.view.chat.length, 0);
});

test('recognizes native-script and segmented wake words with normal speech punctuation', () => {
  for (const command of ['सारथि शिफ्ट शुरू।', 'Saar thi — start my shift.', 'சார்த்தி: ஷிப்ட் தொடங்கு']) {
    const session = setup();
    session.transcript(command);
    assert.equal(session.view.shift, true, command);
  }
});

test('the active fallback accepts low-confidence spoken options and repeats a message, not the menu', () => {
  for (const [choice, expected] of [
    ['one', /Calling Priya/],
    ['option २', /How many minutes/],
    ['Saarthi, number three', /Customer says: Blue gate/],
  ]) {
    const session = setup();
    session.message();
    session.transcript('yes');
    session.transcript('Saarthi, noise', 0.4);
    session.transcript('Saarthi, noise', 0.4);
    assert.match(session.view.card, /Say one to call/);
    session.transcript(choice, 0.45);
    assert.match(session.view.card, expected, choice);
  }
  const session = setup();
  session.transcript('Saarthi, noise', 0.4);
  session.transcript('Saarthi, noise', 0.4);
  session.transcript('three');
  assert.equal(session.view.card, 'Nothing to repeat.');
});

test('simulator numbers answer or decline calls and confirm or reject pins', () => {
  const session = createSession(() => {});
  session.incomingCall();
  session.transcript('1', 0.45);
  assert.equal(session.view.call.status, 'Connected');
  session.endCall();
  session.incomingCall();
  session.transcript('3');
  assert.equal(session.view.call, null);

  session.message();
  session.transcript('1', 0.45);
  assert.equal(session.view.pin?.name, 'Maruthi Temple');
  session.message();
  session.transcript('2');
  assert.match(session.view.card, /Say the nearest landmark again/);
  assert.equal(session.view.preview, null);

  session.message();
  assert.deepEqual(session.view.choices, ['Repeat message', 'Reply with ETA']);
  session.selectOption(0);
  assert.match(session.view.card, /Customer says: Come to the third floor/);
});

test('the generic fallback handles common phone transcriptions', () => {
  const session = setup();
  session.transcript('Saarthi, noise', 0.4);
  session.transcript('Saarthi, noise', 0.4);
  session.transcript('to', 0.3);
  assert.match(session.view.card, /How many minutes/);
  session.transcript('five');
  assert.match(session.view.pending?.text || '', /5 minutes/);
  session.cancel();
});
