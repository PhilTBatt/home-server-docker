import struct
import time

import machine

from nunchuk import since

NAME = "Home Hub Nunchuk"
HUB_NAME = "Home Hub Nunchuk, hub only"
VERSION, HUB_VERSION = 0x0101, 0x0102
FRAMES = 0x50110048
LOOK_MS = 5
GONE_MS = 100
SOON_MS = 20
HELD_MS = 50
IDLE_MS = 100
TAP_MS = 100
BEAT_LEAST = 26
OLD_BEATS = (40, 55)
MENU_BEAT = 18
EXTRA_BEAT = 21
DRAW_BEAT = 17
DROP_BEAT = 16
DRAW_MS = 20
DRAW_LATE_MS = 40
STEPS = 7
GO, SWAP, MENU, SLOWER, FASTER = 1 << 7, 1 << 6, 1 << 11, 1 << 13, 1 << 14
HUB_MENU, HUB_SLOWER, HUB_FASTER = 1 << 8, 1 << 9, 1 << 15
SHOWN = ((1, SWAP, 0), (2, MENU, 0), (4, SLOWER, 0), (8, FASTER, 0))
HUB_SHOWN = ((1, SWAP, 0), (2, HUB_MENU, 1), (4, HUB_SLOWER, 2), (8, HUB_FASTER, 3))
BUTTONS = (
    0x05, 0x01,
    0x09, 0x05,
    0xA1, 0x01,
    0x05, 0x09,
    0x19, 0x01,
    0x29, 0x10,
    0x15, 0x00,
    0x25, 0x01,
    0x75, 0x01,
    0x95, 0x10,
    0x81, 0x02,
)
AXES = 0x15, 0x81, 0x25, 0x7F, 0x75, 0x08
SAYS = bytes(BUTTONS + (
    0x05, 0x01,
    0x09, 0x30,
    0x09, 0x31,
    0x09, 0x32,
    0x09, 0x35,
) + AXES + (
    0x95, 0x04,
    0x81, 0x02,
    0xC0,
))
HUB_SAYS = bytes(BUTTONS + (
    0x05, 0x01,
    0x09, 0x30,
    0x09, 0x31,
    0x09, 0x32,
    0x09, 0x35,
    0x09, 0x37,
    0x09, 0x38,
) + AXES + (
    0x95, 0x06,
    0x81, 0x02,
    0x05, 0x02,
    0x09, 0xC4,
    0x09, 0xC5,
    0x95, 0x02,
    0x81, 0x02,
    0xC0,
))


def hid(says):
    return struct.pack("<BBHBBBH", 9, 0x21, 0x0111, 0, 1, 0x22, len(says))


def descriptors(builtin, hub=False):
    device = bytearray(builtin.desc_dev)
    struct.pack_into("<H", device, 12, HUB_VERSION if hub else VERSION)
    interface = struct.pack("<BBBBBBBBB", 9, 4, builtin.itf_max, 0, 1, 3, 0, 0, 0)
    endpoint = struct.pack("<BBBBHB", 7, 5, 0x80 | builtin.ep_max, 3, 16 if hub else 8, 8)
    whole = bytearray(builtin.desc_cfg + interface + hid(HUB_SAYS if hub else SAYS) + endpoint)
    struct.pack_into("<HB", whole, 2, len(whole), builtin.itf_max + 1)
    return bytes(device), bytes(whole), {device[15]: HUB_NAME if hub else NAME}


def share(value):
    return max(-127, min(127, round(value * 127)))


def beaten(beat, push):
    size = BEAT_LEAST + 2 * (push + STEPS) + (beat >> 1)
    for old in OLD_BEATS:
        size += size >= old
    return size if beat & 1 else -size


def pressing(beat, which, first=EXTRA_BEAT):
    size = first + which - 1
    return size if beat & 1 else -size


