import { speak, listen, speechSupported } from "./speech.js";
import { stripWakeWord, matchIntent, parseIntent, detectLanguage } from "./commands.js";
import { extractEta, extractReason, buildMessage } from "./reply.js";
import { customerMessages, landmarks, RIDER } from "./data.js";
import { rankLandmarks, isAmbiguous, distanceMetres, tokens } from "./landmarks.js";
import { renderMap } from "./map.js";
import { startNoiseMeter } from "./noise.js";

const CANCEL_WINDOW_MS = 3000;
const CONFIDENT = 0.8;   // at or above: act at once
const MINIMUM = 0.6;     // below: treat as not heard
const NOISY_LEVEL = 0.35;

const FIRST = ["first", "one", "pehla", "modalu", "ondu"];
const SECOND = ["second", "two", "doosra", "eradane", "eradu"];
const ONE = ["1", "one", "ek", "ondu", "onnu"];
const TWO = ["2", "two", "do", "eradu", "rendu"];
const THREE = ["3", "three", "teen", "mooru", "moonu"];
const LABELS = { start_shift: "start shift", message: "send a message", call: "call the customer", repeat: "repeat", cancel: "cancel" };

const $ = (id) => document.getElementById(id);
const state = {
  online: false, lastSaid: "", failures: 0, msgIndex: 0, sayId: 0,
  current: customerMessages[0], // customer the rider is replying to
  pending: null,                // message waiting out the cancel window
  pin: null,                    // landmark confirmation in progress
  confirm: null,                // "Did you say...?" in progress
  menu: false,                  // numbered fallback menu is active
  awaitEta: false,              // menu option 2: waiting for the minutes
  queue: [],                    // messages saved while offline
  noisy: false, level: 0, meterOn: false,
  voiceMode: false,             // true once the rider uses the mic
};

const lang = () => $("lang").value;
const log = (line) => { $("log").textContent = `${new Date().toLocaleTimeString()} ${line}\n` + $("log").textContent; };
const setStatus = (text, active = false) => { $("status").textContent = text; $("status").classList.toggle("listening", active); };
const hasAny = (text, words) => tokens(text).some((t) => words.includes(t));
const listenAgain = () => state.voiceMode && startListening();

// onEnd runs only if no newer say() has replaced this one.
// "short" is a shorter version spoken when the road is loud.
function say(text, onEnd, short) {
  const id = ++state.sayId;
  state.lastSaid = text;
  $("card-text").textContent = text;
  const spoken = state.noisy && short ? short : text;
  speak(spoken, lang(), () => { if (id === state.sayId && onEnd) onEnd(); },
    { volume: state.noisy ? 1 : 0.8, rate: state.noisy ? 0.8 : 0.9 });
  log(`SAY: ${spoken}`);
}

function addBubble(text, kind, note = "", mark = "✓") {
  const b = document.createElement("div");
  b.className = `bubble ${kind}`;
  b.textContent = text;
  if (note) {
    const n = document.createElement("small");
    n.textContent = note;
    b.append(n);
  }
  let tick = null;
  if (kind === "out") {
    tick = document.createElement("span");
    tick.className = "tick";
    tick.textContent = ` ${mark}`;
    b.append(tick);
  }
  $("chat").append(b);
  $("chat").scrollTop = $("chat").scrollHeight;
  return tick;
}

// ---------- Noise ----------
function updateNoisy() {
  const noisy = state.level > NOISY_LEVEL || $("sim-noise").checked;
  if (noisy !== state.noisy) log(noisy ? "NOISE: loud, speaking louder and shorter" : "NOISE: normal");
  state.noisy = noisy;
}

function onLevel(x) {
  state.level = state.level * 0.9 + x * 0.1;
  $("meter-bar").style.width = `${Math.round(state.level * 100)}%`;
  updateNoisy();
}

// ---------- Step 1: reply flow ----------
function handleReply(rest) {
  const eta = extractEta(rest);
  if (eta === null) return say("How many minutes? Say, tell customer 5 minutes.", listenAgain);

  const reason = extractReason(rest);
  const customerLang = state.current.lang;
  const sendText = buildMessage(reason, eta, customerLang);
  const readBack = buildMessage(reason, eta, lang());

  state.pending = { text: sendText, note: customerLang !== lang() ? `You said: ${readBack}` : "", timer: null };
  $("cancel").hidden = false;

  say(`Sending: ${readBack} Say cancel to stop.`, () => {
    if (!state.pending) return;
    listenAgain(); // listen for "cancel"
    state.pending.timer = setTimeout(sendPending, CANCEL_WINDOW_MS);
  }, "Sending. Say cancel to stop.");
}

function sendPending() {
  if (!state.pending) return;
  const { text, note } = state.pending;
  state.pending = null;
  $("cancel").hidden = true;
  if (!navigator.onLine) { // Step 3: offline queue
    state.queue.push(addBubble(text, "out", note, "⏳"));
    return say("No network. Message saved.");
  }
  addBubble(text, "out", note);
  say("Sent.");
}

function cancelPending() {
  if (!state.pending) return;
  clearTimeout(state.pending.timer);
  state.pending = null;
  $("cancel").hidden = true;
  say("Cancelled. Message not sent.");
}

