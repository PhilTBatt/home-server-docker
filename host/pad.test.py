import contextlib
import errno
import fcntl
import hashlib
import hmac
import http.server
import importlib.util
import io
import json
import os
import pty
import re
import select
import shutil
import signal
import socket
import statistics
import subprocess
import sys
import tempfile
import termios
import threading
import time
import unittest
import urllib.parse

sys.dont_write_bytecode = True

here = os.path.dirname(os.path.abspath(__file__))
script = os.path.join(here, "pad.py")
spec = importlib.util.spec_from_file_location("pad", script)
pad = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pad)

TOKEN = "test-pad-token-" + "t" * 28
HUB_KEY = "test-hub-key"
XBOX = "Microsoft X-Box One pad"
XBOX_KEYS = (0x130, 0x131, 0x133, 0x134, 0x136, 0x137, 0x13A, 0x13B, 0x13C, 0x13D, 0x13E, 167)
XBOX_UNREAD = {0: (0, -32768, 32767), 1: (0, -32768, 32767), 2: (0, 0, 1023), 3: (0, -32768, 32767), 4: (0, -32768, 32767), 5: (0, 0, 1023), 16: (0, -1, 1), 17: (0, -1, 1)}
XBOX_AXES = {**XBOX_UNREAD, 0: (412, -32768, 32767), 4: (-230, -32768, 32767)}
KEYBOARD_KEYS = tuple(range(1, 120))
SENT = ("a b x y lb rb lt rt view menu xbox ls rs share dpad-up dpad-down dpad-left dpad-right stick-up stick-down stick-left stick-right rstick-up rstick-down rstick-left rstick-right").split()
ALLOWED = {"boot", "n", "ago", "button", "action", "from", "steps"}
CONTROLLER = "controller-1"
ITS_TOKEN = "test-controller-token-" + "c" * 21
LEAD = {"for", "mark", "proof", "waited"}
SCREEN = {"state": "ok", "title": "Trains", "up": False, "at": -1, "list": "0"}
CABLE_WORDS = {
    "A controller is on the cable.",
    "The controller on the cable has gone.",
    "A Pico on the cable says it's a controller, but the hub has no such controller or has Pico gadgets switched off, so it's left alone.",
    "A Pico on the cable says it's a controller but can't prove it, so nothing it says is done and it's left alone. If it is the controller, set it up again from the Gadgets page.",
    "A controller is on the cable, but the hub won't take this service's token, so its presses go over Wi-Fi. From ~/docker: bash host/pad.sh status says what to do.",
}


def signed(*words, token=ITS_TOKEN):
    return hmac.new(hashlib.sha256(token.encode()).digest(), "\n".join(str(word) for word in words).encode(), "sha256").hexdigest()


def signed_press(mark, one, name=CONTROLLER, token=ITS_TOKEN):
    return signed("press", mark, name, one.get("boot"), one.get("n"), one.get("ago"), one.get("button"), one.get("action"), "", token=token)


def cap(codes):
    bits = 0
    for code in codes:
        bits |= 1 << code
    words = []
    while bits:
        words.append("%x" % (bits & (2 ** pad.WORD_BITS - 1)))
        bits >>= pad.WORD_BITS
    return " ".join(reversed(words)) or "0"


class Rig:
    def __init__(self):
        self.root = tempfile.mkdtemp(prefix="pad-test-")
        os.makedirs(os.path.join(self.root, "dev", "input"))
        os.makedirs(os.path.join(self.root, "sys", "class", "input"))
        os.makedirs(os.path.join(self.root, "ioctl"))
        self.token = os.path.join(self.root, "state", "token")
        self.fds = {}

    def node(self, number):
        return os.path.join(self.root, "dev", "input", "event%d" % number)

    def says(self, number, axes, keys_down=(), clock=True):
        lines = ["abs %d %d %d %d" % (code, value, low, high) for code, (value, low, high) in axes.items()]
        lines += ["key %d" % code for code in keys_down]
        if not clock:
            lines.append("clock no")
        part = os.path.join(self.root, "ioctl", ".event%d" % number)
        with open(part, "w") as file:
            file.write("\n".join(lines) + "\n")
        os.replace(part, os.path.join(self.root, "ioctl", "event%d" % number))

    def add(self, number, name=XBOX, keys=XBOX_KEYS, axes=XBOX_AXES, rel=(), keys_down=(), clock=True, hold=True):
        os.mkfifo(self.node(number))
        if hold:
            self.fds[number] = os.open(self.node(number), os.O_RDWR | os.O_NONBLOCK)
        self.says(number, axes, keys_down, clock)
        base = os.path.join(self.root, "sys", "class", "input", ".event%d" % number, "device")
        os.makedirs(os.path.join(base, "capabilities"))
        for file, text in (("name", name), ("capabilities/key", cap(keys)), ("capabilities/abs", cap(axes)), ("capabilities/rel", cap(rel))):
            with open(os.path.join(base, file), "w") as out:
                out.write(text + "\n")
        os.rename(os.path.dirname(base), os.path.join(self.root, "sys", "class", "input", "event%d" % number))

    def remove(self, number):
        fd = self.fds.pop(number, None)
        if fd is not None:
            os.close(fd)
        shutil.rmtree(os.path.join(self.root, "sys", "class", "input", "event%d" % number))
        os.unlink(self.node(number))

    def write(self, number, *events, at=None):
        seconds = time.monotonic() if at is None else at
        whole = int(seconds)
        micros = int((seconds - whole) * 1e6)
        os.write(self.fds[number], b"".join(pad.EVENT.pack(whole, micros, kind, code, value) for kind, code, value in events))

    def key(self, number, code, value, at=None):
        self.write(number, (1, code, value), (0, 0, 0), at=at)

    def axis(self, number, code, value, at=None):
        self.write(number, (3, code, value), (0, 0, 0), at=at)

    def keep_token(self, text=TOKEN):
        os.makedirs(os.path.dirname(self.token), exist_ok=True)
        with open(self.token + ".new", "w") as file:
            file.write(text + "\n")
        os.chmod(self.token + ".new", 0o600)
        os.replace(self.token + ".new", self.token)

    def never_opened(self, number):
        try:
            os.close(os.open(self.node(number), os.O_WRONLY | os.O_NONBLOCK))
        except OSError as error:
            return error.errno == errno.ENXIO
        return False

    def close(self):
        for fd in self.fds.values():
            os.close(fd)
        shutil.rmtree(self.root, ignore_errors=True)


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def setup(self):
        super().setup()
        self.request.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        self.server.stand.links += 1
        self.server.stand.live.add(self.request)

    def finish(self):
        self.server.stand.live.discard(self.request)
        super().finish()

    def log_message(self, *args):
        return

    def answer(self, status, data):
        raw = json.dumps(data).encode("utf-8")
        head = "HTTP/1.1 %d %s\r\nContent-Type: application/json\r\nContent-Length: %d\r\n\r\n" % (status, "OK" if status == 200 else "No", len(raw))
        try:
            self.wfile.write(head.encode("ascii") + raw)
        except OSError:
            self.close_connection = True

    def do_GET(self):
        self.handle_one(None)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        self.handle_one(self.rfile.read(length))

    def handle_one(self, raw):
        stand = self.server.stand
        got = time.monotonic()
        try:
            body = None if raw is None else json.loads(raw.decode("utf-8"))
        except ValueError:
            body = "not json"
        bearer = self.headers.get("Authorization", "")
        if self.headers.get("Host") != "api.home":
            stand.wrong.append("Host was %r" % self.headers.get("Host"))
        status, data = stand.route(self.command, self.path, bearer, body, got)
        if stand.close_each:
            self.close_connection = True
        self.answer(status, data)


class Stand:
    def __init__(self, port=0):
        self.requests = []
        self.wrong = []
        self.links = 0
        self.live = set()
        self.reply = lambda body: {}
        self.delay = lambda body: 0.0
        self.token = TOKEN
        self.close_each = False
        self.told = []
        self.tell_wait = 0.0
        self.last = {}
        self.lock = threading.Lock()
        self.pairing = None
        self.allowed = False
        self.claims = 0
        self.gone_after = None
        self.claim_says = None
        self.ask_says = None
        self.controller = None
        self.knows_cable = True
        self.asked = []
        self.proven = []
        self.unproven = []
        self.cabled = []
        self.door_shut = False
        self.turned_away = []
        self.driving = {"on": False, "every": 25, "rev": 0}
        self.sticks_fail = 0
        self.sticks = []
        self.held = []
        self.wondered = []
        self.changed = threading.Condition()
        self.old_hub = False
        self.door_says = {"error": "Plain http from somewhere that isn't the server", "door": "plain"}
        http.server.ThreadingHTTPServer.allow_reuse_address = True
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
        self.server.daemon_threads = True
        self.server.stand = self
        self.port = self.server.server_address[1]
        self.address = "http://127.0.0.1:%d" % self.port
        self.thread = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True)
        self.thread.start()

    def route(self, method, path, bearer, body, got):
        if path.startswith("/gadgets/pair/"):
            return self.pair(path, bearer, body)
        if bearer != "Bearer " + self.token:
            self.turned_away.append(path)
            return 401, {"message": "Unauthorized"}
        if method == "POST" and path == "/gadgets/pads" and not self.door_shut:
            return self.tells(body, got)
        if self.door_shut:
            return 401, self.door_says
        if path.split("?")[0] == "/gadgets/sticks":
            return self.stick(method, path, body, got)
        if method == "GET" and path == "/gadgets/mine":
            return 200, {"id": "g1", "name": "Game pad", "kind": "pad", **({"cable": self.cabled} if self.cabled else {})}
        if method == "GET" and path.startswith("/gadgets/mine?for="):
            self.asked.append(path)
            wait = self.delay({"action": "mine"})
            if wait:
                time.sleep(wait)
            if not self.knows_cable:
                return 200, {"id": "g1", "name": "Game pad", "kind": "pad"}
            asked = dict(urllib.parse.parse_qsl(path.split("?")[1], keep_blank_values=True))
            if asked["for"] != self.controller:
                return 404, {"error": "There's no controller with that id"}
            if set(asked) == {"for"}:
                return 200, {"id": self.controller, "kind": "controller"}
            if asked.get("proof") != signed("mine", asked.get("mark"), self.controller, asked.get("have", "")):
                return 403, {"error": "What came down the cable isn't signed by that controller"}
            self.proven.append(path)
            return 200, {"id": self.controller, "name": "Sofa controller", "kind": "controller", "parts": ["screen"], "version": "0123456789ab", **({"screen": dict(SCREEN, menu=[["Pages", ["Home"]]])} if "&have=" in path else {})}
        if method != "POST" or path != "/gadgets/presses":
            self.wrong.append("%s %s" % (method, path))
            return 404, {}
        by_cable = isinstance(body, dict) and "for" in body
        if by_cable and (self.controller is None or "from" in body):
            self.wrong.append("for %r" % (body,))
        if by_cable and body["for"] != self.controller:
            return 404, {"error": "There's no controller with that id"}
        if by_cable and body.get("proof") != signed_press(body.get("mark"), body):
            self.unproven.append(body)
            return 403, {"error": "What came down the cable isn't signed by that controller"}
        if not isinstance(body, dict) or set(body) - (ALLOWED | LEAD if by_cable else ALLOWED) or not {"boot", "n", "ago", "button", "action"} <= set(body):
            self.wrong.append("shape %r" % (body,))
            return 400, {}
        if not re.fullmatch(r"[a-z0-9]{8,32}", str(body["boot"])) or not re.fullmatch(r"[a-z0-9-]{1,24}", str(body["button"])) or body["action"] not in ("down", "up", "held", "again", "alive") or type(body["n"]) is not int or type(body["ago"]) is not int or body["ago"] < 0 or len(str(body.get("from", ""))) > 60:
            self.wrong.append("field %r" % (body,))
            return 400, {}
        with self.lock:
            self.requests.append(dict(body, got=got))
            repeat = body["n"] <= self.last.get(body["boot"], 0)
            if not repeat:
                self.last[body["boot"]] = body["n"]
        wait = self.delay(body)
        if wait:
            time.sleep(wait)
        if repeat:
            return 200, {"ok": False, "why": "repeat", "did": None, "said": "", "again": None, "hold": None, "holding": False}
        if body["ago"] + body.get("waited", 0) > 1500:
            return 200, {"ok": False, "why": "late", "did": None, "said": "", "again": None, "hold": None, "holding": False}
        answer = {"ok": True, "did": None, "said": "", "again": None, "hold": None, "holding": False}
        answer.update(self.reply(body))
        if by_cable:
            answer["screen"] = SCREEN
        return 200, answer

    def pair(self, path, bearer, body):
        if bearer != "Bearer " + HUB_KEY:
            return 401, {"message": "Unauthorized"}
        if path == "/gadgets/pair/ask":
            if self.ask_says is not None:
                return self.ask_says
            self.pairing = body
            return 200, {"ask": "ask-1", "code": "4821", "secret": "pair-secret-1", "seconds": 120}
        if path == "/gadgets/pair/claim":
            self.claims += 1
            if self.claim_says is not None:
                return self.claim_says
            if self.gone_after is not None and self.claims > self.gone_after:
                return 404, {"error": "Nothing is waiting to join under that ask"}
            if body != {"ask": "ask-1", "secret": "pair-secret-1"}:
                return 403, {"error": "That isn't the secret this ask was given"}
            if not self.allowed:
                return 409, {"error": "Waiting for the tap on the phone"}
            return 201, {"token": TOKEN, "id": "g1"}
        return 404, {}

    def tells(self, body, got):
        pads = body.get("pads") if isinstance(body, dict) and set(body) == {"pads"} else None
        if not isinstance(pads, list) or len(pads) > 8 or not all(set(one) == {"from", "name"} and all(isinstance(said, str) and len(said) <= 60 for said in one.values()) for one in pads):
            self.wrong.append("pads %r" % (body,))
            return 400, {}
        self.told.append((got, [(one["from"], one["name"]) for one in pads]))
        time.sleep(self.tell_wait)
        return 200, {"ok": True}

    def drive(self, on, real=False):
        with self.changed:
            self.driving = {"on": on, "every": self.driving["every"], "rev": self.driving["rev"] + 1}
            if real:
                self.driving["real"] = True
            self.changed.notify_all()

    def stick(self, method, path, body, got):
        if self.old_hub:
            return 401, {"error": "Unauthorized"}
        if self.sticks_fail > 0 and method == "POST":
            self.sticks_fail -= 1
            return 502, {}
        if method == "GET":
            self.wondered.append(path)
            if path == "/gadgets/sticks?after=%d" % self.driving["rev"]:
                with self.changed:
                    self.changed.wait(1.0)
            return 200, dict(self.driving)
        real = isinstance(body, dict) and type(body.get("b")) is int and 0 <= body["b"] <= 31
        fine = isinstance(body, dict) and set(body) == ({"s", "a", "b"} if real else {"s", "a"}) and type(body["a"]) is int and isinstance(body["s"], list) and len(body["s"]) == 6
        if not fine or not all(isinstance(one, (int, float)) and (-1 if at < 4 else 0) <= one <= 1 for at, one in enumerate(body["s"])):
            self.wrong.append("sticks %r" % (body,))
            return 400, {}
        self.sticks.append((got, body["s"], body["a"]))
        if real:
            self.held.append((got, body["b"], body["s"][5]))
        return 200, dict(self.driving)

    def seen(self, **want):
        with self.lock:
            return [request for request in self.requests if all(request.get(key) == value for key, value in want.items())]

    def acts(self):
        with self.lock:
            return ["%s %s" % (request["button"], request["action"]) for request in self.requests]

    def stop(self):
        self.server.shutdown()
        self.server.server_close()
        for link in list(self.live):
            try:
                link.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
        self.thread.join(2)


