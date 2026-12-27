import time

from machine import I2C, Pin

FIRST = 0x30
EVERY_MS = 30
TURN_MS = 60
ALIVE_MS = 1000
MOST = 20
GONE = 3
CLICK = 1
DOUBLE = 2
LONG = 3
LET_GO = 4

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
        self.looked = time.ticks_ms()
        self.count, state = self.read()
        self.owed = 0
        self.due = 0
        self.turned = 0
        self.down = self.unseen = state == LONG
        self.up = 0
        self.alive = None
        self.hold = False
        self.quiet = 0
        print(self.name, "at", hex(self.address))

    def read(self):
        self.bus.writeto(self.address, b"\x00")
        data = self.bus.readfrom(self.address, 5)
        count = int.from_bytes(data[:4], "little")
        return (count - 0x100000000 if count & 0x80000000 else count), data[4]

    def send(self, action, steps=None, ago=0):
        reply = self.link.press(self.name, action, ago, steps)
        for hear in self.mine.get("heard", ()):
            try:
                hear(action, reply)
            except OSError as problem:
                print("the pad couldn't show that:", problem)
        return reply or {}

    def click(self, ago):
        self.send("down", None, ago)
        self.send("up", None, ago)

    def let_go(self):
        self.down = self.hold = False
        self.alive = None
        if self.unseen:
            self.unseen = False
        else:
            self.send("up")

    def step(self, now):
        if time.ticks_diff(now, self.due) < 0:
            return
        self.due = time.ticks_add(now, EVERY_MS)
        began = time.ticks_ms()
        try:
            count, state = self.read()
        except OSError:
            self.quiet += 1
            if self.quiet == 100:
                print(self.name, "isn't answering")
            return
        if self.quiet >= GONE:
            self.count = count
        self.quiet = 0
        ago = max(0, time.ticks_diff(began, self.looked))
        self.looked = began
        moved = (count - self.count + 0x80000000) % 0x100000000 - 0x80000000
        self.count = count
        self.owed += moved
        if self.down:
            self.up = 0 if state == LONG else self.up + 1 if state not in (CLICK, DOUBLE, LET_GO) else GONE
            if self.up >= GONE:
                self.let_go()
        if state == CLICK:
            self.click(ago)
        elif state == DOUBLE:
            self.click(ago)
            self.click(ago)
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
            self.send("turn", steps)
            self.turned = time.ticks_add(time.ticks_ms(), TURN_MS)


def add(link, mine, number):
    dials.append(Dial(link, mine, number))


def start(link, mine):
    add(link, mine, 1)


def step(now):
    for dial in dials:
        dial.step(now)
