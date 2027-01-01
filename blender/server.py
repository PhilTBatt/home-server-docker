import json
import os
import re
import select
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

PORT = 8080
SCRATCH = "/scratch"
BODY_BYTES = 40 * 1024 * 1024
DRAIN_BYTES = 128 * 1024 * 1024
OUT_BYTES = {"still": 8 * 1024 * 1024, "turn": 40 * 1024 * 1024}
FRAMES = {"still": 1, "turn": 72}
SECONDS = {"still": 6 * 60, "turn": 30 * 60}
FILES = {"still": ("out.jpg", "image/jpeg"), "turn": ("out.mp4", "video/mp4")}
ROOM_KB = 1_350_000
LOG_BYTES = 600
REFUSALS = ("bad model", "too detailed")
COLOUR = re.compile(r"[0-9a-f]{6}")
COMMAND = [sys.executable, "-I", os.path.join(os.path.dirname(os.path.abspath(__file__)), "picture.py")]


def free_kb(path="/proc/meminfo"):
    try:
        with open(path, encoding="ascii") as file:
            for line in file:
                if line.startswith("MemAvailable:"):
                    return int(line.split()[1])
    except (OSError, ValueError, IndexError):
        pass
    return None


def asked(query):
    try:
        given = parse_qs(query, keep_blank_values=True, strict_parsing=True)
    except ValueError:
        return None
    if set(given) - {"kind", "colour"} or any(len(one) != 1 for one in given.values()):
        return None
    kind, colour = given.get("kind", [""])[0], given.get("colour", [""])[0]
    if kind not in FILES or ("colour" in given and not COLOUR.fullmatch(colour)):
        return None
    return kind, colour


class Maker:
    def __init__(self, command=None, scratch=SCRATCH, seconds=None, free=free_kb):
        self.command = command or COMMAND
        self.scratch = scratch
        self.seconds = seconds or SECONDS
        self.free = free
        self.lock = threading.Lock()
        self.of = 0
        self.done = 0

    def begin(self, kind):
        room = self.free()
        if not self.lock.acquire(blocking=False):
            return "busy"
        if room is None or room < ROOM_KB:
            self.lock.release()
            return "no room"
        self.done, self.of = 0, FRAMES[kind]
        return None

    def end(self):
        self.done, self.of = 0, 0
        self.lock.release()

    def progress(self):
        return {"busy": self.lock.locked(), "done": self.done, "of": self.of}

    def heard(self, pipe, said):
        for raw in pipe:
            line = raw.decode("utf-8", "replace").strip()
            if line.startswith("hub done ") and line[9:].isdigit():
                self.done = min(int(line[9:]), self.of)
            elif line.startswith("hub refused "):
                said["refused"] = line[12:]
            elif line:
                said["log"] = (said["log"] + "\n" + line).strip()[-LOG_BYTES:]

    def make(self, folder, kind, colour, gone):
        places = {"PATH": "/usr/local/bin:/usr/bin:/bin", "LANG": "C.UTF-8"}
        places.update({name: folder for name in ("HOME", "TMPDIR", "XDG_CACHE_HOME", "XDG_CONFIG_HOME", "BLENDER_USER_RESOURCES")})
        child = subprocess.Popen([*self.command, folder, kind, colour], cwd=folder, env=places, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            with open(f"/proc/{child.pid}/oom_score_adj", "w", encoding="ascii") as file:
                file.write("1000")
        except OSError:
            pass
        said = {"refused": None, "log": ""}
        reader = threading.Thread(target=self.heard, args=(child.stdout, said), daemon=True)
        reader.start()
        until = time.monotonic() + self.seconds[kind]
        why = None
        try:
            while child.poll() is None and why is None:
                if gone():
                    why = "gone"
                elif time.monotonic() > until:
                    why = "too slow"
                else:
                    try:
                        child.wait(0.25)
                    except subprocess.TimeoutExpired:
                        pass
        finally:
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except OSError:
                pass
            child.wait()
            reader.join(5)
        if why is not None:
            return why, said["log"]
        if said["refused"] in REFUSALS:
            return said["refused"], ""
        path = os.path.join(folder, FILES[kind][0])
        size = os.path.getsize(path) if os.path.isfile(path) else 0
        return ("render failed", said["log"]) if child.returncode != 0 or not 0 < size <= OUT_BYTES[kind] else (None, path)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "pictures"
    sys_version = ""
    timeout = 30

    def log_message(self, *_):
        pass

    def answer(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.send_header("connection", "close")
        self.end_headers()
        self.wfile.write(data)

    def refuse(self, status, error, log=""):
        self.answer(status, {"error": error, "log": "".join(one if one == "\n" or " " <= one <= "~" else " " for one in log)})

    def do_GET(self):
        if self.path == "/health":
            return self.answer(200, {"ok": True})
        if self.path == "/progress":
            return self.answer(200, self.server.maker.progress())
        return self.refuse(404, "bad request")

    def gone(self):
        try:
            return bool(select.select([self.connection], [], [], 0)[0]) and self.connection.recv(1, socket.MSG_PEEK) == b""
        except (OSError, ValueError):
            return True

    def take(self, length, file):
        while length > 0:
            piece = self.rfile.read(min(length, 1 << 20))
            if not piece:
                return False
            length -= len(piece)
            if file is not None:
                file.write(piece)
        return True

    def do_POST(self):
        at = urlsplit(self.path)
        wanted = asked(at.query) if at.path == "/render" else None
        length = self.headers.get("content-length", "")
        self.close_connection = True
        if not re.fullmatch(r"[1-9][0-9]{0,11}", length) or self.headers.get("transfer-encoding") is not None:
            return self.refuse(400, "bad request")
        size = int(length)
        if wanted is None or size > BODY_BYTES:
            self.take(min(size, DRAIN_BYTES), None)
            return self.refuse(400, "bad request") if wanted is None else self.refuse(413, "too big")
        kind, colour = wanted
        maker = self.server.maker
        why = maker.begin(kind)
        if why is not None:
            return self.refuse(429 if why == "busy" else 503, why) if self.take(size, None) else None
        why, out, data = "gone", "", b""
        try:
            with tempfile.TemporaryDirectory(prefix="render-", dir=maker.scratch, ignore_cleanup_errors=True) as folder:
                with open(os.path.join(folder, "model"), "wb") as file:
                    whole = self.take(size, file)
                if whole:
                    why, out = maker.make(folder, kind, colour, self.gone)
                if why is None:
                    with open(out, "rb") as file:
                        data = file.read()
        except OSError:
            why = "gone"
        finally:
            maker.end()
        if why == "gone":
            return None
        if why is not None:
            return self.refuse(422, why, out)
        self.send_response(200)
        self.send_header("content-type", FILES[kind][1])
        self.send_header("content-length", str(len(data)))
        self.send_header("connection", "close")
        self.end_headers()
        self.wfile.write(data)
        return None


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, at, maker):
        super().__init__(at, Handler)
        self.maker = maker

    def handle_error(self, *_):
        pass


def healthy():
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f"http://127.0.0.1:{PORT}/health", timeout=3) as reply:
            return reply.status == 200
    except OSError:
        return False


if __name__ == "__main__":
    if sys.argv[1:] == ["health"]:
        sys.exit(0 if healthy() else 1)
    for left in os.listdir(SCRATCH):
        shutil.rmtree(os.path.join(SCRATCH, left), ignore_errors=True)
    Server(("0.0.0.0", PORT), Maker()).serve_forever()
