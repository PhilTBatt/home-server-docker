import time

import machine

import st7789

KEYS = (("up", 2), ("down", 18), ("left", 16), ("right", 20), ("press", 3), ("a", 15), ("b", 17), ("x", 19), ("y", 21))
BOUNCE = 20
AGAIN_AFTER = 400
ALIVE = 1000
ASK = 3000
AWAY = 7000
DIM = 20000
OFF = 60000
SLEEP = 300000
DOZE = 100
ROWS = 7
BLACK = b"\x00\x00"
WHITE = b"\xff\xff"
GREY = b"\x84\x10"
BLUE = b"\x2b\xdf"
AMBER = b"\xfd\xa0"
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
clock = time.ticks_ms


class Key:
    def __init__(self, name, gpio):
        self.name = name
        self.pin = machine.Pin(gpio, machine.Pin.IN, machine.Pin.PULL_UP)
        self.down = False
        self.seen = False
        self.since = 0
        self.hold = None
        self.again = None
        self.live = False
        self.next = 0
        self.quiet = False


def lines(words, most):
    out = []
    line = ""
    for word in words.split():
        word = word[:most]
        if line and len(line) + 1 + len(word) > most:
            out.append(line)
            line = word
        else:
            line = line + " " + word if line else word
    if line:
        out.append(line)
    return out


def take(new):
    global view, menu, flat, have, dirty
    if not isinstance(new, dict):
        return
    if "menu" in new:
        menu = new.pop("menu")
        flat = [(group, title) for group in range(len(menu)) for title in menu[group][1]]
        have = new.get("list", "0")
    view = new
    dirty = True


def ask(now):
    global asked, dirty, said
    was = view.get("title")
    status, mine = link.ask("GET", "/gadgets/mine?have=" + have)
    asked = time.ticks_add(now, 0 if status else AWAY)
    if status == 200 and isinstance(mine, dict):
        take(mine.get("screen"))
        if view.get("title") != was:
            said = ""
    dirty = True


def send(key, action, ago=0):
    global said, dirty
    reply = link.press(key.name, action, ago)
    dirty = True
    if reply is None:
        said = ""
        return {}
    if reply.get("said"):
        said = reply["said"]
    take(reply.get("screen"))
    if view.get("up") and view.get("list") != have:
        ask(clock())
    return reply


