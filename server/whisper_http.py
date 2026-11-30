"""Serve the built Saarthi app and transcribe bounded PCM clips with local Whisper."""

import argparse
import json
import math
import socket
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import parse_qs, urlsplit

import numpy as np
from pywhispercpp.model import Model

LANGUAGES = {"en", "hi", "kn", "ta"}
MAX_PCM_BYTES = 8 * 48_000 * 2


class Handler(SimpleHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(12)

    def write_json(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            pass

    def do_POST(self):
        url = urlsplit(self.path)
        if url.path != "/api/transcribe":
            return self.write_json(404, {"error": "Not found"})
        origin = self.headers.get("Origin")
        if origin and urlsplit(origin).netloc != self.headers.get("Host"):
            return self.write_json(403, {"error": "Use the Saarthi page to transcribe"})
        values = parse_qs(url.query)
        language = values.get("lang", [""])[0]
        try:
            size = int(self.headers.get("Content-Length", "0"))
            rate = int(values.get("rate", ["0"])[0])
        except ValueError:
            return self.write_json(400, {"error": "Invalid audio length or sample rate"})
        if self.headers.get_content_type() != "application/octet-stream" or language not in LANGUAGES or not 8000 <= rate <= 48000:
            return self.write_json(400, {"error": "Expected PCM audio in a supported language"})
        if not rate // 5 <= size <= min(MAX_PCM_BYTES, rate * 16) or size % 2:
            return self.write_json(413, {"error": "Audio must be between 100 ms and 8 seconds"})
        if not self.server.inference.acquire(blocking=False):
            return self.write_json(503, {"error": "Whisper is busy. Try again in a moment."})
        try:
            raw = self.rfile.read(size)
            if len(raw) != size:
                return self.write_json(400, {"error": "Incomplete audio"})
            audio = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
            if not np.any(np.abs(audio) > 0.005):
                return self.write_json(200, {"text": ""})
            if rate != 16000:
                positions = np.arange(math.floor(len(audio) * 16000 / rate)) * rate / 16000
                audio = np.interp(positions, np.arange(len(audio)), audio).astype(np.float32)
            segments = self.server.model.transcribe(audio, language=language)
            text = " ".join(part.text.strip() for part in segments).strip()
            if text.startswith(("[", "(")) and text.endswith(("]", ")")):
                text = ""
            self.write_json(200, {"text": text})
        except (socket.timeout, ConnectionResetError):
            self.close_connection = True
        except Exception as error:
            self.log_error("Inference failed: %s", type(error).__name__)
            self.write_json(500, {"error": "Whisper could not process this clip"})
        finally:
            self.server.inference.release()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=3001)
    parser.add_argument("--cpu", action="store_true", help="Disable the Metal backend")
    args = parser.parse_args()
    site = Path(__file__).resolve().parents[1] / "dist"
    if not (site / "index.html").is_file():
        parser.error("Run npm run build:whisper first")
    with ThreadingHTTPServer((args.host, args.port), partial(Handler, directory=str(site)), bind_and_activate=False) as http:
        http.model = Model(args.model, n_threads=4, print_progress=False, print_realtime=False,
                           print_timestamps=False, no_context=True, redirect_whispercpp_logs_to=None,
                           context_params={"use_gpu": not args.cpu})
        http.inference = Lock()
        http.server_bind()
        http.server_activate()
        print(f"Saarthi Whisper listening on http://{args.host}:{args.port}", flush=True)
        http.serve_forever()


if __name__ == "__main__":
    main()
