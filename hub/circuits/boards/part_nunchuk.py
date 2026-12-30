import binascii
import gc
import os
import time

from machine import I2C, Pin

import nunchuk

HELD_MS = 50
REST_MS = 500
SOON_MS = 25
REFUSED_MS = 1000
OFF_MS = 10000
STALE_MS = 20
HOST_MS = 1500
AFTER_MS = 60
STEP_MS = 4
PLAIN_MS = 60000
MOVE_OLD_MS = 3000
EXTRAS = 9, 10, 13, 14

link = None
pad = None
held = None
extras = None
plain = None
usb = None
hub_only = True
chosen = False
boot = None
count = 0
sent = None
wait = 0
last_go = False
last_push = False
last_tap = 0
last_extra = 0
playing = False
let_go = None
streamed = False
moves = 0


def begin(the_link, mine):
    global link, pad, held, extras, boot, hub_only
    link = the_link
    if pad is None:
        if "bus0" not in mine:
            mine["bus0"] = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
        pad = nunchuk.Nunchuk(mine["bus0"])
        held = nunchuk.Held(pad)
        extras = nunchuk.Extras([Pin(pin, Pin.IN, Pin.PULL_UP) for pin in (EXTRAS if mine.get("kind") == "nunchuk" else ())], Pin.IRQ_FALLING)
        boot = binascii.hexlify(os.urandom(4)).decode()
    mine.setdefault("bus0", pad.bus)
    options = mine.get("options", {})
    held.tilts = options.get("tilt", True)
    hub_only = options.get("hubonly", True)


def choose():
    global chosen
    if chosen or pad.level is None:
        return
    chosen = True
    if pad.c:
        print("C is held, so this is the Nunchuk without the USB part")
        return
    plug()


def plug():
    global usb
    try:
        import nunchuk_usb
        usb = nunchuk_usb.Usb(hub_only)
    except (ImportError, AttributeError, OSError, ValueError) as problem:
        print("no game controller over USB:", problem)


def once(now):
    global let_go, streamed
    held.step(now)
    extras.step(now)
    if any(extras.waiting):
        held.drop(now)
    choose()
    if held.go:
        let_go = now
    if usb is None or not usb.there(now):
        return False
    streamed = streamed or held.drawing
    usb.tell(now, held, extras)
    return True


def driving(now):
    global let_go
    if let_go is not None and nunchuk.since(now, let_go) >= AFTER_MS:
        let_go = None
    return let_go is not None


def early(the_link, mine):
    begin(the_link, mine)
    end = time.ticks_add(time.ticks_ms(), HOST_MS + nunchuk.LEVEL_MS)
    waited = False
    while True:
        now = time.ticks_ms()
        once(now)
        waited = waited or time.ticks_diff(end, now) <= 0
        if waited and not driving(now) and not held.drawing and link.joined():
            break
        link.feed()
        time.sleep_ms(STEP_MS)


def start(the_link, mine):
    begin(the_link, mine)
    if usb is not None and usb.hub != hub_only:
        plug()
    print("a Nunchuk" if pad.there else "no Nunchuk answers yet", "on GP4 and GP5")


def tidy(value):
    return round(max(-1, min(1, value)), 3) + 0.0


def pushed():
    return not held.drawing and bool(pad.x or pad.y)


def busy():
    return held.go or last_tap or held.taps or pad.c or pushed() or extras.busy() or playing


def body():
    global last_go, last_push
    if time.ticks_diff(time.ticks_ms(), sent) > STALE_MS:
        held.step(time.ticks_ms())
    last_go = held.go
    last_push = pushed()
    says = {
        "v": 1, "boot": boot, "n": count, "kind": "nunchuk", "go": last_go,
        "drive": tidy(held.drive), "slide": tidy(held.slide), "spin": tidy(held.spin), "buttons": last_tap,
        "y": tidy(held.y),
    }
    if last_extra:
        says["extra"] = last_extra
    if held.drawing and plain is None:
        says["drawing"] = True
    return says


def send(now):
    global count, sent, wait, last_tap, last_extra, last_go, plain, playing
    count += 1
    last_tap = 0 if last_tap or not held.taps else held.taps.pop(0)
    sent = now
    if plain is not None and nunchuk.since(now, plain) >= PLAIN_MS:
        plain = None
    last_extra = extras.bits(now)
    if plain is not None:
        last_extra = 0
    status, reply = link.ask("POST", "/drive/hand", body)
    playing = isinstance(reply, dict) and reply.get("set") == "game"
    extras.heard(status == 200 or plain is not None, now)
    if held.drawing and (status == 0 or status == 400 and plain is None):
        last_go = True
    if status == 400 and (last_extra or held.drawing) and plain is None:
        plain = now
        extras.heard(True, now)
        wait = 0
        return
    wait = OFF_MS if status == 404 else REFUSED_MS if 400 <= status < 500 and status != 429 else 0


def move():
    return {"v": 1, "boot": boot, "n": moves, "from": "nunchuk", "every": nunchuk.DRAW_MS, "felt": held.drawn.felt()}


def tell_move():
    global moves
    moves += 1
    for _ in range(2):
        if nunchuk.since(time.ticks_ms(), held.drawn.ended) > MOVE_OLD_MS:
            break
        gc.collect()
        try:
            status, _ = link.ask("POST", "/air-moves/drawn", move)
        except MemoryError:
            link.close()
            print("no room to send that move")
            break
        if 0 < status < 500:
            break
    gc.collect()


def due(now, least):
    return sent is None or nunchuk.since(now, sent) >= max(wait, least)


def step(now):
    global sent, streamed
    here = once(now)
    while held.drawing or here and driving(now):
        if not here and last_go and due(now, SOON_MS) and link.joined():
            send(now)
        link.feed()
        time.sleep_ms(STEP_MS)
        now = time.ticks_ms()
        here = once(now)
    drew = held.drawn.ready and not streamed
    held.drawn.ready = streamed = False
    if drew and not here and link.joined():
        tell_move()
        now = time.ticks_ms()
        here = once(now)
    if here:
        sent = None
        extras.forget()
        return
    if not link.joined():
        return
    soon = held.go != last_go or held.taps or pushed() != last_push or extras.soon()
    if due(now, SOON_MS if soon else HELD_MS if busy() else REST_MS):
        send(now)