def frame():
    badge = STATES.get(view.get("state"))
    tint = AMBER if badge else GREY
    trouble = link.standing() != "ok"
    if trouble or view.get("state") == "locked":
        words = link.said() if trouble else badge
        return [(28, "Controller", 2, GREY, BLACK)] + [(30, line, 3, AMBER, BLACK) for line in lines(words, 13)[:6]]
    if view.get("up") and flat:
        at = view.get("at", -1)
        group = menu[flat[at][0]][0] if 0 <= at < len(flat) else "Menu"
        first = min(max(at - ROWS // 2, 0), max(len(flat) - ROWS, 0))
        rows = [(28, badge or group, 2, tint, BLACK)]
        for n in range(first, min(first + ROWS, len(flat))):
            rows.append((30, flat[n][1], 3, BLACK, BLUE) if n == at else (30, flat[n][1], 3, WHITE, BLACK))
        return rows
    rows = [(28, (badge or "On the wall") + (" (cable)" if link.wired() else ""), 2, tint, BLACK)] + [(36, line, 4, WHITE, BLACK) for line in lines(view.get("title") or "", 9)[:3]]
    last = [(22, line, 2, GREY, BLACK) for line in lines(said, 19)[:3]]
    gap = st7789.HEIGHT - sum(row[0] for row in rows) - sum(row[0] for row in last)
    return rows + [(gap, "", 2, WHITE, BLACK)] + last


def show():
    global drawn, told, dirty
    dirty = False
    rows = frame()
    used = sum(row[0] for row in rows)
    if used < st7789.HEIGHT:
        rows.append((st7789.HEIGHT - used, "", 2, WHITE, BLACK))
    fresh = []
    y = 0
    for n in range(len(rows)):
        one = (y,) + rows[n]
        fresh.append(one)
        if n >= len(drawn) or drawn[n] != one:
            lcd.band(*one)
        y += rows[n][0]
    drawn = fresh
    words = " | ".join((">" if row[4] == BLUE else "") + row[1] for row in rows if row[1])
    if words != told:
        told = words
        print("screen:", words)


def say(words):
    global drawn, told
    lcd.band(0, 28, "Controller", 2, GREY, BLACK)
    lcd.band(28, st7789.HEIGHT - 28, words, 3, AMBER, BLACK)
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


def fresh_press(stuck):
    for key in keys:
        if key.pin.value():
            stuck.discard(key.name)
        elif key.name not in stuck:
            return True
    return False


def doze():
    global touched, level
    stuck = {key.name for key in keys if key.pin.value() == 0}
    link.close()
    link.wlan.disconnect()
    link.wlan.active(False)
    link.wlan.deinit()
    print("asleep")
    while not fresh_press(stuck) and not link.wired():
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
    for key in keys:
        key.seen = key.down = key.pin.value() == 0
        key.quiet = key.down
        key.since = now
        key.hold = key.again = None
        key.live = False
    ask(now)


def early(found):
    global link, lcd, keys, touched
    link = found
    keys = [Key(name, gpio) for name, gpio in KEYS]
    lcd = st7789.Screen()
    say(link.said())
    lcd.bright(100)
    touched = clock()
    link.tell(waiting)


def waiting():
    global touched
    now = clock()
    if not all(key.pin.value() for key in keys):
        touched = now
    idle = time.ticks_diff(now, touched)
    light(2 if idle < DIM else 1 if idle < OFF else 0)
    if level and told != link.said():
        say(link.said())


def watch(key, now):
    global touched
    low = key.pin.value() == 0
    if low != key.seen:
        key.seen = low
        key.since = now
    elif low != key.down and time.ticks_diff(now, key.since) >= BOUNCE:
        key.down = low
        touched = now
        key.live = False
        key.hold = key.again = None
        if key.quiet:
            key.quiet = low
            return
        reply = send(key, "down" if low else "up", time.ticks_diff(clock(), key.since))
        if low:
            key.hold = reply.get("hold")
            key.again = reply.get("again")
            key.live = reply.get("holding") is True
            key.next = time.ticks_add(key.since, ALIVE if key.live else AGAIN_AFTER if key.hold is None else key.hold)
    elif low and key.down and not key.quiet and time.ticks_diff(now, key.next) >= 0:
        if key.hold is not None:
            key.hold = None
            key.live = send(key, "held").get("holding") is True
            key.next = time.ticks_add(clock(), ALIVE)
        elif key.live:
            key.live = send(key, "alive").get("holding") is True
            key.next = time.ticks_add(clock(), ALIVE)
        elif key.again is not None:
            key.again = send(key, "again").get("again")
            key.next = time.ticks_add(clock(), key.again or 0)
        if key.down:
            touched = clock()


def start(found, mine):
    global link, lcd, keys, touched
    link = found
    link.tell(None)
    if lcd is None:
        lcd = st7789.Screen()
    keys = [Key(name, gpio) for name, gpio in KEYS]
    for key in keys:
        key.seen = key.down = key.quiet = key.pin.value() == 0
    light(2)
    lcd.bright(100)
    touched = clock()
    ask(touched)
    show()


def rest():
    global dirty
    if level:
        say("Updating")
        dirty = True


def step(now):
    global dirty, up, asked
    for key in keys:
        watch(key, now)
    if (link.joined() or link.wired()) != up:
        up = not up
        dirty = True
        asked = time.ticks_add(now, -ASK)
    idle = time.ticks_diff(now, touched)
    light(2 if idle < DIM else 1 if idle < OFF else 0)
    if idle >= SLEEP and hasattr(link.wlan, "deinit") and not link.wired():
        doze()
    elif level and time.ticks_diff(now, asked) >= ASK:
        ask(now)
    if dirty and level:
        show()
