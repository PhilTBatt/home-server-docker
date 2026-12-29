import machine
from machine import Pin

import part_wheels

COILS = (2, 3, 4, 5)
HOME = 6
FAR = 7
DRUM_MM = 38
TURN = 2038
RATE = 400
TOUCH = 3
FREE = 20
LEAVING = 100
STAND = 25
STEP_MM = 3.1416 * DRUM_MM / TURN
PHASES = 0b1001_1100_0110_0011

trolley = None


class Trolley(part_wheels.Wheels):
    def fit(self):
        self.coils = [Pin(pin, Pin.OUT, value=0) for pin in COILS]
        self.home = Pin(HOME, Pin.IN, Pin.PULL_UP)
        self.far = Pin(FAR, Pin.IN, Pin.PULL_UP)
        self.awake = False
        self.lit = False
        self.phase = 0
        self.owed = 0
        self.count = 0
        self.stood = STAND
        self.stops = [0, 0]
        self.felt = [0, 0]
        self.clear = [FREE, FREE]
        self.touched = [False, False]
        self.known = [0, 0]
        self.since = [LEAVING + 1, LEAVING + 1]
        self.muddled = False
        self.told = False
        self.steps = 0
        self.stepped = 0
        self.stepper = machine.Timer(-1)

    def sense(self):
        pass

    def live(self):
        return None

    def beat(self):
        super().beat()
        self.stepper.init(freq=RATE, callback=self.turnover, hard=True)

    def light(self):
        bits = PHASES >> (self.phase * 4)
        for i in range(4):
            self.coils[i].value(bits >> i & 1)
        self.lit = True

    def dark(self):
        for i in range(4):
            self.coils[i].value(0)
        self.lit = False

    def meet(self, end, way):
        self.touched[end] = True
        side = -1 if end == 0 else 1
        if way and self.since[end] > LEAVING:
            self.known[end] = way * self.ways[0]
            if way != side:
                self.muddled = True
        self.stops[end] = self.known[end] or side * self.ways[0]
        if end == 0 and way == side:
            self.count = 0

    def feel(self, end, pin, way):
        if pin.value():
            self.felt[end] = 0
            if self.clear[end] < FREE:
                self.clear[end] += 1
            elif self.touched[end]:
                self.touched[end] = False
                self.stops[end] = 0
                self.since[end] = 0
        else:
            self.clear[end] = 0
            if self.felt[end] < TOUCH:
                self.felt[end] += 1
            elif not self.touched[end]:
                self.meet(end, way)

    def ended(self, way):
        turning = way * self.ways[0]
        return self.stops[0] == turning or self.stops[1] == turning

    def turnover(self, _):
        self.steps = (self.steps + 1) & part_wheels.WRAP
        speed = self.now[0]
        way = 1 if speed > 0 else -1 if speed < 0 else 0
        self.feel(0, self.home, way)
        self.feel(1, self.far, way)
        if way == 0 or not self.awake or self.ended(way):
            self.owed = 0
            return
        self.owed += speed * way
        if self.owed < 1000:
            return
        self.owed -= 1000
        self.count += way
        for end in range(2):
            if self.since[end] <= LEAVING:
                self.since[end] += 1
        self.phase = (self.phase + way * self.ways[0]) & 3
        self.light()

    def hold(self):
        aim = self.aims[0]
        if aim and self.ended(1 if aim > 0 else -1):
            for i in range(3):
                self.aims[i] = 0

    def put(self, awake):
        self.awake = awake
        self.stood = 0 if self.now[0] else self.stood + 1 if self.stood < STAND else STAND
        lit = awake and self.stood < STAND
        if lit != self.lit:
            if lit:
                self.light()
            else:
                self.dark()

    def off(self):
        self.awake = False
        self.dark()

    def mind(self, now):
        if self.steps == self.stepped:
            self.beats = self.counted
        else:
            self.stepped = self.steps
        super().mind(now)

    def read(self, order):
        if part_wheels.planned(order) is None:
            return None
        return part_wheels.planned(dict(order, slide=0, spin=0, wheels="two", trim=[0, 0, 0]))

    def add(self):
        self.y = self.count * STEP_MM
        if self.now == [0, 0, 0] and self.ways != self.plan[5]:
            self.ways = self.plan[5]
            self.count = 0

    def why(self):
        _, go, _, full, _, _, _ = self.plan
        if go and self.heard and full[0] and self.ended(1 if full[0] > 0 else -1):
            return "near"
        return super().why()


def start(link, mine):
    global trolley
    trolley = Trolley(link, mine)
    print("trolley on GP%d to GP%d, its ends on GP%d and GP%d" % (COILS[0], COILS[3], HOME, FAR))


def rest():
    part_wheels.wheels = trolley
    part_wheels.rest()


def step(now):
    trolley.step(now)
    if trolley.muddled and not trolley.told:
        trolley.told = True
        print("it met the wrong end: swap the two foil wires, or turn the motor round in the menu")
