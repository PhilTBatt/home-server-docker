import time

from machine import I2C, Pin

SDA = 4
SCL = 5
MOTION = 15
EVERY = 60000
QUIET = 5000
REFUSED = 300000
BACKOFF_FIRST = 10000
BACKOFF_MOST = 300000
LOOKS = 10
ROUGH = 500
STATES = ("motion", "open")
GLANCE = 1000
MOVED = 0.2
LEAST = 10

link = None
board = None
read = None
moving = None
glance = None
due = 0
hold = 0
glanced = 0
seen = None
maybe = None
same = 0
rough = 0
changed = False
posted = None
backoff = BACKOFF_FIRST


def begin(the_link, mine, the_read, the_moving=None, the_glance=None):
    global link, board, read, moving, glance, due, hold, glanced
    link = the_link
    board = mine["id"]
    read = the_read
    moving = the_moving
    glance = the_glance
    due = hold = glanced = time.ticks_ms()


def start(the_link, mine):
    import room_sensors
    i2c = I2C(0, sda=Pin(SDA), scl=Pin(SCL), freq=100000)
    sensors = room_sensors.Sensors(i2c, Pin(MOTION, Pin.IN, Pin.PULL_DOWN), want=())
    print("room sensors:", ", ".join(sensors.has()))
    begin(the_link, mine, sensors.read, sensors.moving, sensors.glance)


def settle():
    global seen, maybe, same, rough, changed
    look = moving()
    same = min(same + 1, LOOKS) if look == maybe else 1
    maybe = look
    if same < LOOKS:
        rough = min(rough + 1, ROUGH)
        if rough == ROUGH:
            seen = None
        return
    rough = 0
    if look != seen:
        seen = look
        changed = True


def watch(now):
    global glanced, changed
    if moving:
        settle()
    if glance and time.ticks_diff(now, glanced) >= GLANCE:
        glanced = now
        lux = glance()
        if lux is not None and posted is not None and abs(lux - posted) > max(LEAST, posted * MOVED):
            changed = True


def step(now):
    global due, hold, changed, posted, backoff
    watch(now)
    if time.ticks_diff(now, hold) < 0 or not (changed or time.ticks_diff(now, due) >= 0):
        return
    unsure = moving is not None and seen is None
    if unsure and rough < ROUGH:
        return
    try:
        values = read()
    except OSError as problem:
        print("sensor not answering:", problem)
        values = {}
    for name in STATES:
        if name in values and unsure:
            del values[name]
        elif name in values:
            values[name] = seen
    if unsure and not values:
        print("it won't settle, so nothing is sent")
        changed = False
        due = time.ticks_add(now, EVERY)
        return
    status = link.readings(board, values) if values else -1
    now = time.ticks_ms()
    if status == 204:
        changed = False
        backoff = BACKOFF_FIRST
        posted = values.get("light")
        link.flash(30)
        hold = time.ticks_add(now, QUIET)
        due = time.ticks_add(now, EVERY)
    elif status == 401:
        print("the hub refused these readings, trying again in", REFUSED // 1000, "s")
        hold = due = time.ticks_add(now, REFUSED)
    else:
        if not values:
            print("no sensor answers yet")
        hold = due = time.ticks_add(now, backoff)
        backoff = min(backoff * 2, BACKOFF_MOST)
