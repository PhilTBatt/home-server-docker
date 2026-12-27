import time

from machine import PWM, Pin

SERVO = 3
TRIG = 26
ECHO = 27
MIDDLE_US = 1500
DEGREE_US = 11
WAY = -1
STOPS = (-45, -30, -15, 0, 15, 30, 45)
MIDDLE = 3
AHEAD = (2, 3, 4)
SETTLE = -8
PARK = -20
PING = 2
DONE = 4
NEAR_MM = 150
SLOW_MM = 400
CREEP = 250
FAR_MM = 4000
NOTHING = 5000
MOST = 9
LOST = 3
DEAF = 14

sweep = None


class Sweep:
    def __init__(self):
        self.servo = PWM(Pin(SERVO, Pin.OUT, value=0), freq=50, duty_ns=0)
        self.trig = Pin(TRIG, Pin.OUT, value=0)
        self.echo = Pin(ECHO, Pin.IN, Pin.PULL_DOWN)
        self.on = False
        self.awake = False
        self.clear = 0
        self.near = False
        self.at = MIDDLE
        self.way = 1
        self.phase = 0
        self.flying = 0
        self.rose = 0
        self.width = 0
        self.last = [NOTHING] * len(STOPS)
        self.angles = [0] * MOST
        self.mms = [0] * MOST
        self.made = 0
        self.given = 0
        self.missed = 0
        self.said = False
        self.echo.irq(self.edge, Pin.IRQ_RISING | Pin.IRQ_FALLING, hard=True)

    def edge(self, pin):
        now = time.ticks_us()
        if pin.value():
            if self.flying == 1:
                self.rose = now
                self.flying = 2
        elif self.flying == 2:
            self.width = time.ticks_diff(now, self.rose)
            self.flying = 3

    def point(self):
        self.servo.duty_ns((MIDDLE_US + WAY * STOPS[self.at] * DEGREE_US) * 1000)

    def wake(self):
        self.awake = True
        self.at = MIDDLE
        self.phase = SETTLE
        self.flying = 0
        self.given = self.made
        self.point()

    def park(self):
        self.awake = False
        self.at = MIDDLE
        self.phase = PARK
        self.point()
        for i in range(len(STOPS)):
            self.last[i] = NOTHING
        self.clear = 0
        self.near = False

    def ping(self):
        self.flying = 1
        self.trig.value(1)
        time.sleep_us(10)
        self.trig.value(0)

    def hear(self):
        mm = NOTHING
        if self.flying < 2:
            self.missed += 1 if self.missed < DEAF else 0
            if self.missed < LOST:
                return
        else:
            self.missed = 0
            if self.flying == 3 and self.width * 10 // 58 <= FAR_MM:
                mm = self.width * 10 // 58
            i = self.made % MOST
            self.angles[i] = STOPS[self.at]
            self.mms[i] = mm
            self.made += 1
        self.last[self.at] = mm
        least = NOTHING
        for i in AHEAD:
            if self.last[i] < least:
                least = self.last[i]
        self.near = least <= NEAR_MM
        if least >= SLOW_MM:
            self.clear = 1000
        elif self.near:
            self.clear = 0
        else:
            self.clear = CREEP + (least - NEAR_MM) * (1000 - CREEP) // (SLOW_MM - NEAR_MM)

    def tick(self):
        if self.on != self.awake:
            if self.on:
                self.wake()
            else:
                self.park()
        if self.awake or self.phase < 0:
            self.phase += 1
        if not self.awake:
            if self.phase == 0:
                self.servo.duty_ns(0)
            return
        if self.phase == PING:
            self.ping()
        elif self.phase == DONE:
            self.hear()
            if not 0 <= self.at + self.way < len(STOPS):
                self.way = -self.way
            self.at += self.way
            self.point()
            self.phase = 0

    def take(self):
        made = self.made
        out = []
        for n in range(max(self.given, made - MOST), made):
            mm = self.mms[n % MOST]
            out.append({"a": self.angles[n % MOST], "mm": None if mm == NOTHING else mm})
        self.given = made
        return out


def start(link, mine):
    global sweep
    sweep = mine["sweep"] = Sweep()
    print("sweep on GP%d, distance sensor on GP%d and GP%d" % (SERVO, TRIG, ECHO))


def step(now):
    deaf = sweep.missed >= DEAF
    if deaf != sweep.said:
        sweep.said = deaf
        print("the distance sensor isn't answering" if deaf else "the distance sensor answers")
