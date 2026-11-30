import { speak, listen, speechSupported } from "./speech.js";
import { stripWakeWord, parseIntent } from "./commands.js";
import { extractEta, extractReason, buildMessage } from "./reply.js";
import { customerMessages, landmarks, RIDER } from "./data.js";
import { rankLandmarks, isAmbiguous, distanceMetres, tokens } from "./landmarks.js";
import { renderMap } from "./map.js";

const CANCEL_WINDOW_MS = 3000;
const FIRST = ["first", "one", "pehla", "modalu", "ondu"];
const SECOND = ["second", "two", "doosra", "eradane", "eradu"];

const $ = (id) => document.getElementById(id);
const state = {
  online: false, lastSaid: "", failures: 0, msgIndex: 0, sayId: 0,
  current: customerMessages[0], // customer the rider is replying to
  pending: null,                // message waiting out the cancel window
  pin: null,                    // landmark confirmation in progress
};

const lang = () => $("lang").value;
const log = (line) => { $("log").textContent = `${new Date().toLocaleTimeString()} ${line}\n` + $("log").textContent; };
const setStatus = (text, active = false) => { $("status").textContent = text; $("status").classList.toggle("listening", active); };
const hasAny = (text, words) => tokens(text).some((t) => words.includes(t));

// onEnd runs only if no newer say() has replaced this one.
function say(text, onEnd) {
  const id = ++state.sayId;
  state.lastSaid = text;
  $("card-text").textContent = text;
  speak(text, lang(), () => { if (id === state.sayId && onEnd) onEnd(); });
  log(`SAY: ${text}`);
}

function addBubble(text, kind, note = "") {
  const b = document.createElement("div");
  b.className = `bubble ${kind}`;
  b.textContent = text;
  if (note) {
    const n = document.createElement("small");
    n.textContent = note;
    b.append(n);
  }
  if (kind === "out") {
    const tick = document.createElement("span");
    tick.className = "tick";
    tick.textContent = " ✓";
    b.append(tick);
  }
  $("chat").append(b);
  $("chat").scrollTop = $("chat").scrollHeight;
}

// ---------- Step 1: reply flow ----------
function handleReply(rest) {
  const eta = extractEta(rest);
  if (eta === null) return say("How many minutes? Say, tell customer 5 minutes.");

  const reason = extractReason(rest);
  const customerLang = state.current.lang;
  const sendText = buildMessage(reason, eta, customerLang);
  const readBack = buildMessage(reason, eta, lang());

  state.pending = { text: sendText, note: customerLang !== lang() ? `You said: ${readBack}` : "", timer: null };
  $("cancel").hidden = false;

  say(`Sending: ${readBack} Say cancel to stop.`, () => {
    if (!state.pending) return;
    startListening(); // listen for "cancel"
    state.pending.timer = setTimeout(sendPending, CANCEL_WINDOW_MS);
  });
}

function sendPending() {
  if (!state.pending) return;
  addBubble(state.pending.text, "out", state.pending.note);
  state.pending = null;
  $("cancel").hidden = true;
  say("Sent.");
}

function cancelPending() {
  if (!state.pending) return;
  clearTimeout(state.pending.timer);
  state.pending = null;
  $("cancel").hidden = true;
  say("Cancelled. Message not sent.");
}

// ---------- Step 2: landmark to pin ----------
function startPinFlow(text) {
  const ranked = rankLandmarks(text, landmarks);
  log(`LANDMARKS: ${ranked.slice(0, 3).map((r) => `${r.landmark.name} ${r.score.toFixed(1)}`).join(", ") || "none"}`);
  if (ranked.length === 0) return;
  state.pin = { tries: 0 };
  proposePin(ranked);
}

function proposePin(ranked) {
  const pin = state.pin;
  if (isAmbiguous(ranked)) {
    pin.mode = "choose";
    pin.options = [ranked[0].landmark, ranked[1].landmark];
    askPin(`First, ${pin.options[0].name}, or second, ${pin.options[1].name}?`);
  } else {
    pin.mode = "confirm";
    pin.candidate = ranked[0].landmark;
    askPin(`Is it ${pin.candidate.ask || `near ${pin.candidate.name}`}?`);
  }
}

