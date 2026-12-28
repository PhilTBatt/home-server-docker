import time

from machine import UART, Pin

TX = 0
RX = 1
BAUD = 115200
ROOM = 4096
MOST = 96
NAMES = {
    "A": "a", "B": "b", "X": "x", "Y": "y", "LB": "lb", "RB": "rb", "LT": "lt", "RT": "rt",
    "up": "dpad-up", "down": "dpad-down", "left": "dpad-left", "right": "dpad-right",
    "menu": "menu", "view": "view", "xbox": "xbox", "share": "share", "LS": "ls", "RS": "rs",
}
STATES = ("started", "no controller", "ready", "not known")
QUICK = 60
FRESH = 250
GONE = 400
SILENT = 2500
BROKEN = 300
SETTLE = 300
LATE = 1500
WHOLE = 10
AGAIN_AFTER = 400
ALIVE = 1000
LONGEST = 30000
NOTE = 3000
NOTES = {
    None: "Can't hear the reader",
    "started": "The reader's starting",
    "no controller": "No controller",
    "not known": "Not a controller I know",
}
WRONG = (NOTES[None], NOTES["not known"])
ONCE = "Same button: press another first"

link = None
mine = None
uart = None
lead = None
drained = 0


def since(then, now=None):
    if then is None:
        return 1 << 29
    gone = time.ticks_diff(time.ticks_ms() if now is None else now, then)
    return gone if gone >= 0 else 1 << 29


class Key:
    def __init__(self, now):
        self.since = now
        self.next = now
        self.hold = None
        self.again = None
        self.live = False


class Lead:
    def __init__(self, tell, now):
        self.tell = tell
        self.part = b""
        self.state = None
        self.at = now
        self.heard = None
        self.checked = False
        self.names = ()
        self.begun = False
        self.keys = {}
        self.fresh = None
        self.broken = None
        self.same = None

    def clear(self, state, now):
        for name in list(self.keys):
            self.let_go(name)
        self.names = ()
        self.begun = False
        self.fresh = None
        self.same = None
        self.state = state
        self.at = now

    def feed(self, data, now, then):
        lines = (self.part + data).split(b"\n")
        self.part = lines.pop()
        if len(self.part) > MOST:
            self.spoilt(now)
        for line in lines:
            self.take(line, now, then)

    def spoilt(self, now):
        self.part = b""
        self.broken = now

    def take(self, line, now, then):
        line = line[:-1] if line[-1:] == b"\r" else line
        if not line:
            return
        if len(line) > MOST or any(byte < 32 or byte > 126 for byte in line):
            return self.spoilt(now)
        text = line.decode()
        if text in STATES:
            self.heard = now
            if text == "started":
                self.checked = False
            if text != self.state or text == "ready" or text == "started":
                self.clear(text, now)
            return
        held = self.held(text)
        if held is None:
            return self.spoilt(now)
        self.heard = now
        if self.state != "ready":
            self.clear("ready", now)
            if not self.checked:
                self.at = None
        if self.checked:
            if since(then) <= QUICK:
                self.fresh = now
            self.whole(held, now, then)
        else:
            self.taps(held, now, then)
        self.names = held

    def held(self, text):
        words, star, sums = text.partition("*")
        if star:
            total = 0
            for one in words:
                total ^= ord(one)
            if sums != "%02X" % total:
                return None
        elif self.checked:
            return None
        held = tuple(words.split(" ")) if words else ()
        if any(name not in NAMES for name in held) or len(set(held)) != len(held):
            return None
        self.checked = self.checked or bool(star)
        return held

    def whole(self, held, now, then):
        if not self.begun:
            self.begun = True
            return
        for name in self.names:
            if name not in held:
                self.let_go(name, since(then))
        for name in held:
            if name not in self.names and since(then) <= LATE:
                self.press(name, now, since(then))

    def taps(self, held, now, then):
        first = not self.begun
        self.begun = True
        if held == self.names and not first:
            self.same = now
            return
        self.same = None
        if since(self.broken, now) < BROKEN or (first and (self.at is None or since(self.at, now) < SETTLE)):
            return
        for name in held:
            if name not in self.names and since(then) <= LATE:
                self.press(name, now, since(then))
                self.let_go(name, since(then))

    def press(self, name, now, ago):
        key = self.keys[name] = Key(now)
        reply = self.tell(name, "down", ago)
        key.hold = reply.get("hold")
        key.again = reply.get("again")
        key.live = reply.get("holding") is True
        key.next = time.ticks_add(now, ALIVE if key.live else AGAIN_AFTER if key.hold is None else key.hold)

    def let_go(self, name, ago=0):
        if name in self.keys:
            del self.keys[name]
            self.tell(name, "up", ago)

    def timers(self, now):
        if since(self.fresh, now) > FRESH:
            return
        for name, key in list(self.keys.items()):
            if since(key.since, now) > LONGEST:
                return self.let_go(name)
            if time.ticks_diff(now, key.next) < 0:
                continue
            if key.hold is not None:
                key.hold = None
                key.live = self.tell(name, "held", 0).get("holding") is True
            elif key.live:
                key.live = self.tell(name, "alive", 0).get("holding") is True
            elif key.again is not None:
                key.again = self.tell(name, "again", 0).get("again")
            else:
                continue
            key.next = time.ticks_add(time.ticks_ms(), key.again if key.again else ALIVE)
            return

    def quiet(self, now):
        if self.state is None:
            return
        if self.state == "ready":
            if self.checked and since(self.heard, now) > GONE and (self.keys or self.begun):
                self.clear("ready", now)
            if self.checked and since(self.heard, now) > SILENT:
                self.clear(None, self.heard)
        elif self.state != "not known" and since(self.heard, now) > SILENT:
            self.clear(None, self.heard)

    def note(self, now):
        if self.state == "ready":
            return ONCE if since(self.same, now) < NOTE else None
        return None if self.state is None and since(self.at, now) < SILENT else NOTES[self.state]


