import binascii
import gc
import math
import os
import time

import machine

import st7789
from st7789 import AMBER, BLACK, BLUE, GREY, HEIGHT, WHITE, WIDTH, fit, lines

KEYS = (("up", 2), ("down", 18), ("left", 16), ("right", 20), ("press", 3), ("a", 15), ("b", 17), ("x", 19), ("y", 21))
AGAIN_AFTER = 400
ALIVE = 1000
ASK = 3000
AWAY = 7000
DIM = 20000
OFF = 60000
SLEEP = 300000
DOZE = 100
ROWS = 7
SOON = 200
LATE = 1500
PICKED = 4000
SAMPLE = 3
SURE = 8
SAME = 40
STUCK = 30000
STALE = 1500
MOST_HITS = 8
FAST = 45
SLOW = 500
WHO = 2000
DRAW = 150
AWAY_AGAIN = 1000
SHUT = 60000
HAND_OVER = 500
BITS = {"x": 1, "y": 2, "b": 16}
TURN = 0.6
CURVE = 0.35
ARC = 88
RINGS = 8
NOBODY = "Nobody yet"
STOPS = {
    "no-robot": "Can't hear the robot",
    "quiet": "Stopped: lost the signal",
    "near": "Something's in the way",
    "tipped": "It's tipped over",
    "low": "Its battery is low",
    "menu": "Stopped while the menu's open",
}
STATES = {"muted": "Muted", "guest": "Guest mode", "locked": "Locked down"}

link = None
lcd = None
keys = []
view = {}
menu = []
flat = []
have = "0"
said = ""
drawn = []
told = None
level = 2
touched = 0
asked = 0
up = True
dirty = True
soon = 0
guess = None
picked = None
chosen = None
drive = None
lost = False
asking = False
driver = ""
going = False
stuck = None
again = False
me = None
new = False
boot = ""
count = 0
sent = 0
looked = 0
due = 0
shown = 0
sampler = None
sampled = 0
clock = time.ticks_ms


class Key:
    def __init__(self, name, gpio):
        self.name = name
        self.pin = machine.Pin(gpio, machine.Pin.IN, machine.Pin.PULL_UP)
        self.down = self.quiet = self.live = self.stuck = False
        self.hold = self.again = None
        self.since = self.next = self.took = self.left = self.run = self.gap = 0
        self.hits = []

    def on(self):
        return self.down and not self.quiet


def take(new):
    global view, menu, flat, have, dirty, guess
    if not isinstance(new, dict):
        return
    if "menu" in new:
        menu = new.pop("menu")
        flat = [(group, title) for group in range(len(menu)) for title in menu[group][1]]
        have = new.get("list", "0")
        guess = None
    if guess is not None:
        if new.get("up") and new.get("list") == have and new.get("at") != guess[0] and time.ticks_diff(guess[1], clock()) > 0:
            new["at"] = guess[0]
        else:
            guess = None
    view = new
    dirty = True


def ask(now):
    global asked, dirty, said, soon, new
    was = view.get("title")
    before = seen()
    status, mine = link.ask("GET", "/gadgets/mine?have=" + have)
    asked = time.ticks_add(now, 0 if status else AWAY)
    if status == 200 and isinstance(mine, dict):
        new = False
        take(mine.get("screen"))
        if view.get("title") != was:
            said = ""
    if soon and status and seen() == before:
        soon -= 1
        asked = time.ticks_add(now, 2 * SOON - ASK)
    else:
        soon = 0
    dirty = True


def seen():
    return view.get("title"), view.get("up"), view.get("at"), view.get("list")


def send(key, action, ago=0):
    global said, dirty, asked, soon, guess, picked, chosen
    before = seen()
    on = flat[before[2]][1] if view.get("up") and 0 <= before[2] < len(flat) else None
    reply = link.press(key.name, action, ago)
    dirty = True
    if reply is None:
        said = ""
        return {}
    if reply.get("said"):
        said = reply["said"]
    take(reply.get("screen"))
    did = reply.get("did")
    if view.get("up") and view.get("list") != have:
        ask(clock())
    elif reply.get("ok") and did and action in ("down", "again"):
        if view.get("late") and did in ("menu-up", "menu-down") and flat:
            guess = ((before[2] + (1 if did == "menu-down" else -1)) % len(flat) if before[2] >= 0 else 0, time.ticks_add(clock(), LATE))
            view["at"] = guess[0]
        elif seen() == before:
            soon = 2
            asked = time.ticks_add(clock(), SOON - ASK)
    if did == "pick" and on is not None:
        picked = clock()
        chosen = on
    return reply


