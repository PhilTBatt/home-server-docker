import binascii
import math
import os
import time

import machine
from machine import ADC, PWM, Pin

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
PACK = 28
UNREAD = 65536
PACK_VOLTS = 3.3 / 65535 * (10 + 5.1) / 5.1
PACK_MOST = 63500
LOOSE = 19859
FIT_MS = 1000
SETTLE_US = 50
EDGES = 0x400140F0
OURS = 0xCCC
LEVELS = 0xD0000004
PULSES = 0x40050000
PULSE_US = 20000
HIGH_FROM = 50
HIGH_SHY = 200
LOW_FROM = 2600
LOW_TO = 19500
LOOKS = 3
LOOK_MS = 50
BUSY_MS = 200
WATCH = 6
LONG = 30000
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
        self.gauge = None
        self.lows = [UNREAD, UNREAD]
        self.slot = 0
        self.testing = False
        self.fitted = None
        self.tested = 0
        self.low = None
        self.pads = False
        self.rose = [LONG, LONG, LONG]
        self.fell = [LONG, LONG, LONG]
        self.sending = [False, False, False]
        self.steady = [0, 0, 0]
        self.plain = False
        self.reported = 0
        self.grumbled = False
        self.sense()
        self.boot = binascii.hexlify(os.urandom(4)).decode()
        self.n = 0
        self.got = 0
        self.took = 0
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

    def sense(self):
        try:
            self.pads = "RP2040" in os.uname().machine
            if self.mine.get("kind") == "robot":
                self.gauge = ADC(PACK)
        except Exception as problem:
            self.grumble(problem)

    def grumble(self, problem):
        if not self.grumbled:
            self.grumbled = True
            print("couldn't look at the wires, driving without:", problem)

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
        try:
            self.peek()
        except Exception:
            self.gauge = None
            self.pads = False
        if self.sweep is not None:
            self.sweep.on = awake
            self.sweep.tick()

    def peek(self):
        if self.gauge is not None and not self.testing:
            raw = self.gauge.read_u16()
            if raw < self.lows[self.slot]:
                self.lows[self.slot] = raw
        if not self.pads:
            return
        seen = machine.mem16[EDGES] & OURS
        machine.mem32[EDGES] = seen
        for i in range(3):
            self.rose[i] = 0 if seen >> (4 * i + 3) & 1 else self.rose[i] + 1 if self.rose[i] < LONG else LONG
            self.fell[i] = 0 if seen >> (4 * i + 2) & 1 else self.fell[i] + 1 if self.fell[i] < LONG else LONG
            on = self.sent[i] != 0
            self.steady[i] = 0 if on != self.sending[i] else self.steady[i] + 1 if self.steady[i] < LONG else LONG
            self.sending[i] = on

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

    def pulled(self, way):
        Pin(PACK, Pin.IN, way)
        time.sleep_us(SETTLE_US)
        return self.gauge.read_u16()

    def joined(self):
        self.testing = True
        try:
            return self.pulled(Pin.PULL_UP) - self.pulled(Pin.PULL_DOWN) < LOOSE
        finally:
            ADC(PACK)
            time.sleep_us(SETTLE_US)
            self.testing = False

    def pack(self):
        if self.gauge is None:
            return None
        was = self.slot
        self.slot = 1 - was
        raw = self.lows[was]
        self.lows[was] = UNREAD
        now = time.ticks_ms()
        if self.fitted is None or time.ticks_diff(now, self.tested) >= FIT_MS:
            before = self.fitted
            self.tested = now
            self.fitted = None
            self.fitted = self.joined()
            if not before:
                raw = self.lows[self.slot] = UNREAD
        if not self.fitted:
            self.low = None
        elif raw != UNREAD:
            self.low = raw
        return None if self.low is None or self.low > PACK_MOST else round(self.low * PACK_VOLTS, 1)

    def battery(self):
        try:
            return self.pack()
        except Exception as problem:
            self.testing = False
            self.low = None
            self.grumble(problem)
            return None

    def levels(self, base, first, last):
        count = base + 8
        top = machine.mem32[base + 16] + 1
        first = first * top // PULSE_US
        last = last * top // PULSE_US
        always = -1
        ever = 0
        alike = 0
        while time.ticks_diff(self.until, time.ticks_ms()) > 0:
            at = machine.mem32[count]
            if not first <= at < last:
                wait = (first - at) % top * PULSE_US // top
                if wait >= time.ticks_diff(self.until, time.ticks_ms()) * 1000:
                    break
                time.sleep_us(wait)
            began = time.ticks_us()
            before = machine.mem32[count]
            bits = machine.mem32[LEVELS]
            after = machine.mem32[count]
            if first <= before <= after <= last and time.ticks_diff(time.ticks_us(), began) < PULSE_US // 2:
                always &= bits
                ever |= bits
                alike += 1
                if alike == LOOKS:
                    return always, ever
        return 0, -1

    def looked(self, told, unsure, window):
        felt = {}
        for part in (0, 1):
            pins = [i for i in unsure if i >> 1 == part]
            if not pins:
                continue
            base = PULSES + 20 * part
            pulses = [i for i in pins if told[i]]
            if pulses:
                on_always, on_ever = self.levels(base, HIGH_FROM, min(min(told[i], self.sent[i]) for i in pulses) - HIGH_SHY)
                off_always, off_ever = self.levels(base, LOW_FROM, LOW_TO)
            silent = machine.mem32[base + 12]
            now = machine.mem32[LEVELS]
            for i in pins:
                if self.steady[i] < window:
                    continue
                if not told[i]:
                    if silent >> 16 * (i & 1) & 0xFFFF == 0 and not now >> i & 1:
                        felt[i] = False
                elif not on_ever >> i & 1 or off_always >> i & 1:
                    felt[i] = False
                elif on_always >> i & 1 and not off_ever >> i & 1:
                    felt[i] = True
        return felt

    def felt_now(self, told, window):
        if not self.pads:
            return [None] * len(told)
        felt = {}
        unsure = []
        for i in range(len(told)):
            if self.rose[i] < window and self.fell[i] < window:
                felt[i] = True
            elif self.steady[i] >= window:
                unsure.append(i)
        self.until = time.ticks_add(time.ticks_ms(), LOOK_MS)
        if self.took <= BUSY_MS or not self.plan[1]:
            felt.update(self.looked(told, unsure, window))
        return [felt.get(i) for i in range(len(told))]

    def live(self):
        beats = self.beats
        window = min(LONG, max(WATCH, (beats - self.reported) & WRAP))
        self.reported = beats
        told = self.sent[:COUNT[self.kind]]
        return {"told": told, "felt": self.felt_now(told, window)}

    def seeing(self):
        if self.plain:
            return {}
        try:
            live = self.live()
        except Exception as problem:
            self.grumble(problem)
            return {}
        return {} if live is None else {"live": live}

    def report(self):
        self.n += 1
        said = {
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
            "battery": self.battery(),
        }
        said.update(self.seeing())
        return said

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
        said = self.report()
        began = time.ticks_ms()
        status, order = self.link.ask("POST", "/drive/robot", said)
        if status == 400 and "live" in said:
            self.plain = True
        self.took = time.ticks_diff(time.ticks_ms(), began)
        self.obey(status, order, self.took)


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