class Case(unittest.TestCase):
    def setUp(self):
        self.rig = Rig()
        self.rig.keep_token()
        self.stand = Stand()
        self.kept = {name: getattr(pad, name) for name in ("RESCAN", "ALIVE_EVERY", "REPEAT_WAIT", "HUB_WAIT", "HELD_WAIT", "TELL_EVERY", "TELL_AGAIN")}
        pad.RESCAN = 0.05
        self.said = []
        self.service = None
        self.children = []

    def tearDown(self):
        for name, value in self.kept.items():
            setattr(pad, name, value)
        for child in self.children:
            if child.poll() is None:
                child.kill()
            child.wait()
            for pipe in (child.stdout, child.stderr, child.stdin):
                if pipe is not None:
                    pipe.close()
        if self.service is not None:
            self.service.stop()
        self.stand.stop()
        self.rig.close()
        self.assertEqual(self.stand.wrong, [])

    def start(self):
        self.service = pad.Service(pad.MadeUpDevices(self.rig.root), pad.Hub(self.stand.address, self.rig.token), say=self.said.append)
        self.spin(0.12)
        return self.service

    def spin(self, seconds=None, until=None, most=4.0):
        end = time.monotonic() + (most if seconds is None else seconds)
        while time.monotonic() < end:
            self.service.step(0.005)
            if until is not None and until():
                return True
        return until is None

    def wait_for(self, *acts, most=4.0):
        ok = self.spin(until=lambda: all(act in self.stand.acts() for act in acts), most=most)
        self.assertTrue(ok, "wanted %r, the hub got %r" % (acts, self.stand.acts()))

    def env(self, **more):
        env = {"PATH": os.environ.get("PATH", ""), "HOME": self.rig.root, "HOME_HUB_PAD_ROOT": self.rig.root, "HOME_HUB_PAD_HUB": self.stand.address, "HOME_HUB_PAD_TOKEN": self.rig.token}
        env.update(more)
        return env

    def child(self, *args, **more):
        child = subprocess.Popen([sys.executable, "-I", "-B", script, *args], env=self.env(**more), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.children.append(child)
        return child


class Buttons(Case):
    def test_every_default_button_reaches_the_hub_by_its_name(self):
        self.rig.add(3)
        self.start()
        for code, name in ((0x130, "a"), (0x131, "b"), (0x133, "x"), (0x134, "y"), (0x136, "lb"), (0x137, "rb"), (0x13A, "view"), (0x13B, "menu"), (0x13C, "xbox"), (0x13D, "ls"), (0x13E, "rs"), (167, "share")):
            self.rig.key(3, code, 1)
            self.rig.key(3, code, 0)
            self.wait_for(name + " down", name + " up")
        for code, value, name in ((16, -1, "dpad-left"), (16, 1, "dpad-right"), (17, -1, "dpad-up"), (17, 1, "dpad-down"), (0, -32768, "stick-left"), (0, 32767, "stick-right"), (1, -32768, "stick-up"), (1, 32767, "stick-down"), (3, -32768, "rstick-left"), (3, 32767, "rstick-right"), (4, -32768, "rstick-up"), (4, 32767, "rstick-down"), (2, 1023, "lt"), (5, 1023, "rt")):
            self.rig.axis(3, code, value)
            self.rig.axis(3, code, 0)
            self.wait_for(name + " down", name + " up")
        self.assertEqual(sorted({request["button"] for request in self.stand.requests}), sorted(SENT))
        self.assertEqual(len(self.stand.requests), 2 * len(SENT))
        numbers = [request["n"] for request in self.stand.requests]
        self.assertEqual(numbers, sorted(set(numbers)))
        self.assertEqual({request["boot"] for request in self.stand.requests}, {self.service.boot})
        self.assertEqual({request["from"] for request in self.stand.requests}, {XBOX})
        self.assertTrue(all(request["ago"] < 1000 for request in self.stand.requests))
        self.assertEqual(self.stand.links, 1)

    def test_a_trigger_counts_from_half_way_and_lets_go_a_little_under(self):
        self.rig.add(3)
        self.start()
        self.rig.axis(3, 5, 480)
        self.spin(0.1)
        self.assertEqual(self.stand.acts(), [])
        self.rig.axis(3, 5, 520)
        self.wait_for("rt down")
        self.rig.axis(3, 5, 450)
        self.spin(0.1)
        self.assertEqual(self.stand.acts(), ["rt down"])
        self.rig.axis(3, 5, 380)
        self.wait_for("rt up")

    def test_another_makes_dpad_and_triggers_as_buttons(self):
        self.rig.add(3, name="Some other pad", keys=XBOX_KEYS + (0x138, 0x139, 0x220, 0x221, 0x222, 0x223), axes={0: (128, 0, 255), 1: (128, 0, 255), 2: (128, 0, 255), 5: (128, 0, 255)})
        self.start()
        for code, name in ((0x220, "dpad-up"), (0x221, "dpad-down"), (0x222, "dpad-left"), (0x223, "dpad-right"), (0x138, "lt"), (0x139, "rt")):
            self.rig.key(3, code, 1)
            self.rig.key(3, code, 0)
            self.wait_for(name + " down", name + " up")
        self.rig.axis(3, 2, 255)
        self.wait_for("rstick-right down")
        self.rig.axis(3, 2, 128)
        self.rig.axis(3, 5, 0)
        self.wait_for("rstick-right up", "rstick-up down")
        self.rig.axis(3, 5, 128)
        self.rig.axis(3, 0, 0)
        self.wait_for("stick-left down")

    def test_a_trigger_that_is_both_an_axis_and_a_button_is_one_press(self):
        self.rig.add(3, keys=XBOX_KEYS + (0x138, 0x139))
        self.start()
        self.rig.write(3, (1, 0x139, 1), (3, 5, 1023), (0, 0, 0))
        self.spin(0.15)
        self.rig.write(3, (1, 0x139, 0), (0, 0, 0))
        self.spin(0.15)
        self.assertEqual(self.stand.acts(), ["rt down"])
        self.rig.axis(3, 5, 0)
        self.wait_for("rt up")
        self.assertEqual(self.stand.acts(), ["rt down", "rt up"])

    def test_bluetooth_without_its_driver_right_stick_on_2_and_5_triggers_on_9_and_10(self):
        self.rig.add(3, name="Xbox Wireless Controller", axes={0: (32768, 0, 65535), 1: (32768, 0, 65535), 2: (32768, 0, 65535), 5: (32768, 0, 65535), 9: (0, 0, 1023), 10: (0, 0, 1023), 16: (0, -1, 1), 17: (0, -1, 1)})
        self.start()
        for code, value, rest, name in ((2, 65535, 32768, "rstick-right"), (5, 0, 32768, "rstick-up"), (9, 1023, 0, "rt"), (10, 1023, 0, "lt"), (0, 0, 32768, "stick-left"), (1, 65535, 32768, "stick-down")):
            self.rig.axis(3, code, value)
            self.rig.axis(3, code, rest)
            self.wait_for(name + " down", name + " up")
        self.assertEqual(len(self.stand.requests), 12)

    def test_axes_2_and_5_that_rest_at_the_bottom_with_no_right_stick_are_triggers(self):
        self.rig.add(3, axes={0: (128, 0, 255), 1: (128, 0, 255), 2: (0, 0, 255), 5: (0, 0, 255)})
        self.start()
        self.rig.axis(3, 5, 40)
        self.rig.axis(3, 5, 255)
        self.wait_for("rt down")

    def test_a_trigger_that_was_only_guessed_at_has_to_be_seen_let_go_before_it_counts(self):
        self.rig.add(3, axes={0: (128, 0, 255), 1: (128, 0, 255), 2: (0, 0, 255), 5: (0, 0, 255)})
        self.start()
        self.rig.axis(3, 5, 255)
        self.rig.axis(3, 2, 128)
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), [], "never seen at rest, so it may be a stick and counts for nothing")
        self.rig.axis(3, 5, 30)
        self.rig.axis(3, 5, 200)
        self.wait_for("rt down")
        self.rig.axis(3, 5, 0)
        self.wait_for("rt up")
        self.assertEqual(self.stand.acts(), ["rt down", "rt up"])
        self.rig.write(3, (0, 3, 0), (0, 0, 0))
        self.spin(0.1)
        self.rig.axis(3, 5, 255)
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), ["rt down", "rt up"], "and after events were lost it waits to be seen let go again")

    def test_a_pad_whose_right_stick_is_on_2_and_5_and_reads_nothing_until_its_first_report_never_holds_a_trigger(self):
        self.rig.add(3, name="Some other pad", axes={0: (0, 0, 255), 1: (0, 0, 255), 2: (0, 0, 255), 5: (0, 0, 255)})
        self.start()
        self.assertEqual(self.service.pads["event3"].shape(), "stick on 0 and 1, lt on 2, rt on 5")
        self.rig.write(3, (3, 0, 128), (3, 1, 128), (3, 2, 128), (3, 5, 128), (1, 0x130, 1), (0, 0, 0))
        self.wait_for("a down")
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), ["a down"])
        self.assertEqual(self.service.pads["event3"].shape(), "stick on 0 and 1, stick on 2 and 5")
        self.rig.axis(3, 5, 0)
        self.wait_for("rstick-up down")
        self.rig.axis(3, 5, 128)
        self.wait_for("rstick-up up")
        self.rig.axis(3, 2, 0)
        self.rig.axis(3, 2, 128)
        self.wait_for("rstick-left down", "rstick-left up")
        self.assertFalse([act for act in self.stand.acts() if act.startswith(("lt", "rt"))])

    def test_real_triggers_on_2_and_5_that_read_nothing_until_the_first_report_still_work(self):
        self.rig.add(3, name="Some other pad", axes={0: (0, 0, 255), 1: (0, 0, 255), 2: (0, 0, 255), 5: (0, 0, 255)})
        self.start()
        self.rig.write(3, (3, 0, 128), (3, 1, 128), (0, 0, 0))
        self.spin(0.1)
        self.assertEqual(self.service.pads["event3"].shape(), "stick on 0 and 1, lt on 2, rt on 5")
        self.rig.axis(3, 5, 60)
        self.rig.axis(3, 5, 250)
        self.wait_for("rt down")
        self.rig.axis(3, 5, 0)
        self.wait_for("rt up")

    def test_a_diagonal_on_the_dpad_is_one_direction_or_none_never_two(self):
        self.rig.add(3)
        self.start()
        self.rig.write(3, (3, 16, -1), (3, 17, -1), (0, 0, 0))
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), [], "both at once is neither")
        self.rig.write(3, (3, 16, 0), (0, 0, 0))
        self.spin(0.1)
        self.assertEqual(self.stand.acts(), [], "and what's left of it still waits to be let go")
        self.rig.write(3, (3, 17, 0), (0, 0, 0))
        self.rig.axis(3, 16, -1)
        self.wait_for("dpad-left down")
        self.rig.axis(3, 17, -1)
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), ["dpad-left down"], "the first one held is the only one")
        self.rig.axis(3, 16, 0)
        self.wait_for("dpad-left up")
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), ["dpad-left down", "dpad-left up"], "a diagonal let go one contact at a time is still one move: the one that lost never runs from where it was")
        self.rig.axis(3, 17, 0)
        self.rig.axis(3, 17, -1)
        self.wait_for("dpad-up down")
        self.rig.axis(3, 17, 0)
        self.wait_for("dpad-up up")
        self.assertEqual(self.stand.acts(), ["dpad-left down", "dpad-left up", "dpad-up down", "dpad-up up"], "let go and pressed again, it counts")
        self.rig.axis(3, 17, 1)
        self.rig.axis(3, 17, 0)
        self.wait_for("dpad-down down", "dpad-down up")

    def test_what_it_does_not_know_goes_by_its_code_so_the_page_can_learn_it(self):
        self.rig.add(3, keys=XBOX_KEYS + (0x132, 0x2C0), axes={**XBOX_AXES, **{6: (0, 0, 255), 7: (0, -100, 100)}})
        self.start()
        self.rig.key(3, 0x132, 1)
        self.rig.key(3, 0x2C0, 1)
        self.rig.axis(3, 6, 255)
        self.rig.axis(3, 7, -100)
        self.wait_for("key-132 down", "key-2c0 down", "axis-6-plus down", "axis-7-minus down")


class RealDevices(unittest.TestCase):
    def test_the_capability_lines_real_devices_print_are_read_right(self):
        xbox = pad.bits_of("7cdb000000000000 0 0 0 0")
        self.assertTrue(pad.looks_like_pad(xbox, 0))
        self.assertEqual([code for code in range(0x300) if (xbox >> code) & 1], [0x130, 0x131, 0x133, 0x134, 0x136, 0x137, 0x13A, 0x13B, 0x13C, 0x13D, 0x13E])
        self.assertFalse(pad.looks_like_pad(pad.bits_of("402000000 3803078f800d001 feffffdfffefffff fffffffffffffffe"), 0))
        self.assertFalse(pad.looks_like_pad(pad.bits_of("1f0000 0 0 0 0"), 3))
        self.assertFalse(pad.looks_like_pad(xbox, 3))
        self.assertFalse(pad.looks_like_pad(xbox | 1 << 28, 0))
        self.assertFalse(pad.looks_like_pad(xbox | 1 << 0x110, 0))
        self.assertFalse(pad.looks_like_pad(pad.bits_of("not hex"), 0))
        self.assertFalse(pad.looks_like_pad(0, 0))

    def test_the_questions_asked_of_the_kernel_are_the_kernels_own_numbers(self):
        self.assertEqual(pad.ioc_read(0x40, 24), 0x80184540)
        self.assertEqual(pad.ioc_read(0x40 + 5, 24), 0x80184545)
        self.assertEqual(pad.ioc_read(0x18, pad.KEY_BYTES), 0x80604518)
        self.assertEqual(pad.ioc_read(0x20 + 1, pad.KEY_BYTES), 0x80604521)
        self.assertEqual(pad.EVENT.size, 24)
        self.assertEqual(pad.EVENT.unpack(bytes([1, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 3, 0, 5, 0, 255, 255, 255, 255])), (1, 2, 3, 5, -1))

    def test_a_thing_that_is_not_an_input_device_answers_nothing_and_is_not_the_right_kind(self):
        reader, writer = os.pipe()
        try:
            devices = pad.Devices()
            self.assertEqual(devices.key_bits(reader, "event0"), 0)
            self.assertEqual(devices.keys_down(reader, "event0"), set())
            self.assertIsNone(devices.axis(reader, "event0", 0))
            self.assertFalse(devices.monotonic(reader, "event0"))
            self.assertFalse(devices.right_kind(os.fstat(reader).st_mode))
            self.assertTrue(devices.right_kind(os.stat("/dev/null").st_mode))
            self.assertEqual((devices.dev, devices.sys), ("/dev/input", "/sys/class/input"))
        finally:
            os.close(reader)
            os.close(writer)

    def test_a_pads_name_is_cut_to_what_can_be_shown(self):
        self.assertEqual(pad.clean("  A pad\x00\x1b[31m\n" + "x" * 100), ("A pad[31m" + "x" * 100)[:60])


class Sticks(Case):
    def test_a_drifting_stick_never_fires(self):
        self.rig.add(3)
        self.start()
        for step in range(60):
            self.rig.write(3, (3, 0, int(32767 * (0.2 + 0.38 * ((step * 7) % 10) / 10))), (3, 1, int(-32768 * (0.1 + 0.45 * ((step * 3) % 10) / 10))), (0, 0, 0))
        self.spin(0.3)
        self.assertEqual(self.stand.acts(), [])

    def test_it_counts_at_sixty_percent_and_has_to_come_back_under_thirty_five(self):
        self.rig.add(3)
        self.start()
        self.rig.axis(3, 0, int(32767 * 0.58))
        self.spin(0.1)
        self.assertEqual(self.stand.acts(), [])
        self.rig.axis(3, 0, int(32767 * 0.62))
        self.wait_for("stick-right down")
        self.rig.axis(3, 0, int(32767 * 0.40))
        self.rig.axis(3, 0, int(32767 * 0.95))
        self.spin(0.15)
        self.assertEqual(self.stand.acts(), ["stick-right down"])
        self.rig.axis(3, 0, int(32767 * 0.30))
        self.wait_for("stick-right up")
        self.rig.axis(3, 0, int(32767 * 0.70))
        self.spin(until=lambda: len(self.stand.acts()) == 3)
        self.assertEqual(self.stand.acts(), ["stick-right down", "stick-right up", "stick-right down"])

    def test_only_the_bigger_direction_counts_and_a_roll_round_waits_for_the_middle(self):
        self.rig.add(3)
        self.start()
        self.rig.write(3, (3, 0, 29000), (3, 1, 21000), (0, 0, 0))
        self.wait_for("stick-right down")
        self.rig.write(3, (3, 1, 32000), (0, 0, 0))
        self.spin(0.15)
        self.assertEqual(self.stand.acts(), ["stick-right down"])
        self.rig.write(3, (3, 0, 0), (0, 0, 0))
        self.wait_for("stick-right up")
        self.rig.write(3, (3, 1, 31900), (0, 0, 0))
        self.rig.write(3, (3, 0, 200), (3, 1, 32100), (0, 0, 0))
        self.spin(0.15)
        self.assertEqual(self.stand.acts(), ["stick-right down", "stick-right up"])
        self.rig.write(3, (3, 1, 0), (0, 0, 0))
        self.rig.write(3, (3, 1, 32000), (0, 0, 0))
        self.wait_for("stick-down down")

    def test_a_stick_or_button_already_held_when_it_is_plugged_in_waits_to_be_let_go(self):
        self.rig.add(3, axes={**XBOX_AXES, **{0: (32000, -32768, 32767), 5: (900, 0, 1023), 16: (1, -1, 1)}}, keys_down=(0x130,))
        self.start()
        self.rig.axis(3, 0, 32100)
        self.rig.axis(3, 5, 1000)
        self.rig.write(3, (1, 0x130, 1), (0, 0, 0))
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), [])
        self.rig.write(3, (3, 0, 0), (3, 5, 0), (3, 16, 0), (1, 0x130, 0), (0, 0, 0))
        self.rig.write(3, (3, 0, 32000), (3, 5, 1000), (3, 16, 1), (1, 0x130, 1), (0, 0, 0))
        self.wait_for("stick-right down", "rt down", "dpad-right down", "a down")


    def test_a_trigger_squeezed_while_the_pad_is_plugged_in_waits_to_be_let_go_even_when_the_kernel_read_nothing_yet(self):
        self.rig.add(3, axes=XBOX_UNREAD)
        self.start()
        self.rig.write(3, (3, 5, 1023), (3, 0, 900), (0, 0, 0))
        self.rig.axis(3, 5, 1000)
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), [], "every axis read 0 when it was opened, so its first report is where it was held, not a pull")
        self.rig.axis(3, 5, 0)
        self.rig.axis(3, 5, 1023)
        self.wait_for("rt down")
        self.rig.axis(3, 5, 0)
        self.wait_for("rt up")
        self.rig.axis(3, 2, 1023)
        self.wait_for("lt down")
        self.assertEqual(self.stand.acts(), ["rt down", "rt up", "lt down"], "only the first report is doubted: the other trigger's first pull counts")

    def test_a_pad_that_had_already_said_where_its_sticks_are_takes_a_first_pull_however_fast(self):
        self.rig.add(3)
        self.start()
        self.rig.axis(3, 5, 1023)
        self.wait_for("rt down")
        self.rig.add(4, axes=XBOX_UNREAD)
        self.spin(0.3)
        self.rig.axis(4, 5, 480)
        self.rig.axis(4, 5, 1023)
        self.wait_for("rt down", "rt down")