window.addEventListener("online", () => {
  const n = state.queue.length;
  state.queue.splice(0).forEach((tick) => { tick.textContent = " ✓"; });
  if (n) say("Network is back. Saved messages sent.");
});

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
  say(question, () => state.pin && listenAgain());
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
  if (confidence < MINIMUM) return retryPin("Didn't catch that.");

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

// ---------- Step 3: commands, confidence, fallbacks ----------
function run(intent, rest) {
  state.failures = 0;
  state.menu = false;
  switch (intent) {
    case "start_shift": state.online = true; return say("Shift started. You are online.");
    case "message":     return handleReply(rest);
    case "call":        return say("Calling the customer."); // TODO (Step 4)
    case "repeat":      return say(state.lastSaid || "Nothing to repeat.");
    case "cancel":      return say("Nothing to cancel.");
    default:            return handleMisheard();
  }
}

// 0.6-0.8 confidence or a fuzzy match: read back before acting.
function askConfirm(intent, rest) {
  state.confirm = { intent, rest };
  say(`Did you say ${LABELS[intent] || intent}?`, listenAgain);
}

function handleConfirmAnswer(raw) {
  const answer = parseIntent(stripWakeWord(raw).rest);
  const c = state.confirm;
  state.confirm = null;
  if (answer === "yes") return run(c.intent, c.rest);
  say("Okay. Say it again.", listenAgain);
}

// Numbered menu shown after two failures: one = call, two = message, three = repeat.
function handleMenu(raw) {
  const { rest } = stripWakeWord(raw);
  if (hasAny(rest, ONE)) { run("call", rest); return true; }
  if (hasAny(rest, THREE)) { run("repeat", rest); return true; }
  if (hasAny(rest, TWO)) {
    state.menu = false;
    state.awaitEta = true;
    say("Say the minutes, for example five.", listenAgain);
    return true;
  }
  return false;
}

function handleTranscript(raw, confidence = 1) {
  const langs = detectLanguage(raw);
  log(`HEARD: "${raw}" (confidence ${confidence.toFixed(2)}, language ${langs.join("+") || "?"}${langs.length > 1 ? ", mixed" : ""})`);
  $("heard").textContent = `Heard: ${raw}`;

  // During the cancel window, "cancel" works without the wake word.
  if (state.pending) {
    if (parseIntent(stripWakeWord(raw).rest) === "cancel") cancelPending();
    return;
  }
  if (state.pin) return handlePinAnswer(raw, confidence);
  if (state.confirm) return handleConfirmAnswer(raw);
  if (state.awaitEta) { state.awaitEta = false; return handleReply(raw); }
  if (confidence < MINIMUM) return handleMisheard();
  if (state.menu && handleMenu(raw)) return;

  const { heardWake, rest } = stripWakeWord(raw);
  if (!heardWake) return log("No wake word, ignored.");

  const { intent, fuzzy } = matchIntent(rest);
  log(`INTENT: ${intent}${fuzzy ? " (fuzzy)" : ""}`);
  if (intent === "unknown") return handleMisheard();
  if (fuzzy || confidence < CONFIDENT) return askConfirm(intent, rest);
  run(intent, rest);
}

function handleMisheard() {
  state.failures += 1;
  if (state.failures === 1) return say("Didn't catch that. Say again.", listenAgain);
  if (state.failures === 2) {
    state.menu = true;
    return say("Say one to call, two to message, three to repeat.", listenAgain);
  }
  state.menu = false;
  say("Please stop safely and tap the screen.");
}

function startListening() {
  if (!speechSupported()) return say("Voice not supported here. Use the test box.");
  if (!state.meterOn) { state.meterOn = true; startNoiseMeter(onLevel); }
  setStatus("Listening", true);
  listen(lang(), {
    onResult: handleTranscript,
    onError: (e) => {
      log(`ERROR: ${e}`);
      if (e === "aborted" || state.pending) return;
      if (state.pin) return retryPin("I heard nothing.");
      if (state.confirm) { state.confirm = null; return say("Didn't hear. Say the command again.", listenAgain); }
      handleMisheard();
    },
    onEnd: () => setStatus("Idle"),
  });
}

function simulateMessage() {
  const m = customerMessages[state.msgIndex++ % customerMessages.length];
  state.current = m;
  state.pin = null;
  state.confirm = null;
  $("map").hidden = true;
  addBubble(`${m.customer}: ${m.text}`, "in");
  say(`${m.customer} says: ${m.text}`, () => startPinFlow(m.text), m.text);
}

$("mic").addEventListener("click", () => { state.voiceMode = true; startListening(); });
$("cancel").addEventListener("click", cancelPending);
$("simulate").addEventListener("click", simulateMessage);
$("sim-noise").addEventListener("change", updateNoisy);
$("test-form").addEventListener("submit", (e) => {
  e.preventDefault();
  state.voiceMode = false;
  handleTranscript($("test-input").value, 1);
  $("test-input").value = "";
});

if (!speechSupported()) log("SpeechRecognition unavailable. Use Chrome or Edge, or the test box.");