# Saarthi prototype plan

Theme **Livelihoods and small business**. Bengaluru delivery riders can hear changing delivery instructions, reply with an ETA and confirm a landmark without handling the screen during a voice session.

| Capability | Starting point | Completion check |
|---|---|---|
| Voice session | One-shot recognition and an unbounded noise stream | Spoken language setup, wake phrase, six-second command window, restart after prompts, explicit stop and microphone cleanup |
| Inbox and reply | Seed messages and template ETA replies | Three localized announcements, chime, four rider languages, customer-language preview, three-second cancellation, persistent simulated outbox |
| Navigation | Ranked mock landmarks and confirmation | Preview candidate, accept yes/no and numbered disambiguation, update mock pin only after confirmation |
| Calls and shift | Placeholder call, no summary | Mock incoming and outgoing calls, voice answer/end/quick reply, seeded earnings recap |
| Presentation | Static HTML and developer log | Mobile-first React, large status card, touch lock in riding mode, typed stationary demo |

Build order is local data and parsing, conversation flows, React and speech lifecycle, then verification and submission alignment. One browser gesture starts microphone access while parked. Use OS-routed Bluetooth. Browser and OS support affect voice availability. Platform notifications, telephony, real routing and payouts are simulated.

## Submission and pilot

Use the same short demo sequence in the app, deck and video. Choose a language, start shift, hear an update, confirm a landmark, read back and send an ETA, answer or defer a call, then hear earnings. Show the cancellation and offline states in the recording. Deploy the static build over HTTPS for the optional link bonus.

Treat the supplied audience figures as claims requiring source verification before publication. Treat the proposed reductions in touches (70%) and address-related failures (25%), first-try recognition (85%), week-eight retention (60%) and perceived safety (80%) as pilot targets. Validate accents, noise and helmet audio with 50 riders in staged conditions before considering a controlled 8-week comparison of 1,000 riders per group.

## Speech reliability pass

1. Reproduce three app-side failures with browser-event fixtures: a recoverable alternate transcript is ignored, common wake spellings fail the gate, and the three-second cancellation window loses time waiting for the mic to restart.
2. Keep the recognizer open between ignored transcripts. Request up to three hypotheses and bias toward a small set of commands if supported. Log the browser locale, raw candidates, and the chosen intent so recognition and parsing failures can be distinguished.
3. Normalize punctuation and known wake-word variants. Use an alternate only to recover an unrecognized, wake-prefixed command, and confirm it before acting. Keep yes/no, cancellation, and ETA follow-ups tied to the primary transcript. Start the voice cancellation clock when recognition has resumed.
4. Check the pipeline with browser-event fixtures, run the build, then measure live first-try command success with a headset across the four languages. Count wake misses, wrong transcripts, rejected commands, wrong ETAs and response delay separately. Compare a dedicated multilingual recognizer only if that device test still shows frequent transcription errors. Any such comparison needs intentional audio handling and a measured latency and cost budget.
