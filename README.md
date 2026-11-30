# Saarthi

An audio-first delivery co-pilot for the **Livelihoods and small business** theme. This mobile-first React demo helps riders hear delivery instructions, speak an ETA, confirm a landmark and handle a simulated customer call.

## Run

Use Node 22.12 or later.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). While parked, click **Start voice** in a browser that supports Web Speech recognition, allow the microphone, then say **Kannada**, **Hindi**, **Tamil** or **English**. Pair a helmet headset through your operating system. You can also enter all commands in **Test input**.

| Demo step | What to say or do |
|---|---|
| Start | “Saarthi, shift shuru” |
| Hear an update | “Saarthi, demo message” or **Simulate customer message** |
| Confirm a landmark | “Yes,” “haan,” “houdu,” or “one” when prompted. Say “no” or “two” to reject. |
| Reply | “Saarthi, tell customer I’m stuck at the signal, reaching in 5 minutes.” Say “cancel” after the read-back to stop it. |
| Make a call | “Saarthi, call the customer” then “Saarthi, end call” |
| Receive a call | “Saarthi, demo call” then “one” to answer, “two” for a quick reply, or “three” to decline |
| Hear the message again | “Saarthi, repeat” |
| Lock touch controls | “Saarthi, riding mode” then **Stop** or “Saarthi, stop listening” to exit |
| Hear earnings | “Saarthi, how many orders and how much did I earn?” |

You can also say “Saarthi” by itself and give your command within six seconds after the prompt. Follow-up answers, incoming call responses and cancellation can omit the wake word. Open the fallback directly with **Show voice options** or “Saarthi, help.” After the fallback prompt, wait for **Listening** and say **one** to call, **two** to give an ETA, or **three** to replay the last customer message. The voice cancellation window starts when the microphone reopens after read-back. If a command fails, check **Heard** and **Developer log** for the browser locale, raw transcript, wake-word result, intent and alternatives.

## Verify and deploy

```sh
npm test
npm run build
docker compose up --build
```

Serve the build in `dist/` from an HTTPS static host for a shared demo. No backend or API key is required. Calls, navigation, message delivery and earnings use demo data. Browser speech may depend on network access, installed voices and OS audio routing. The offline queue retains simulated outgoing messages on this browser when storage is available.

See [the prototype plan](docs/plan.md) and open [the interactive architecture guide](docs/architecture.html) locally.


## Whisper phone demo

The HTTPS phone demo uses the multilingual Whisper Small model on the host Mac. The browser captures a short clip after **Start voice**, detects pauses locally, and sends a clip over HTTPS for transcription. The server processes clips in memory. The app keeps its existing spoken read-back, confirmation and cancellation rules. When the server has no calibrated confidence score, new commands ask for confirmation.

Set up with Python 3.12 and Node 22 or later.

```sh
python3.12 -m venv .venv
.venv/bin/pip install -r server/requirements.txt
curl -fL https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin -o /tmp/ggml-small-q5_1.bin
npm run build:whisper
.venv/bin/python server/whisper_http.py --model /tmp/ggml-small-q5_1.bin --port 3001 --cpu
```

Open localhost for local testing or put the server behind a trusted HTTPS endpoint for phone testing. The static Vite and Docker builds continue to provide the browser-recognition demo. Whisper requires the model host to be reachable, even though the model itself runs locally on the Mac. Cancelled or failed requests do not leave recordings on disk.