class Usb:
    hub = False
    told = None
    extra = 0
    extra_at = None
    draw_at = None

    def __init__(self, hub=False):
        self.hub = hub
        self.says = HUB_SAYS if hub else SAYS
        self.open = False
        self.busy = False
        self.end = None
        self.frame = None
        self.heard = None
        self.looked = time.ticks_ms()
        self.sent = self.looked
        self.last = None
        self.beat = 0
        self.push = 0
        self.tap = 0
        self.tapped = None
        self.device = machine.USBDevice()
        self.builtin = self.device.BUILTIN_DEFAULT
        self.device.active(False)
        self.device.builtin_driver = self.builtin
        self.device.config(*descriptors(self.builtin, hub), self.opened, self.reset, self.control, self.done)
        self.device.active(True)

    def opened(self, what):
        at = 0
        while at < len(what):
            if what[at + 1] == 5:
                self.end = what[at + 2]
            at += what[at]
        self.busy = False
        self.open = True

    def reset(self):
        self.open = self.busy = False

    def control(self, stage, request):
        kind, ask, value, _, _ = struct.unpack("<BBHHH", request)
        if stage != 1:
            return True
        if kind == 0x81 and ask == 6:
            return self.says if value >> 8 == 0x22 else hid(self.says) if value >> 8 == 0x21 else False
        if kind == 0xA1 and ask == 1:
            return self.last or bytes(10 if self.hub else 6)
        if kind == 0xA1 and ask in (2, 3):
            return bytes((ask - 2,))
        return kind == 0x21 and ask in (10, 11)

    def done(self, end, result, count):
        self.busy = False

    def there(self, now):
        if self.open and since(now, self.looked) >= LOOK_MS:
            self.looked = now
            frame = machine.mem32[FRAMES] & 0x7FF
            if self.frame is not None and frame != self.frame:
                self.heard = now
            self.frame = frame
        return self.open and self.heard is not None and since(now, self.heard) < GONE_MS

    def shown(self, taps, now):
        if self.tapped is not None and since(now, self.tapped) < TAP_MS:
            return self.tap
        if self.tap:
            self.tap = 0
            self.tapped = now
        elif taps and not (self.hub and self.extra):
            self.tap = taps.pop(0)
            self.tapped = now
        return self.tap

    def pressed(self, extras, now):
        if self.extra_at is not None and since(now, self.extra_at) < TAP_MS:
            return self.extra
        was = self.extra
        self.extra = 0 if was else extras.one()
        if was or self.extra:
            self.extra_at = now
        return self.extra

    def draw(self, now, drawn):
        if self.draw_at is None:
            self.draw_at = time.ticks_add(self.sent, DRAW_MS)
        late = time.ticks_diff(now, self.draw_at)
        if self.busy or late < 0:
            return False
        self.draw_at = time.ticks_add(now if late > DRAW_LATE_MS else self.draw_at, DRAW_MS)
        self.beat = (self.beat + 1) % 4
        self.push = 0
        self.told = None
        right, ahead, up = drawn.recent()
        return self.report(now, 0, right, ahead, up, pressing(self.beat, 1, DRAW_BEAT))

    def tell(self, now, held, extras=None):
        if held.drawing:
            return self.draw(now, held.drawn)
        self.draw_at = None
        tap = self.shown(held.taps, now)
        down = GO if held.go else 0
        code = 0
        for bit, button, coded in HUB_SHOWN if self.hub else SHOWN:
            if tap & bit:
                down |= button
                code = coded
        what = down, share(held.slide), share(-held.drive), share(held.spin)
        push = max(-STEPS, min(STEPS, round(held.y * STEPS)))
        gone = since(now, self.sent)
        dropped = held.dropped is not None and since(now, held.dropped) < TAP_MS
        was = self.extra
        extra = self.pressed(extras, now) if extras is not None and not code and gone >= SOON_MS and not self.busy else was
        changed = extra != was or what != self.told or push != self.push
        if self.busy or gone < SOON_MS or not (changed or gone >= (HELD_MS if held.go else IDLE_MS)):
            return False
        self.beat = (self.beat + 1) % 4
        self.push = push
        self.told = what
        beat = pressing(self.beat, code, MENU_BEAT) if code else pressing(self.beat, extra) if extra else pressing(self.beat, 1, DROP_BEAT) if dropped else beaten(self.beat, push)
        return self.report(now, *what, beat)

    def report(self, now, down, lean, fore, spin, beat):
        self.last = struct.pack("<H8b", down, 0, 0, spin, beat, lean, fore, fore, lean) if self.hub else struct.pack("<H4b", down, lean, fore, spin, beat)
        self.sent = now
        self.busy = True
        try:
            if self.device.submit_xfer(self.end, self.last):
                return True
        except OSError:
            pass
        self.busy = False
        return False