def held(name):
    return any(key.on() for key in keys if key.name == name)


def still(name):
    in_menu = drive is not None and drive.get("menu")
    return any(key.on() and (in_menu or key.pin.value() == 0) for key in keys if key.name == name)


def sticks():
    global count, going
    count += 1
    going = still("a")
    ahead = still("up") - still("down")
    turn = still("right") - still("left")
    return {
        "v": 1,
        "boot": boot,
        "n": count,
        "kind": "controller",
        "go": going,
        "drive": ahead,
        "slide": 0,
        "spin": turn * (CURVE if ahead else TURN),
        "buttons": sum(bit for name, bit in BITS.items() if held(name)),
    }


def tell(now):
    global sent, lost, driver, drive, asking, picked, dirty, said, stuck, again
    status, reply = link.ask("POST", "/drive/sticks", sticks)
    sent = now if status else time.ticks_add(now, AWAY_AGAIN)
    was = drive
    if status == 200 and isinstance(reply, dict) and reply.get("on") is True:
        if was is None:
            rested()
        drive = reply
        asking = False
        picked = None
        if reply.get("yours"):
            driver = "You"
        elif was and was.get("yours"):
            driver = ""
    elif status and was is not None:
        drive = None
        said = ""
        rested()
        ask(clock())
    gone = drive is not None and status == 0
    refused = going and drive is not None and not gone and not drive.get("yours")
    stuck = (stuck or now) if refused else None
    waits = refused and time.ticks_diff(now, stuck) >= HAND_OVER
    if was != drive or gone or lost or waits != again:
        dirty = True
    lost = gone
    again = waits


def rested():
    for key in keys:
        key.down = key.quiet = key.pin.value() == 0 or key.run >= SURE
        key.run = SURE if key.down else 0
        key.gap = 0
        key.since = clock()
        key.hits.clear()
        key.hold = key.again = None
        key.live = False


def look(now):
    global looked, due, driver, dirty
    looked = now
    try:
        status, found = link.ask("GET", "/drive")
    except MemoryError:
        link.close()
        gc.collect()
        status, found = 0, None
    due = time.ticks_add(now, SHUT if link.wired() or status not in (0, 200) else ASK if status else AWAY)
    if status != 200 or not isinstance(found, dict):
        return status, found
    by = found.get("driver")
    name = NOBODY if not isinstance(by, dict) else "You" if by.get("id") == me else by.get("name", "")
    if name != driver:
        driver = name
        dirty = True
    if drive is None and found.get("on") is True:
        tell(now)
    return status, None


def steer(now):
    global touched
    changed = False
    for key in keys:
        changed = moved(key, now) or changed
    busy = any(key.on() for key in keys)
    if busy:
        touched = now
    if (changed and not lost) or time.ticks_diff(now, sent) >= (FAST if busy else SLOW):
        tell(now)
    elif drive and not busy and not lost and not drive.get("yours") and time.ticks_diff(now, looked) >= WHO:
        look(now)


def offer(now):
    global asking, picked, said, dirty
    picked = None
    dirty = True
    status, reply = look(now)
    if status == 200:
        rested()
        asking = drive is None
    elif status == 404:
        said = "Drive mode is switched off on the hub"
    elif status:
        said = no(reply)


def no(reply):
    words = reply.get("error") if isinstance(reply, dict) else None
    return words if isinstance(words, str) else "The hub said no"


def decide(now):
    global asking, said, dirty
    for key in keys:
        if moved(key, now) and key.down and key.name in ("a", "b"):
            asking = False
            dirty = True
            if key.name == "a":
                status, reply = link.ask("POST", "/drive/start", {"robot": "real"})
                if status == 200:
                    rested()
                    tell(clock())
                elif status:
                    said = no(reply)
            rested()
            return