class Timing(Case):
    def test_a_direction_held_down_repeats_at_the_hubs_pace_after_400ms(self):
        self.rig.add(3)
        self.stand.reply = lambda body: {"again": 100}
        self.start()
        began = time.monotonic()
        self.rig.axis(3, 16, 1)
        self.spin(1.0)
        self.rig.axis(3, 16, 0)
        self.wait_for("dpad-right up")
        again = self.stand.seen(action="again")
        self.assertGreaterEqual(len(again), 2)
        self.assertLessEqual(len(again), 7)
        self.assertGreaterEqual(again[0]["got"] - began, 0.38)
        self.assertLess(again[0]["got"] - began, 1.0)
        gaps = [later["got"] - earlier["got"] for earlier, later in zip(again, again[1:])]
        self.assertTrue(all(gap >= 0.09 for gap in gaps), gaps)
        self.assertEqual(self.stand.acts()[0], "dpad-right down")
        self.assertEqual(self.stand.acts()[-1], "dpad-right up")
        count = len(self.stand.requests)
        self.spin(0.3)
        self.assertEqual(len(self.stand.requests), count)

    def test_with_no_pace_from_the_hub_nothing_repeats(self):
        self.rig.add(3)
        self.start()
        self.rig.key(3, 0x130, 1)
        self.spin(0.7)
        self.assertEqual(self.stand.acts(), ["a down"])

    def test_the_repeat_follows_a_new_pace_and_stops_when_the_hub_stops_giving_one(self):
        self.rig.add(3)
        self.stand.reply = lambda body: {"again": 60 if len(self.stand.seen(action="again")) < 3 else None}
        self.start()
        self.rig.axis(3, 17, 1)
        self.spin(1.2)
        self.assertEqual(len(self.stand.seen(action="again")), 3)

    def test_a_button_with_a_hold_sends_up_when_let_go_first_and_held_when_not(self):
        self.rig.add(3)
        self.stand.reply = lambda body: {"hold": 300} if body["action"] == "down" else {}
        self.start()
        self.rig.key(3, 0x134, 1)
        self.spin(0.1)
        self.rig.key(3, 0x134, 0)
        self.wait_for("y up")
        self.spin(0.4)
        self.assertEqual(self.stand.acts(), ["y down", "y up"])
        began = time.monotonic()
        self.rig.key(3, 0x134, 1)
        self.wait_for("y held")
        held = self.stand.seen(action="held")[0]
        self.assertGreaterEqual(held["got"] - began, 0.29)
        self.assertLess(held["got"] - began, 0.9)
        self.rig.key(3, 0x134, 0)
        self.spin(until=lambda: len(self.stand.acts()) == 5)
        self.assertEqual(self.stand.acts(), ["y down", "y up", "y down", "y held", "y up"])

    def test_hold_to_talk_says_alive_each_second_and_up_when_let_go(self):
        pad.ALIVE_EVERY = 0.2
        self.rig.add(3)
        self.stand.reply = lambda body: {"holding": body["action"] != "up"}
        self.start()
        self.rig.axis(3, 5, 1023)
        self.spin(0.9)
        self.rig.axis(3, 5, 0)
        self.wait_for("rt up")
        alive = self.stand.seen(action="alive")
        self.assertGreaterEqual(len(alive), 2)
        self.assertLessEqual(len(alive), 5)
        self.assertEqual(self.stand.acts()[-1], "rt up")
        count = len(self.stand.requests)
        self.spin(0.5)
        self.assertEqual(len(self.stand.requests), count)

    def test_the_real_alive_pace_is_a_second_and_the_real_repeat_wait_400ms(self):
        self.assertEqual(self.kept["ALIVE_EVERY"], 1.0)
        self.assertEqual(self.kept["REPEAT_WAIT"], 0.4)
        self.assertEqual((pad.STICK_ON, pad.STICK_OFF, pad.TRIGGER_ON), (0.60, 0.35, 0.50))
        self.assertLessEqual(self.kept["RESCAN"], 2.0)
        self.assertGreaterEqual(self.kept["RESCAN"], 1.0)

    def test_alive_stops_when_the_hub_says_it_has_ended(self):
        pad.ALIVE_EVERY = 0.1
        self.rig.add(3)
        self.stand.reply = lambda body: {"holding": body["action"] == "down"}
        self.start()
        self.rig.axis(3, 5, 1023)
        self.spin(0.6)
        self.assertEqual(self.stand.acts(), ["rt down", "rt alive"])

    def test_a_hold_that_turns_into_talking_keeps_it_alive(self):
        pad.ALIVE_EVERY = 0.1
        self.rig.add(3)
        self.stand.reply = lambda body: {"hold": 150} if body["action"] == "down" else {"holding": body["action"] != "up"}
        self.start()
        self.rig.axis(3, 5, 1023)
        self.spin(0.6)
        self.rig.axis(3, 5, 0)
        self.wait_for("rt up")
        self.assertEqual(self.stand.acts()[:3], ["rt down", "rt held", "rt alive"])

    def test_hold_to_talk_let_go_while_the_hub_is_slow_ends_at_once_with_no_alive(self):
        pad.ALIVE_EVERY = 0.2
        self.rig.add(3)
        self.stand.reply = lambda body: {"holding": body["action"] != "up"}
        self.stand.delay = lambda body: 0.5 if body["action"] == "down" else 0.0
        self.start()
        self.rig.axis(3, 5, 1023)
        threading.Timer(0.1, lambda: self.rig.axis(3, 5, 0)).start()
        self.wait_for("rt up")
        self.spin(0.5)
        self.assertEqual(self.stand.acts(), ["rt down", "rt up"])
        up = self.stand.seen(action="up")[0]
        self.assertGreaterEqual(up["ago"], 300)
        self.assertLess(up["ago"], 1400)

    def test_a_hold_let_go_while_the_hub_is_slow_is_a_press_not_a_hold(self):
        self.rig.add(3)
        self.stand.reply = lambda body: {"hold": 200} if body["action"] == "down" else {}
        self.stand.delay = lambda body: 0.5 if body["action"] == "down" else 0.0
        self.start()
        self.rig.key(3, 0x134, 1)
        threading.Timer(0.1, lambda: self.rig.key(3, 0x134, 0)).start()
        self.wait_for("y up")
        self.spin(0.3)
        self.assertEqual(self.stand.acts(), ["y down", "y up"])

    def test_a_hold_kept_past_its_time_while_the_hub_is_slow_is_still_a_hold(self):
        self.rig.add(3)
        self.stand.reply = lambda body: {"hold": 200} if body["action"] == "down" else {}
        self.stand.delay = lambda body: 0.5 if body["action"] == "down" else 0.0
        self.start()
        self.rig.key(3, 0x134, 1)
        threading.Timer(0.35, lambda: self.rig.key(3, 0x134, 0)).start()
        self.wait_for("y up")
        self.assertEqual(self.stand.acts(), ["y down", "y held", "y up"])
        self.assertGreaterEqual(self.stand.seen(action="held")[0]["ago"], 200)

    def test_a_press_that_is_already_old_is_dropped_here(self):
        self.rig.add(3)
        self.start()
        self.rig.key(3, 0x130, 1, at=time.monotonic() - 3)
        self.rig.key(3, 0x130, 0)
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), [])
        self.rig.key(3, 0x131, 1)
        self.wait_for("b down")

    def test_a_pad_whose_clock_cannot_be_set_is_timed_by_the_wall_clock(self):
        self.rig.add(3, clock=False)
        self.start()
        self.rig.key(3, 0x130, 1, at=time.time() - 0.2)
        self.wait_for("a down")
        ago = self.stand.requests[0]["ago"]
        self.assertGreaterEqual(ago, 190)
        self.assertLess(ago, 1200)

    def test_the_server_waking_from_sleep_lets_everything_go(self):
        pad.ALIVE_EVERY = 0.2
        self.rig.add(3)
        self.stand.reply = lambda body: {"holding": body["action"] != "up"}
        self.start()
        self.rig.axis(3, 5, 1023)
        self.wait_for("rt down")
        self.rig.says(3, {**XBOX_AXES, **{5: (1023, 0, 1023)}})
        self.service.seen = (self.service.seen[0], self.service.seen[1] - 600)
        self.wait_for("rt up")
        count = len(self.stand.requests)
        self.rig.axis(3, 5, 1000)
        self.spin(0.4)
        self.assertEqual(len(self.stand.requests), count)


class Plugging(Case):
    def test_it_starts_with_no_pad_and_finds_one_plugged_in_later(self):
        self.start()
        self.assertEqual(self.service.pads, {})
        self.rig.add(7)
        self.spin(0.15)
        self.rig.key(7, 0x130, 1)
        self.wait_for("a down")

    def test_two_pads_at_once_are_two_presses(self):
        self.rig.add(3)
        self.rig.add(5, name="Second pad")
        self.stand.reply = lambda body: {"hold": 200} if body["action"] == "down" else {}
        self.start()
        self.rig.key(3, 0x130, 1)
        self.rig.key(5, 0x130, 1)
        self.spin(until=lambda: len(self.stand.seen(action="down")) == 2)
        self.rig.key(3, 0x130, 0)
        self.spin(until=lambda: len(self.stand.seen(action="held")) == 1)
        self.rig.key(5, 0x130, 0)
        self.spin(until=lambda: len(self.stand.seen(action="up")) == 2)
        told = [(request["from"], request["action"]) for request in self.stand.requests]
        self.assertEqual(sorted(told), sorted([(XBOX, "down"), ("Second pad", "down"), (XBOX, "up"), ("Second pad", "held"), ("Second pad", "up")]))

    def test_two_pads_with_the_same_name_are_told_apart_and_keep_their_name_when_one_comes_back(self):
        self.rig.add(3)
        self.rig.add(5)
        self.rig.add(6, name="")
        self.rig.add(8, name="")
        self.rig.add(9, name="P" * 80)
        self.rig.add(10, name="P" * 80)
        self.start()
        for number in (3, 5, 6, 8, 9, 10):
            self.rig.key(number, 0x130, 1)
        self.spin(until=lambda: len(self.stand.seen(action="down")) == 6)
        told = sorted(request.get("from", "") for request in self.stand.requests)
        self.assertEqual(told, sorted(["", "Controller 2", XBOX, XBOX + " 2", "P" * 60, "P" * 57 + " 2"]))
        self.rig.remove(3)
        self.wait_for("a up")
        self.assertEqual(self.stand.seen(action="up")[0]["from"], XBOX)
        self.rig.add(12)
        self.spin(0.15)
        self.rig.key(12, 0x131, 1)
        self.rig.key(5, 0x131, 1)
        self.spin(until=lambda: len(self.stand.seen(button="b")) == 2)
        self.assertEqual(sorted(request["from"] for request in self.stand.seen(button="b")), [XBOX, XBOX + " 2"])

    def test_unplugged_half_way_through_a_press_sends_up(self):
        pad.ALIVE_EVERY = 0.2
        self.rig.add(3)
        self.stand.reply = lambda body: {"holding": body["action"] != "up"}
        self.start()
        self.rig.axis(3, 5, 1023)
        self.rig.key(3, 0x130, 1)
        self.wait_for("rt down", "a down")
        gone = time.monotonic()
        self.rig.remove(3)
        self.wait_for("rt up", "a up")
        self.assertLess(self.stand.seen(button="rt", action="up")[0]["got"] - gone, 1.0)
        count = len(self.stand.requests)
        self.spin(0.5)
        self.assertEqual(len(self.stand.requests), count)
        self.assertEqual(self.service.pads, {})
        self.assertEqual(self.service.presses, {})

    def test_unplugged_before_a_hold_is_decided_is_not_a_tap_so_the_hub_is_told_nothing(self):
        self.rig.add(3)
        self.rig.add(5, name="Second pad")
        self.stand.reply = lambda body: {"hold": 400} if body["action"] == "down" else {}
        self.start()
        self.rig.key(3, 0x130, 1)
        self.rig.key(5, 0x130, 1)
        self.wait_for("a down")
        self.spin(until=lambda: len(self.stand.seen(action="down")) == 2)
        self.rig.remove(3)
        self.spin(until=lambda: len(self.service.pads) == 1)
        self.rig.key(5, 0x130, 0)
        self.spin(until=lambda: len(self.stand.seen(action="up")) == 1)
        self.spin(0.6)
        self.assertEqual([(request["from"], request["action"]) for request in self.stand.requests[2:]], [("Second pad", "up")])
        self.assertEqual(self.service.presses, {})
        self.rig.key(5, 0x130, 1)
        self.spin(until=lambda: len(self.stand.seen(action="held")) == 1)
        self.rig.write(5, (0, 3, 0))
        self.spin(0.3)
        self.assertEqual(self.stand.acts()[-2:], ["a held", "a up"], "once the hold has been sent, losing the pad is told, so nothing is left held")

    def test_a_pad_that_comes_back_under_another_number_just_works(self):
        self.rig.add(3)
        self.start()
        self.rig.key(3, 0x130, 1)
        self.wait_for("a down")
        self.rig.remove(3)
        self.wait_for("a up")
        self.rig.add(11)
        self.spin(0.15)
        self.rig.key(11, 0x131, 1)
        self.rig.key(11, 0x131, 0)
        self.wait_for("b down", "b up")
        numbers = [request["n"] for request in self.stand.requests]
        self.assertEqual(numbers, sorted(set(numbers)))
        self.assertEqual(len({request["boot"] for request in self.stand.requests}), 1)

    def test_a_pad_that_comes_back_under_the_same_number_just_works(self):
        self.rig.add(3)
        self.start()
        self.rig.remove(3)
        self.rig.add(3)
        self.spin(0.2)
        self.rig.key(3, 0x130, 1)
        self.wait_for("a down")

    def test_a_keyboard_a_mouse_and_the_extra_parts_of_a_pad_are_never_opened(self):
        self.rig.add(1, name="AT Translated Set 2 keyboard", keys=KEYBOARD_KEYS, axes={}, hold=False)
        self.rig.add(2, name="A mouse", keys=(0x110, 0x111, 0x112), axes={}, rel=(0, 1), hold=False)
        self.rig.add(4, name="Xbox Wireless Controller Keyboard", keys=(1, 28, 57, 125, 158, 172), axes={}, hold=False)
        self.rig.add(5, name="Xbox Wireless Controller Mouse", keys=(0x110, 0x111), axes={}, rel=(0, 1), hold=False)
        self.rig.add(6, name="A keyboard that says it has every key", keys=tuple(range(1, 0x2FF)), axes={}, hold=False)
        self.rig.add(8, name="A pad that is also a mouse", keys=XBOX_KEYS, rel=(0, 1), hold=False)
        self.rig.add(9, name="A lid switch", keys=(), axes={}, hold=False)
        self.rig.add(10, name="A macro pad with a game button, digits and a top row", keys=(0x130, *range(2, 12), *range(16, 26)), axes={}, hold=False)
        self.rig.add(11, name="A number pad with a game button", keys=(0x130, *range(71, 84)), axes={}, hold=False)
        self.rig.add(12, name="A pad with one letter", keys=XBOX_KEYS + (44,), hold=False)
        self.rig.add(13, name="A pad with a side mouse button", keys=XBOX_KEYS + (0x113,), hold=False)
        self.rig.add(14, name="Home Hub Nunchuk", hold=False)
        self.rig.add(3)
        self.start()
        self.spin(0.3)
        self.assertEqual(list(self.service.pads), ["event3"])
        for number in (1, 2, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14):
            self.assertTrue(self.rig.never_opened(number), "event%d was opened" % number)
        self.assertFalse(self.rig.never_opened(3))

    def test_a_pad_with_a_few_media_keys_is_read_but_those_keys_are_never_named(self):
        self.rig.add(3, keys=XBOX_KEYS + (113, 114, 115, 164, 172))
        self.start()
        for code in (113, 114, 115, 164, 172):
            self.rig.key(3, code, 1)
            self.rig.key(3, code, 0)
        self.rig.key(3, 167, 1)
        self.rig.key(3, 0x130, 1)
        self.wait_for("share down", "a down")
        self.assertEqual(self.stand.acts(), ["share down", "a down"])

    def test_a_typing_key_from_something_that_slipped_through_is_dropped_not_named(self):
        self.rig.add(3)
        self.start()
        for code in (16, 17, 30, 28, 57, 2, 0xFF):
            self.rig.key(3, code, 1)
            self.rig.key(3, code, 0)
        self.rig.key(3, 0x100, 1)
        self.wait_for("key-100 down")
        self.assertEqual(self.stand.acts(), ["key-100 down"])

    def test_a_name_that_is_not_an_event_device_or_is_a_link_is_left_alone(self):
        self.rig.add(3)
        os.rename(self.rig.node(3), self.rig.node(3) + "-real")
        os.symlink(self.rig.node(3) + "-real", self.rig.node(3))
        self.rig.add(4, hold=False)
        os.rename(os.path.join(self.rig.root, "sys", "class", "input", "event4"), os.path.join(self.rig.root, "sys", "class", "input", "js0"))
        os.rename(self.rig.node(4), os.path.join(self.rig.root, "dev", "input", "js0"))
        self.start()
        self.assertEqual(self.service.pads, {})
        os.rename(os.path.join(self.rig.root, "dev", "input", "js0"), self.rig.node(4))
        self.assertTrue(self.rig.never_opened(4))
        os.unlink(self.rig.node(3))
        os.rename(self.rig.node(3) + "-real", self.rig.node(3))

    def test_a_device_that_turns_out_not_to_be_a_pad_once_open_is_closed_unread(self):
        self.rig.add(3)
        devices = pad.MadeUpDevices(self.rig.root)
        devices.key_bits = lambda fd, name: pad.bits_of(cap(KEYBOARD_KEYS))
        self.service = pad.Service(devices, pad.Hub(self.stand.address, self.rig.token), say=self.said.append)
        self.spin(0.2)
        self.assertEqual(self.service.pads, {})
        self.rig.key(3, 0x130, 1)
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), [])

    def test_events_lost_by_the_kernel_let_go_and_start_again_from_what_is_really_down(self):
        pad.ALIVE_EVERY = 0.2
        self.rig.add(3)
        self.stand.reply = lambda body: {"holding": body["action"] != "up"}
        self.start()
        self.rig.axis(3, 5, 1023)
        self.rig.key(3, 0x130, 1)
        self.wait_for("rt down", "a down")
        self.rig.says(3, {**XBOX_AXES, **{5: (1023, 0, 1023)}}, keys_down=(0x130,))
        self.rig.write(3, (0, 3, 0), (1, 0x131, 1), (3, 0, 32767), (0, 0, 0))
        self.wait_for("rt up", "a up")
        self.rig.write(3, (3, 5, 1000), (1, 0x130, 1), (0, 0, 0))
        self.spin(0.5)
        self.assertEqual(sorted(self.stand.acts()), sorted(["rt down", "a down", "rt up", "a up"]))
        self.rig.write(3, (3, 5, 0), (1, 0x130, 0), (0, 0, 0))
        self.rig.write(3, (3, 5, 1023), (1, 0x130, 1), (0, 0, 0))
        self.spin(until=lambda: len(self.stand.seen(action="down")) == 4)
        self.assertEqual(len(self.stand.seen(action="down")), 4)

    def test_an_event_that_arrives_in_two_pieces_is_put_together(self):
        self.rig.add(3)
        self.start()
        whole = pad.EVENT.pack(int(time.monotonic()), 0, 1, 0x130, 1) + pad.EVENT.pack(int(time.monotonic()), 0, 0, 0, 0)
        os.write(self.rig.fds[3], whole[:10])
        self.spin(0.1)
        self.assertEqual(self.stand.acts(), [])
        os.write(self.rig.fds[3], whole[10:])
        self.wait_for("a down")


