import math
import time

from machine import PWM, Pin

SIGNAL = 22
ASK = 150
LOST = 5000
AWAY_FIRST = 2000
AWAY_MOST = 30000
FADE = 400
FRAME = 20
BREATH = 4000
BEAT = 900
BRIGHT = 70
DIM = 15
NEAR = 20
SHIFT = 30

link = None
lamp = None
level = 0
have = 0
show = None
dim = False
out = 0.0
asked = 0
drawn = 0
since = 0
heard = 0
wait = ASK


def duty(percent):
    return int(65535 * (max(0.0, min(100.0, percent)) / 100) ** 2.2)


def start(the_link, mine):
    global link, lamp, asked, drawn, heard
    link = the_link
    lamp = PWM(Pin(SIGNAL, Pin.OUT, value=0))
    lamp.freq(1000)
    lamp.duty_u16(0)
    asked = drawn = heard = time.ticks_ms()


def rest():
    global out
    out = level
    lamp.duty_u16(duty(out))


def take(told):
    global level, have, show, dim, since
    if not isinstance(told, dict) or not isinstance(told.get("v"), int):
        return
    have = told["v"]
    if isinstance(told.get("level"), int) and 0 <= told["level"] <= 100:
        level = told["level"]
    look = told.get("show")
    look = look if look in ("listening", "thinking", "speaking") else None
    if look != show:
        since = time.ticks_ms()
    show = look
    dim = told.get("dim") is True


def peak():
    if dim:
        return min(DIM, level / 2) if level > 0 else DIM
    return level - SHIFT if abs(level - BRIGHT) < NEAR else BRIGHT


def wanted(now):
    if show is None:
        return level
    top = peak()
    if show == "listening":
        return top
    gone = time.ticks_diff(now, since)
    if show == "thinking":
        return top * (0.25 + 0.75 * (0.5 - 0.5 * math.cos(2 * math.pi * gone / BREATH)))
    return top * (0.6 + 0.4 * (0.5 - 0.5 * math.cos(2 * math.pi * gone / BEAT)))


def step(now):
    global asked, drawn, out, heard, wait, show
    if time.ticks_diff(now, asked) >= wait:
        status, mine = link.ask("GET", "/gadgets/mine?light=%d.%d" % (have, level))
        now = time.ticks_ms()
        asked = now
        if status == 200 and isinstance(mine, dict):
            take(mine.get("light"))
            heard = now
            wait = ASK
        else:
            wait = AWAY_FIRST if wait == ASK else min(wait * 2, AWAY_MOST)
    if show is not None and time.ticks_diff(now, heard) > LOST:
        show = None
    gone = time.ticks_diff(now, drawn)
    if gone < FRAME:
        return
    drawn = now
    aim = wanted(now)
    most = 100 * gone / FADE
    out = aim if abs(aim - out) <= most else out + (most if aim > out else -most)
    lamp.duty_u16(duty(out))