def dash():
    if lost:
        words = link.said() if link.standing() != "ok" else link.WORDS["no-hub"]
        return [(28, "Driving", 2, GREY, BLACK)] + [(30, line, 3, AMBER, BLACK) for line in lines(words, 13)[:6]]
    stopped = drive.get("stopped")
    near = drive.get("near")
    if stopped in STOPS:
        words, ink = STOPS[stopped], GREY if stopped == "menu" else AMBER
    elif again and stopped == "let-go":
        words, ink = "Let go of A, then hold it again", GREY
    elif driver not in ("", "You", NOBODY):
        words, ink = "Let them stop, then hold A to take over", GREY
    elif stopped:
        words, ink = "Hold A to drive", GREY
    else:
        words, ink = "", GREY
    why = lines(words, 19)[:2] + [""] * 2
    if near is None:
        far, ring = "Nothing close", 0
    else:
        cm = near // 10
        far, ring = "%d cm" % (cm if cm < 50 else cm // 5 * 5), min(RINGS, 1 + cm // 15)
    name = driver or NOBODY
    does = "A picks, Y shuts it" if drive.get("menu") else "X view Y menu B end"
    return [
        (22, "Driving (away)" if link.away() else "Driving", 2, GREY, BLACK),
        (28, name[:19], fit(name, 3, 13), WHITE, BLACK),
        (ARC, "ring %d" % ring, 0, AMBER if ring in (1, 2) else BLUE, BLACK),
        (26, far, 2, AMBER if ring in (1, 2) else WHITE, BLACK),
        (20, why[0], 2, ink, BLACK),
        (20, why[1], 2, ink, BLACK),
        (18, "Top speed %d%%" % drive.get("top", 0), 2, WHITE, BLACK),
        (18, does, 2, GREY, BLACK),
    ]


def arc(y, height, ring, ink):
    middle = WIDTH // 2
    outer = 22 + ring * (height - 24) // RINGS if ring else 0
    inner = outer - 7
    ink_row = memoryview(ink * WIDTH)
    row = lcd.row
    blank = lcd.blank(BLACK)
    lcd.tell(0x2A, bytes((0, 0, 0, WIDTH - 1)))
    lcd.tell(0x2B, bytes((0, y, 0, y + height - 1)))
    lcd.tell(0x2C)
    lcd.cs.value(0)
    for line in range(height):
        away = height - line
        far = min(int(math.sqrt(outer * outer - away * away)), away) if away <= outer else -1
        near = int(math.sqrt(inner * inner - away * away)) if away < inner else 0
        if far > near or away <= 12:
            row[:] = blank
            if far > near:
                wide = (far - near) * 2
                row[(middle - far) * 2:(middle - near) * 2] = ink_row[:wide]
                row[(middle + near) * 2:(middle + far) * 2] = ink_row[:wide]
            if away <= 12:
                row[(middle - 8) * 2:(middle + 8) * 2] = WHITE * 16
            lcd.spi.write(row)
        else:
            lcd.spi.write(blank)
    lcd.cs.value(1)


def frame():
    if drive is not None:
        return dash()
    if asking:
        return [(28, "Drive mode is off", 2, GREY, BLACK), (36, "Turn it", 4, WHITE, BLACK), (56, "on?", 4, WHITE, BLACK), (36, "A yes", 3, WHITE, BLACK), (36, "B no", 3, WHITE, BLACK)]
    jam = [key.name for key in keys if key.stuck]
    badge = STATES.get(view.get("state")) or jam and "Stuck key: " + jam[0]
    tint = AMBER if badge else GREY
    trouble = link.standing() != "ok"
    if trouble or view.get("state") == "locked":
        return [(28, "Controller", 2, GREY, BLACK)] + (__import__("screen_says").trouble(link, new) if trouble else [(30, badge, 3, AMBER, BLACK)])
    if view.get("up") and flat:
        at = view.get("at", -1)
        group = menu[flat[at][0]][0] if 0 <= at < len(flat) else "Menu"
        first = min(max(at - ROWS // 2, 0), max(len(flat) - ROWS, 0))
        rows = [(28, badge or group, 2, tint, BLACK)]
        for n in range(first, min(first + ROWS, len(flat))):
            rows.append((30, flat[n][1], fit(flat[n][1], 3, 13)) + ((BLACK, BLUE) if n == at else (WHITE, BLACK)))
        return rows
    title = view.get("title") or ""
    big = max([len(word) for word in title.split()] + [0]) <= 9 and len(lines(title, 9)) <= 3
    rows = [(28, (badge or "On the wall") + (" (cable)" if link.wired() else " (away)" if link.away() else ""), 2, tint, BLACK)] + [(36, line, 4 if big else 3, WHITE, BLACK) for line in lines(title, 9 if big else 13)[:3]]
    room = (HEIGHT - sum(row[0] for row in rows)) // 22
    last = [(22, line, 2, GREY, BLACK) for line in lines(said, 19)[:room]]
    gap = HEIGHT - sum(row[0] for row in rows) - sum(row[0] for row in last)
    return rows + [(gap, "", 2, WHITE, BLACK)] + last


def show():
    global drawn, told, dirty, shown
    dirty = False
    shown = clock()
    rows = frame()
    used = sum(row[0] for row in rows)
    if used < HEIGHT:
        rows.append((HEIGHT - used, "", 2, WHITE, BLACK))
    fresh = []
    y = 0
    for n in range(len(rows)):
        one = (y,) + rows[n]
        fresh.append(one)
        if n >= len(drawn) or drawn[n] != one:
            if one[3]:
                lcd.band(*one)
            else:
                arc(y, one[1], int(one[2][5:]), one[4])
        y += rows[n][0]
    drawn = fresh
    words = " | ".join((">" if row[4] == BLUE else "") + row[1] for row in rows if row[1])
    if words != told:
        told = words
        print("screen:", words)


def say(words):
    global drawn, told
    lcd.band(0, 28, "Controller", 2, GREY, BLACK)
    lcd.band(28, HEIGHT - 28, words, 3, AMBER, BLACK)
    drawn = []
    told = words
    print("screen:", words)


def light(want):
    global level
    if want == level:
        return
    if level == 0:
        lcd.wake()
    if want == 0:
        lcd.sleep()
    else:
        lcd.bright(100 if want == 2 else 15)
    if hasattr(link.wlan, "config") and (want == 0 or level == 0):
        try:
            link.wlan.config(pm=link.wlan.PM_POWERSAVE if want == 0 else link.wlan.PM_PERFORMANCE)
        except (AttributeError, ValueError, OSError):
            pass
    level = want


def glow(now):
    idle = time.ticks_diff(now, touched)
    light(2 if idle < DIM else 1 if new or idle < OFF else 0)
    return idle


def pressed(stuck):
    for _ in range(SURE):
        low = {key.name for key in keys if not key.pin.value()}
        stuck &= low
        if not low - stuck:
            return False
        time.sleep_ms(SAMPLE)
    return True


def sample(_):
    global sampled
    now = clock()
    if 0 <= time.ticks_diff(now, sampled) < SAMPLE - 1:
        return
    sampled = now
    for key in keys:
        if key.pin.value():
            if key.run:
                key.gap += 1
                if key.run < SURE or key.gap >= SURE:
                    key.run = 0
                    key.left = now
            continue
        key.gap = 0
        key.run += 1
        if key.run == SURE and len(key.hits) < MOST_HITS:
            key.hits.append(time.ticks_add(now, (1 - SURE) * SAMPLE))


def sampling(on):
    global sampler
    if sampler is not None:
        sampler.deinit()
        sampler = None
    if on:
        sampler = machine.Timer(-1)
        sampler.init(period=SAMPLE, callback=sample)


def doze():
    global touched, level, drive, asking, lost
    drive = None
    asking = lost = False
    sampling(False)
    stuck = {key.name for key in keys if key.pin.value() == 0}
    link.close()
    link.wlan.disconnect()
    link.wlan.active(False)
    link.wlan.deinit()
    print("asleep")
    while not pressed(stuck) and not link.wired():
        link.feed()
        machine.lightsleep(DOZE)
    print("awake")
    lcd.wake()
    lcd.bright(100)
    level = 2
    say("Waking up")
    link.join(1)
    link.slept()
    now = clock()
    touched = now
    rested()
    sampling(True)
    ask(now)


def early(found, mine):
    global link, lcd, keys, touched, new
    link = found
    new = "new" in mine
    keys = [Key(*one) for one in KEYS]
    lcd = st7789.Screen()
    say(link.said())
    lcd.bright(100)
    touched = clock()
    __import__("screen_says")
    link.tell(waiting)


def waiting():
    global touched
    now = clock()
    if not all(key.pin.value() for key in keys):
        touched = now
    glow(now)
    if level and (link.standing() != "starting" or any(link.why) or link.wlan.isconnected()):
        show()


def moved(key, now):
    global touched
    low = key.run >= SURE
    hits = key.hits
    while hits and (key.quiet or abs(time.ticks_diff(hits[0], key.took)) < SAME or time.ticks_diff(now, hits[0]) > STALE):
        hits.pop(0)
    if hits:
        low = not key.down
    elif low == key.down:
        return False
    key.since = key.left
    if low:
        key.since = key.took = hits.pop(0) if hits else now
    key.down = low
    touched = now
    key.live = key.stuck = False
    key.hold = key.again = None
    if key.quiet:
        key.quiet = low
        return False
    return True


def watch(key, now):
    global touched, dirty
    waits = key.hold is None and not key.live
    if moved(key, now):
        low = key.down
        if not low and key.hits and waits:
            return
        reply = send(key, "down" if low else "up", time.ticks_diff(clock(), key.since))
        if low:
            key.hold = reply.get("hold")
            key.again = reply.get("again")
            key.live = reply.get("holding") is True
            key.next = time.ticks_add(key.since, ALIVE if key.live else AGAIN_AFTER if key.hold is None else key.hold)
    elif key.down and not key.stuck and time.ticks_diff(now, key.since) >= STUCK:
        if not key.quiet:
            send(key, "up")
        key.quiet = key.stuck = dirty = True
    elif key.on() and key.pin.value() == 0 and time.ticks_diff(now, key.next) >= 0:
        if key.hold is not None:
            key.hold = None
            key.live = send(key, "held").get("holding") is True
            key.next = time.ticks_add(clock(), ALIVE)
        elif key.live:
            key.live = send(key, "alive").get("holding") is True
            key.next = time.ticks_add(clock(), ALIVE)
        elif key.again is not None:
            key.again = send(key, "again").get("again")
            key.next = time.ticks_add(now, key.again or 0)
        if key.down:
            touched = clock()


def start(found, mine):
    global link, lcd, keys, touched, boot, me, new
    link = found
    me = mine.get("id")
    new = "new" in mine
    link.tell(None)
    boot = binascii.hexlify(os.urandom(4)).decode()
    if lcd is None:
        lcd = st7789.Screen()
        say("Starting")
    keys = [Key(*one) for one in KEYS]
    rested()
    light(2)
    lcd.bright(100)
    touched = clock()
    sampling(True)
    ask(touched)
    show()


def rest():
    global dirty
    if level:
        say("Updating")
        dirty = True


def step(now):
    global dirty, up, asked, asking
    if drive is not None:
        steer(now)
    elif asking:
        decide(now)
    else:
        waiting = [key for key in keys if key.hits]
        if len(waiting) > 1:
            waiting.sort(key=lambda key: time.ticks_diff(key.hits[0], now))
        for key in waiting + [key for key in keys if key not in waiting]:
            watch(key, now)
        if picked is not None and 0 <= time.ticks_diff(clock(), picked) < PICKED and view.get("drive") == chosen:
            offer(clock())
    if (link.joined() or link.wired()) != up:
        up = not up
        dirty = True
        asked = time.ticks_add(now, -ASK)
        if level and drive is None:
            show()
    idle = glow(now)
    if asking and idle >= DIM:
        asking = False
        dirty = True
    if idle >= SLEEP and not new and hasattr(link.wlan, "deinit") and not link.wired():
        doze()
    elif level and drive is None and time.ticks_diff(now, asked) >= ASK:
        ask(now)
    elif level and drive is None and time.ticks_diff(now, due) >= 0 and not any(key.on() for key in keys):
        look(now)
    if dirty and level and (drive is None or time.ticks_diff(clock(), shown) >= DRAW):
        show()
