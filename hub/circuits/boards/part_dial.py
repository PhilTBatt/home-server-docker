import time

from machine import I2C, Pin

FIRST = 0x30
EVERY_MS = 30
SLOW_MS = 1000
TURN_MS = 60
ALIVE_MS = 1000
MOST = 20
CLOSE = 2
FAR = 200
CALM = 10
GONE = 3
LOST = 15
CLICK = 1
DOUBLE = 2
LONG = 3
LET_GO = 4
ONWARD = 6

dials = []


def bus_of(mine):
    if "bus0" not in mine:
        mine["bus0"] = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
    return mine["bus0"]


class Dial:
    def __init__(self, link, mine, number):
        self.link = link
        self.mine = mine
        self.bus = bus_of(mine)
        self.address = FIRST + number - 1
        self.name = "dial-%d" % number
        self.looked = self.due = self.since = self.left = time.ticks_ms()
        self.count = None
        self.met = False
        self.calm = CALM
        self.quiet = 0
        self.owed = 0
        self.turned = 0
        self.down = self.unseen = False
        self.up = 0
        self.alive = None
        self.hold = False
        try:
            self.meet(*self.sure(0))
        except OSError:
            self.quiet = GONE + SLOW_MS // EVERY_MS
            self.due = time.ticks_add(self.due, SLOW_MS)
            print(self.name, "isn't answering, so it's looked for once a second")

    def meet(self, count, state):
        self.count = count
        if state == LONG and not self.down:
            self.down = self.unseen = True
        if self.met:
            return state
        self.met = True
        print(self.name, "at", hex(self.address))
        return state if state == LONG else 0

    def read(self):
        self.bus.writeto(self.address, b"\x00")
        data = self.bus.readfrom(self.address, 5)
        count = int.from_bytes(data[:4], "little")
        return (count - 0x100000000 if count & 0x80000000 else count), data[4]

    def went(self, count):
        return (count - self.count + 0x80000000) % 0x100000000 - 0x80000000

    def sure(self, gap):
        count, state = self.read()
        if count == self.count and (self.down or state != LONG):
            return count, state
        for _ in range(3):
            was, said = count, state
            count, state = self.read()
            if abs(count - was) <= CLOSE:
                break
        else:
            raise OSError("no two answers were the same")
        if said in (CLICK, DOUBLE) or state == 0 and said != LONG:
            state = said
        if state > ONWARD or self.count is not None and abs(self.went(count)) > FAR + gap:
            raise OSError("not a dial's answer")
        return count, state

    def send(self, action, steps=None, since=None):
        ago = 0 if since is None else max(0, time.ticks_diff(time.ticks_ms(), since))
        reply = self.link.press(self.name, action, ago, steps)
        for hear in self.mine.get("heard", ()):
            try:
                hear(action, reply)
            except OSError as problem:
                print("the pad couldn't show that:", problem)
        return reply or {}

    def click(self, then):
        self.send("down", None, then)
        self.send("up", None, then)

    def let_go(self):
        self.down = self.hold = False
        self.alive = None
        if self.unseen:
            self.unseen = False
        else:
            self.send("up", None, self.left)

    def step(self, now):
        if time.ticks_diff(now, self.due) < 0:
            return
        self.due = time.ticks_add(now, EVERY_MS)
        began = time.ticks_ms()
        then = self.looked
        ago = max(0, time.ticks_diff(began, then))
        try:
            count, state = self.sure(ago)
        except OSError:
            self.quiet += 1
            self.due = time.ticks_add(time.ticks_ms(), min(SLOW_MS, EVERY_MS * max(1, self.quiet - GONE)))
            if self.quiet >= GONE:
                self.count = None
            if self.quiet == LOST:
                self.met = False
                print(self.name, "isn't answering")
            return
        if self.count is None:
            state = self.meet(count, state)
        self.quiet = 0
        moved = self.went(count)
        if not moved:
            self.calm = min(self.calm + 1, CALM)
        elif state or self.calm == CALM and count and abs(moved) <= ago // 10:
            if not self.owed:
                self.since = then
            self.owed += moved
        else:
            self.calm = 0
        self.count = count
        self.looked = began
        if self.down:
            if not self.up:
                self.left = then
            self.up = 0 if state == LONG else self.up + 1 if state not in (CLICK, DOUBLE, LET_GO) else GONE
            if self.up >= GONE:
                self.let_go()
        if state == CLICK:
            self.click(then)
        elif state == DOUBLE:
            self.click(then)
            self.click(then)
        elif state == LONG and not self.down:
            self.down = True
            self.up = 0
            reply = self.send("down")
            self.hold = bool(reply.get("hold"))
            self.alive = time.ticks_add(time.ticks_ms(), ALIVE_MS) if reply.get("holding") else None
        elif state == LONG and self.hold:
            self.hold = False
            self.alive = time.ticks_add(time.ticks_ms(), ALIVE_MS) if self.send("held").get("holding") else None
        if self.alive is not None and time.ticks_diff(now, self.alive) >= 0:
            self.alive = time.ticks_add(now, ALIVE_MS) if self.send("alive").get("holding") else None
        if self.owed and not 0 < time.ticks_diff(self.turned, now) <= TURN_MS:
            steps = max(-MOST, min(MOST, self.owed))
            self.owed = 0
            self.send("turn", steps, self.since)
            self.turned = time.ticks_add(time.ticks_ms(), TURN_MS)


def add(link, mine, number):
    dials.append(Dial(link, mine, number))


def start(link, mine):
    add(link, mine, 1)


def step(now):
    for dial in dials:
        dial.step(now)
