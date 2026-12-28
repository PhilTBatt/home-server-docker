import random
import time

import dots

ASK = 150
AWAY_FIRST = 2000
AWAY_MOST = 30000
LOST = 15000
BRIGHT = 100
DIM = 12
NIGHT = 5
BLINK = (3, 2, 1, 2, 3)
BLINK_MS = 45
SWEEP = 350
TALK = 130
SHUT = (0, 0, 0, 0b10100101, 0b01000010, 0, 0, 0)
DARK = (0,) * 8
EYES = 0b01100110
WIDE = 0b11100111
MOUTHS = ((0b00111100, 0, 0), (0b00111100, 0b00111100, 0), (0b00111100, 0b00100100, 0b00111100))

link = None
grid = None
eyes = "asleep"
show = None
dim = False
drawn = None
asked = 0
heard = 0
wait = ASK
look = (0, 0)
look_at = 0
blink_at = 0
since = 0
mouth = 0
mouth_at = 0


def start(the_link, mine):
    global link, grid, asked, heard, look_at, blink_at, mouth_at
    link = the_link
    grid = dots.Dots()
    fit(mine)
    heard = look_at = mouth_at = time.ticks_ms()
    asked = time.ticks_add(heard, -ASK)
    blink_at = time.ticks_add(heard, 2000)


def fit(mine):
    global drawn
    low = mine.get("options", {}).get("rowslow") is True
    if low != grid.flipped:
        grid.flipped = low
        drawn = None


def rest():
    draw(DARK if eyes == "dark" else SHUT, NIGHT)


def draw(rows, bright):
    global drawn
    if drawn != (rows, bright):
        drawn = (rows, bright)
        grid.show(rows, bright)


def take(told):
    global eyes, show, dim, since
    if not isinstance(told, dict):
        return
    if told.get("eyes") in ("awake", "asleep", "dark"):
        eyes = told["eyes"]
    now = told.get("show")
    now = now if now in ("listening", "thinking", "speaking") else None
    if now != show:
        since = time.ticks_ms()
    show = now
    dim = told.get("dim") is True


def open_eyes(top, tall, across=0, row=EYES):
    row = row << 1 if across < 0 else row >> 1 if across > 0 else row
    return tuple(row if top <= n < top + tall else 0 for n in range(8))


def due(now, then):
    return not 0 < time.ticks_diff(then, now) < 10000


def wander(now):
    global look, look_at, blink_at, mouth, mouth_at
    if due(now, look_at):
        look = random.choice(((0, 0), (0, 0), (-1, 0), (1, 0), (-1, -1), (1, -1), (0, 1)))
        look_at = time.ticks_add(now, random.randint(900, 3500))
    if due(now, time.ticks_add(blink_at, len(BLINK) * BLINK_MS)):
        blink_at = time.ticks_add(now, random.randint(2000, 6000))
    if due(now, mouth_at):
        mouth = random.choice([n for n in range(len(MOUTHS)) if n != mouth])
        mouth_at = time.ticks_add(now, random.randint(TALK // 2, TALK * 2))


def blinking(now):
    gone = time.ticks_diff(now, blink_at)
    return BLINK[gone // BLINK_MS] if 0 <= gone < len(BLINK) * BLINK_MS else None


def picture(now):
    if show is None and eyes != "awake":
        return SHUT if eyes == "asleep" else DARK
    if show == "thinking":
        turn = time.ticks_diff(now, since) // SWEEP % 4
        return open_eyes(3, 2, (-1, 0, 1, 0)[turn])
    lid = blinking(now)
    if show == "speaking":
        rows = open_eyes(0, 4) if lid is None else open_eyes(4 - lid, lid)
        return rows[:5] + MOUTHS[mouth]
    if show == "listening":
        return open_eyes(2, 4, 0, WIDE) if lid is None else open_eyes(6 - lid, lid, 0, WIDE)
    if lid is not None:
        return open_eyes(6 - lid, lid, look[0])
    return open_eyes(2 + look[1], 4, look[0])


def bright():
    if show is None:
        return BRIGHT if eyes == "awake" else NIGHT
    return DIM if dim or eyes == "asleep" else BRIGHT


def step(now):
    global asked, heard, wait, show, eyes
    grid.keep()
    if time.ticks_diff(now, asked) >= wait:
        status, mine = link.ask("GET", "/gadgets/mine?face=1")
        now = asked = time.ticks_ms()
        if status == 200 and isinstance(mine, dict):
            take(mine.get("face"))
            fit(mine)
            heard = now
            wait = ASK
        else:
            wait = AWAY_FIRST if wait == ASK else min(wait * 2, AWAY_MOST)
    if eyes != "dark" and time.ticks_diff(now, heard) > LOST:
        show = None
        eyes = "asleep"
    wander(now)
    draw(picture(now), bright())
