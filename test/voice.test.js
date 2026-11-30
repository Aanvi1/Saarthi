import assert from 'node:assert/strict';
import { test } from 'node:test';

const sessions = [];
globalThis.window = {
  SpeechRecognition: class {
    start() { sessions.push(this); this.onstart(); }
    abort() { this.onend(); }
    hear(transcript) {
      this.onresult({ resultIndex: 0, results: [[{ transcript, confidence: 1 }]] });
      this.onend();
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
