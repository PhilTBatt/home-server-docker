import binascii
import math
import os
import time

import machine
from machine import PWM, Pin

import drive_mix

WHEEL_MM = 60
APART_MM = 150
MIDDLE_MM = 80
TURNS = 110
LEFT = 0
RIGHT = 1
BACK = 2
FACES = {"two": (1, -1, 1), "three": (1, 1, 1)}
COUNT = {"two": 2, "three": 3}
STILL_US = 1500
DEAD_US = 45
FULL_US = 455
TICK_MS = 20
STOP_MS = 400
LATE_MS = 500
REST = 50
SOON_MS = 100
AGAIN_MS = 2000
DEAF_MS = 200
DOG_MS = 1000
HUNG_MS = 90000
FETCH_MS = 900000
WRAP = 0xFFFFFF
HALF = 0x800000
FURTHEST = 100000
STEP_MM = math.pi * WHEEL_MM * TURNS / 60 * TICK_MS / 1000 / 1000
ROOT3 = math.sqrt(3)
NONE = (0, 0, 0)
IDLE = (False, False, "two", NONE, NONE, FACES["two"], NONE)
KEYS = {"v", "n", "on", "go", "drive", "slide", "spin", "top", "wheels", "trim", "flip"}

wheels = None


def share(value):
    return type(value) in (int, float) and -1 <= value <= 1


def three(value, kind):
    return isinstance(value, list) and len(value) == 3 and all(type(one) is kind for one in value)


def thousandths(kind, drive, slide, spin, top):
    out = [round(one * top * 10) for one in drive_mix.mix(kind, drive, slide, spin)]
    return tuple((out + [0])[:3])


def planned(order):
    if not isinstance(order, dict) or set(order) != KEYS or order["v"] != 1 or type(order["n"]) is not int:
        return None
    on, go, drive, slide, spin, top = [order[name] for name in ("on", "go", "drive", "slide", "spin", "top")]
    if type(on) is not bool or type(go) is not bool or not (share(drive) and share(slide) and share(spin)):
        return None
    kind, trim, flip = order["wheels"], order["trim"], order["flip"]
    if type(top) is not int or not 0 <= top <= 100 or kind not in COUNT or not three(trim, int) or not three(flip, bool):
        return None
    if any(abs(one) > 100 for one in trim):
        return None
    full = thousandths(kind, drive, slide, spin, top)
    held = thousandths(kind, 0, slide, spin, top) if drive > 0 else full
    ways = tuple(-face if turned else face for face, turned in zip(FACES[kind], flip))
    return on, on and go, kind, full, held, ways, tuple(trim)


def moved(kind, went):
    left, right, back = went
    if kind == "two":
        return (left + right) / 2, 0, (left - right) / APART_MM
    return (left - right) / ROOT3, (left + right - 2 * back) / 3, (left + right + back) / 3 / MIDDLE_MM


