import binascii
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
MENU_PUSH = 0.5

link = None
pad = None
held = None
usb = None
chosen = False
boot = None
count = 0
sent = None
wait = 0
said = {}
last_go = False
last_tap = 0
let_go = None


def begin(the_link, mine):
    global link, pad, held, boot
    link = the_link
    if pad is None:
        if "bus0" not in mine:
            mine["bus0"] = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
        pad = nunchuk.Nunchuk(mine["bus0"])
        held = nunchuk.Held(pad)
        boot = binascii.hexlify(os.urandom(4)).decode()
    mine.setdefault("bus0", pad.bus)
    held.tilts = mine.get("options", {}).get("tilt", True)


def choose():
    global usb, chosen
    if chosen or pad.level is None:
        return
    chosen = True
    if pad.c:
        print("C is held, so this is the Nunchuk without the USB part")
        return
    try:
        import nunchuk_usb
        usb = nunchuk_usb.Usb()
    except (ImportError, AttributeError, OSError, ValueError) as problem:
        print("no game controller over USB:", problem)


def once(now):
    global let_go
    held.step(now)
    choose()
    if held.go:
        let_go = now
    if usb is None or not usb.there(now):
        return False
    usb.tell(now, held)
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
        if waited and not driving(now) and link.joined():
            break
        link.feed()
        time.sleep_ms(STEP_MS)


def start(the_link, mine):
    begin(the_link, mine)
    print("a Nunchuk" if pad.there else "no Nunchuk answers yet", "on GP4 and GP5")


def tidy(value):
    return round(max(-1, min(1, value)), 3) + 0.0


def busy():
    return held.go or last_tap or held.taps or pad.c or pad.x or pad.y or (said.get("menu") and abs(held.drive) >= MENU_PUSH)


def body():
    global last_go
    if time.ticks_diff(time.ticks_ms(), sent) > STALE_MS:
        held.step(time.ticks_ms())
    last_go = held.go
    return {
        "v": 1, "boot": boot, "n": count, "kind": "nunchuk", "go": last_go,
        "drive": tidy(held.drive), "slide": tidy(held.slide), "spin": tidy(held.spin), "buttons": last_tap,
    }


def send(now):
    global count, sent, wait, said, last_tap
    count += 1
    last_tap = 0 if last_tap or not held.taps else held.taps.pop(0)
    sent = now
    status, reply = link.ask("POST", "/drive/sticks", body)
    said = reply if status == 200 and isinstance(reply, dict) else {}
    wait = OFF_MS if status == 404 else REFUSED_MS if 400 <= status < 500 and status != 429 else 0


def step(now):
    global sent
    while once(now) and driving(now):
        link.feed()
        time.sleep_ms(STEP_MS)
        now = time.ticks_ms()
    if usb is not None and usb.there(now):
        sent = None
        return
    if not link.joined():
        return
    gone = nunchuk.LONG_AGO if sent is None else nunchuk.since(now, sent)
    soon = held.go != last_go or held.taps
    if gone >= max(wait, SOON_MS if soon else HELD_MS if busy() else REST_MS):
        send(now)
