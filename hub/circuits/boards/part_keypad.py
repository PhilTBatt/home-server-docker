import time

from machine import Pin, Timer

ROWS = (6, 7, 8, 9)
COLS = (10, 11, 12, 13)
NAMES = ("1", "2", "3", "a", "4", "5", "6", "b", "7", "8", "9", "c", "star", "0", "hash", "d")
APART_MS = 3
READS = 8
NEARLY = 4
SETTLE_US = 50
QUIET_MS = 1000
CAREFUL_MS = 48
LOOSE_MS = 100
CLEAR_MS = 15
STUCK_MS = 30000
FREE_MS = 2000
REMIND_MS = 4000
TELL_MS = 60000
STALE_MS = 1500
MOST = 24
AGAIN_AFTER = 400
ALIVE_MS = 1000
EVERY = 0xFFFF
UNSURE = {"ok": False, "why": "unsure", "said": "Too many keys at once"}
SLOW = {"ok": False, "why": "late", "said": "The hub was slow: press again"}

link = None
mine = None
rows = []
cols = []
sampler = None
sampled = 0
reads = [0] * READS
place = 0
solid = 0
faint = 0
poor = 0
down = 0
refused = 0
stuck = 0
noisy = None
since = [0] * 16
last = [0] * 16
touched = [0] * 16
at = [0] * 16
events = []
held = {}
told = 0
remind = None
tell_at = None


def low():
    found = 0
    for n in range(4):
        if not cols[n].value():
            found |= 1 << n
    return found


def scan():
    if not faint:
        for row in rows:
            row.init(Pin.OUT, value=0)
        time.sleep_us(SETTLE_US)
        some = low()
        for row in rows:
            row.init(Pin.IN, Pin.PULL_UP)
        if not some:
            return 0
    time.sleep_us(SETTLE_US)
    found = low() << 16
    for n in range(4):
        rows[n].init(Pin.OUT, value=0)
        time.sleep_us(SETTLE_US)
        found |= low() << 4 * n
        rows[n].init(Pin.IN, Pin.PULL_UP)
    return found


def shadows(keys):
    found = 0
    for one in range(0, 12, 4):
        for other in range(one + 4, 16, 4):
            both = keys >> one & keys >> other & 15
            if both & both - 1:
                found |= both << one | both << other
    return found


def lately(then, now, ms):
    return then is not None and 0 <= time.ticks_diff(now, then) < ms


def judge(now):
    global solid, faint, poor, down, refused, stuck, noisy
    before = solid
    solid = 0xFFFFF
    faint = 0
    for one in reads:
        solid &= one
        faint |= one
    near = EVERY
    for n in range(2, NEARLY + 2):
        near &= reads[place - n]
    crowd = shadows(near)
    poor = crowd | (solid >> 16) * 0x1111
    if faint >> 16:
        noisy = now
    careful = lately(noisy, now, QUIET_MS)
    for key in range(16):
        bit = 1 << key
        if faint & bit:
            touched[key] = now
        if solid & bit:
            last[key] = now
            if not before & bit:
                since[key] = now
            fresh = not (down | refused) & bit
            if fresh and (crowd & bit or len(events) >= MOST):
                refused |= bit
                at[key] = now
                if None not in events:
                    events.append(None)
            elif fresh and not poor & bit and (not careful or time.ticks_diff(now, since[key]) >= CAREFUL_MS):
                down |= bit
                at[key] = time.ticks_add(since[key], -APART_MS * (READS - 1))
                events.append((key, 1, at[key]))
            elif not (stuck | crowd) & bit and time.ticks_diff(now, since[key] if fresh else at[key]) >= STUCK_MS:
                if down & bit:
                    events.append((key, 0, now))
                down &= ~bit
                refused |= bit
                stuck |= bit
        elif (down | refused) & bit:
            gone = time.ticks_diff(now, last[key])
            if gone >= FREE_MS if stuck & bit else time.ticks_diff(now, touched[key]) >= CLEAR_MS or gone >= LOOSE_MS:
                if down & bit:
                    events.append((key, 0, last[key]))
                down &= ~bit
                refused &= ~bit
                stuck &= ~bit


def sample(_):
    global sampled, place
    now = time.ticks_us()
    if time.ticks_diff(now, sampled) < APART_MS * 1000 - 500:
        return
    sampled = now
    found = scan()
    reads[place] = found
    place = (place + 1) % READS
    if found or faint or down or refused:
        judge(time.ticks_ms())