class Wheels:
    def __init__(self, link, mine):
        self.link = link
        self.mine = mine
        self.fit()
        self.boot = binascii.hexlify(os.urandom(4)).decode()
        self.n = 0
        self.got = 0
        self.kind = "two"
        self.ways = FACES["two"]
        self.plan = IDLE
        self.heard = False
        self.fresh = 0
        self.sweep = None
        self.now = [0, 0, 0]
        self.aims = [0, 0, 0]
        self.sent = [0, 0, 0]
        self.gone = [0, 0, 0]
        self.seen = [0, 0, 0]
        self.quiet = REST
        self.beats = 0
        self.counted = 0
        self.x = 0.0
        self.y = 0.0
        self.turn = 0.0
        self.refused = None
        self.alive = self.checked = self.due = time.ticks_ms()
        self.dog = machine.WDT(timeout=DOG_MS)
        self.timer = machine.Timer(-1)
        self.beat()

    def fit(self):
        pins = Pin(LEFT, Pin.OUT, value=0), Pin(RIGHT, Pin.OUT, value=0), Pin(BACK, Pin.OUT, value=0)
        self.motors = [PWM(pin, freq=50, duty_ns=0) for pin in pins]

    def beat(self):
        self.timer.init(period=TICK_MS, callback=self.tick, hard=True)

    def tick(self, _):
        now = time.ticks_ms()
        self.beats = (self.beats + 1) & WRAP
        if time.ticks_diff(now, self.alive) < HUNG_MS:
            self.dog.feed()
        on, go, kind, full, held, ways, _ = self.plan
        if self.heard and not 0 <= time.ticks_diff(now, self.fresh) <= STOP_MS:
            self.heard = False
        going = go and self.heard and kind == self.kind and ways == self.ways
        clear = 1000 if self.sweep is None else self.sweep.clear
        idle = not (on and self.heard)
        for i in range(3):
            self.aims[i] = held[i] + (full[i] - held[i]) * clear // 1000 if going else 0
        self.hold()
        drive_mix.ramp(self.now, self.aims, TICK_MS)
        for i in range(3):
            self.gone[i] = (self.gone[i] + self.now[i]) & WRAP
            if self.now[i]:
                idle = False
        self.quiet = 0 if not idle else self.quiet + 1 if self.quiet < REST else REST
        awake = self.quiet < REST
        self.put(awake)
        if self.sweep is not None:
            self.sweep.on = awake
            self.sweep.tick()

    def hold(self):
        pass

    def put(self, awake):
        trims = self.plan[6]
        for i in range(3):
            width = 0
            if awake and (i < 2 or self.kind == "three"):
                speed = self.now[i] * self.ways[i]
                width = STILL_US + trims[i]
                if speed > 0:
                    width += DEAD_US + speed * FULL_US // 1000
                elif speed < 0:
                    width -= DEAD_US - speed * FULL_US // 1000
            if width != self.sent[i]:
                self.sent[i] = width
                self.motors[i].duty_ns(width * 1000)

    def off(self):
        self.sent = [0, 0, 0]
        for motor in self.motors:
            motor.duty_ns(0)

    def mind(self, now):
        if self.beats != self.counted:
            self.counted = self.beats
            self.checked = now
        elif time.ticks_diff(now, self.checked) > DEAF_MS:
            print("the wheels' timer stopped, starting it again")
            self.halt()
            self.now = [0, 0, 0]
            self.off()
            self.checked = now
            self.beat()

    def add(self):
        beats = None
        while beats != self.beats:
            beats = self.beats
            gone = self.gone[:]
        went = [(((now - was + HALF) & WRAP) - HALF) * STEP_MM for now, was in zip(gone, self.seen)]
        self.seen = gone
        drive, slide, turn = moved(self.kind, went)
        way = self.turn + turn / 2
        self.x += drive * math.sin(way) + slide * math.cos(way)
        self.y += drive * math.cos(way) - slide * math.sin(way)
        self.turn = (self.turn + turn) % (2 * math.pi)
        if self.now == [0, 0, 0]:
            self.kind = self.plan[2]
            self.ways = self.plan[5]

    def why(self):
        _, go, _, full, held, _, _ = self.plan
        if go and not self.heard:
            return "quiet"
        if go and full != held and self.sweep is not None and self.sweep.near:
            return "near"
        return None

    def report(self):
        self.n += 1
        return {
            "v": 1,
            "boot": self.boot,
            "n": self.n,
            "got": self.got,
            "pretend": False,
            "wheels": [round(one / 1000, 3) for one in self.now[:COUNT[self.kind]]],
            "stopped": self.why(),
            "sweep": [] if self.sweep is None else self.sweep.take(),
            "at": {
                "x": round(drive_mix.clamp(self.x, -FURTHEST, FURTHEST)),
                "y": round(drive_mix.clamp(self.y, -FURTHEST, FURTHEST)),
                "turn": round(math.degrees(self.turn), 1) % 360,
            },
            "battery": None,
        }

    def halt(self):
        self.heard = False
        self.plan = IDLE[:2] + self.plan[2:]

    def read(self, order):
        return planned(order)

    def obey(self, status, order, took):
        now = time.ticks_ms()
        self.due = now
        if status == 0:
            self.due = time.ticks_add(now, SOON_MS)
            return
        plan = self.read(order) if status == 200 else None
        if plan is None:
            self.halt()
            self.due = time.ticks_add(now, AGAIN_MS)
            if status != self.refused:
                print("the hub gave the wheels no order:", status)
            self.refused = status
            return
        self.refused = None
        if plan[1] and took > LATE_MS:
            self.heard = False
            return
        self.plan = plan
        self.fresh = time.ticks_ms()
        self.heard = True
        self.got = order["n"]

    def step(self, now):
        self.alive = now
        self.sweep = self.mine.get("sweep")
        self.mind(now)
        self.add()
        if time.ticks_diff(now, self.due) < 0:
            return
        began = time.ticks_ms()
        status, order = self.link.ask("POST", "/drive/robot", self.report())
        self.obey(status, order, time.ticks_diff(time.ticks_ms(), began))


def start(link, mine):
    global wheels
    wheels = Wheels(link, mine)
    print("wheels on GP%d, GP%d and GP%d" % (LEFT, RIGHT, BACK))


def rest():
    wheels.halt()
    wheels.alive = time.ticks_add(time.ticks_ms(), FETCH_MS)
    time.sleep_ms(REST * TICK_MS + 600)


def step(now):
    wheels.step(now)