class HubTrouble(Case):
    def test_a_press_while_the_hub_is_down_is_dropped_and_never_sent_later(self):
        self.rig.add(3)
        self.start()
        self.rig.key(3, 0x130, 1)
        self.rig.key(3, 0x130, 0)
        self.wait_for("a down", "a up")
        port = self.stand.port
        self.stand.stop()
        self.rig.key(3, 0x131, 1)
        self.rig.key(3, 0x131, 0)
        self.rig.axis(3, 16, 1)
        self.spin(0.6)
        self.assertEqual(self.service.dropped, 2)
        old = self.stand
        self.stand = Stand(port)
        self.spin(0.6)
        self.assertEqual(self.stand.acts(), [])
        self.rig.axis(3, 16, 0)
        self.spin(0.3)
        self.assertEqual(self.stand.acts(), [])
        self.rig.key(3, 0x133, 1)
        self.wait_for("x down")
        self.assertEqual(self.stand.acts(), ["x down"])
        self.assertGreater(self.stand.requests[0]["n"], old.requests[-1]["n"])
        self.assertEqual(old.wrong, [])
        self.assertIn("The hub can't be reached. Presses made now are dropped, never kept for later.", self.said)
        self.assertIn("The hub's taking presses again.", self.said)

    def test_it_starts_before_the_hub_is_up(self):
        port = self.stand.port
        self.stand.stop()
        self.rig.add(3)
        self.start()
        self.rig.key(3, 0x130, 1)
        self.rig.key(3, 0x130, 0)
        self.spin(0.3)
        self.stand = Stand(port)
        self.rig.key(3, 0x131, 1)
        self.wait_for("b down")
        self.assertEqual(self.stand.acts(), ["b down"])

    def test_a_connection_the_hub_closed_while_idle_costs_nothing_and_sends_once(self):
        self.rig.add(3)
        self.stand.close_each = True
        self.start()
        for _ in range(3):
            self.rig.key(3, 0x130, 1)
            self.rig.key(3, 0x130, 0)
            self.spin(0.15)
        self.assertEqual(self.stand.acts(), ["a down", "a up"] * 3)
        numbers = [request["n"] for request in self.stand.requests]
        self.assertEqual(numbers, sorted(set(numbers)))

    def test_the_answer_to_a_hold_is_waited_for_longer_than_any_other_so_a_slow_jarvis_is_not_cut_short(self):
        self.assertGreater(pad.HELD_WAIT, 5.5 + 0.5)
        self.assertLessEqual(pad.HUB_WAIT, 2.0)
        pad.HUB_WAIT = 0.2
        pad.HELD_WAIT = 2.0
        pad.ALIVE_EVERY = 0.1
        self.rig.add(3)
        self.stand.reply = lambda body: {"hold": 150} if body["action"] == "down" else {"holding": body["action"] != "up"}
        self.stand.delay = lambda body: 0.6 if body["action"] == "held" else 0.0
        self.start()
        self.rig.axis(3, 5, 1023)
        self.wait_for("rt alive")
        self.assertEqual(self.stand.acts()[:3], ["rt down", "rt held", "rt alive"])
        self.assertEqual(self.service.dropped, 0)
        self.rig.axis(3, 5, 0)
        self.wait_for("rt up")
        self.assertEqual(self.stand.acts().count("rt up"), 1)

    def test_a_hold_whose_answer_never_comes_is_let_go_at_once_so_nothing_is_left_listening(self):
        pad.HELD_WAIT = 0.3
        pad.ALIVE_EVERY = 0.1
        self.rig.add(3)
        self.stand.reply = lambda body: {"holding": body["action"] == "held"} if body["action"] != "down" else {"hold": 150} if body["button"] == "rt" else {}
        self.stand.delay = lambda body: 1.2 if body["action"] == "held" else 0.0
        self.start()
        began = time.monotonic()
        self.rig.axis(3, 5, 1023)
        self.wait_for("rt up")
        self.assertLess(time.monotonic() - began, 1.1)
        self.assertEqual(self.stand.acts(), ["rt down", "rt held", "rt up"])
        self.spin(1.3)
        self.assertNotIn("rt alive", self.stand.acts())
        self.rig.key(3, 0x130, 1)
        self.wait_for("a down")
        self.rig.axis(3, 5, 0)
        self.spin(0.3)
        self.assertEqual([act for act in self.stand.acts() if act != "rt up"], ["rt down", "rt held", "a down"])
        self.assertLessEqual(self.stand.acts().count("rt up"), 2)

    def test_a_hold_the_hub_refused_outright_sends_no_up_of_its_own(self):
        self.rig.add(3)
        self.stand.reply = lambda body: {"hold": 150} if body["action"] == "down" else {}
        self.start()
        self.stand.token = "another-token"
        self.rig.axis(3, 5, 1023)
        self.spin(0.5)
        self.assertEqual(self.stand.acts(), [])

    def test_a_hub_that_never_answers_is_given_up_on_and_the_press_is_dropped(self):
        pad.HUB_WAIT = 0.3
        self.rig.add(3)
        self.stand.delay = lambda body: 1.0 if body["button"] == "a" and body["action"] == "down" else 0.0
        self.start()
        began = time.monotonic()
        self.rig.key(3, 0x130, 1)
        self.spin(until=lambda: self.service.dropped == 1)
        self.assertLess(time.monotonic() - began, 1.5)
        self.rig.key(3, 0x130, 0)
        self.wait_for("a up")
        self.rig.key(3, 0x131, 1)
        self.wait_for("b down")
        self.assertEqual(self.stand.acts(), ["a down", "a up", "b down"])

    def test_with_no_token_nothing_is_sent_and_a_join_later_is_picked_up_with_no_restart(self):
        os.unlink(self.rig.token)
        self.rig.add(3)
        self.start()
        self.rig.key(3, 0x130, 1)
        self.rig.key(3, 0x130, 0)
        self.spin(0.2)
        self.assertEqual(self.stand.links, 0)
        self.assertIn("This pad hasn't joined the hub yet, so presses go nowhere. From ~/docker: bash host/pad.sh join", self.said)
        self.rig.keep_token()
        self.rig.key(3, 0x131, 1)
        self.wait_for("b down")
        self.assertEqual(self.stand.acts(), ["b down"])

    def test_a_token_the_hub_refuses_drops_the_press_and_a_new_join_heals_it(self):
        self.rig.keep_token("old-pad-token-" + "o" * 29)
        self.rig.add(3)
        self.start()
        self.rig.key(3, 0x130, 1)
        self.rig.key(3, 0x130, 0)
        self.spin(0.2)
        self.assertEqual(self.stand.acts(), [])
        self.assertIn("The hub refused this pad's token, so presses go nowhere. From ~/docker: bash host/pad.sh join", self.said)
        self.rig.keep_token()
        self.rig.key(3, 0x131, 1)
        self.wait_for("b down")

    def test_a_token_the_hub_knows_but_will_not_take_from_here_says_where_to_look_and_not_to_join_again(self):
        self.stand.door_shut = True
        self.rig.add(3)
        self.start()
        self.rig.key(3, 0x130, 1)
        self.rig.key(3, 0x130, 0)
        self.spin(0.2)
        self.assertEqual(self.stand.requests, [])
        self.assertEqual([words for words in self.said if "hub" in words], ["The hub has this pad's token but won't take it over http://localhost, so presses go nowhere. From ~/docker: bash host/pad.sh status says what to check."])
        self.stand.door_shut = False
        self.rig.key(3, 0x131, 1)
        self.wait_for("b down")
        self.assertEqual(self.stand.acts(), ["b down"])
        self.assertEqual(self.said[-1], "The hub's taking presses again.")

    def test_a_button_that_chatters_is_held_to_forty_presses_a_second_and_up_still_goes(self):
        self.rig.add(3)
        self.stand.reply = lambda body: {"holding": body["button"] == "rt" and body["action"] != "up"}
        self.start()
        self.rig.axis(3, 5, 1023)
        self.wait_for("rt down")
        for _ in range(100):
            self.rig.write(3, (1, 0x130, 1), (0, 0, 0), (1, 0x130, 0), (0, 0, 0))
        self.rig.axis(3, 5, 0)
        self.wait_for("rt up")
        self.assertEqual(len(self.stand.seen(button="a", action="down")), pad.MOST_A_SECOND - 1)
        self.assertEqual(len(self.stand.seen(button="a", action="up")), pad.MOST_A_SECOND - 1)
        self.assertEqual(self.service.dropped, 100 - (pad.MOST_A_SECOND - 1))

    def test_the_proxy_answering_for_a_hub_that_is_restarting_counts_as_down(self):
        self.rig.add(3)
        route = self.stand.route
        self.stand.route = lambda *args: (502, {})
        self.start()
        self.rig.key(3, 0x130, 1)
        self.rig.key(3, 0x130, 0)
        self.spin(0.2)
        self.assertEqual(self.service.dropped, 1)
        self.assertIn("The hub can't be reached. Presses made now are dropped, never kept for later.", self.said)
        self.stand.route = route
        self.rig.key(3, 0x131, 1)
        self.wait_for("b down")
        self.assertEqual(self.stand.acts(), ["b down"])

    def test_a_token_file_that_holds_something_else_is_never_sent(self):
        self.rig.keep_token("not a token\nAuthorization: oops")
        self.rig.add(3)
        self.start()
        self.rig.key(3, 0x130, 1)
        self.spin(0.2)
        self.assertEqual(self.stand.links, 0)

    def test_the_hubs_address_can_only_be_this_machine(self):
        for address in ("http://example.com", "https://localhost", "http://localhost.example.com", "http://127.0.0.1:80/x", "http://10.0.0.5", "http://user@localhost"):
            with self.assertRaises(ValueError):
                pad.Hub(address, self.rig.token)
        self.assertEqual(pad.Hub("http://localhost", self.rig.token).port, 80)

    def test_a_reply_with_wild_numbers_is_held_to_sane_ones(self):
        self.assertEqual(pad.whole_ms(1, pad.PACE_MS), 50)
        self.assertEqual(pad.whole_ms(10 ** 9, pad.PACE_MS), 5000)
        self.assertIsNone(pad.whole_ms("200", pad.PACE_MS))
        self.assertIsNone(pad.whole_ms(True, pad.PACE_MS))
        self.assertIsNone(pad.whole_ms(float("nan"), pad.PACE_MS))
        self.assertIsNone(pad.whole_ms(None, pad.HOLD_MS))

    def test_what_it_logs_names_no_button_and_no_pad(self):
        self.rig.add(3, name="Somebody's own pad name")
        self.stand.reply = lambda body: {"said": "Next page: something private"}
        self.start()
        self.rig.key(3, 0x130, 1)
        self.rig.key(3, 0x130, 0)
        self.wait_for("a up")
        self.rig.remove(3)
        self.spin(0.2)
        self.assertEqual(self.said, ["A game controller is plugged in. 1 now.", "A game controller has gone. 0 now."])


