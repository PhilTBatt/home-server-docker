import json
import sys
import time

import machine

import secrets

SCRIPT = 0x4005800C
UNREACHABLE = 1
TOKEN = secrets.TOKEN
ASK = 0x40058010
AF_INET = 2
SOCK_STREAM = 1
SOL_SOCKET = 0xFFF
SO_REUSEADDR = 4
SILENT = 4
LOOKUP_MS = 200
UNANSWERED_MS = 14000
UNANSWERED_LOCAL_MS = 7000
NOON = (2026, 12, 24, 12, 0, 0, 3, 358)
DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
HUB_MS = 5000000
LEVELS = {}
PRETEND = {}
say = print
ASKS = {
    1: b"GET /doorway HTTP/1.1\r\nHost: 192.0.2.20\r\n\r\n",
    2: b"GET / HTTP/1.1\r\nHost: 192.0.2.20\r\n\r\n",
    3: b"POST /doorway HTTP/1.1\r\nHost: 192.0.2.20\r\nContent-Length: 0\r\n\r\n",
    5: b"GET /doorway/ HTTP/1.1\r\nHost: 192.0.2.20\r\n\r\n",
}


class Caller:
    def __init__(self, ask):
        self.ask = ask

    def settimeout(self, seconds):
        pass

    def recv(self, most):
        if self.ask == SILENT:
            raise OSError(110)
        return ASKS.get(self.ask, b"")[:most]

    def sendall(self, data):
        text = data.decode()
        say("board said:", text.split(" ")[1], text.split("\r\n\r\n", 1)[1])

    def send(self, data):
        self.sendall(data)
        return len(data)

    def close(self):
        pass


def right_now():
    return time.mktime(NOON) + time.ticks_ms() // 1000


def getaddrinfo(name, port, family=0, kind=0):
    if name and all(piece.isdigit() for piece in name.split(".")):
        return [(AF_INET, SOCK_STREAM, 0, "", (name, port))]
    unanswered = getattr(secrets, "NAMES_UNANSWERED", False)
    time.sleep_ms(LOOKUP_MS if not unanswered else UNANSWERED_LOCAL_MS if name.endswith(".local") else UNANSWERED_MS)
    if unanswered or not name.endswith(".org"):
        raise OSError(-2)
    return [(AF_INET, SOCK_STREAM, 0, "", ("192.0.2.123", port))]


def pressed(press):
    reply = {"ok": True, "did": None, "said": "", "again": None, "hold": None, "holding": False}
    button = press.get("button", "")
    if not getattr(secrets, "FITTED", []):
        reply["said"] = "Nothing is set for that button"
    elif press.get("action") == "turn":
        LEVELS[button] = max(0, min(100, LEVELS.get(button, 50) + 5 * press.get("steps", 0)))
        reply.update({"did": "pretend", "said": "Pretend %d%%" % LEVELS[button], "level": LEVELS[button]})
    elif press.get("action") == "down":
        reply.update({"did": "pretend", "said": "Pressed " + button})
    return reply


def hub(method, path, token, body):
    if method == "HEAD":
        return 308, None
    if token != TOKEN:
        return 401, {"error": "Unauthorized"}
    canned = PRETEND.get(method + " " + path.split("?")[0])
    if canned is not None:
        return canned(path.partition("?")[2], body) if callable(canned) else (200, canned)
    for name in sys.modules:
        if name.startswith("hub_"):
            found = sys.modules[name].hub(method, path, json.loads(body) if body else None)
            if found is not None:
                return found
    if method == "POST" and path in ("/api/sensors/readings", "/api/gadgets/readings"):
        return 204, None
    if method == "GET" and path.split("?")[0] == "/api/gadgets/mine":
        mine = {"id": "test-1", "name": "Test board", "kind": "test", "parts": getattr(secrets, "FITTED", []), "options": getattr(secrets, "OPTIONS", {}), "version": None}
        if "?light=" in path:
            mine["light"] = getattr(secrets, "LAMP", {"v": 1})
        return 200, mine
    if method == "POST" and path == "/api/gadgets/presses":
        return 200, pressed(json.loads(body))
    return 404, {"error": "Not found"}


def read_as_sent(lines, data):
    length = 0
    for one in lines:
        if one.lower().startswith("content-length:"):
            length = int(one[15:])
    try:
        body = data[:length].decode()
        if body:
            json.loads(body)
        return body, len(data) == length
    except ValueError:
        return "", False


def dated():
    now = time.gmtime(right_now())
    return "%s, %02d %s %d %02d:%02d:%02d GMT" % (DAYS[now[6]], now[2], MONTHS[now[1] - 1], now[0], now[3], now[4], now[5])


class socket:
    def __init__(self, family=AF_INET, kind=SOCK_STREAM):
        self.port = None
        self.checked = False
        self.reply = b""
        self.silent = False
        self.used = False

    def connect(self, where):
        self.port = None

    def write(self, data):
        top, _, body = data.partition(b"\r\n\r\n")
        lines = top.decode().split("\r\n")
        body, whole = read_as_sent(lines[1:], body)
        method, path = lines[0].split(" ")[:2]
        token = None
        for one in lines[1:]:
            if one.startswith("Authorization: Bearer "):
                token = one[22:]
        if token is not None and not self.checked:
            say("a token was sent to a hub that was never checked")
        script = machine.mem32[SCRIPT]
        if script == UNREACHABLE and self.used:
            raise OSError(104)
        self.used = True
        if method == "POST":
            say("would post:", body)
        if script == UNREACHABLE:
            self.silent = True
            return len(data)
        status, answer = hub(method, path, token, body) if whole else (400, {"error": "Bad Request"})
        if script >= 100 and status < 400:
            status, answer = script, None
        if method == "POST":
            say("hub said:", status)
        answer = b"" if answer is None else answer if isinstance(answer, bytes) else json.dumps(answer).encode()
        self.reply += ("HTTP/1.1 %d Said\r\nDate: %s\r\nHub-Ms: %d\r\nContent-Length: %d\r\n\r\n" % (status, dated(), HUB_MS + time.ticks_ms(), len(answer))).encode() + answer
        return len(data)

    def readline(self):
        if self.silent:
            raise OSError(110)
        cut = self.reply.find(b"\n") + 1
        one, self.reply = self.reply[:cut], self.reply[cut:]
        return one

    def read(self, most):
        if self.silent:
            raise OSError(110)
        some, self.reply = self.reply[:most], self.reply[most:]
        return some

    def recv(self, most):
        return self.read(most)

    def setsockopt(self, level, name, value):
        pass

    def bind(self, where):
        self.port = where[1]

    def listen(self, most):
        pass

    def setblocking(self, flag):
        pass

    def settimeout(self, seconds):
        pass

    def accept(self):
        ask = machine.mem32[ASK]
        if ask == 0 or self.port is None:
            raise OSError(11)
        machine.mem32[ASK] = 0
        return Caller(ask), ("192.0.2.10", 50000)

    def close(self):
        pass
