import time

from machine import Pin

ROWS = (6, 7, 8, 9)
COLS = (10, 11, 12, 13)
NAMES = ("1", "2", "3", "a", "4", "5", "6", "b", "7", "8", "9", "c", "star", "0", "hash", "d")
SCAN_MS = 10
SETTLE = 3
AGAIN_AFTER = 400
ALIVE_MS = 1000
NONE = -1
SEVERAL = -2

link = None
mine = None
rows = []
cols = []
armed = False
last = NONE
same = 0
first = 0
due = 0
held = NONE
hold_at = None
again_at = None
alive_at = None


def scan():
    found = NONE
    for r in range(4):
        rows[r].init(Pin.OUT, value=0)
        for c in range(4):
            if not cols[c].value():
                found = r * 4 + c if found == NONE else SEVERAL
        rows[r].init(Pin.IN, Pin.PULL_UP)
    return found


def tell(action, reply):
    for hear in mine.get("heard", ()):
        try:
            hear(action, reply)
        except OSError as problem:
            print("the pad couldn't show that:", problem)


def send(action, ago=0):
    reply = link.press("key-" + NAMES[held], action, ago)
    tell(action, reply)
    return reply or {}


def down():
    global hold_at, again_at, alive_at
    reply = send("down", time.ticks_diff(time.ticks_ms(), first))
    now = time.ticks_ms()
    hold_at = time.ticks_add(now, reply["hold"]) if reply.get("hold") else None
    again_at = time.ticks_add(now, AGAIN_AFTER) if reply.get("again") else None
    alive_at = time.ticks_add(now, ALIVE_MS) if reply.get("holding") else None


def up():
    global held, hold_at, again_at, alive_at
    send("up", time.ticks_diff(time.ticks_ms(), first))
    held = NONE
    hold_at = again_at = alive_at = None


def timers(now):
    global hold_at, again_at, alive_at
    if hold_at is not None and last == held and time.ticks_diff(now, hold_at) >= 0:
        hold_at = None
        if send("held").get("holding"):
            alive_at = time.ticks_add(time.ticks_ms(), ALIVE_MS)
    elif again_at is not None and time.ticks_diff(now, again_at) >= 0:
        every = send("again").get("again")
        again_at = time.ticks_add(time.ticks_ms(), every) if every else None
    elif alive_at is not None and time.ticks_diff(now, alive_at) >= 0:
        alive_at = time.ticks_add(now, ALIVE_MS) if send("alive").get("holding") else None


def start(the_link, the_mine):
    global link, mine
    link = the_link
    mine = the_mine
    for pin in ROWS:
        rows.append(Pin(pin, Pin.IN, Pin.PULL_UP))
    for pin in COLS:
        cols.append(Pin(pin, Pin.IN, Pin.PULL_UP))
    print("keypad rows on GP6 to GP9, columns on GP10 to GP13")


def step(now):
    global armed, last, same, first, due, held
    if time.ticks_diff(now, due) < 0:
        return
    due = time.ticks_add(now, SCAN_MS)
    seen = scan()
    if seen != last:
        last = seen
        same = 1
        first = now
    elif same < SETTLE:
        same += 1
    settled = same >= SETTLE
    if not armed:
        armed = settled and seen == NONE
    elif held == NONE:
        if settled and seen >= 0:
            held = seen
            down()
    elif settled and seen != held and seen != SEVERAL:
        up()
        first = now
    elif seen == held or seen == SEVERAL:
        timers(now)