class Driving(Case):
    def start(self, wait=0.05):
        for name, value in (("STICKS_AGAIN", wait), ("STICKS_IDLE", 0.1), ("STICKS_SOON", 0.02), ("STICKS_LATER", 0.3)):
            self.kept.setdefault(name, getattr(pad, name))
            setattr(pad, name, value)
        super().start()
        self.service.sticks = pad.Sticks(pad.Hub(self.stand.address, self.rig.token))
        self.service.sticks.thread.start()
        self.service.tell_pads()
        return self.service

    def pushes(self, want, most=2.0):
        return self.spin(until=lambda: self.stand.sticks and self.stand.sticks[-1][1] == want, most=most)

    def driven(self):
        self.stand.drive(True)
        self.assertTrue(self.spin(until=lambda: self.stand.sticks), "nothing was sent though a robot was being driven")

    def test_with_nothing_being_driven_no_stick_is_ever_sent_and_every_press_goes_as_it_did(self):
        self.rig.add(3)
        self.start()
        self.assertTrue(self.spin(until=lambda: self.stand.wondered))
        self.rig.axis(3, 1, -32768)
        self.wait_for("stick-up down")
        self.rig.axis(3, 1, 0)
        self.rig.key(3, 0x130, 1)
        self.wait_for("stick-up up", "a down")
        self.assertEqual(self.stand.sticks, [])

    def test_one_question_is_left_open_until_a_drive_starts_whatever_number_the_hub_is_at(self):
        self.rig.add(3)
        self.start()
        self.assertTrue(self.spin(until=lambda: self.stand.wondered))
        self.spin(0.7)
        self.assertLessEqual(len(self.stand.wondered), 3, "the hub had just started: %r" % self.stand.wondered)
        self.driven()
        self.stand.drive(False)
        self.assertTrue(self.spin(until=lambda: not self.service.sticks.on))
        before = len(self.stand.wondered)
        self.spin(0.7)
        self.assertLessEqual(len(self.stand.wondered) - before, 2, "and after a drive: %r" % self.stand.wondered)
        self.assertEqual(self.stand.wondered[-1], "/gadgets/sticks?after=%d" % self.stand.driving["rev"])

    def test_with_two_controllers_the_one_that_is_pushed_drives_and_one_pulled_out_mid_push_lets_go(self):
        self.rig.add(3)
        self.rig.add(4)
        self.start()
        self.driven()
        self.rig.axis(3, 1, -32768)
        self.assertTrue(self.pushes([0, 1, 0, 0, 0, 0]), self.stand.sticks[-1:])
        before = len(self.stand.sticks)
        for turn in range(10):
            self.rig.axis(4, 0, 300 + 300 * (turn % 3))
            self.spin(0.03)
        self.assertEqual({tuple(sent[1]) for sent in self.stand.sticks[before:]}, {(0, 1, 0, 0, 0, 0)}, "the other one's drift is nothing")
        self.rig.remove(3)
        self.assertTrue(self.pushes([0, 0, 0, 0, 0, 0]), self.stand.sticks[-1:])
        self.rig.axis(4, 1, 32767)
        self.assertTrue(self.pushes([0, -1, 0, 0, 0, 0]), "and the other one drives now")

    def test_a_stick_already_held_as_a_drive_starts_counts_from_the_start(self):
        self.rig.add(3)
        self.start()
        self.rig.axis(3, 1, -32768)
        self.wait_for("stick-up down")
        self.stand.drive(True)
        self.assertTrue(self.pushes([0, 1, 0, 0, 0, 0]), self.stand.sticks[-1:])

    def test_one_answer_lost_mid_drive_costs_a_moment_and_not_the_drive(self):
        self.rig.add(3)
        self.start(wait=30)
        self.driven()
        self.rig.axis(3, 1, -32768)
        self.assertTrue(self.pushes([0, 1, 0, 0, 0, 0]))
        self.stand.sticks_fail = 2
        self.assertTrue(self.spin(until=lambda: self.stand.sticks_fail == 0))
        self.stand.sticks.clear()
        self.assertTrue(self.pushes([0, 1, 0, 0, 0, 0], most=0.5), "it went straight on")
        self.assertTrue(self.service.sticks.on)

    def test_while_one_is_being_driven_the_sticks_and_triggers_go_as_how_far_they_are_pushed_and_no_press_of_them_does(self):
        self.rig.add(3)
        self.start()
        self.driven()
        for code, value, want in ((1, -32768, [0, 1, 0, 0, 0, 0]), (0, 16384, [0.5, 1, 0, 0, 0, 0]), (3, 32767, [0.5, 1, 1, 0, 0, 0]), (4, 32767, [0.5, 1, 1, -1, 0, 0]), (2, 1023, [0.5, 1, 1, -1, 1, 0]), (5, 512, [0.5, 1, 1, -1, 1, 0.5])):
            self.rig.axis(3, code, value)
            self.assertTrue(self.spin(until=lambda: self.stand.sticks and all(abs(one - other) < 0.002 for one, other in zip(self.stand.sticks[-1][1], want)), most=2.0), "%r, the hub got %r" % (want, self.stand.sticks[-1:]))
        self.rig.key(3, 0x130, 1)
        self.rig.key(3, 0x130, 0)
        self.assertTrue(self.spin(until=lambda: self.stand.sticks[-1][2] == 1), "A is counted, not pressed")
        self.rig.key(3, 0x131, 1)
        self.rig.axis(3, 16, 1)
        self.wait_for("b down", "dpad-right down")
        self.assertEqual({one.split()[0] for one in self.stand.acts()}, {"b", "dpad-right"})
        self.assertEqual(self.stand.held, [], "what's held is only for the real robot, so an older hub is sent nothing new")

    def test_while_the_walls_menu_or_a_question_is_over_a_drive_every_button_is_an_ordinary_one_and_then_the_robots_again(self):
        self.rig.add(3)
        self.start()
        self.driven()
        self.stand.drive(False)
        self.assertTrue(self.spin(until=lambda: not self.service.sticks.on))
        self.rig.key(3, 0x130, 1)
        self.rig.key(3, 0x130, 0)
        self.rig.axis(3, 1, -32768)
        self.wait_for("a down", "stick-up down")
        self.rig.axis(3, 1, 0)
        self.wait_for("stick-up up")
        self.stand.drive(True)
        self.assertTrue(self.spin(until=lambda: self.service.sticks.on))
        self.stand.sticks.clear()
        self.rig.axis(3, 1, -32768)
        self.assertTrue(self.pushes([0, 1, 0, 0, 0, 0]))
        self.assertEqual({sent[2] for sent in self.stand.sticks}, {0}, "an A that chose something in the menu never reached the robot")

    def test_a_stick_that_drifts_reads_as_let_go(self):
        self.rig.add(3)
        self.start()
        self.driven()
        self.rig.axis(3, 0, 2400)
        self.rig.axis(3, 1, -32768)
        self.assertTrue(self.pushes([0, 1, 0, 0, 0, 0]), self.stand.sticks[-1:])

    def test_they_are_sent_at_the_hubs_pace_while_they_move_and_slowly_while_they_do_not(self):
        self.rig.add(3)
        self.start()
        self.driven()
        self.spin(0.3)
        before = len(self.stand.sticks)
        self.spin(0.5)
        self.assertLessEqual(len(self.stand.sticks) - before, 8, "at rest it only says it's still there")
        before = len(self.stand.sticks)
        for step in range(60):
            self.rig.axis(3, 0, 5000 + step * 400)
            self.spin(0.005)
        gaps = [after[0] - earlier[0] for earlier, after in zip(self.stand.sticks[before:], self.stand.sticks[before + 1:])]
        self.assertGreater(len(gaps), 5)
        self.assertGreater(min(gaps), 0.015, "never faster than the pace")

    def really(self):
        self.stand.drive(True, real=True)
        self.assertTrue(self.spin(until=lambda: self.stand.held and self.stand.held[-1][1] == 0, most=3.0), self.stand.held[-3:])

    def bits(self):
        return [bits for at, (_, bits, _) in enumerate(self.stand.held) if at == 0 or self.stand.held[at - 1][1] != bits]

    def test_with_the_real_robot_its_five_buttons_go_as_held_and_none_of_them_is_a_press(self):
        self.rig.add(3)
        self.start()
        self.really()
        self.stand.held.clear()
        for code, bit in ((0x134, 1), (0x13B, 2), (0x136, 4), (0x137, 8), (0x131, 16)):
            self.rig.key(3, code, 1)
            self.assertTrue(self.spin(until=lambda: self.stand.held and self.stand.held[-1][1] == bit), "%d, the hub got %r" % (bit, self.stand.held[-1:]))
            self.rig.key(3, code, 0)
            self.assertTrue(self.spin(until=lambda: self.stand.held[-1][1] == 0))
        self.rig.axis(3, 16, 1)
        self.wait_for("dpad-right down")
        self.assertEqual({one.split()[0] for one in self.stand.acts()}, {"dpad-right"})
        self.assertEqual(self.stand.wrong, [])

    def test_a_button_tapped_between_two_messages_is_still_told(self):
        self.rig.add(3)
        self.start()
        self.really()
        self.stand.held.clear()
        for turn in range(3):
            self.rig.key(3, 0x137, 1)
            self.rig.key(3, 0x137, 0)
            self.spin(0.12)
        self.assertEqual([bits for bits in self.bits() if bits], [8, 8, 8], self.bits())

    def test_a_trigger_or_a_button_already_held_as_the_real_one_starts_is_told_as_held_from_the_first_word(self):
        self.rig.add(3)
        self.start()
        self.rig.axis(3, 5, 1023)
        self.rig.key(3, 0x131, 1)
        self.wait_for("rt down", "b down")
        self.stand.drive(True, real=True)
        self.assertTrue(self.spin(until=lambda: self.stand.held and self.stand.held[-1][1] == 16, most=3.0), self.stand.held[-3:])
        self.assertEqual({trigger for _, _, trigger in self.stand.held}, {1}, "never let go, so the hub waits for it to be")
        self.assertEqual({bits & 16 for _, bits, _ in self.stand.held}, {16})
        self.rig.axis(3, 5, 0)
        self.assertTrue(self.spin(until=lambda: self.stand.held[-1][2] == 0))

    def test_a_stick_held_still_is_told_often_enough_that_the_hub_never_thinks_it_has_gone(self):
        self.rig.add(3)
        self.start()
        setattr(pad, "STICKS_IDLE", 0.25)
        self.really()
        self.rig.axis(3, 5, 1023)
        self.assertTrue(self.spin(until=lambda: self.stand.held[-1][2] == 1))
        self.stand.held.clear()
        self.spin(0.8)
        gaps = [after[0] - earlier[0] for earlier, after in zip(self.stand.held, self.stand.held[1:])]
        self.assertGreater(len(gaps), 4)
        self.assertLess(statistics.median(gaps), 0.15)

    def ahead(self):
        self.rig.axis(3, 5, 1023)
        self.rig.axis(3, 1, -32768)
        self.assertTrue(self.pushes([0, 1, 0, 0, 0, 1]), self.stand.sticks[-1:])

    def test_a_push_let_go_while_the_hub_is_slow_over_another_button_stops_the_robot_all_the_same(self):
        self.rig.add(3)
        self.start()
        self.really()
        self.ahead()
        self.stand.delay = lambda body: 1.0 if body["button"] == "x" else 0.0
        self.stand.sticks.clear()
        let_go = threading.Timer(0.1, lambda: (self.rig.axis(3, 1, 0), self.rig.axis(3, 5, 0)))
        let_go.start()
        began = time.monotonic()
        self.rig.key(3, 0x133, 1)
        self.wait_for("x down")
        self.assertGreater(time.monotonic() - began, 0.9, "the press held everything else up")
        let_go.join()
        late = [push for at, push, _ in self.stand.sticks if at - began > 0.45]
        self.assertGreater(len(late), 1)
        self.assertTrue(all(not any(push[:5]) for push in late), self.stand.sticks)
        self.assertTrue(self.pushes([0, 0, 0, 0, 0, 0]))

    def test_a_push_still_held_after_a_slow_press_goes_on_and_the_trigger_is_never_said_to_be_let_go(self):
        self.rig.add(3)
        self.start()
        self.really()
        self.ahead()
        self.stand.delay = lambda body: 0.5 if body["button"] == "x" else 0.0
        self.stand.sticks.clear()
        self.rig.key(3, 0x133, 1)
        self.wait_for("x down")
        self.assertIn([0, 0, 0, 0, 0, 1], [push for _, push, _ in self.stand.sticks])
        self.assertTrue(self.pushes([0, 1, 0, 0, 0, 1], most=0.5), self.stand.sticks[-3:])
        self.assertEqual({push[5] for _, push, _ in self.stand.sticks}, {1})

    def test_a_drive_that_starts_while_a_press_is_waiting_is_never_told_a_held_trigger_was_let_go(self):
        self.rig.add(3)
        self.start()
        self.rig.axis(3, 5, 1023)
        self.wait_for("rt down")
        self.stand.delay = lambda body: 0.8 if body["button"] == "x" else 0.0
        starts = threading.Timer(0.1, lambda: self.stand.drive(True, real=True))
        starts.start()
        self.rig.key(3, 0x133, 1)
        self.wait_for("x down")
        self.spin(0.3)
        self.assertGreater(len(self.stand.held), 3)
        self.assertEqual({trigger for _, _, trigger in self.stand.held}, {1}, self.stand.held)

    def test_a_controller_that_says_nothing_at_all_for_a_while_moves_nothing_until_it_does(self):
        self.kept.setdefault("STICKS_STILL", pad.STICKS_STILL)
        pad.STICKS_STILL = 0.4
        self.rig.add(3)
        self.start()
        self.really()
        self.ahead()
        self.assertTrue(self.pushes([0, 0, 0, 0, 0, 1], most=1.0), "its battery may have gone")
        self.spin(0.3)
        self.assertEqual(self.stand.sticks[-1][1], [0, 0, 0, 0, 0, 1], "and it's never said to be let go")
        self.rig.axis(3, 1, -32000)
        self.assertTrue(self.spin(until=lambda: self.stand.sticks[-1][1][1] > 0.9, most=0.5))

    def test_going_from_one_kind_of_driving_to_the_other_the_buttons_are_the_walls_again(self):
        self.rig.add(3)
        self.start()
        self.really()
        self.stand.drive(True)
        self.assertTrue(self.spin(until=lambda: not self.service.sticks.real))
        self.rig.key(3, 0x134, 1)
        self.wait_for("y down")
        self.assertTrue(self.service.sticks.on)

    def test_when_it_ends_the_next_push_is_a_press_again_and_nothing_more_is_sent(self):
        self.rig.add(3)
        self.start()
        self.driven()
        self.stand.drive(False)
        self.assertTrue(self.spin(until=lambda: not self.service.sticks.on))
        self.spin(0.1)
        count = len(self.stand.sticks)
        self.rig.axis(3, 1, -32768)
        self.wait_for("stick-up down")
        self.spin(0.2)
        self.assertEqual(len(self.stand.sticks), count)

    def test_a_push_reaches_the_hub_within_a_pace_or_two(self):
        self.rig.add(3)
        self.start()
        self.driven()
        self.spin(0.2)
        took = []
        for turn in range(12):
            want = 32767 if turn % 2 == 0 else 0
            wrote = time.monotonic()
            self.rig.axis(3, 0, want)
            self.assertTrue(self.pushes([1 if want else 0, 0, 0, 0, 0, 0]))
            took.append(self.stand.sticks[-1][0] - wrote)
            self.spin(0.03)
        self.assertLess(statistics.median(took), 0.06)

    def test_with_no_controller_nothing_is_asked_and_one_unplugged_lets_go_of_the_question_at_once(self):
        self.start()
        self.spin(0.3)
        self.assertEqual(self.stand.wondered, [])
        self.rig.add(3)
        self.assertTrue(self.spin(until=lambda: len(self.stand.wondered) >= 2))
        self.rig.remove(3)
        self.assertTrue(self.spin(until=lambda: not self.service.pads))
        asked = len(self.stand.wondered)
        self.assertTrue(self.spin(until=lambda: self.service.sticks.hub.link is None, most=0.5), "it hung up")
        self.spin(0.3)
        self.assertEqual(len(self.stand.wondered), asked, "and asked nothing more")

    def test_an_older_hub_or_a_refused_token_is_asked_again_only_now_and_then_and_presses_carry_on(self):
        self.stand.old_hub = True
        self.rig.add(3)
        self.start(wait=0.2)
        self.rig.key(3, 0x130, 1)
        self.wait_for("a down")
        self.spin(0.5)
        self.assertFalse(self.service.sticks.on)
        self.assertEqual(self.stand.sticks, [])
        self.stand.old_hub = False
        self.assertTrue(self.spin(until=lambda: self.stand.wondered), "a hub updated after its pad service is found by itself")

    def test_a_hub_that_dies_while_one_is_being_driven_gives_the_buttons_back(self):
        self.rig.add(3)
        self.start()
        self.driven()
        port = self.stand.port
        self.stand.stop()
        self.assertTrue(self.spin(until=lambda: not self.service.sticks.on))
        self.stand = Stand(port)
        self.rig.axis(3, 1, -32768)
        self.wait_for("stick-up down")


class Telling(Case):
    def start(self):
        super().start()
        self.service.teller = pad.Teller(pad.Hub(self.stand.address, self.rig.token))
        self.service.teller.thread.start()
        self.service.tell_pads()
        return self.service

    def last(self):
        return self.stand.told[-1][1] if self.stand.told else None

    def wait_told(self, *names):
        want = [(name, own) for name, own in names]
        self.assertTrue(self.spin(until=lambda: self.last() == want), "wanted %r, the hub was told %r" % (want, self.stand.told))

    def test_the_hub_is_told_at_the_start_and_each_time_a_controller_comes_goes_or_changes_its_name(self):
        self.start()
        self.wait_told()
        self.rig.add(3)
        self.rig.add(5)
        self.rig.add(6, name="Other pad")
        self.wait_told((XBOX, XBOX), (XBOX + " 2", XBOX), ("Other pad", "Other pad"))
        self.rig.remove(3)
        self.wait_told((XBOX + " 2", XBOX), ("Other pad", "Other pad"))
        with open(os.path.join(self.rig.root, "sys", "class", "input", "event6", "device", "name"), "w") as file:
            file.write("New name\n")
        self.wait_told((XBOX + " 2", XBOX), ("New name", "New name"))
        self.rig.key(6, 0x130, 1)
        self.wait_for("a down")
        self.assertEqual(self.stand.requests[-1]["from"], "New name")

    def test_it_says_it_again_before_the_hub_stops_believing_it_and_soon_after_a_hub_that_was_down_is_back(self):
        pad.TELL_EVERY = 0.2
        pad.TELL_AGAIN = 0.05
        self.rig.add(3)
        self.start()
        self.assertTrue(self.spin(until=lambda: len(self.stand.told) >= 4))
        port = self.stand.port
        self.stand.stop()
        self.spin(0.3)
        self.stand = Stand(port)
        self.wait_told((XBOX, XBOX))

    def test_a_token_the_hub_refused_is_not_offered_again_and_again_and_a_new_join_is_used_at_once(self):
        pad.TELL_EVERY = 0.03
        pad.TELL_AGAIN = 0.03
        self.rig.keep_token("old-pad-token-" + "o" * 29)
        self.rig.add(3)
        self.start()
        self.assertTrue(self.spin(until=lambda: self.stand.turned_away))
        self.spin(0.4)
        self.assertEqual(self.stand.turned_away, ["/gadgets/pads"], "every one of these is a wrong token on the Security page")
        self.rig.keep_token()
        self.wait_told((XBOX, XBOX))

    def test_a_hub_that_is_slow_to_hear_what_is_plugged_in_never_holds_up_a_press(self):
        self.stand.tell_wait = 1.0
        self.rig.add(3)
        self.start()
        self.assertTrue(self.spin(until=lambda: self.stand.told))
        for turn in range(5):
            self.rig.add(10 + turn)
            wrote = time.monotonic()
            self.rig.key(3, 0x130, 1)
            self.assertTrue(self.spin(until=lambda: len(self.stand.seen(action="down")) == turn + 1))
            self.assertLess(self.stand.seen(action="down")[-1]["got"] - wrote, 0.5)
            self.rig.key(3, 0x130, 0)
            self.spin(0.02)
        self.stand.tell_wait = 0.0

    def test_with_no_token_nothing_is_told_and_after_a_join_it_is(self):
        pad.TELL_AGAIN = 0.05
        os.unlink(self.rig.token)
        self.rig.add(3)
        self.start()
        self.spin(0.3)
        self.assertEqual(self.stand.told, [])
        self.rig.keep_token()
        self.wait_told((XBOX, XBOX))

    def test_the_real_service_says_nothing_is_plugged_in_as_it_stops_and_the_hub_down_does_not_hold_the_stop_up(self):
        self.rig.add(3)
        child = self.child("run")
        end = time.monotonic() + 5
        while time.monotonic() < end and self.last() != [(XBOX, XBOX)]:
            time.sleep(0.02)
        self.assertEqual(self.last(), [(XBOX, XBOX)])
        child.send_signal(signal.SIGTERM)
        self.assertEqual(child.wait(5), 0)
        self.assertEqual(self.last(), [])
        port = self.stand.port
        child = self.child("run")
        time.sleep(0.6)
        self.stand.stop()
        asked = time.monotonic()
        child.send_signal(signal.SIGTERM)
        self.assertEqual(child.wait(6), 0)
        self.assertLess(time.monotonic() - asked, 4)
        self.assertNotIn("Traceback", child.stderr.read().decode())
        self.stand = Stand(port)


