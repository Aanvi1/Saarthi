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