function askPin(question) {
  say(question, () => state.pin && startListening());
}

function handlePinAnswer(raw, confidence) {
  const pin = state.pin;
  const { rest } = stripWakeWord(raw);

  if (pin.mode === "reask") {
    const ranked = rankLandmarks(rest, landmarks);
    if (ranked.length === 0) return retryPin("I couldn't find that.");
    pin.tries = 0;
    return proposePin(ranked);
  }
  if (confidence < 0.6) return retryPin("Didn't catch that.");

  const intent = parseIntent(rest);
  if (pin.mode === "confirm") {
    if (intent === "yes") return confirmPin(pin.candidate);
    if (intent === "no") { pin.mode = "reask"; return askPin("Say the nearest landmark again."); }
  } else if (pin.mode === "choose") {
    if (hasAny(rest, FIRST)) return confirmPin(pin.options[0]);
    if (hasAny(rest, SECOND)) return confirmPin(pin.options[1]);
    if (intent === "no") { pin.mode = "reask"; return askPin("Say the nearest landmark again."); }
  }
  retryPin("Sorry.");
}

function retryPin(prefix) {
  const pin = state.pin;
  if (++pin.tries >= 3) {
    state.pin = null;
    return say("No pin set. Please stop safely and tap the screen.");
  }
  const hint = pin.mode === "choose" ? "Say first or second."
    : pin.mode === "reask" ? "Say the nearest landmark." : "Say yes or no.";
  askPin(`${prefix} ${hint}`);
}

function confirmPin(landmark) {
  state.pin = null;
  const metres = distanceMetres(RIDER, landmark);
  renderMap($("map"), landmarks, RIDER, landmark);
  say(`Pin set. Navigation updated, ${metres} metres.`);
}

// ---------- Voice handling ----------
function handleTranscript(raw, confidence = 1) {
  log(`HEARD: "${raw}" (confidence ${confidence.toFixed(2)})`);

  // During the cancel window, "cancel" works without the wake word.
  if (state.pending) {
    if (parseIntent(stripWakeWord(raw).rest) === "cancel") cancelPending();
    return;
  }
  // While confirming a pin, answers work without the wake word.
  if (state.pin) return handlePinAnswer(raw, confidence);

  if (confidence < 0.6) return handleMisheard();
  state.failures = 0;

  const { heardWake, rest } = stripWakeWord(raw);
  if (!heardWake) return log("No wake word, ignored.");

  const intent = parseIntent(rest);
  log(`INTENT: ${intent}`);

  switch (intent) {
    case "start_shift": state.online = true; return say("Shift started. You are online.");
    case "message":     return handleReply(rest);
    case "call":        return say("Calling the customer."); // TODO (Step 4)
    case "repeat":      return say(state.lastSaid || "Nothing to repeat.");
    default:            return handleMisheard();
  }
}

function handleMisheard() {
  state.failures += 1;
  if (state.failures === 1) return say("Didn't catch that. Say again.");
  if (state.failures === 2) return say("Say one to call, two to message, three to repeat.");
  say("Please stop safely and tap the screen.");
}

function startListening() {
  if (!speechSupported()) return say("Voice not supported here. Use the test box.");
  setStatus("Listening", true);
  listen(lang(), {
    onResult: handleTranscript,
    onError: (e) => {
      log(`ERROR: ${e}`);
      if (state.pending) return;
      if (state.pin) return retryPin("I heard nothing.");
      handleMisheard();
    },
    onEnd: () => setStatus("Idle"),
  });
}

function simulateMessage() {
  const m = customerMessages[state.msgIndex++ % customerMessages.length];
  state.current = m;
  state.pin = null;
  $("map").hidden = true;
  addBubble(`${m.customer}: ${m.text}`, "in");
  say(`${m.customer} says: ${m.text}`, () => startPinFlow(m.text));
}

$("mic").addEventListener("click", startListening);
$("cancel").addEventListener("click", cancelPending);
$("simulate").addEventListener("click", simulateMessage);
$("test-form").addEventListener("submit", (e) => {
  e.preventDefault();
  handleTranscript($("test-input").value, 1);
  $("test-input").value = "";
});

if (!speechSupported()) log("SpeechRecognition unavailable. Use Chrome or Edge, or the test box.");