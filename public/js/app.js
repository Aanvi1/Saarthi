import { speak, listen, speechSupported } from "./speech.js";
import { stripWakeWord, parseIntent } from "./commands.js";
import { extractEta, extractReason, buildMessage } from "./reply.js";
import { customerMessages } from "./data.js";

const CANCEL_WINDOW_MS = 3000;
const $ = (id) => document.getElementById(id);
const state = {
  online: false, lastSaid: "", failures: 0, msgIndex: 0,
  current: customerMessages[0], // customer the rider is replying to
  pending: null,                // message waiting out the cancel window
};

const lang = () => $("lang").value;
const log = (line) => { $("log").textContent = `${new Date().toLocaleTimeString()} ${line}\n` + $("log").textContent; };
const setStatus = (text, active = false) => { $("status").textContent = text; $("status").classList.toggle("listening", active); };

function say(text, onEnd) {
  state.lastSaid = text;
  $("card-text").textContent = text;
  speak(text, lang(), onEnd);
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

// ---------- Voice handling ----------
function handleTranscript(raw, confidence = 1) {
  log(`HEARD: "${raw}" (confidence ${confidence.toFixed(2)})`);

  // During the cancel window, "cancel" works without the wake word.
  if (state.pending) {
    if (parseIntent(stripWakeWord(raw).rest) === "cancel") cancelPending();
    return;
  }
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
    onError: (e) => { log(`ERROR: ${e}`); if (!state.pending) handleMisheard(); },
    onEnd: () => setStatus("Idle"),
  });
}

function simulateMessage() {
  const m = customerMessages[state.msgIndex++ % customerMessages.length];
  state.current = m;
  addBubble(`${m.customer}: ${m.text}`, "in");
  say(`${m.customer} says: ${m.text}`); // TODO (Step 2): landmark matching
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