def begin():
    global sampler, sampled, down, refused
    for pin in rows + cols:
        pin.init(Pin.IN, Pin.PULL_UP)
    now = time.ticks_ms()
    for n in range(READS):
        reads[n] = EVERY
    for key in range(16):
        last[key] = now
        touched[key] = now
        if down >> key & 1:
            events.append((key, 0, now))
        if not refused >> key & 1:
            at[key] = now
    down = 0
    refused = EVERY
    sampled = time.ticks_us()
    sampler = Timer(-1)
    sampler.init(period=APART_MS, callback=sample)


def rest():
    global sampler
    if sampler is not None:
        sampler.deinit()
        sampler = None


def tell(action, reply):
    for hear in mine.get("heard", ()):
        try:
            hear(action, reply)
        except OSError as problem:
            print("the pad couldn't show that:", problem)


def send(key, action, ago=0):
    global remind
    reply = link.press("key-" + NAMES[key], action, ago)
    if reply is not None and reply.get("why") == "late":
        reply = SLOW
    tell(action, reply)
    if stuck and action != "alive":
        remind = time.ticks_add(time.ticks_ms(), REMIND_MS)
    return reply or {}


def pressed(key, then):
    ago = time.ticks_diff(time.ticks_ms(), then)
    if ago > STALE_MS:
        tell("down", SLOW if link.standing() == "ok" else None)
        return
    reply = send(key, "down", ago)
    now = time.ticks_ms()
    held[key] = [
        time.ticks_add(then, reply["hold"]) if reply.get("hold") else None,
        time.ticks_add(now, AGAIN_AFTER) if reply.get("again") else None,
        time.ticks_add(now, ALIVE_MS) if reply.get("holding") else None,
    ]


def let_go(key, then):
    if held.pop(key, None) is not None:
        send(key, "up", max(0, time.ticks_diff(time.ticks_ms(), then)))


def timers(key):
    if not solid & ~poor & down & 1 << key:
        return
    times = held[key]
    now = time.ticks_ms()
    if times[0] is not None and time.ticks_diff(now, times[0]) >= 0:
        times[0] = None
        if send(key, "held").get("holding"):
            times[2] = time.ticks_add(time.ticks_ms(), ALIVE_MS)
    elif times[1] is not None and time.ticks_diff(now, times[1]) >= 0:
        every = send(key, "again").get("again")
        times[1] = time.ticks_add(time.ticks_ms(), every) if every else None
    elif times[2] is not None and time.ticks_diff(now, times[2]) >= 0:
        times[2] = time.ticks_add(now, ALIVE_MS) if send(key, "alive").get("holding") else None


def printed(name):
    return "*" if name == "star" else chr(35) if name == "hash" else name.upper()


def words():
    names = [printed(NAMES[key]) for key in range(16) if stuck >> key & 1]
    if not names:
        return "No key is stuck now"
    return "Key %s is stuck" % names[0] if len(names) == 1 else "Keys %s are stuck" % " ".join(names)


def stuck_ones(now):
    global told, remind, tell_at
    these = stuck
    changed = these ^ told
    again = these and time.ticks_diff(now, tell_at) >= 0 if tell_at is not None else False
    if changed or again:
        told = these
        tell_at = time.ticks_add(now, TELL_MS) if these else None
        for key in range(16):
            if (these if again else these & changed) >> key & 1:
                link.press("key-" + NAMES[key], "stuck")
            elif changed >> key & 1:
                link.press("key-" + NAMES[key], "free")
    if changed or (remind is not None and time.ticks_diff(now, remind) >= 0):
        remind = None
        print(words())
        tell("stuck", {"ok": True, "said": words()})


def start(the_link, the_mine):
    global link, mine
    link = the_link
    mine = the_mine
    for pin in ROWS:
        rows.append(Pin(pin, Pin.IN, Pin.PULL_UP))
    for pin in COLS:
        cols.append(Pin(pin, Pin.IN, Pin.PULL_UP))
    mine.setdefault("resting", []).append(rest)
    print("keypad rows on GP6 to GP9, columns on GP10 to GP13")
    begin()


def step(now):
    if sampler is None:
        begin()
    while events:
        event = events.pop(0)
        if event is None:
            tell("down", UNSURE)
        elif event[1]:
            pressed(event[0], event[2])
        else:
            let_go(event[0], event[2])
    for key in list(held):
        timers(key)
    stuck_ones(now)