class Running(Case):
    def test_the_real_service_sends_up_when_it_is_stopped_and_only_ever_uses_its_own_token(self):
        self.rig.add(3)
        self.stand.reply = lambda body: {"holding": body["action"] != "up"}
        child = self.child("run", API_TOKEN="never-this-one")
        time.sleep(0.5)
        self.rig.axis(3, 5, 1023)
        end = time.monotonic() + 4
        while time.monotonic() < end and "rt down" not in self.stand.acts():
            time.sleep(0.01)
        self.assertEqual(self.stand.acts(), ["rt down"])
        asked = time.monotonic()
        child.send_signal(signal.SIGTERM)
        self.assertEqual(child.wait(5), 0)
        self.assertLess(time.monotonic() - asked, 1.5)
        self.assertEqual(self.stand.acts()[-1], "rt up")
        self.assertNotIn("rt alive", self.stand.acts()[-1:])
        out = child.stdout.read().decode() + child.stderr.read().decode()
        self.assertNotIn(TOKEN, out)
        self.assertNotIn("never-this-one", out)
        self.assertNotIn("Traceback", out)

    def test_from_the_bytes_being_written_to_the_hub_having_the_press_is_a_few_milliseconds(self):
        self.rig.add(3)
        child = self.child("run")
        time.sleep(0.5)
        took = []
        for turn in range(60):
            before = len(self.stand.requests)
            wrote = time.monotonic()
            self.rig.key(3, 0x130, 1, at=wrote)
            end = wrote + 2
            while time.monotonic() < end and len(self.stand.requests) == before:
                time.sleep(0.0002)
            self.assertEqual(len(self.stand.requests), before + 1)
            took.append((self.stand.requests[-1]["got"] - wrote) * 1000)
            self.rig.key(3, 0x130, 0)
            time.sleep(0.04)
        child.send_signal(signal.SIGTERM)
        child.wait(5)
        took.sort()
        print("\npad latency over %d presses, bytes written to request received: median %.2f ms, 95th %.2f ms, worst %.2f ms" % (len(took), statistics.median(took), took[int(len(took) * 0.95)], took[-1]), file=sys.stderr)
        self.assertLess(statistics.median(took), 50)
        self.assertEqual(self.stand.links, 3, "one connection for presses, one of its own for saying what's plugged in, and one for whether a robot is being driven")

    def test_watch_prints_each_buttons_name_with_the_hub_down_and_nothing_private(self):
        self.stand.stop()
        self.stand = Stand()
        self.stand.stop()
        self.rig.add(3)
        self.rig.add(1, name="AT Translated Set 2 keyboard", keys=KEYBOARD_KEYS, axes={}, hold=False)
        child = self.child("watch")
        time.sleep(0.6)
        self.rig.key(3, 0x130, 1)
        self.rig.key(3, 0x130, 0)
        self.rig.axis(3, 0, -32768)
        self.rig.key(3, 0x2C1, 1)
        time.sleep(0.5)
        child.send_signal(signal.SIGINT)
        self.assertEqual(child.wait(5), 0)
        out = child.stdout.read().decode()
        self.assertEqual(out.splitlines()[1:], ["Controller 1: %s (stick on 0 and 1, stick on 3 and 4, lt on 2, rt on 5, D-pad on 16, D-pad on 17)" % XBOX, "a down", "a up", "stick-left down", "key-2c1 down"])
        self.assertNotIn(TOKEN, out + child.stderr.read().decode())
        self.assertTrue(self.rig.never_opened(1))
        self.assertEqual(self.stand.links, 0)

    def test_watch_says_when_your_login_cannot_read_the_pad(self):
        if os.geteuid() == 0:
            self.skipTest("root can read anything")
        self.rig.add(3)
        os.chmod(self.rig.node(3), 0)
        child = self.child("watch")
        self.assertEqual(child.wait(5), 3)
        self.assertIn("your login can't read it", child.stderr.read().decode())

    def test_watch_says_when_no_pad_is_plugged_in(self):
        child = self.child("watch")
        time.sleep(0.8)
        child.send_signal(signal.SIGINT)
        child.wait(5)
        self.assertIn("No game controller is plugged in yet. If yours is, try another cable: some only charge.", child.stdout.read().decode())

    def test_a_wrong_or_missing_word_gets_the_usage(self):
        for args in ((), ("fly",), ("run", "more")):
            child = self.child(*args)
            self.assertEqual(child.wait(5), 2)

    def test_an_address_for_the_hub_that_is_not_this_machine_stops_it(self):
        child = self.child("run", HOME_HUB_PAD_HUB="http://example.com")
        self.assertEqual(child.wait(5), 2)
        self.assertEqual(self.stand.links, 0)


class Lead:
    def __init__(self, rig, number=0, vendor="2e8a", product="0005", name=None, devnum=7):
        self.rig = rig
        self.name = name or "ttyACM%d" % number
        self.master, self.slave = pty.openpty()
        os.set_blocking(self.master, False)
        self.fresh = termios.tcgetattr(self.slave)
        self.got = b""
        self.n = 0
        self.id = 0
        self.session = None
        self.usb = os.path.join(rig.root, "sys", "devices", "usb1", "1-%d.%d" % (number + 1, devnum))
        part = os.path.join(self.usb, "1-%d:1.0" % (number + 1))
        os.makedirs(part)
        for file, text in (("idVendor", vendor), ("idProduct", product), ("busnum", "1"), ("devnum", str(devnum))):
            with open(os.path.join(self.usb, file), "w") as out:
                out.write(text + "\n")
        self.node = os.path.join(rig.root, "dev", self.name)
        os.symlink(os.ttyname(self.slave), self.node)
        self.tty = os.path.join(rig.root, "sys", "class", "tty", self.name)
        os.makedirs(os.path.dirname(self.tty), exist_ok=True)
        os.makedirs(self.tty)
        os.symlink(part, os.path.join(self.tty, "device"))

    def touched(self):
        return termios.tcgetattr(self.slave) != self.fresh

    def raw(self, data):
        os.write(self.master, data)

    def tell(self, what):
        self.raw(pad.MARK + json.dumps(what).encode() + b"\n")

    def hello(self, name=CONTROLLER):
        self.tell({"hello": name})

    def ask(self, proof=None, **what):
        self.id += 1
        if proof is None:
            if isinstance(what.get("press"), dict):
                proof = signed_press(self.session, what["press"])
            else:
                have = what.get("mine")
                proof = signed("mine", self.session, CONTROLLER, have if isinstance(have, str) and pad.have_shape.match(have) else "")
        self.tell({"s": self.session, "id": self.id, "p": proof, **what})
        return self.id

    def one(self, button, action, ago=0, n=None):
        self.n = self.n + 1 if n is None else n
        return {"boot": "abcdef0123456789", "n": self.n, "ago": ago, "button": button, "action": action}

    def press(self, *args, proof=None, **more):
        return self.ask(proof=proof, press=self.one(*args, **more))

    def hear(self):
        with contextlib.suppress(BlockingIOError, OSError):
            while True:
                self.got += os.read(self.master, 65536)
        lines = [line for line in self.got.split(b"\n")[:-1]]
        return [json.loads(line[len(pad.MARK):]) for line in lines]

    def pull(self):
        shutil.rmtree(self.tty)
        shutil.rmtree(self.usb)
        os.unlink(self.node)
        os.close(self.master)
        os.close(self.slave)


