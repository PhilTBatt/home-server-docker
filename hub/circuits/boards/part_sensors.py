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
LOOK = 100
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
looked = 0
glanced = 0
seen = False
maybe = False
changed = False
posted = None
backoff = BACKOFF_FIRST


def begin(the_link, mine, the_read, the_moving=None, the_glance=None):
    global link, board, read, moving, glance, due, hold, looked, glanced, seen, maybe
    link = the_link
    board = mine["id"]
    read = the_read
    moving = the_moving
    glance = the_glance
    now = time.ticks_ms()
    due = hold = looked = glanced = now
    seen = maybe = moving and moving()


def start(the_link, mine):
    import room_sensors
    i2c = I2C(0, sda=Pin(SDA), scl=Pin(SCL), freq=100000)
    sensors = room_sensors.Sensors(i2c, Pin(MOTION, Pin.IN, Pin.PULL_DOWN), want=())
    print("room sensors:", ", ".join(sensors.has()))
    begin(the_link, mine, sensors.read, sensors.moving, sensors.glance)


def watch(now):
    global looked, glanced, seen, maybe, changed
    if moving and time.ticks_diff(now, looked) >= LOOK:
        looked = now
        look = moving()
        if look != seen and look == maybe:
            seen = look
            changed = True
        maybe = look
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
    try:
        values = read()
    except OSError as problem:
        print("sensor not answering:", problem)
        values = {}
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