def tell(name, action, ago):
    reply = link.press(NAMES[name], action, ago)
    for hear in mine.get("heard", ()):
        try:
            hear(action, reply)
        except OSError as problem:
            print("the clip-on couldn't show that:", problem)
    return reply or {}


def start(the_link, the_mine):
    global link, mine, uart, lead, drained
    link = the_link
    mine = the_mine
    Pin(RX, Pin.IN, Pin.PULL_UP)
    uart = UART(0, baudrate=BAUD, tx=Pin(TX), rx=Pin(RX), rxbuf=ROOM)
    Pin(TX, Pin.IN)
    drained = time.ticks_ms()
    lead = Lead(tell, drained)
    mine["reads"] = False
    mine["note"] = None
    print("the controller's reader on GP1")


def rest():
    lead.clear(None, time.ticks_ms())


def step(now):
    global drained
    now = time.ticks_ms()
    then = drained
    drained = now
    waiting = uart.any()
    if waiting >= ROOM - 1:
        uart.read(waiting)
        lead.part = b""
        lead.clear(lead.state, now)
    elif waiting:
        names = lead.names
        lead.feed(uart.read(waiting) or b"", now, then)
        if lead.part:
            time.sleep_ms(WHOLE)
            lead.feed(uart.read(uart.any()) or b"" if uart.any() else b"", now, then)
            if lead.part:
                lead.spoilt(now)
        if lead.names != names:
            mine["touched"] = True
    lead.quiet(now)
    if since(now) <= QUICK:
        lead.timers(now)
    note = lead.note(now)
    reads = lead.state == "ready" and lead.checked
    if note != mine["note"] or reads != mine["reads"]:
        print("the reader:", note or lead.state or "nothing yet")
        mine["note"] = note
        mine["wrong"] = note in WRONG
        mine["reads"] = reads
        mine["touched"] = True
