import struct
import time

import machine

from nunchuk import since

NAME = "Home Hub Nunchuk"
VERSION = 0x0101
FRAMES = 0x50110048
LOOK_MS = 5
GONE_MS = 100
SOON_MS = 20
HELD_MS = 50
IDLE_MS = 100
TAP_MS = 100
BEAT_LEAST = 26
OLD_BEATS = (40, 55)
EXTRA_BEAT = 21
STEPS = 7
GO, SWAP, MENU, SLOWER, FASTER = 1 << 7, 1 << 6, 1 << 11, 1 << 13, 1 << 14
SHOWN = ((1, SWAP), (2, MENU), (4, SLOWER), (8, FASTER))
SAYS = bytes((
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
    0x05, 0x01,
    0x09, 0x30,
    0x09, 0x31,
    0x09, 0x32,
    0x09, 0x35,
    0x15, 0x81,
    0x25, 0x7F,
    0x75, 0x08,
    0x95, 0x04,
    0x81, 0x02,
    0xC0,
))


def hid():
    return struct.pack("<BBHBBBH", 9, 0x21, 0x0111, 0, 1, 0x22, len(SAYS))


def descriptors(builtin):
    device = bytearray(builtin.desc_dev)
    struct.pack_into("<H", device, 12, VERSION)
    interface = struct.pack("<BBBBBBBBB", 9, 4, builtin.itf_max, 0, 1, 3, 0, 0, 0)
    endpoint = struct.pack("<BBBBHB", 7, 5, 0x80 | builtin.ep_max, 3, 8, 8)
    whole = bytearray(builtin.desc_cfg + interface + hid() + endpoint)
    struct.pack_into("<HB", whole, 2, len(whole), builtin.itf_max + 1)
    return bytes(device), bytes(whole), {device[15]: NAME}


def share(value):
    return max(-127, min(127, round(value * 127)))


def beaten(beat, push):
    size = BEAT_LEAST + 2 * (push + STEPS) + (beat >> 1)
    for old in OLD_BEATS:
        size += size >= old
    return size if beat & 1 else -size


def pressing(beat, extra):
    size = EXTRA_BEAT + extra - 1
    return size if beat & 1 else -size


class Usb:
    extra = 0
    extra_at = None

    def __init__(self):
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
        self.device.config(*descriptors(self.builtin), self.opened, self.reset, self.control, self.done)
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
            return SAYS if value >> 8 == 0x22 else hid() if value >> 8 == 0x21 else False
        if kind == 0xA1 and ask == 1:
            return self.last or bytes(6)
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
        elif taps:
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

    def tell(self, now, held, extras=None):
        tap = self.shown(held.taps, now)
        down = GO if held.go else 0
        for bit, button in SHOWN:
            if tap & bit:
                down |= button
        what = struct.pack("<Hbbb", down, share(held.slide), share(-held.drive), share(held.spin))
        push = max(-STEPS, min(STEPS, round(held.y * STEPS)))
        gone = since(now, self.sent)
        was = self.extra
        extra = self.pressed(extras, now) if extras is not None and gone >= SOON_MS and not self.busy else was
        changed = extra != was or self.last is None or what != self.last[:5] or push != self.push
        if self.busy or gone < SOON_MS or not (changed or gone >= (HELD_MS if held.go else IDLE_MS)):
            return False
        self.beat = (self.beat + 1) % 4
        self.push = push
        self.last = what + struct.pack("<b", pressing(self.beat, extra) if extra else beaten(self.beat, push))
        self.sent = now
        self.busy = True
        try:
            if self.device.submit_xfer(self.end, self.last):
                return True
        except OSError:
            pass
        self.busy = False
        return False