class ByCable(Case):
    def setUp(self):
        super().setUp()
        self.steady = {name: getattr(pad, name) for name in ("LISTEN", "LATER", "NOT_OURS", "HELLO_EVERY", "START_AGAIN", "CHECK", "CHECK_WAIT", "WRITE_WAIT", "RESCAN", "HUB_WAIT", "HELD_WAIT")}
        pad.HELLO_EVERY = 0.02
        pad.LISTEN = 0.4
        self.stand.controller = CONTROLLER
        self.leads = []
        self.opened = []
        self.cable = None

    def tearDown(self):
        if self.cable is not None:
            self.cable.close()
        for name, value in self.steady.items():
            setattr(pad, name, value)
        for lead in self.leads:
            with contextlib.suppress(OSError):
                lead.pull()
        self.assertEqual([words for words in self.said if words not in CABLE_WORDS and "game controller" not in words], [])
        super().tearDown()

    def lead(self, *args, **more):
        lead = Lead(self.rig, *args, **more)
        self.leads.append(lead)
        return lead

    def read(self):
        devices = pad.MadeUpDevices(self.rig.root)
        find = devices.port
        devices.port = lambda name: (self.opened.append(name), find(name))[1]
        self.cable = pad.Cable(devices, pad.Hub(self.stand.address, self.rig.token), say=self.said.append)
        return self.cable

    def turn(self, seconds=None, until=None, most=3.0):
        end = time.monotonic() + (most if seconds is None else seconds)
        while time.monotonic() < end:
            self.cable.step(0.005)
            if until is not None and until():
                return True
        return until is None

    def greeted(self, *args, **more):
        lead = self.lead(*args, **more)
        if self.cable is None:
            self.read()
        self.turn(until=lambda: lead.name in self.cable.ports)
        lead.hello()
        self.assertTrue(self.turn(until=lambda: lead.hear()), "no greeting")
        greeting = lead.hear()[-1]
        self.assertEqual(set(greeting), {"hello", "s"})
        self.assertEqual(greeting["hello"], CONTROLLER)
        self.assertRegex(greeting["s"], r"^[0-9a-f]{16}$")
        lead.session = greeting["s"]
        proven = len(self.stand.proven)
        lead.ask()
        self.assertTrue(self.turn(until=lambda: len(self.stand.proven) > proven and lead.name in self.cable.ports and self.cable.ports[lead.name].told), "never proven")
        return lead

    def answer(self, lead, number, most=3.0):
        found = lambda: [one for one in lead.hear() if one.get("id") == number and "status" in one]
        self.assertTrue(self.turn(until=lambda: bool(found()), most=most), "no answer to %d in %r" % (number, lead.hear()))
        self.assertEqual(len(found()), 1)
        return found()[0]

    def test_a_press_by_cable_reaches_the_hub_as_the_controllers_own_and_the_whole_reply_goes_back_down(self):
        lead = self.greeted()
        self.stand.reply = lambda body: {"did": "next-page", "said": "Next page: Trains", "again": 600}
        number = lead.press("right", "down", ago=31)
        answer = self.answer(lead, number)
        self.assertEqual(answer, {"id": number, "status": 200, "reply": {"ok": True, "did": "next-page", "said": "Next page: Trains", "again": 600, "hold": None, "holding": False, "screen": SCREEN}})
        self.assertEqual([one for one in lead.hear() if one.get("id") == number], [{"id": number}, answer], "it says it has the press before it asks the hub")
        sent = {key: value for key, value in self.stand.requests[-1].items() if key not in ("got", "waited", "proof")}
        self.assertEqual(sent, {"boot": "abcdef0123456789", "n": 1, "ago": 31, "button": "right", "action": "down", "for": CONTROLLER, "mark": lead.session})
        self.assertLess(self.stand.requests[-1]["waited"], 100)
        self.assertEqual(self.said, ["A controller is on the cable."])

    def test_the_controllers_own_count_goes_through_untouched_so_the_hub_drops_a_press_it_already_had(self):
        lead = self.greeted()
        self.assertEqual(self.answer(lead, lead.press("right", "down", n=5))["reply"]["ok"], True)
        again = self.answer(lead, lead.press("right", "down", n=5))
        self.assertEqual([again["reply"]["ok"], again["reply"]["why"]], [False, "repeat"])
        self.assertEqual([one["n"] for one in self.stand.seen()], [5, 5])

    def test_the_screens_question_goes_to_the_hub_with_the_list_it_holds_and_nothing_else_of_its_own(self):
        lead = self.greeted()
        answer = self.answer(lead, lead.ask(mine="ab12"))
        self.assertEqual(answer["reply"]["screen"]["menu"], [["Pages", ["Home"]]])
        proof = signed("mine", lead.session, CONTROLLER, "ab12")
        self.assertEqual(self.stand.asked[-1], "/gadgets/mine?for=controller-1&mark=%s&proof=%s&have=ab12" % (lead.session, proof))
        for have in (None, "zz", "ab&for=controller-2", "123456789", 7, ["a"], "ab\n"):
            self.answer(lead, lead.ask(mine=have))
            self.assertEqual(self.stand.asked[-1], "/gadgets/mine?for=controller-1&mark=%s&proof=%s" % (lead.session, signed("mine", lead.session, CONTROLLER, "")), repr(have))

    def test_only_a_micropython_boards_own_usb_ids_are_ever_opened(self):
        printer = self.lead(1, vendor="1a86", product="7523")
        boot = self.lead(2, product="000a")
        other = self.lead(3, vendor="2341")
        adapter = self.lead(4, name="ttyUSB0")
        pico = self.lead(0)
        self.read()
        self.turn(0.3)
        self.assertEqual(set(self.opened), {"ttyACM0"})
        self.assertEqual([one.touched() for one in (printer, boot, other, adapter, pico)], [False, False, False, False, True])

    def test_a_board_that_never_says_hello_is_told_nothing_closed_and_left_alone_until_it_is_plugged_in_again(self):
        lead = self.lead()
        self.read()
        self.turn(until=lambda: "ttyACM0" in self.cable.ports)
        for _ in range(8):
            lead.raw(b"temperature 21.4\r\n>>> \r\nTraceback (most recent call last):\r\n")
            self.turn(0.06)
        self.assertEqual(self.cable.ports, {})
        self.turn(0.4)
        self.assertEqual(self.opened, ["ttyACM0"], "opened once and not again")
        self.assertEqual(lead.got + b"".join(json.dumps(one).encode() for one in lead.hear()), b"", "nothing was ever written to it")
        self.assertEqual(self.said, [])
        lead.pull()
        self.leads.remove(lead)
        self.turn(0.1)
        self.greeted(devnum=8)
        self.assertEqual(len(self.opened), 2)

    def test_a_board_whose_hello_the_hub_does_not_know_is_closed_and_told_nothing(self):
        for number, name in enumerate(("controller-9", "test-1")):
            lead = self.lead(number)
            if self.cable is None:
                self.read()
            self.turn(until=lambda: lead.name in self.cable.ports)
            lead.hello(name)
            self.assertTrue(self.turn(until=lambda: lead.name not in self.cable.ports))
            self.assertEqual(lead.hear(), [])
        self.turn(0.3)
        self.assertEqual(self.opened, ["ttyACM0", "ttyACM1"])
        self.assertEqual(len(self.said), 1)
        self.assertIn("so it's left alone", self.said[0])

    def test_a_name_that_is_not_a_gadgets_never_reaches_the_hub(self):
        lead = self.lead()
        self.read()
        self.turn(until=lambda: "ttyACM0" in self.cable.ports)
        for name in ("controller-1&have=ab", "../boards", "Controller", "c" * 25, "", "controller-1\n", None, 4, ["controller-1"], {"a": 1}):
            lead.hello(name)
        self.turn(0.2)
        self.assertEqual(self.stand.asked, [])
        self.assertEqual(lead.hear(), [])

    def test_anything_asked_before_the_greeting_or_with_an_old_one_is_ignored(self):
        lead = self.lead()
        self.read()
        self.turn(until=lambda: "ttyACM0" in self.cable.ports)
        lead.session = "0badcafe"
        lead.press("right", "down")
        lead.hello()
        self.turn(until=lambda: lead.hear())
        lead.press("right", "down")
        self.turn(0.15)
        self.assertEqual(self.stand.seen(), [])
        old = lead.hear()[0]["s"]
        lead.hello()
        self.assertTrue(self.turn(until=lambda: len(lead.hear()) == 2))
        self.assertNotEqual(lead.hear()[1]["s"], old)
        lead.session = old
        lead.press("right", "down")
        self.turn(0.15)
        self.assertEqual(self.stand.seen(), [], "a line left over from before the lead was pulled is never a press")
        lead.session = lead.hear()[1]["s"]
        self.answer(lead, lead.press("right", "down"))
        self.assertEqual(len(self.stand.seen()), 1)

    def test_a_press_that_is_not_exactly_a_press_never_reaches_the_hub(self):
        lead = self.greeted()
        good = {"boot": "abcdef0123456789", "n": 1, "ago": 0, "button": "right", "action": "down"}
        bad = [dict(good, **{"for": "controller-2"}), dict(good, **{"from": "me"}), dict(good, steps=1), dict(good, action="turn", steps=1), dict(good, action="gone"), dict(good, n=-1), dict(good, n=True), dict(good, n=1.5), dict(good, n=10 ** 30), dict(good, ago="0"), dict(good, button="Right!"), dict(good, button="right\n"), dict(good, boot="short"), {}, [], "right", None, 5]
        for one in bad:
            self.assertEqual(self.answer(lead, lead.ask(press=one))["status"], 400, repr(one))
        self.assertEqual(self.stand.seen(), [])
        self.answer(lead, lead.ask(press=good))
        self.assertEqual(len(self.stand.seen()), 1)

    def test_rubbish_half_lines_and_very_long_lines_are_put_up_with_and_never_logged(self):
        lead = self.greeted()
        for data in (b"\x00\xff\xfe\r\n", b"@hub \r\n", b"@hub {\n", b"@hub [1]\n", b"@hub 7\n", b"@hub {\"hello\": \n", b"@hub {\"id\": 1}\n", b"@hub " + b"[" * 400 + b"\n", b"\n\n\n", b"secret words from the cable\n", "caf\u00e9 \U0001F600\n".encode()):
            lead.raw(data)
            self.turn(0.02)
        lead.raw(b"@hub {\"hello\": \"" + b"x" * 1500)
        self.turn(0.05)
        self.assertLessEqual(len(self.cable.ports["ttyACM0"].left), pad.MOST_LINE)
        lead.raw(b"\"}\n")
        self.turn(0.05)
        whole = pad.MARK + json.dumps({"s": lead.session, "id": 900, "p": signed_press(lead.session, lead.one("a", "down", n=9)), "press": lead.one("a", "down", n=9)}).encode() + b"\n"
        for at in range(0, len(whole), 7):
            lead.raw(whole[at:at + 7])
            self.turn(0.002)
        self.answer(lead, 900)
        lead.raw(b"half a printed line with no end")
        self.answer(lead, lead.press("b", "down", n=10))
        self.assertEqual(self.stand.acts(), ["a down", "b down"], "a press after a half line still counts")
        self.assertEqual(self.said, ["A controller is on the cable."])

    def test_a_port_that_floods_is_shut_and_left_alone(self):
        lead = self.greeted()
        with contextlib.suppress(BlockingIOError):
            for _ in range(40):
                lead.raw(b"x" * 900 + b"\n")
                self.turn(0.001)
        self.turn(0.2)
        self.assertEqual(self.cable.ports, {})
        self.assertEqual(lead.hear()[-1], {"bye": 1})
        self.turn(0.3)
        self.assertEqual(self.opened, ["ttyACM0"])

    def test_more_in_a_second_than_a_finger_makes_is_dropped_whatever_it_asks_and_letting_go_never_is(self):
        for action in ("down", "again", None):
            lead = self.greeted(devnum=20 + len(self.leads))
            self.cable.ports["ttyACM0"].lately = []
            ask = (lambda: lead.ask(mine="0")) if action is None else (lambda: lead.press("a", action))
            answers = [self.answer(lead, ask())["status"] for _ in range(pad.MOST_A_SECOND + 5)]
            self.assertEqual(answers, [200] * pad.MOST_A_SECOND + [429] * 5, action)
            for last in ("up", "alive"):
                self.assertEqual(self.answer(lead, lead.press("a", last))["status"], 200, last)
            lead.pull()
            self.leads.remove(lead)
            self.turn(until=lambda: not self.cable.ports)

    def test_a_press_that_waited_a_moment_says_so_and_one_the_controller_has_given_up_on_never_runs(self):
        lead = self.greeted()
        self.stand.delay = lambda body: {"a": 0.3, "b": 0.7}.get(body.get("button"), 0.0)
        first = lead.press("a", "down")
        second = lead.press("x", "down", ago=20)
        self.answer(lead, first)
        self.answer(lead, second)
        sent = {one["button"]: (one["ago"], one["waited"]) for one in self.stand.seen()}
        self.assertLess(sent["a"][1], 100)
        self.assertEqual(sent["x"][0], 20, "its own word is passed on as it was signed")
        self.assertTrue(300 <= sent["x"][1] <= 400, sent)
        third = lead.press("b", "down")
        held = lead.press("y", "held")
        self.answer(lead, third)
        self.turn(0.3)
        self.assertEqual([one for one in lead.hear() if one.get("id") == held], [], "it isn't even told it was heard, so the controller knows")
        self.assertEqual(self.stand.seen(button="y"), [])
        self.turn(0.6)
        self.answer(lead, lead.press("y", "down"))
        self.assertLess(self.stand.seen()[-1]["waited"], 100, "time spent with nothing to read is never counted")

    def test_the_right_id_with_no_proof_a_wrong_one_or_one_from_another_press_does_nothing_and_is_left_alone(self):
        for number, kind in enumerate(("none", "not one", "another token", "another press", "another mark", "another gadget", "a screen's")):
            pad.NOT_OURS = 60.0
            lead = self.lead(number)
            if self.cable is None:
                self.read()
            self.turn(until=lambda: lead.name in self.cable.ports)
            lead.hello()
            self.assertTrue(self.turn(until=lambda: lead.hear()))
            lead.session = lead.hear()[-1]["s"]
            one = lead.one("y", "held")
            proof = {"none": 7, "not one": "f" * 64, "another token": signed_press(lead.session, one, token="t" * 43), "another press": signed_press(lead.session, dict(one, button="x")), "another mark": signed_press("0" * 16, one), "another gadget": signed_press(lead.session, one, name="controller-2"), "a screen's": signed("mine", lead.session, CONTROLLER, "")}[kind]
            answer = self.answer(lead, lead.ask(proof=proof, press=one))
            self.assertEqual((answer["status"], answer["reply"]), (403, None), kind)
            self.assertEqual(lead.hear()[-1], {"bye": 1})
            self.assertNotIn(lead.name, self.cable.ports)
        self.assertEqual(self.stand.seen(), [], "the hub ran nothing")
        self.assertEqual([one["proof"] for one in self.stand.unproven if not pad.proof_shape.match(one.get("proof", "0" * 64))], [], "and was never handed anything but a proof's own shape")
        self.assertEqual(self.stand.proven, [])
        self.assertEqual(self.said, ["A Pico on the cable says it's a controller but can't prove it, so nothing it says is done and it's left alone. If it is the controller, set it up again from the Gadgets page."])

    def test_a_signed_press_written_down_and_sent_again_never_runs_again(self):
        lead = self.greeted()
        one = lead.one("y", "held")
        proof = signed_press(lead.session, one)
        self.assertTrue(self.answer(lead, lead.ask(proof=proof, press=one))["reply"]["ok"])
        self.assertEqual(self.answer(lead, lead.ask(proof=proof, press=one))["reply"]["why"], "repeat")
        self.stand.last = {}
        lead.pull()
        self.leads.remove(lead)
        self.turn(until=lambda: not self.cable.ports)
        copy = self.lead(devnum=9)
        self.turn(until=lambda: "ttyACM0" in self.cable.ports)
        copy.hello()
        self.assertTrue(self.turn(until=lambda: copy.hear()))
        copy.session = copy.hear()[-1]["s"]
        self.assertEqual(self.answer(copy, copy.ask(proof=proof, press=one))["status"], 403, "even to a hub that has forgotten the count: the mark is another")
        self.assertEqual(len(self.stand.requests), 2)

    def test_with_the_hub_away_it_says_so_down_the_cable_and_carries_on_when_it_is_back(self):
        lead = self.greeted()
        port = self.stand.port
        self.stand.stop()
        self.assertEqual(self.answer(lead, lead.press("right", "down")), {"id": lead.id, "status": 0, "reply": None})
        self.assertEqual(self.answer(lead, lead.ask(mine="0"))["status"], 0)
        self.stand = Stand(port)
        self.stand.controller = CONTROLLER
        self.assertEqual(self.answer(lead, lead.press("right", "up"))["status"], 200)
        self.assertEqual(self.stand.acts(), ["right up"], "the press made while it was away was not kept")

    def test_when_the_hub_stops_knowing_the_controller_it_is_told_to_use_its_wifi(self):
        lead = self.greeted()
        self.stand.controller = "controller-2"
        self.assertEqual(self.answer(lead, lead.press("right", "down"))["status"], 404)
        self.assertEqual(lead.hear()[-1], {"bye": 1})
        lead.press("right", "up")
        self.turn(0.1)
        self.assertEqual(lead.hear()[-1], {"bye": 1})
        self.assertEqual(self.stand.seen(), [])

    def test_a_beat_is_answered_at_once_and_asks_the_hub_only_now_and_then(self):
        pad.CHECK = 0.2
        lead = self.greeted()
        asked = len(self.stand.asked)
        for _ in range(5):
            number = lead.ask()
            self.assertTrue(self.turn(until=lambda: {"id": number} in lead.hear(), most=0.2))
        self.assertEqual(len(self.stand.asked), asked)
        time.sleep(0.2)
        lead.ask()
        self.turn(0.05)
        lead.ask()
        self.turn(0.05)
        self.assertEqual(len(self.stand.asked), asked + 1)
        self.stand.controller = "controller-2"
        time.sleep(0.2)
        lead.ask()
        self.assertTrue(self.turn(until=lambda: lead.hear()[-1] == {"bye": 1}))

    def test_a_hub_too_busy_to_answer_the_check_behind_a_beat_does_not_hold_the_next_beat_up(self):
        pad.CHECK = 0.2
        lead = self.greeted()
        time.sleep(0.25)
        self.stand.delay = lambda body: 1.2
        lead.ask()
        started = time.monotonic()
        self.turn(0.05)
        number = lead.ask()
        self.assertTrue(self.turn(until=lambda: {"id": number} in lead.hear()))
        self.assertLess(time.monotonic() - started, 0.5, "the controller gives the cable up after half a second")
        self.assertNotIn({"bye": 1}, lead.hear())

    def test_a_token_the_hub_refused_is_asked_with_once_however_often_the_controller_says_hello(self):
        self.rig.keep_token("old-pad-token-" + "o" * 29)
        lead = self.lead()
        self.read()
        self.turn(until=lambda: "ttyACM0" in self.cable.ports)
        for _ in range(4):
            lead.hello()
            self.turn(0.06)
        self.assertEqual((len(self.stand.turned_away), lead.hear()), (1, []))
        self.said.clear()
        self.rig.keep_token()
        self.cable.ports["ttyACM0"].ask_at = 0.0
        lead.hello()
        self.assertTrue(self.turn(until=lambda: lead.hear()))

    def test_with_no_token_or_a_refused_one_the_controller_is_never_greeted(self):
        os.unlink(self.rig.token)
        lead = self.lead()
        self.read()
        self.turn(until=lambda: "ttyACM0" in self.cable.ports)
        lead.hello()
        self.turn(0.1)
        lead.hello()
        self.turn(0.6)
        self.assertEqual((lead.hear(), self.stand.asked), ([], []))
        self.assertEqual(len(self.said), 1)
        self.assertIn("won't take this service's token, so its presses go over Wi-Fi", self.said[0])
        self.assertIn("ttyACM0", self.cable.ports, "it's a controller, so it's kept and asked again")
        self.rig.keep_token()
        self.cable.ports["ttyACM0"].ask_at = 0.0
        lead.hello()
        self.assertTrue(self.turn(until=lambda: lead.hear()))

    def test_with_the_hub_away_a_hello_is_not_answered_until_the_hub_has_said_yes(self):
        port = self.stand.port
        self.stand.stop()
        lead = self.lead()
        self.read()
        self.turn(until=lambda: "ttyACM0" in self.cable.ports)
        for _ in range(3):
            lead.hello()
            self.turn(0.06)
        self.turn(0.5)
        self.assertEqual((lead.hear(), self.said), ([], []))
        self.assertIn("ttyACM0", self.cable.ports, "it's kept, and asked about again at its next hello")
        self.stand = Stand(port)
        self.stand.controller = CONTROLLER
        lead.hello()
        self.assertTrue(self.turn(until=lambda: lead.hear()))

    def test_a_hub_too_old_to_know_about_the_cable_answers_as_the_pad_and_that_is_not_a_yes(self):
        self.stand.knows_cable = False
        lead = self.lead()
        self.read()
        self.turn(until=lambda: "ttyACM0" in self.cable.ports)
        lead.hello()
        self.assertTrue(self.turn(until=lambda: "ttyACM0" not in self.cable.ports))
        self.assertEqual(len(self.stand.asked), 1)
        self.assertEqual(lead.hear(), [])

    def test_another_board_under_the_same_name_starts_from_nothing(self):
        lead = self.greeted()
        with open(os.path.join(lead.usb, "devnum"), "w") as file:
            file.write("8\n")
        self.assertTrue(self.turn(until=lambda: len(self.opened) == 2 and "ttyACM0" in self.cable.ports))
        lead.press("right", "down")
        self.turn(0.1)
        self.assertEqual(self.stand.seen(), [], "what was greeted before isn't now")

    def test_the_lead_pulled_with_a_press_on_its_way_loses_that_press_and_nothing_else(self):
        lead = self.greeted()
        self.stand.delay = lambda body: 0.2
        lead.press("right", "down")
        self.turn(until=lambda: {"id": lead.id} in lead.hear())
        lead.pull()
        self.leads.remove(lead)
        self.turn(0.2)
        self.assertEqual(self.cable.ports, {})
        self.stand.delay = lambda body: 0.0
        back = self.greeted(3, devnum=9)
        self.answer(back, back.press("right", "up", n=2))
        self.assertEqual(self.stand.acts(), ["right down", "right up"])
        self.assertEqual(self.said, ["A controller is on the cable.", "The controller on the cable has gone.", "A controller is on the cable."])

    def test_a_controller_that_stops_reading_is_given_up_on_after_a_second(self):
        pad.WRITE_WAIT = 0.2
        lead = self.greeted()
        self.stand.reply = lambda body: {"said": "x" * 6000}
        for _ in range(4):
            lead.press("a", "again")
        started = time.monotonic()
        self.turn(until=lambda: self.cable.ports["ttyACM0"].session is None, most=4.0)
        self.assertIsNone(self.cable.ports["ttyACM0"].session)
        self.assertLess(time.monotonic() - started, 2.0)
        thrown = []
        real = pad.termios.tcflush
        pad.termios.tcflush = lambda fd, what: (thrown.append(what), real(fd, what))
        try:
            self.cable.lose("ttyACM0")
        finally:
            pad.termios.tcflush = real
        self.assertEqual(thrown, [termios.TCOFLUSH], "what it never read is thrown away, or closing the port could wait on it")

    def test_a_reply_too_long_for_a_pico_is_never_sent(self):
        lead = self.greeted()
        self.stand.reply = lambda body: {"said": "x" * 9000}
        self.assertEqual(self.answer(lead, lead.press("a", "down")), {"id": lead.id, "status": 0, "reply": None})

    def test_what_goes_down_the_cable_is_one_plain_line_that_can_never_stop_the_program(self):
        lead = self.greeted()
        self.stand.reply = lambda body: {"said": "one\nline \x03 caf\u00e9 \u2028 @hub {}"}
        self.answer(lead, lead.press("a", "down"))
        self.assertTrue(all(byte == 10 or 32 <= byte < 127 for byte in lead.got))
        self.assertEqual(len(lead.got.split(b"\n")), len(lead.hear()) + 1)

    def test_a_port_another_program_holds_is_left_to_it_and_taken_later(self):
        pad.LATER = 0.3
        lead = self.lead()
        fcntl.flock(lead.slave, fcntl.LOCK_EX | fcntl.LOCK_NB)
        self.read()
        self.turn(0.2)
        self.assertEqual((self.cable.ports, self.opened, lead.touched()), ({}, ["ttyACM0"], False))
        fcntl.flock(lead.slave, fcntl.LOCK_UN)
        self.assertTrue(self.turn(until=lambda: "ttyACM0" in self.cable.ports))
        with self.assertRaises(BlockingIOError):
            fcntl.flock(lead.slave, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def test_a_port_it_may_not_open_is_said_once_after_a_few_tries(self):
        self.lead()
        cable = self.read()
        real = pad.os.open

        def refuse(path, *args, **more):
            if "/pts/" in str(path):
                raise PermissionError(errno.EPERM, "no")
            return real(path, *args, **more)

        pad.os.open = refuse
        try:
            cable.step(0.001)
            self.assertEqual(self.said, [], "the first try can be too soon after the lead went in")
            self.turn(0.5)
        finally:
            pad.os.open = real
        self.assertEqual(len(self.said), 1)
        self.assertIn("The service's unit needs installing again", self.said.pop())

    def test_the_port_is_set_raw_and_never_to_the_speed_that_restarts_a_board(self):
        lead = self.greeted()
        mode = termios.tcgetattr(lead.slave)
        self.assertEqual((mode[0], mode[1], mode[3]), (0, 0, 0))
        self.assertEqual((mode[4], mode[5]), (termios.B115200, termios.B115200))
        self.assertTrue(mode[2] & termios.HUPCL)

    def test_a_reader_that_breaks_says_so_and_starts_again_without_touching_the_pads(self):
        pad.START_AGAIN = 0.05
        cable = self.read()
        broken = [1, 1]
        real = cable.step

        def step(most=None):
            if broken:
                broken.pop()
                raise ValueError("secret words from the cable")
            return real(0.01)

        cable.step = step
        thread = threading.Thread(target=cable.run, daemon=True)
        thread.start()
        lead = self.lead()
        end = time.monotonic() + 3
        while time.monotonic() < end and "ttyACM0" not in cable.ports:
            time.sleep(0.01)
        lead.hello()
        while time.monotonic() < end and not lead.hear():
            time.sleep(0.01)
        self.assertEqual(lead.hear()[0]["hello"], CONTROLLER)
        cable.stop()
        thread.join(2)
        self.assertFalse(thread.is_alive())
        self.assertEqual(lead.hear()[-1], {"bye": 1})
        words = [one for one in self.said if "went wrong" in one]
        self.assertEqual(words, ["Reading the cable went wrong (ValueError), so it starts again in a few seconds."] * 2)
        self.said[:] = [one for one in self.said if one not in words]

    def ask_child(self, lead, number, most=3.0):
        end = time.monotonic() + most
        while time.monotonic() < end:
            found = [one for one in lead.hear() if one.get("id") == number and "status" in one]
            if found:
                return found[0]
            time.sleep(0.0002)
        self.fail("no answer to %d in %r" % (number, lead.hear()))

    def meet(self, lead):
        end = time.monotonic() + 5
        while time.monotonic() < end and not lead.touched():
            time.sleep(0.01)
        lead.hello()
        while time.monotonic() < end and not lead.hear():
            time.sleep(0.01)
        lead.session = lead.hear()[-1]["s"]
        self.ask_child(lead, lead.ask(mine=""))

    def pad_times(self, count, between=lambda: None):
        took = []
        for turn in range(count):
            before = len(self.stand.seen(button="a", action="down"))
            wrote = time.monotonic()
            self.rig.key(3, 0x130, 1, at=wrote)
            end = wrote + 2
            while time.monotonic() < end and len(self.stand.seen(button="a", action="down")) == before:
                time.sleep(0.0002)
            took.append((self.stand.seen(button="a", action="down")[-1]["got"] - wrote) * 1000)
            self.rig.key(3, 0x130, 0)
            between()
            time.sleep(0.02)
        took.sort()
        return took

    def test_the_real_service_reads_both_and_a_slow_answer_to_the_cable_never_holds_up_a_pads_press(self):
        self.rig.add(3)
        child = self.child("run")
        time.sleep(0.6)
        alone = self.pad_times(40)
        lead = self.lead()
        self.meet(lead)
        asked = []
        for turn in range(40):
            started = time.monotonic()
            self.ask_child(lead, lead.press("right", "again"))
            asked.append((time.monotonic() - started) * 1000)
            time.sleep(0.01)
        asked.sort()
        self.stand.delay = lambda body: 1.0 if body.get("for") else 0.0
        slow = lead.press("x", "down")
        busy = self.pad_times(20)
        self.ask_child(lead, slow)
        self.stand.delay = lambda body: 0.0
        flooded = self.pad_times(20, between=lambda: lead.raw(b"y" * 600 + b"\n"))
        print("\npad latency beside the cable: alone median %.2f ms, worst %.2f; while the cable waits a second on the hub median %.2f, worst %.2f; while the cable pours in lines median %.2f, worst %.2f" % (statistics.median(alone), alone[-1], statistics.median(busy), busy[-1], statistics.median(flooded), flooded[-1]), file=sys.stderr)
        print("pad latency by cable, a press written to its reply read, over %d: median %.2f ms, worst %.2f ms" % (len(asked), statistics.median(asked), asked[-1]), file=sys.stderr)
        self.assertLess(statistics.median(busy), 50)
        self.assertLess(busy[-1], 500, "never the second the cable's press took")
        self.assertLess(statistics.median(flooded), 50)
        child.send_signal(signal.SIGTERM)
        self.assertEqual(child.wait(5), 0)
        self.assertEqual(lead.hear()[-1], {"bye": 1})
        out = child.stdout.read().decode() + child.stderr.read().decode()
        self.assertNotIn(TOKEN, out)
        self.assertNotIn("Traceback", out)
        self.assertEqual([line for line in out.splitlines() if "cable" in line], ["A controller is on the cable."])
        self.assertNotIn(TOKEN.encode(), lead.got, "the token never goes down the cable")
        self.assertLess(statistics.median(asked), 50)

    def test_status_says_whether_a_controller_is_on_the_cable(self):
        def said():
            child = self.child("status")
            self.assertEqual(child.wait(5), 0)
            return child.stdout.read().decode().splitlines()

        self.assertIn("No Pico is on the server's USB, so no controller is on the cable.", said())
        lead = self.lead()
        out = said()
        self.assertTrue(any(line.startswith("A Pico is on the server's USB, but no controller is on the cable: the hub hasn't heard from one that way in the last 20 seconds.") for line in out), out)
        self.assertFalse(lead.touched(), "status never opens the port")
        self.stand.cabled = ["Sofa controller\x1b[2J"]
        self.assertIn("On the cable: Sofa controller[2J. Its presses come that way, not over Wi-Fi.", said())


class Joining(Case):
    def join(self, key=HUB_KEY, wait=3.0, allow_after=0.15):
        os.unlink(self.rig.token)
        if allow_after is not None:
            threading.Timer(allow_after, lambda: setattr(self.stand, "allowed", True)).start()
        out, err = io.StringIO(), io.StringIO()
        before = (sys.stdin, os.environ.copy())
        sys.stdin = io.StringIO(key + "\n")
        os.environ.update({"HOME_HUB_PAD_HUB": self.stand.address, "HOME_HUB_PAD_TOKEN": self.rig.token})
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = pad.join(wait=wait, pace=0.05)
        finally:
            sys.stdin = before[0]
            os.environ.clear()
            os.environ.update(before[1])
        return code, out.getvalue(), err.getvalue()

    def test_join_shows_the_code_waits_for_the_tap_and_keeps_the_token_for_him_alone(self):
        os.umask(0o022)
        code, out, err = self.join()
        self.assertEqual(code, 0)
        self.assertEqual(self.stand.pairing, {"kind": "pad", "name": "Game pad"})
        self.assertIn("The code is 4821.", out)
        self.assertIn("tap Allow", out)
        self.assertGreater(self.stand.claims, 1)
        with open(self.rig.token) as file:
            self.assertEqual(file.read(), TOKEN + "\n")
        self.assertEqual(os.stat(self.rig.token).st_mode & 0o777, 0o600)
        self.assertEqual(os.stat(os.path.dirname(self.rig.token)).st_mode & 0o077, 0)
        self.assertEqual(os.listdir(os.path.dirname(self.rig.token)), ["token"])
        for secret in (TOKEN, HUB_KEY, "pair-secret-1"):
            self.assertNotIn(secret, out + err)

    def test_join_a_second_time_changes_nothing_and_says_how_to_join_afresh(self):
        self.rig.keep_token()
        before = os.stat(self.rig.token).st_mtime_ns
        out, err = io.StringIO(), io.StringIO()
        kept = (sys.stdin, os.environ.copy())
        sys.stdin = io.StringIO(HUB_KEY + "\n")
        os.environ.update({"HOME_HUB_PAD_HUB": self.stand.address, "HOME_HUB_PAD_TOKEN": self.rig.token})
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = pad.join(wait=1.0, pace=0.05)
        finally:
            sys.stdin = kept[0]
            os.environ.clear()
            os.environ.update(kept[1])
        self.assertEqual((code, err.getvalue()), (0, ""))
        self.assertEqual(out.getvalue().splitlines(), ["This server's pad has already joined the hub as Game pad, so nothing was changed and its buttons stay as you set them.", "To join it afresh, remove it on your phone first (House, then Gadgets, then Remove), and run this again."])
        self.assertEqual((self.stand.pairing, self.stand.claims, os.stat(self.rig.token).st_mtime_ns), (None, 0, before), "the hub was asked for nothing new")
        self.rig.keep_token("old-pad-token-" + "o" * 29)
        code, out, err = self.join()
        self.assertEqual(code, 0, err)
        self.assertEqual(self.stand.pairing, {"kind": "pad", "name": "Game pad"}, "a token the hub no longer knows doesn't stand in the way")

    def test_join_again_with_a_token_the_hub_knows_but_will_not_take_from_here_makes_no_second_pad_and_says_what_to_do(self):
        for door, words in (("plain", "Plain http from somewhere that isn't the server"), ("elsewhere", "From somewhere else")):
            self.rig.keep_token()
            self.stand.door_shut = True
            self.stand.door_says = {"error": words, "door": door}
            self.stand.pairing = None
            before = os.stat(self.rig.token).st_mtime_ns
            out, err = io.StringIO(), io.StringIO()
            kept = (sys.stdin, os.environ.copy())
            sys.stdin = io.StringIO(HUB_KEY + "\n")
            os.environ.update({"HOME_HUB_PAD_HUB": self.stand.address, "HOME_HUB_PAD_TOKEN": self.rig.token})
            try:
                with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                    code = pad.join(wait=1.0, pace=0.05)
            finally:
                sys.stdin = kept[0]
                os.environ.clear()
                os.environ.update(kept[1])
            self.assertEqual((code, out.getvalue()), (1, ""), door)
            self.assertEqual(err.getvalue().splitlines(), ["This server's pad has already joined the hub, but the hub won't take its token over http://localhost, so nothing was changed. Joining again wouldn't help: it would only make a second pad.", "What to check: bash host/pad.sh status", "To join it afresh all the same, remove it on your phone first (House, then Gadgets, then Remove), and run this again."])
            self.assertEqual((self.stand.pairing, self.stand.claims, os.stat(self.rig.token).st_mtime_ns), (None, 0, before), "the hub was asked for no second pad")
            for secret in (TOKEN, HUB_KEY):
                self.assertNotIn(secret, out.getvalue() + err.getvalue())

    def test_join_stopped_with_ctrl_c_says_one_plain_line(self):
        os.unlink(self.rig.token)
        child = self.child("join")
        child.stdin.write((HUB_KEY + "\n").encode())
        child.stdin.flush()
        self.assertIn(b"The code is 4821.", child.stdout.readline())
        time.sleep(0.3)
        child.send_signal(signal.SIGINT)
        self.assertEqual(child.wait(5), 130)
        err = child.stderr.read().decode()
        self.assertEqual(err.strip(), "Stopped, so nothing was joined. If the phone still shows the code, leave it: it goes by itself within 2 minutes.")
        self.assertNotIn("Traceback", err)
        self.assertFalse(os.path.exists(self.rig.token))

    def test_join_waits_through_every_not_yet_and_takes_the_hubs_created_answer(self):
        code, out, err = self.join(allow_after=0.4)
        self.assertEqual(code, 0, err)
        self.assertGreater(self.stand.claims, 3)
        self.assertIn("Joined.", out)

    def test_join_stops_at_once_when_the_ask_ran_out_or_another_took_its_place(self):
        self.stand.gone_after = 2
        began = time.monotonic()
        code, out, err = self.join(wait=5.0, allow_after=None)
        self.assertEqual(code, 1)
        self.assertLess(time.monotonic() - began, 2.0)
        self.assertEqual(self.stand.claims, 3)
        self.assertIn("That join ran out, or another one was started in its place", err)
        self.assertFalse(os.path.exists(self.rig.token))

    def test_join_stops_when_the_hub_will_not_finish_it_and_never_shows_a_token(self):
        for says, words in (((403, {"error": "no"}), "The hub wouldn't finish the join. Nothing was joined."), ((423, {"error": "The hub is locked down, so gadgets wait until that's undone"}), "The hub wouldn't finish the join: The hub is locked down, so gadgets wait until that's undone. Nothing was joined."), ((201, {"token": "short", "id": "g1"}), "The hub wouldn't finish the join. Nothing was joined.")):
            self.rig.keep_token()
            self.stand.claims = 0
            self.stand.claim_says = says
            code, out, err = self.join(wait=5.0, allow_after=None)
            self.assertEqual((code, self.stand.claims), (1, 1), says)
            self.assertIn(words, err)
            self.assertFalse(os.path.exists(self.rig.token))
        self.rig.keep_token()
        self.stand.claim_says = (201, {"token": TOKEN, "id": "g1"})
        code, out, err = self.join()
        self.assertEqual(code, 0)
        self.assertNotIn(TOKEN, out + err)

    def test_join_keeps_asking_while_the_hub_is_restarting_under_it(self):
        self.stand.claim_says = (502, {})
        threading.Timer(0.3, lambda: setattr(self.stand, "claim_says", None)).start()
        code, out, err = self.join(allow_after=0.1)
        self.assertEqual(code, 0, err)

    def test_join_says_why_in_the_hubs_own_words_when_guests_are_here_or_it_is_locked(self):
        for status, words in ((409, "The hub's in guest mode, so gadgets wait until that's off"), (423, "The hub is locked down, so gadgets wait until that's undone")):
            self.rig.keep_token()
            self.stand.ask_says = (status, {"error": words})
            code, out, err = self.join()
            self.assertEqual(code, 1)
            self.assertIn("The hub wouldn't start a join: %s." % words, err)
            self.assertEqual(self.stand.claims, 0)

    def test_join_with_nobody_tapping_allow_keeps_nothing(self):
        code, out, err = self.join(wait=0.3, allow_after=None)
        self.assertEqual(code, 1)
        self.assertIn("Nobody tapped Allow in time", err)
        self.assertFalse(os.path.exists(self.rig.token))

    def test_join_with_a_key_the_hub_refuses_or_none_says_so(self):
        code, out, err = self.join(key="wrong-key")
        self.assertEqual(code, 1)
        self.assertIn("The hub refused the API_TOKEN in api/.env.", err)
        self.assertNotIn("wrong-key", out + err)
        self.rig.keep_token()
        code, out, err = self.join(key="")
        self.assertEqual(code, 1)
        self.assertIn("No API_TOKEN in api/.env", err)

    def test_join_with_the_hub_down_says_so(self):
        self.stand.stop()
        code, out, err = self.join()
        self.assertEqual(code, 1)
        self.assertIn("The hub can't be reached.", err)
        self.stand = Stand()

    def test_status_says_what_is_plugged_in_and_whether_the_hub_knows_it(self):
        self.rig.add(3)
        self.rig.add(1, name="AT Translated Set 2 keyboard", keys=KEYBOARD_KEYS, axes={}, hold=False)
        child = self.child("status")
        self.assertEqual(child.wait(5), 0)
        out = child.stdout.read().decode()
        self.assertEqual(out.splitlines(), ["Game controllers plugged in: 1 (%s)." % XBOX, "No Pico is on the server's USB, so no controller is on the cable.", "The hub knows it as Game pad."])
        self.assertTrue(self.rig.never_opened(1))
        self.rig.keep_token("old-pad-token-" + "o" * 29)
        child = self.child("status")
        self.assertEqual(child.wait(5), 1)
        self.assertIn("The hub refuses its token. Run: bash host/pad.sh join", child.stdout.read().decode())
        self.rig.keep_token()
        self.stand.door_shut = True
        child = self.child("status")
        self.assertEqual(child.wait(5), 1)
        out = child.stdout.read().decode()
        self.assertIn("The hub has its token, but won't take it over http://localhost", out)
        self.assertIn("Check TRUSTED_PROXY in api/.env is caddy or isn't there", out)
        self.assertNotIn("Run: bash host/pad.sh join", out)
        self.stand.door_shut = False
        os.chmod(self.rig.token, 0o644)
        child = self.child("status")
        self.assertEqual(child.wait(5), 1)
        out = child.stdout.read().decode()
        self.assertIn("isn't a plain file only you can read", out)
        self.assertNotIn("old-pad-token", out)
        os.unlink(self.rig.token)
        child = self.child("status")
        self.assertEqual(child.wait(5), 1)
        self.assertIn("It hasn't joined the hub", child.stdout.read().decode())


if __name__ == "__main__":
    result = unittest.main(argv=[sys.argv[0], "-v"] if "-v" in sys.argv else [sys.argv[0]], exit=False).result
    print("%d passed, %d failed" % (result.testsRun - len(result.failures) - len(result.errors), len(result.failures) + len(result.errors)))
    sys.exit(0 if result.wasSuccessful() else 1)
