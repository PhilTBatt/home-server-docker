#!/usr/bin/python3

import fcntl
import http.client
import json
import os
import re
import secrets
import select
import signal
import socket
import stat
import struct
import sys
import termios
import threading
import time

EVENT = struct.Struct("llHHi")
WORD_BITS = struct.calcsize("l") * 8

EV_SYN = 0
EV_KEY = 1
EV_ABS = 3
SYN_REPORT = 0
SYN_DROPPED = 3
BTN_GAMEPAD = 0x130
KEY_BYTES = 96
CLOCK_MONOTONIC = 1

KEYS = {
    0x130: "a",
    0x131: "b",
    0x133: "x",
    0x134: "y",
    0x136: "lb",
    0x137: "rb",
    0x138: "lt",
    0x139: "rt",
    0x13A: "view",
    0x13B: "menu",
    0x13C: "xbox",
    0x13D: "ls",
    0x13E: "rs",
    167: "share",
    0x220: "dpad-up",
    0x221: "dpad-down",
    0x222: "dpad-left",
    0x223: "dpad-right",
}
TYPING_KEYS = range(1, 84)
MOUSE_BUTTONS = range(0x110, 0x118)
FIRST_BUTTON = 0x100
LEFT_STICK = ((0, "stick-left", "stick-right"), (1, "stick-up", "stick-down"))
RIGHT_NAMES = (("rstick-left", "rstick-right"), ("rstick-up", "rstick-down"))
HATS = {16: ("dpad-left", "dpad-right"), 17: ("dpad-up", "dpad-down")}
SPARE_AXES = (6, 7, 8, 18, 19, 20, 21, 22, 23, 40)

STICK_ON = 0.60
STICK_OFF = 0.35
TRIGGER_ON = 0.50
TRIGGER_OFF = 0.40
DOORS = ("plain", "elsewhere")
REPEAT_WAIT = 0.4
ALIVE_EVERY = 1.0
RESCAN = 1.5
MOST_AGO_MS = 1500
HUB_WAIT = 2.0
HELD_WAIT = 6.5
STOP_WAIT = 1.0
MOST_REPLY = 65536
MOST_NAME = 60
MOST_PADS = 8
TELL_EVERY = 15.0
TELL_AGAIN = 3.0
REFUSED = 3600.0
MOST_A_SECOND = 40
READ_BYTES = EVENT.size * 128
SLEPT = 5.0
PACE_MS = (50, 5000)
HOLD_MS = (100, 5000)

USB_BOARDS = (("2e8a", "0005"),)
PORT_MAJOR = 166
MARK = b"@hub "
LISTEN = 15.0
LATER = 30.0
NOT_OURS = 300.0
HELLO_EVERY = 1.5
START_AGAIN = 5.0
CHECK = 10.0
CHECK_WAIT = 0.3
WRITE_WAIT = 1.0
GIVEN_UP = 0.4
READ_PORT = 4096
MOST_LINE = 512
MOST_BYTES = 16384
MOST_DOWN = 8192
MOST_PORTS = 4
MOST_COUNT = 2 ** 53
CABLE_ACTIONS = ("down", "up", "held", "again", "alive")

STICK_REST = 0.08
STICKS_WAIT = 35.0
STICKS_IDLE = 0.25
STICKS_HELD = 0.1
STICKS_AWAY = 0.15
STICKS_STILL = 3.0
STICKS_AGAIN = 5.0
STICKS_SOON = 0.1
STICKS_MISSES = 5
STICKS_LATER = 60.0
STICKS_MS = (10, 1000)
AT_REST = (0.0,) * 6
UNSURE = (0.0, 0.0, 0.0, 0.0, 0.0, 1.0)
REAL = {"y": 1, "menu": 2, "lb": 4, "rb": 8, "b": 16}
DRIVES = ("lt", "rt", "stick-up", "stick-down", "stick-left", "stick-right", "rstick-up", "rstick-down", "rstick-left", "rstick-right")

event_name = re.compile(r"^event[0-9]{1,4}$")
hub_address = re.compile(r"^http://(localhost|127\.0\.0\.1)(:([0-9]{1,5}))?$")
token_shape = re.compile(r"^[A-Za-z0-9_-]{43}$")
code_shape = re.compile(r"^[0-9]{4}$")
part_shape = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
port_name = re.compile(r"^ttyACM[0-9]{1,3}$")
gadget_shape = re.compile(r"^[a-z0-9-]{1,24}\Z")
boot_shape = re.compile(r"^[a-z0-9]{8,32}\Z")
have_shape = re.compile(r"^[0-9a-f]{1,8}\Z")
proof_shape = re.compile(r"^[0-9a-f]{64}\Z")


def ioc_read(number, size):
    return (2 << 30) | (size << 16) | (0x45 << 8) | number


def text_of(path, most=4096):
    try:
        with open(path, "rb") as file:
            return file.read(most).decode("utf-8", "replace")
    except OSError:
        return ""


def bits_of(text):
    bits = 0
    for word in text.split():
        try:
            bits = (bits << WORD_BITS) | int(word, 16)
        except ValueError:
            return 0
    return bits


def clean(text):
    return "".join(ch for ch in text if ch.isprintable()).strip()[:MOST_NAME]


def looks_like_pad(keys, rel):
    if not (keys >> BTN_GAMEPAD) & 1:
        return False
    if rel & 3:
        return False
    return not any((keys >> code) & 1 for code in (*TYPING_KEYS, *MOUSE_BUTTONS))


class Devices:
    dev = "/dev/input"
    sys = "/sys/class/input"
    tty = "/sys/class/tty"

    def right_kind(self, mode):
        return stat.S_ISCHR(mode)

    def port(self, name):
        return os.path.join("/dev", name)

    def right_port(self, seen):
        return stat.S_ISCHR(seen.st_mode) and os.major(seen.st_rdev) == PORT_MAJOR

    def key_bits(self, fd, name):
        try:
            raw = fcntl.ioctl(fd, ioc_read(0x20 + EV_KEY, KEY_BYTES), bytes(KEY_BYTES))
        except OSError:
            return 0
        return int.from_bytes(raw, "little")

    def keys_down(self, fd, name):
        try:
            raw = fcntl.ioctl(fd, ioc_read(0x18, KEY_BYTES), bytes(KEY_BYTES))
        except OSError:
            return set()
        bits = int.from_bytes(raw, "little")
        return {code for code in range(KEY_BYTES * 8) if (bits >> code) & 1}

    def axis(self, fd, name, code):
        try:
            raw = fcntl.ioctl(fd, ioc_read(0x40 + code, 24), bytes(24))
        except OSError:
            return None
        value, low, high = struct.unpack_from("iii", raw)
        return value, low, high

    def monotonic(self, fd, name):
        try:
            fcntl.ioctl(fd, (1 << 30) | (4 << 16) | (0x45 << 8) | 0xA0, struct.pack("i", CLOCK_MONOTONIC))
        except OSError:
            return False
        return True


class MadeUpDevices(Devices):
    def __init__(self, root):
        self.root = root
        self.dev = os.path.join(root, "dev", "input")
        self.sys = os.path.join(root, "sys", "class", "input")
        self.tty = os.path.join(root, "sys", "class", "tty")

    def right_kind(self, mode):
        return stat.S_ISFIFO(mode)

    def port(self, name):
        return os.path.realpath(os.path.join(self.root, "dev", name))

    def right_port(self, seen):
        return stat.S_ISCHR(seen.st_mode)

    def said(self, name):
        return [line.split() for line in text_of(os.path.join(self.root, "ioctl", name), 65536).splitlines()]

    def key_bits(self, fd, name):
        return bits_of(text_of(os.path.join(self.sys, name, "device", "capabilities", "key")))

    def keys_down(self, fd, name):
        return {int(line[1]) for line in self.said(name) if len(line) == 2 and line[0] == "key"}

    def axis(self, fd, name, code):
        for line in self.said(name):
            if len(line) == 5 and line[0] == "abs" and int(line[1]) == code:
                return int(line[2]), int(line[3]), int(line[4])
        return None

    def monotonic(self, fd, name):
        return ["clock", "no"] not in self.said(name)


def candidates(devices):
    try:
        names = os.listdir(devices.sys)
    except OSError:
        return {}
    found = {}
    for name in sorted(names):
        if not event_name.match(name):
            continue
        base = os.path.join(devices.sys, name, "device")
        keys = bits_of(text_of(os.path.join(base, "capabilities", "key")))
        rel = bits_of(text_of(os.path.join(base, "capabilities", "rel")))
        said = clean(text_of(os.path.join(base, "name"), 512))
        if looks_like_pad(keys, rel) and "nunchuk" not in said.lower():
            found[name] = said
    return found


def boards(devices):
    try:
        names = os.listdir(devices.tty)
    except OSError:
        return {}
    found = {}
    for name in sorted(names):
        if not port_name.match(name):
            continue
        usb = os.path.join(devices.tty, name, "device", "..")
        ids = tuple(text_of(os.path.join(usb, file), 64).strip().lower() for file in ("idVendor", "idProduct"))
        if ids in USB_BOARDS:
            found[name] = " ".join(text_of(os.path.join(usb, file), 64).strip() for file in ("busnum", "devnum"))
    return found


class Stick:
    def __init__(self, source, axes):
        self.source = source
        self.axes = axes
        self.wait = False

    def codes(self):
        return [code for code, _, _ in self.axes]

    def lean(self, pad):
        best = (0.0, None)
        for code, minus, plus in self.axes:
            value, low, high = pad.axes[code]
            half = (high - low) / 2
            if half <= 0:
                continue
            place = (value - (low + high) / 2) / half
            if abs(place) > best[0]:
                best = (abs(place), minus if place < 0 else plus)
        return best

    def toward(self, pad, name):
        for code, minus, plus in self.axes:
            if name in (minus, plus):
                value, low, high = pad.axes[code]
                half = (high - low) / 2
                place = (value - (low + high) / 2) / half if half > 0 else 0.0
                return -place if name == minus else place
        return 0.0

    def settle(self, pad):
        self.wait = self.lean(pad)[0] >= STICK_OFF

    def read(self, pad, at, out):
        held = pad.on.get(self.source)
        size, name = self.lean(pad)
        if held is not None:
            if self.toward(pad, held) < STICK_OFF:
                pad.change(self.source, None, at, out)
                self.wait = size >= STICK_OFF
        elif self.wait:
            self.wait = size >= STICK_OFF
        elif size >= STICK_ON:
            pad.change(self.source, name, at, out)


class Trigger:
    def __init__(self, source, code, name, guessed=False):
        self.source = source
        self.code = code
        self.name = name
        self.guessed = guessed
        self.wait = guessed

    def codes(self):
        return [self.code]

    def place(self, pad):
        value, low, high = pad.axes[self.code]
        return (value - low) / (high - low) if high > low else 0.0

    def settle(self, pad):
        self.wait = self.guessed or self.place(pad) >= TRIGGER_OFF

    def read(self, pad, at, out):
        place = self.place(pad)
        if pad.on.get(self.source) is not None:
            if place < TRIGGER_OFF:
                pad.change(self.source, None, at, out)
        elif self.wait:
            self.wait = place >= TRIGGER_OFF
        elif place >= TRIGGER_ON:
            pad.change(self.source, self.name, at, out)


class Hat:
    def __init__(self, source, code, names):
        self.source = source
        self.code = code
        self.names = names
        self.wait = False

    def codes(self):
        return [self.code]

    def settle(self, pad):
        self.wait = pad.axes[self.code][0] != 0

    def read(self, pad, at, out):
        value = pad.axes[self.code][0]
        if self.wait:
            self.wait = value != 0
            return
        others = [part for part in pad.parts if isinstance(part, Hat) and part is not self]
        if value == 0:
            pad.change(self.source, None, at, out)
            return
        name = self.names[0 if value < 0 else 1]
        if pad.on.get(self.source) is not None:
            pad.change(self.source, name, at, out)
        elif any(pad.on.get(other.source) is not None for other in others):
            self.wait = True
        elif any(other in pad.dirty and not other.wait and pad.axes[other.code][0] != 0 for other in others):
            self.wait = True
            for other in others:
                other.wait = pad.axes[other.code][0] != 0
        else:
            pad.change(self.source, name, at, out)


def rests(axis):
    value, low, high = axis
    if high <= low:
        return ""
    place = (value - low) / (high - low)
    if place <= 0.10:
        return "low"
    if 0.35 <= place <= 0.65:
        return "middle"
    return ""


def told_by_range(axes, code):
    low = axes[code][1]
    return low >= 0 and all(axes[stick][1] < 0 for stick in (0, 1) if stick in axes) and (0 in axes or 1 in axes)


def lay_out(axes):
    parts = []
    used = set()
    if 0 in axes and 1 in axes:
        parts.append(Stick("left", LEFT_STICK))
        used.update((0, 1))
    has = lambda *codes: all(code in axes for code in codes)
    right = None
    triggers = {}
    if has(3, 4):
        swapped = has(2, 5) and rests(axes[2]) == "middle" and rests(axes[5]) == "middle" and rests(axes[3]) == "low" and rests(axes[4]) == "low"
        if swapped:
            right = (2, 5)
            triggers = {3: "lt", 4: "rt"}
        else:
            right = (3, 4)
            triggers = {2: "lt", 5: "rt"}
    elif has(2, 5):
        if not has(9) and not has(10) and rests(axes[2]) == "low" and rests(axes[5]) == "low":
            triggers = {2: "lt", 5: "rt"}
        else:
            right = (2, 5)
    if has(10):
        triggers[10] = "lt"
    if has(9):
        triggers[9] = "rt"
    if right is not None:
        parts.append(Stick("right", tuple((code, names[0], names[1]) for code, names in zip(right, RIGHT_NAMES))))
        used.update(right)
    for code, name in sorted(triggers.items()):
        if code in axes:
            parts.append(Trigger("trigger-%d" % code, code, name, code not in (9, 10) and not told_by_range(axes, code)))
            used.add(code)
    for code, names in HATS.items():
        if code in axes:
            parts.append(Hat("hat-%d" % code, code, names))
            used.add(code)
    for code in sorted(axes):
        if code in used or not (code <= 10 or code in SPARE_AXES):
            continue
        value, low, high = axes[code]
        if low < 0 < high or rests(axes[code]) == "middle":
            parts.append(Stick("axis-%d" % code, ((code, "axis-%d-minus" % code, "axis-%d-plus" % code),)))
        else:
            parts.append(Trigger("axis-%d" % code, code, "axis-%d-plus" % code))
    return parts


class Pad:
    def __init__(self, devices, name, fd, label, serial):
        self.devices = devices
        self.name = name
        self.fd = fd
        self.label = label
        self.serial = serial
        self.left = b""
        self.on = {}
        self.wait_keys = set()
        self.skipping = False
        self.dirty = []
        self.blank = False
        self.realtime = not devices.monotonic(fd, name)
        self.axes = {}
        have = bits_of(text_of(os.path.join(devices.sys, name, "device", "capabilities", "abs")))
        for code in range(64):
            if (have >> code) & 1:
                axis = devices.axis(fd, name, code)
                if axis is not None and axis[2] > axis[1]:
                    self.axes[code] = list(axis)
        sticks = [self.axes[code] for code in (0, 1) if code in self.axes]
        self.reported = not sticks or any(axis[0] != axis[1] for axis in sticks)
        self.lay(lay_out(self.axes))
        self.settle()
        self.blank = all(axis[0] == 0 for axis in self.axes.values())

    def lay(self, parts):
        self.parts = parts
        self.by_code = {}
        for part in self.parts:
            for code in part.codes():
                self.by_code[code] = part

    def first_report(self):
        self.reported = True
        fresh = lay_out(self.axes)
        if [(type(part), part.source, part.codes()) for part in fresh] == [(type(part), part.source, part.codes()) for part in self.parts]:
            return
        self.lay(fresh)
        for part in self.parts:
            part.settle(self)
        self.dirty = list(self.parts)

    def settle(self):
        for code in self.axes:
            axis = self.devices.axis(self.fd, self.name, code)
            if axis is not None:
                self.axes[code][0] = axis[0]
        for part in self.parts:
            part.settle(self)
        self.wait_keys = set(self.devices.keys_down(self.fd, self.name))

    def change(self, source, name, at, out):
        old = self.on.get(source)
        if old == name:
            return
        if old is not None:
            del self.on[source]
            if old not in self.on.values():
                out.append((at, self, old, "up"))
        if name is not None:
            fresh = name not in self.on.values()
            self.on[source] = name
            if fresh:
                out.append((at, self, name, "down"))

    def let_go(self, at, out):
        lost = []
        for source in list(self.on):
            self.change(source, None, at, lost)
        out.extend((when, pad, name, "gone") for when, pad, name, _ in lost)
        self.dirty = []

    def feed(self, data, clock):
        out = []
        data = self.left + data
        whole = len(data) - len(data) % EVENT.size
        shift = clock() - time.time() if self.realtime else 0.0
        latest = clock()
        for offset in range(0, whole, EVENT.size):
            seconds, micros, kind, code, value = EVENT.unpack_from(data, offset)
            self.event(min(seconds + micros / 1e6 + shift, latest), kind, code, value, out)
        self.left = data[whole:]
        return out

    def event(self, at, kind, code, value, out):
        if kind == EV_SYN:
            if code == SYN_DROPPED:
                self.let_go(at, out)
                self.skipping = True
            elif code == SYN_REPORT:
                if self.skipping:
                    self.skipping = False
                    self.settle()
                    return
                if not self.reported and self.dirty:
                    self.first_report()
                if self.blank:
                    self.blank = False
                    for part in self.dirty:
                        if isinstance(part, Trigger) and part.place(self) >= TRIGGER_ON:
                            part.wait = True
                for part in list(self.dirty):
                    part.read(self, at, out)
                self.dirty = []
            return
        if self.skipping:
            return
        if kind == EV_KEY:
            if value == 2:
                return
            if code < FIRST_BUTTON and code not in KEYS:
                return
            source = "key-%x" % code
            if value == 0:
                self.wait_keys.discard(code)
                self.change(source, None, at, out)
            elif code in self.wait_keys:
                return
            else:
                self.change(source, KEYS.get(code, source), at, out)
        elif kind == EV_ABS and code in self.axes:
            self.axes[code][0] = value
            part = self.by_code.get(code)
            if part is not None and part not in self.dirty:
                self.dirty.append(part)

    def shape(self):
        said = []
        for part in self.parts:
            if isinstance(part, Stick):
                said.append("stick on " + " and ".join(str(code) for code in part.codes()))
            elif isinstance(part, Trigger):
                said.append("%s on %d" % (part.name, part.code))
            else:
                said.append("D-pad on %d" % part.code)
        return ", ".join(said) if said else "no sticks or triggers"


class Hub:
    tries_again = True

    def __init__(self, address, token_path):
        match = hub_address.match(address)
        if not match:
            raise ValueError("the hub's address must be this machine")
        self.host = match.group(1)
        self.port = int(match.group(3) or 80)
        self.token_path = token_path
        self.link = None
        self.kept = (None, None)
        self.refused = None

    def token(self):
        try:
            seen = os.stat(self.token_path)
        except OSError:
            self.kept = (None, None)
            return None
        mark = (seen.st_mtime_ns, seen.st_ino, seen.st_size)
        if self.kept[0] != mark:
            text = text_of(self.token_path, 256).strip()
            self.kept = (mark, text if token_shape.match(text) else None)
        return self.kept[1]

    def drop(self):
        if self.link is not None:
            try:
                self.link.close()
            except OSError:
                pass
            self.link = None

    def ask(self, method, path, payload, bearer, wait=None):
        wait = HUB_WAIT if wait is None else wait
        body = None if payload is None else json.dumps(payload, separators=(",", ":")).encode("utf-8")
        headers = {"Host": "api.home", "Authorization": "Bearer " + bearer, "Accept": "application/json"}
        if body is not None:
            headers["Content-Type"] = "application/json"
        sent = False
        for attempt in (0, 1):
            reused = self.link is not None
            sent = False
            try:
                if self.link is None:
                    self.link = http.client.HTTPConnection(self.host, self.port, timeout=wait)
                    self.link.connect()
                else:
                    self.link.sock.settimeout(wait)
                self.link.request(method, path, body=body, headers=headers)
                sent = True
                answer = self.link.getresponse()
                raw = answer.read(MOST_REPLY + 1)
                if len(raw) > MOST_REPLY or answer.will_close:
                    self.drop()
                try:
                    data = json.loads(raw.decode("utf-8")) if len(raw) <= MOST_REPLY else None
                except ValueError:
                    data = None
                return answer.status, data if isinstance(data, dict) else None, False
            except (OSError, http.client.HTTPException, AttributeError) as error:
                self.drop()
                stale = isinstance(error, (http.client.RemoteDisconnected, BrokenPipeError, ConnectionResetError, http.client.CannotSendRequest, AttributeError))
                if attempt == 0 and reused and stale and self.tries_again:
                    continue
                return None, None, sent
        return None, None, sent


def shut_out(hub, token):
    return hub.refused is not None and hub.refused[0] == token and time.monotonic() < hub.refused[1]


def wrong_door(status, data):
    return status == 401 and data is not None and data.get("door") in DOORS


def why_of(data):
    return clean(str(data.get("error", ""))) if data else ""


def whole_ms(value, bounds):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return None
    return int(min(max(value, bounds[0]), bounds[1]))


def whole_number(value):
    return type(value) is int and 0 <= value <= MOST_COUNT


def heard(line):
    at = line.rfind(MARK)
    if at < 0:
        return None
    try:
        found = json.loads(line[at + len(MARK):].decode("ascii"))
    except (ValueError, RecursionError):
        return None
    return found if isinstance(found, dict) else None


def cable_press(one):
    if not isinstance(one, dict) or set(one) != {"boot", "n", "ago", "button", "action"}:
        return None
    if not isinstance(one["boot"], str) or not boot_shape.match(one["boot"]) or not isinstance(one["button"], str) or not gadget_shape.match(one["button"]):
        return None
    if one["action"] not in CABLE_ACTIONS or not whole_number(one["n"]) or not whole_number(one["ago"]):
        return None
    return dict(one)


def make_raw(fd):
    mode = termios.tcgetattr(fd)
    mode[0] = mode[1] = mode[3] = 0
    mode[2] = (mode[2] & ~(termios.CSIZE | termios.PARENB | termios.CSTOPB | termios.CRTSCTS)) | termios.CS8 | termios.CREAD | termios.CLOCAL | termios.HUPCL
    mode[4] = mode[5] = termios.B115200
    mode[6][termios.VMIN] = 1
    mode[6][termios.VTIME] = 0
    termios.tcsetattr(fd, termios.TCSANOW, mode)


class Port:
    def __init__(self, fd, plugged, now):
        self.fd = fd
        self.plugged = plugged
        self.until = now + LISTEN
        self.empty = now
        self.left = b""
        self.skipping = False
        self.second = now
        self.bytes = 0
        self.gadget = None
        self.session = None
        self.ask_at = now
        self.checked = now
        self.lately = []
        self.told = False
        self.stuck = False

    def lines(self, data):
        pieces = (self.left + data).split(b"\n")
        self.left = pieces.pop()
        for piece in pieces:
            if self.skipping or len(piece) > MOST_LINE:
                self.skipping = False
            else:
                yield piece
        if len(self.left) > MOST_LINE:
            self.left = b""
            self.skipping = True


class Cable:
    def __init__(self, devices, hub, clock=time.monotonic, say=None):
        self.devices = devices
        self.hub = hub
        self.clock = clock
        self.say = say or (lambda words: print(words, flush=True))
        self.ports = {}
        self.alone = {}
        self.shut = {}
        self.scan_at = 0.0
        self.stopping = False
        self.worded = ""
        self.wake, self.waker = os.pipe()
        os.set_blocking(self.wake, False)
        os.set_blocking(self.waker, False)

    def once(self, words):
        if words != self.worded:
            self.worded = words
            if words:
                self.say(words)

    def scan(self):
        found = boards(self.devices)
        now = self.clock()
        for name in list(self.ports):
            if found.get(name) != self.ports[name].plugged:
                self.lose(name)
        self.shut = {name: seen for name, seen in self.shut.items() if seen[0] == found.get(name)}
        self.alone = {name: seen for name, seen in self.alone.items() if seen[0] == found.get(name) and seen[1] > now}
        for name, plugged in found.items():
            if name not in self.ports and name not in self.alone and len(self.ports) < MOST_PORTS:
                self.open(name, plugged)

    def open(self, name, plugged):
        now = self.clock()
        try:
            fd = os.open(self.devices.port(name), os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK | os.O_CLOEXEC | os.O_NOFOLLOW)
        except PermissionError:
            tries = self.shut.get(name, (plugged, 0))[1] + 1
            self.shut[name] = (plugged, tries)
            if tries == 3:
                self.say("A Pico is on the USB but can't be opened, so nothing comes down its cable. The service's unit needs installing again: README's \"The controller by cable\" has the steps.")
            return
        except OSError:
            return
        try:
            if not self.devices.right_port(os.fstat(fd)):
                raise ValueError("not a USB serial port")
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            make_raw(fd)
        except BlockingIOError:
            os.close(fd)
            self.alone[name] = (plugged, now + LATER)
            return
        except (OSError, ValueError, termios.error):
            os.close(fd)
            self.alone[name] = (plugged, float("inf"))
            return
        self.ports[name] = Port(fd, plugged, now)

    def lose(self, name, alone=None):
        port = self.ports.pop(name, None)
        if port is None:
            return
        if alone is not None:
            self.alone[name] = (port.plugged, self.clock() + alone)
        try:
            if port.stuck:
                termios.tcflush(port.fd, termios.TCOFLUSH)
        except (OSError, termios.error):
            pass
        try:
            os.close(port.fd)
        except OSError:
            pass
        if port.told:
            self.say("The controller on the cable has gone.")

    def tell(self, port, what):
        data = MARK + json.dumps(what, separators=(",", ":")).encode("ascii") + b"\n"
        end = self.clock() + WRITE_WAIT
        while data:
            try:
                data = data[os.write(port.fd, data):]
            except BlockingIOError:
                left = end - self.clock()
                if left <= 0 or not select.select([], [port.fd], [], left)[1]:
                    port.session = None
                    port.stuck = True
                    return False
            except OSError:
                port.session = None
                return False
        return True

    def bye(self, port):
        if port.session is not None:
            self.tell(port, {"bye": 1})
            port.session = None

    def mine(self, gadget, port=None, have=None, proof=None, wait=None):
        token = self.hub.token()
        if token is None or shut_out(self.hub, token):
            return 401, None
        path = "/gadgets/mine?for=" + gadget
        if port is not None:
            path += "&mark=" + port.session
            if isinstance(proof, str) and proof_shape.match(proof):
                path += "&proof=" + proof
            if isinstance(have, str) and have_shape.match(have):
                path += "&have=" + have
        status, data, _ = self.hub.ask("GET", path, None, token, wait)
        if status == 401 and not wrong_door(status, data):
            self.hub.refused = (token, time.monotonic() + REFUSED)
        if status == 200 and (data is None or data.get("id") != gadget):
            return 404, None
        return status or 0, data if status == 200 else None

    def hello(self, name, port, gadget):
        now = self.clock()
        if not isinstance(gadget, str) or not gadget_shape.match(gadget) or now < port.ask_at:
            return
        port.ask_at = now + HELLO_EVERY
        port.until = None
        port.session = None
        status, _ = self.mine(gadget)
        if status in (400, 403, 404):
            self.once("A Pico on the cable says it's a controller, but the hub has no such controller or has Pico gadgets switched off, so it's left alone.")
            self.lose(name, NOT_OURS)
        elif status == 401:
            port.ask_at = now + LATER
            self.once("A controller is on the cable, but the hub won't take this service's token, so its presses go over Wi-Fi. From ~/docker: bash host/pad.sh status says what to do.")
        elif status == 200:
            port.gadget = gadget
            port.session = secrets.token_hex(8)
            port.checked = now - CHECK
            self.tell(port, {"hello": gadget, "s": port.session})

    def press(self, port, one, proof, waited):
        body = cable_press(one)
        if body is None:
            return 400, None
        token = self.hub.token()
        if token is None:
            return 401, None
        body.update({"for": port.gadget, "mark": port.session, "waited": int(waited * 1000)})
        if isinstance(proof, str) and proof_shape.match(proof):
            body["proof"] = proof
        status, data, _ = self.hub.ask("POST", "/gadgets/presses", body, token, HELD_WAIT if body["action"] == "held" else None)
        return status or 0, data if status == 200 else None

    def too_many(self, port, one):
        press = one.get("press")
        if isinstance(press, dict) and press.get("action") in ("up", "alive"):
            return False
        now = self.clock()
        port.lately = [when for when in port.lately if when > now - 1.0]
        if len(port.lately) >= MOST_A_SECOND:
            return True
        port.lately.append(now)
        return False

    def take(self, name, port, one, at):
        if "hello" in one:
            self.hello(name, port, one["hello"])
            return
        number = one.get("id")
        waited = max(0.0, self.clock() - at)
        if waited > GIVEN_UP or port.session is None or one.get("s") != port.session or not whole_number(number) or not self.tell(port, {"id": number}):
            return
        asks = "press" in one or "mine" in one
        if not asks and self.clock() - port.checked < CHECK:
            return
        if self.too_many(port, one):
            status, reply = 429, None
        elif "press" in one:
            status, reply = self.press(port, one["press"], one.get("p"), waited)
        else:
            status, reply = self.mine(port.gadget, port, one.get("mine"), one.get("p"), None if asks else CHECK_WAIT)
        port.checked = self.clock()
        if asks:
            what = {"id": number, "status": status, "reply": reply}
            if len(json.dumps(what)) > MOST_DOWN - 32:
                what = {"id": number, "status": 0, "reply": None}
            self.tell(port, what)
        if status == 200 and not port.told:
            port.told = True
            self.once("")
            self.say("A controller is on the cable.")
        if status in (401, 403, 404):
            self.bye(port)
        if status == 403:
            self.once("A Pico on the cable says it's a controller but can't prove it, so nothing it says is done and it's left alone. If it is the controller, set it up again from the Gadgets page.")
            self.lose(name, NOT_OURS)

    def read(self, name, port, at):
        try:
            data = os.read(port.fd, READ_PORT)
        except BlockingIOError:
            return
        except OSError:
            data = b""
        if not data:
            self.lose(name)
            self.scan_at = 0.0
            return
        now = self.clock()
        port.empty = now
        if now - port.second >= 1.0:
            port.second = now
            port.bytes = 0
        port.bytes += len(data)
        if port.bytes > MOST_BYTES:
            self.bye(port)
            self.lose(name, float("inf"))
            return
        for line in port.lines(data):
            one = heard(line)
            if one is not None and self.ports.get(name) is port:
                self.take(name, port, one, at)

    def step(self, most=None):
        if self.clock() >= self.scan_at:
            self.scan()
            self.scan_at = self.clock() + RESCAN
        for name, port in list(self.ports.items()):
            if port.until is not None and self.clock() >= port.until:
                self.lose(name, float("inf"))
        names = {port.fd: name for name, port in self.ports.items()}
        waited = False
        ready = select.select(list(names), [], [], 0)[0]
        now = self.clock()
        for fd, name in names.items():
            if fd not in ready:
                self.ports[name].empty = now
        if not ready:
            wait = max(0.0, min([self.scan_at] + [port.until for port in self.ports.values() if port.until is not None]) - now)
            ready = select.select(list(names) + [self.wake], [], [], wait if most is None else min(wait, most))[0]
            waited = True
            now = self.clock()
        for fd in ready:
            port = self.ports.get(names.get(fd))
            if port is not None:
                self.read(names[fd], port, now if waited else port.empty)

    def run(self):
        while not self.stopping:
            try:
                self.step()
            except Exception as problem:
                self.say("Reading the cable went wrong (%s), so it starts again in a few seconds." % type(problem).__name__)
                self.close()
                select.select([self.wake], [], [], START_AGAIN)
        self.close()

    def close(self):
        for name in list(self.ports):
            self.bye(self.ports[name])
            self.ports[name].told = False
            self.lose(name)
        self.hub.drop()

    def stop(self):
        self.stopping = True
        try:
            os.write(self.waker, b".")
        except OSError:
            pass


class Press:
    def __init__(self, at):
        self.at = at
        self.mode = "plain"
        self.next = None
        self.pace = None


class Teller:
    def __init__(self, hub):
        self.hub = hub
        self.pads = []
        self.news = threading.Event()
        self.stopping = False
        self.thread = threading.Thread(target=self.run, daemon=True)

    def now(self, pads):
        self.pads = [{"from": pad.label, "name": pad.own} for pad in pads]
        self.news.set()

    def tell(self, wait=None):
        token = self.hub.token()
        if token is None:
            return False
        if shut_out(self.hub, token):
            return True
        status, data, _ = self.hub.ask("POST", "/gadgets/pads", {"pads": self.pads}, token, wait)
        if status == 401 and not wrong_door(status, data):
            self.hub.refused = (token, time.monotonic() + REFUSED)
        return status is not None and status < 500

    def run(self):
        while not self.stopping:
            self.news.clear()
            try:
                told = self.tell()
            except Exception:
                told = False
            if not self.stopping:
                self.news.wait(TELL_EVERY if told else TELL_AGAIN)

    def stop(self):
        self.stopping = True
        self.now([])
        self.thread.join(STOP_WAIT)
        if self.thread.is_alive():
            return
        self.tell(STOP_WAIT)
        self.hub.drop()


def pushed(pad, source):
    for part in pad.parts:
        if isinstance(part, Stick) and part.source == source:
            out = []
            for code, _, _ in part.axes:
                value, low, high = pad.axes[code]
                half = (high - low) / 2
                place = (value - (low + high) / 2) / half if half > 0 else 0.0
                out.append(max(-1.0, min(1.0, place)))
            return out
    return [0.0, 0.0]


def squeezed(pad, name):
    for part in pad.parts:
        if isinstance(part, Trigger) and part.name == name:
            return 0.0 if part.wait else max(0.0, min(1.0, part.place(pad)))
    return 1.0 if name in pad.on.values() else 0.0


def sticks_of(pad):
    left, right = pushed(pad, "left"), pushed(pad, "right")
    raw = (left[0], -left[1], right[0], -right[1], squeezed(pad, "lt"), squeezed(pad, "rt"))
    return tuple(0.0 if abs(value) < STICK_REST else round(value, 3) for value in raw)


def held_on(pad):
    return sum(REAL.get(name, 0) for name in set(pad.on.values()))


class Sticks:
    def __init__(self, hub, clock=time.monotonic):
        self.hub = hub
        self.hub.tries_again = False
        self.clock = clock
        self.on = False
        self.real = False
        self.held = {}
        self.tapped = 0
        self.taps = threading.Lock()
        self.felt = {}
        self.away_at = None
        self.every = 0.025
        self.rev = None
        self.there = False
        self.places = {}
        self.hand = None
        self.latest = AT_REST
        self.wants = False
        self.misses = 0
        self.again = 0
        self.sent = None
        self.sent_at = 0.0
        self.news = threading.Event()
        self.stopping = False
        self.thread = threading.Thread(target=self.run, daemon=True)

    def plugged(self, there):
        if there == self.there:
            return
        self.there = there
        self.news.set()
        if not there:
            self.cut()

    def cut(self):
        link = self.hub.link
        sock = None if link is None else link.sock
        if sock is not None:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

    def choose(self):
        if not any(self.places.get(self.hand, AT_REST)):
            self.hand = next((serial for serial, place in self.places.items() if any(place)), self.hand)
        seen = self.places.get(self.hand, AT_REST)
        if seen != self.latest:
            self.latest = seen
            self.news.set()

    def see(self, pad):
        if not self.on:
            return
        self.felt[pad.serial] = self.clock()
        self.places[pad.serial] = sticks_of(pad)
        self.holds(pad)
        self.choose()

    def holds(self, pad):
        held = held_on(pad)
        if self.real and held != self.held.get(pad.serial, 0):
            self.news.set()
        self.held[pad.serial] = held

    def buttons(self):
        if not self.real:
            return 0
        if self.wants:
            return sum(REAL.values())
        down = self.tapped
        for held in list(self.held.values()):
            down |= held
        return down

    def look(self, pads):
        if not self.wants:
            return
        self.wants = False
        self.places = {pad.serial: sticks_of(pad) for pad in pads}
        self.held = {pad.serial: held_on(pad) for pad in pads}
        self.felt = {pad.serial: self.clock() for pad in pads}
        self.choose()

    def away(self):
        if self.away_at is None:
            self.away_at = self.clock()

    def back(self):
        self.away_at = None

    def stale(self):
        if not self.real:
            return False
        now = self.clock()
        away = self.away_at
        return (away is not None and now - away > STICKS_AWAY) or now - self.felt.get(self.hand, now) > STICKS_STILL

    def told(self):
        latest = self.latest
        return (AT_REST[:5] + latest[5:] if self.stale() else latest, self.again, self.buttons())

    def lose(self, pad):
        self.held.pop(pad.serial, None)
        if self.places.pop(pad.serial, None) is not None:
            self.choose()

    def takes(self, button, action):
        if not self.on or action != "down":
            return False
        if button == "a":
            self.again += 1
            self.news.set()
            return True
        if self.real and button in REAL:
            with self.taps:
                self.tapped |= REAL[button]
            self.news.set()
            return True
        return button in DRIVES

    def heed(self, status, data):
        if status != 200 or data is None or not isinstance(data.get("on"), bool):
            self.misses = STICKS_MISSES if status in (401, 403, 404) else self.misses + 1
            if self.misses >= STICKS_MISSES:
                self.on = False
            return False
        self.misses = 0
        pace = whole_ms(data.get("every"), STICKS_MS)
        self.every = self.every if pace is None else pace / 1000
        self.rev = data.get("rev") if whole_number(data.get("rev")) else None
        real = data["on"] and data.get("real") is True
        if data["on"] != self.on or real != self.real:
            self.sent = None
            self.latest = UNSURE if real else AT_REST
            self.held = {}
            self.tapped = 0
            self.wants = data["on"]
        self.real = real
        self.on = data["on"]
        return True

    def listen(self, token, wait=None):
        path = "/gadgets/sticks" if self.rev is None else "/gadgets/sticks?after=%d" % self.rev
        status, data, _ = self.hub.ask("GET", path, None, token, STICKS_WAIT if wait is None else wait)
        if status == 401 and not wrong_door(status, data):
            self.hub.refused = (token, time.monotonic() + STICKS_LATER)
        return self.heed(status, data)

    def tell(self, token):
        due = self.sent_at + self.every - self.clock()
        if due > 0:
            time.sleep(due)
        idle = STICKS_HELD if self.real and any(self.latest) else STICKS_IDLE
        now = self.told()
        if now == self.sent and self.clock() - self.sent_at < idle:
            self.news.wait(max(0.0, self.sent_at + idle - self.clock()))
        self.news.clear()
        with self.taps:
            now = self.told()
            self.tapped = 0
        self.sent_at = self.clock()
        body = {"s": list(now[0]), "a": now[1]}
        if self.real:
            body["b"] = now[2]
        status, data, _ = self.hub.ask("POST", "/gadgets/sticks", body, token)
        self.sent = now
        return self.heed(status, data)

    def step(self):
        token = self.hub.token()
        if not self.there or token is None or shut_out(self.hub, token):
            self.on = False
            self.rev = None
            self.misses = 0
            self.news.wait(STICKS_AGAIN)
            self.news.clear()
            return
        if not (self.tell(token) if self.on else self.listen(token)):
            self.rev = None
            if self.there and not self.stopping:
                time.sleep(STICKS_SOON) if self.misses < STICKS_MISSES else self.news.wait(STICKS_AGAIN)
                self.news.clear()

    def run(self):
        while not self.stopping:
            try:
                self.step()
            except Exception:
                self.on = False
                self.hub.drop()
                time.sleep(STICKS_AGAIN)

    def stop(self):
        self.stopping = True
        self.there = False
        self.on = False
        self.news.set()
        self.cut()
        self.thread.join(STOP_WAIT)


class Service:
    teller = None
    sticks = None

    def __init__(self, devices, hub, clock=time.monotonic, say=None):
        self.devices = devices
        self.hub = hub
        self.clock = clock
        self.say = say or (lambda words: print(words, flush=True))
        self.pads = {}
        self.shut = set()
        self.presses = {}
        self.boot = secrets.token_hex(8)
        self.n = 0
        self.serial = 0
        self.scan_at = 0.0
        self.stopping = False
        self.wake = None
        self.mood = ""
        self.dropped = 0
        self.lately = []
        self.seen = (clock(), time.time())

    def note(self, mood):
        if mood == self.mood:
            return
        before = self.mood
        self.mood = mood
        if mood == "ok":
            if before:
                self.say("The hub's taking presses again.")
        elif mood == "no-token":
            self.say("This pad hasn't joined the hub yet, so presses go nowhere. From ~/docker: bash host/pad.sh join")
        elif mood == "refused":
            self.say("The hub refused this pad's token, so presses go nowhere. From ~/docker: bash host/pad.sh join")
        elif mood == "door":
            self.say("The hub has this pad's token but won't take it over http://localhost, so presses go nowhere. From ~/docker: bash host/pad.sh status says what to check.")
        elif mood == "down":
            self.say("The hub can't be reached. Presses made now are dropped, never kept for later.")
        elif mood == "odd":
            self.say("The hub answered in a way this doesn't know, so presses are dropped. It may need its update.")

    def open(self, name, label):
        path = os.path.join(self.devices.dev, name)
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_CLOEXEC | os.O_NOFOLLOW)
        except PermissionError:
            if name not in self.shut:
                self.shut.add(name)
                self.say("A game controller is there but can't be opened. The service needs the input group.")
            return
        except OSError:
            return
        try:
            fine = self.devices.right_kind(os.fstat(fd).st_mode) and looks_like_pad(self.devices.key_bits(fd, name), 0)
            if not fine:
                os.close(fd)
                return
            self.serial += 1
            self.pads[name] = Pad(self.devices, name, fd, self.told_apart(label), self.serial)
            self.pads[name].own = label
        except (OSError, ValueError):
            try:
                os.close(fd)
            except OSError:
                pass
            return
        self.shut.discard(name)
        self.say("A game controller is plugged in. %d now." % len(self.pads))
        self.tell_pads()

    def tell_pads(self):
        if self.teller is not None and not self.stopping:
            self.teller.now(self.pads.values())
        if self.sticks is not None and not self.stopping:
            self.sticks.plugged(bool(self.pads))

    def told_apart(self, label):
        taken = {pad.label for pad in self.pads.values()}
        said = label
        number = 1
        while said in taken:
            number += 1
            said = "%s %d" % (label[: MOST_NAME - 3] or "Controller", number)
        return said

    def lose(self, name, edges):
        pad = self.pads.pop(name, None)
        if pad is None:
            return
        pad.let_go(self.clock(), edges)
        if self.sticks is not None:
            self.sticks.lose(pad)
        try:
            os.close(pad.fd)
        except OSError:
            pass
        self.say("A game controller has gone. %d now." % len(self.pads))
        self.tell_pads()

    def scan(self, edges):
        found = candidates(self.devices)
        for name in list(self.pads):
            if name not in found or found[name] != self.pads[name].own:
                self.lose(name, edges)
        self.shut &= set(found)
        for name, label in found.items():
            if name not in self.pads and len(self.pads) < MOST_PADS:
                self.open(name, label)

    def send(self, pad, button, action, ago, wait=None):
        self.n += 1
        body = {"boot": self.boot, "n": self.n, "ago": max(0, int(ago * 1000)), "button": button, "action": action}
        if pad.label:
            body["from"] = pad.label
        token = self.hub.token()
        if token is None:
            self.note("no-token")
            return None, False
        if self.sticks is not None:
            self.sticks.away()
        status, data, unsure = self.hub.ask("POST", "/gadgets/presses", body, token, wait)
        if status == 200 and data is not None:
            self.note("ok")
            return data, False
        if status is None or status >= 500:
            self.note("down")
        elif wrong_door(status, data):
            self.note("door")
        elif status in (401, 403):
            self.note("refused")
        else:
            self.note("odd")
        return None, unsure

    def take(self, press, reply, action):
        if reply is None:
            return
        if reply.get("holding") is True:
            press.mode = "holding"
            press.next = self.clock() + ALIVE_EVERY
            return
        if action != "down":
            return
        hold = whole_ms(reply.get("hold"), HOLD_MS)
        pace = whole_ms(reply.get("again"), PACE_MS)
        if hold is not None:
            press.mode = "hold"
            press.next = press.at + hold / 1000
        elif pace is not None:
            press.mode = "again"
            press.pace = pace / 1000
            press.next = press.at + REPEAT_WAIT

    def edge(self, at, pad, button, action):
        key = (pad.serial, button)
        ago = self.clock() - at
        if action == "down":
            if key in self.presses:
                return
            if self.sticks is not None and self.sticks.takes(button, action):
                return
            press = Press(at)
            self.presses[key] = press
            self.lately = [when for when in self.lately if when > at - 1.0]
            if ago * 1000 > MOST_AGO_MS or len(self.lately) >= MOST_A_SECOND:
                press.mode = "lost"
                self.dropped += 1
                return
            self.lately.append(at)
            reply, unsure = self.send(pad, button, "down", ago)
            if reply is None:
                press.mode = "unsure" if unsure else "lost"
                self.dropped += 1
                return
            self.take(press, reply, "down")
            return
        press = self.presses.pop(key, None)
        if press is None or press.mode == "lost":
            return
        if action == "gone" and press.mode in ("hold", "unsure"):
            return
        self.send(pad, button, "up", ago, STOP_WAIT if self.stopping else None)

    def pad_of(self, serial):
        for pad in self.pads.values():
            if pad.serial == serial:
                return pad
        return None

    def fire(self, key, press):
        pad = self.pad_of(key[0])
        late = max(0.0, self.clock() - press.next)
        if pad is None:
            press.next = None
            return
        if press.mode == "hold":
            press.mode = "plain"
            press.next = None
            reply, unsure = self.send(pad, key[1], "held", late, HELD_WAIT)
            if reply is None and unsure:
                self.send(pad, key[1], "up", 0.0)
            self.take(press, reply, "held")
        elif press.mode == "again":
            if late * 1000 > MOST_AGO_MS:
                press.next = self.clock() + press.pace
                return
            reply, _ = self.send(pad, key[1], "again", late)
            pace = None if reply is None else whole_ms(reply.get("again"), PACE_MS)
            if reply is not None and reply.get("holding") is True:
                self.take(press, reply, "again")
            elif pace is None:
                press.mode = "plain"
                press.next = None
            else:
                press.pace = pace / 1000
                press.next = self.clock() + press.pace
        elif press.mode == "holding":
            reply, _ = self.send(pad, key[1], "alive", late)
            if reply is not None and reply.get("holding") is not True:
                press.mode = "plain"
                press.next = None
            else:
                press.next = self.clock() + ALIVE_EVERY
        else:
            press.next = None

    def tick(self, until, most=None):
        fired = 0
        while most is None or fired < most:
            due = [(press.next, key) for key, press in self.presses.items() if press.next is not None and press.next <= until]
            if not due:
                return
            _, key = min(due)
            self.fire(key, self.presses[key])
            fired += 1

    def soonest(self):
        times = [press.next for press in self.presses.values() if press.next is not None]
        return min(times + [self.scan_at])

    def handle(self, edges):
        edges.sort(key=lambda edge: edge[0])
        for at, pad, button, action in edges:
            self.tick(at)
            self.edge(at, pad, button, action)

    def woke(self):
        now, wall = self.clock(), time.time()
        jumped = (wall - self.seen[1]) - (now - self.seen[0])
        self.seen = (now, wall)
        return abs(jumped) > SLEPT

    def step(self, most=None):
        edges = []
        if self.woke():
            for pad in self.pads.values():
                pad.let_go(self.clock(), edges)
                pad.skipping = False
                pad.settle()
            if self.hub is not None:
                self.hub.drop()
        if self.clock() >= self.scan_at:
            self.scan(edges)
            self.scan_at = self.clock() + RESCAN
        busy = bool(edges)
        self.handle(edges)
        wait = 0.0 if busy else max(0.0, self.soonest() - self.clock())
        if most is not None:
            wait = min(wait, most)
        if self.sticks is not None and self.sticks.away_at is not None:
            wait = 0.0
        by_fd = {pad.fd: name for name, pad in self.pads.items()}
        watched = list(by_fd) + ([self.wake] if self.wake is not None else [])
        try:
            ready = select.select(watched, [], [], wait)[0]
        except (OSError, ValueError):
            ready = list(by_fd)
        edges = []
        gone = []
        for fd in ready:
            if fd == self.wake:
                try:
                    os.read(fd, 64)
                except OSError:
                    pass
                continue
            name = by_fd[fd]
            try:
                data = os.read(fd, READ_BYTES)
            except BlockingIOError:
                continue
            except OSError:
                gone.append(name)
                continue
            if not data:
                gone.append(name)
                continue
            edges.extend(self.pads[name].feed(data, self.clock))
            if self.sticks is not None:
                self.sticks.see(self.pads[name])
        for name in gone:
            self.lose(name, edges)
            self.scan_at = 0.0
        if self.sticks is not None:
            self.sticks.back()
            self.sticks.look(self.pads.values())
        self.handle(edges)
        if not edges:
            self.tick(self.clock(), 1)

    def stop(self):
        self.stopping = True
        self.say = lambda words: None
        edges = []
        for name in list(self.pads):
            self.lose(name, edges)
        self.handle(edges)
        self.presses.clear()
        self.hub.drop()
        if self.teller is not None and self.teller.thread.is_alive():
            self.teller.stop()
        if self.sticks is not None and self.sticks.thread.is_alive():
            self.sticks.stop()

    def run(self, cable=None):
        reader, writer = os.pipe()
        os.set_blocking(reader, False)
        os.set_blocking(writer, False)
        if self.teller is not None:
            self.teller.thread.start()
        if self.sticks is not None:
            self.sticks.thread.start()
        self.wake = reader
        signal.set_wakeup_fd(writer, warn_on_full_buffer=False)

        def asked(number, frame):
            self.stopping = True

        signal.signal(signal.SIGTERM, asked)
        signal.signal(signal.SIGINT, asked)
        signal.signal(signal.SIGHUP, asked)
        reading = None
        if cable is not None:
            reading = threading.Thread(target=cable.run, daemon=True)
            reading.start()
        try:
            while not self.stopping:
                self.step()
        finally:
            if cable is not None:
                cable.stop()
            self.stop()
            if reading is not None:
                reading.join(STOP_WAIT)


class Watcher(Service):
    def __init__(self, devices, say=None):
        super().__init__(devices, None, say=say)
        self.refused = False

    def open(self, name, label):
        before = len(self.pads)
        quiet = self.say
        self.say = lambda words: None
        try:
            super().open(name, label)
        finally:
            self.say = quiet
        if len(self.pads) > before:
            pad = self.pads[name]
            self.say("Controller %d: %s (%s)" % (pad.serial, pad.label or "no name", pad.shape()))
        elif name in self.shut:
            self.refused = True

    def lose(self, name, edges):
        pad = self.pads.get(name)
        quiet = self.say
        self.say = lambda words: None
        try:
            super().lose(name, edges)
        finally:
            self.say = quiet
        if pad is not None:
            self.say("Controller %d has gone." % pad.serial)

    def edge(self, at, pad, button, action):
        self.say("%s %s%s" % (button, "up" if action == "gone" else action, "" if pad.serial == 1 else " (controller %d)" % pad.serial))

    def tick(self, until, most=None):
        return

    def stop(self):
        for name in list(self.pads):
            try:
                os.close(self.pads.pop(name).fd)
            except OSError:
                pass


def the_devices():
    root = os.environ.get("HOME_HUB_PAD_ROOT", "")
    return MadeUpDevices(root) if root else Devices()


def token_file():
    return os.environ.get("HOME_HUB_PAD_TOKEN", "") or os.path.join(os.path.expanduser("~"), ".local", "state", "home-hub", "pad", "token")


def the_hub():
    return Hub(os.environ.get("HOME_HUB_PAD_HUB", "") or "http://localhost", token_file())


def run():
    try:
        hub = the_hub()
    except ValueError:
        print("HOME_HUB_PAD_HUB must be http://localhost or http://127.0.0.1, with a port or without.", file=sys.stderr)
        return 2
    service = Service(the_devices(), hub)
    service.teller = Teller(the_hub())
    service.sticks = Sticks(the_hub())
    print("Waiting for game controllers.", flush=True)
    service.run(Cable(the_devices(), the_hub()))
    return 0


def watch():
    watcher = Watcher(the_devices())
    print("Press the buttons on your controller. Ctrl+C stops. Each line is a button's name, with down or up.", flush=True)
    stopping = []
    signal.signal(signal.SIGINT, lambda number, frame: stopping.append(1))
    signal.signal(signal.SIGTERM, lambda number, frame: stopping.append(1))
    told = False
    try:
        while not stopping:
            watcher.step(0.5)
            if watcher.refused and not watcher.pads:
                print("A game controller is plugged in, but your login can't read it: only root and the input group can.", file=sys.stderr)
                return 3
            if not watcher.pads and not told:
                told = True
                print("No game controller is plugged in yet. If yours is, try another cable: some only charge.", flush=True)
    finally:
        watcher.stop()
    return 0


def keep_token(path, token):
    folder = os.path.dirname(path)
    os.makedirs(folder, mode=0o700, exist_ok=True)
    os.chmod(folder, 0o700)
    spare = os.path.join(folder, ".token.%s" % secrets.token_hex(6))
    fd = os.open(spare, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
    try:
        os.write(fd, (token + "\n").encode("ascii"))
        os.fsync(fd)
    finally:
        os.close(fd)
    try:
        os.chmod(spare, 0o600)
        os.replace(spare, path)
    except OSError:
        os.unlink(spare)
        raise


def join(wait=125.0, pace=2.0):
    try:
        return joining(wait, pace)
    except KeyboardInterrupt:
        print("\nStopped, so nothing was joined. If the phone still shows the code, leave it: it goes by itself within 2 minutes.", file=sys.stderr)
        return 130


def joining(wait, pace):
    key = sys.stdin.readline(4096).strip()
    if not key:
        print("No API_TOKEN in api/.env, so the hub can't be asked.", file=sys.stderr)
        return 1
    try:
        hub = the_hub()
    except ValueError:
        print("HOME_HUB_PAD_HUB must be http://localhost or http://127.0.0.1, with a port or without.", file=sys.stderr)
        return 2
    kept = hub.token()
    if kept is not None:
        status, data, _ = hub.ask("GET", "/gadgets/mine", None, kept, 5.0)
        if status == 200 and data is not None:
            name = clean(str(data.get("name", "")))
            print("This server's pad has already joined the hub%s, so nothing was changed and its buttons stay as you set them." % (" as " + name if name else ""), flush=True)
            print("To join it afresh, remove it on your phone first (House, then Gadgets, then Remove), and run this again.", flush=True)
            hub.drop()
            return 0
        if wrong_door(status, data):
            print("This server's pad has already joined the hub, but the hub won't take its token over http://localhost, so nothing was changed. Joining again wouldn't help: it would only make a second pad.", file=sys.stderr)
            print("What to check: bash host/pad.sh status", file=sys.stderr)
            print("To join it afresh all the same, remove it on your phone first (House, then Gadgets, then Remove), and run this again.", file=sys.stderr)
            hub.drop()
            return 1
    status, data, _ = hub.ask("POST", "/gadgets/pair/ask", {"kind": "pad", "name": "Game pad"}, key, 5.0)
    if status is None:
        print("The hub can't be reached. Is it up? docker compose ps api", file=sys.stderr)
        return 1
    if status == 404:
        print("This hub has no Gadgets yet. Put the pad batch in first, then try again.", file=sys.stderr)
        return 1
    if status in (401, 403):
        print("The hub refused the API_TOKEN in api/.env.", file=sys.stderr)
        return 1
    ask = data.get("ask") if data else None
    code = data.get("code") if data else None
    secret = data.get("secret") if data else None
    if status != 200 or not all(isinstance(part, str) for part in (ask, code, secret)) or not code_shape.match(code) or not part_shape.match(ask) or not part_shape.match(secret):
        why = why_of(data) if status in (409, 423) else ""
        print("The hub wouldn't start a join%s" % (": " + why + "." if why else " (it answered %d)." % status), file=sys.stderr)
        return 1
    print("The code is %s." % code, flush=True)
    print("On your phone open House, then Gadgets. Check it shows %s, and tap Allow. Waiting up to 2 minutes." % code, flush=True)
    until = time.monotonic() + wait
    while time.monotonic() < until:
        time.sleep(pace)
        status, data, _ = hub.ask("POST", "/gadgets/pair/claim", {"ask": ask, "secret": secret}, key, 5.0)
        token = data.get("token") if data else None
        if status in (200, 201) and isinstance(token, str) and token_shape.match(token):
            try:
                keep_token(token_file(), token)
            except OSError:
                print("The hub said yes, but the token couldn't be kept in %s. Make that folder yours, then join again." % os.path.dirname(token_file()), file=sys.stderr)
                return 1
            print("Joined. The token is kept in %s, which only you can read. The pad service picks it up by itself." % token_file(), flush=True)
            return 0
        if status == 401:
            print("The hub refused the API_TOKEN in api/.env.", file=sys.stderr)
            return 1
        if status == 404:
            print("That join ran out, or another one was started in its place, so nothing was joined. Run it again.", file=sys.stderr)
            return 1
        if status in (200, 201, 403, 423):
            why = why_of(data) if status == 423 else ""
            print("The hub wouldn't finish the join%s Nothing was joined. Run it again." % (": " + why + "." if why else "."), file=sys.stderr)
            return 1
    print("Nobody tapped Allow in time, so nothing was joined. Run it again when your phone's in your hand.", file=sys.stderr)
    return 1


def status():
    found = candidates(the_devices())
    if found:
        print("Game controllers plugged in: %d (%s)." % (len(found), ", ".join(label or "no name" for label in found.values())))
    else:
        print("No game controller is plugged in.")
    picos = len(boards(the_devices()))
    if not picos:
        print("No Pico is on the server's USB, so no controller is on the cable.")
    path = token_file()
    try:
        seen = os.lstat(path)
    except OSError:
        print("It hasn't joined the hub: there's no token in %s. Run: bash host/pad.sh join" % os.path.dirname(path))
        return 1
    if not stat.S_ISREG(seen.st_mode) or seen.st_mode & 0o077:
        print("The token file in %s isn't a plain file only you can read. Run: bash host/pad.sh join" % os.path.dirname(path))
        return 1
    try:
        hub = the_hub()
    except ValueError:
        print("HOME_HUB_PAD_HUB must be http://localhost or http://127.0.0.1, with a port or without.")
        return 2
    token = hub.token()
    if token is None:
        print("The token file doesn't hold a token. Run: bash host/pad.sh join")
        return 1
    code, data, _ = hub.ask("GET", "/gadgets/mine", None, token, 5.0)
    if code is None:
        print("It has a token, but the hub can't be reached to check it.")
        return 1
    if code == 200 and data is not None:
        name = clean(str(data.get("name", "")))
        print("The hub knows it%s." % (" as " + name if name else ""))
        cabled = data.get("cable")
        names = [clean(str(one)) for one in cabled] if isinstance(cabled, list) else []
        if names:
            print("On the cable: %s. Its presses come that way, not over Wi-Fi." % ", ".join(names))
        elif picos:
            print("A Pico is on the server's USB, but no controller is on the cable: the hub hasn't heard from one that way in the last 20 seconds. A Pico that isn't this hub's controller is left alone. If it is the controller, take its lead out, put it back in, wait 15 seconds and run this again.")
        return 0
    if wrong_door(code, data):
        print("The hub has its token, but won't take it over http://localhost: Caddy didn't tell the hub this came from the server itself, so no press gets through.")
        print("Check TRUSTED_PROXY in api/.env is caddy or isn't there, then: docker compose up -d caddy api")
        print("If it still says this, paste what this prints into a chat (it names no address): docker compose logs api | grep 'plain http' | tail -n 1")
        return 1
    if code in (401, 403):
        print("The hub refuses its token. Run: bash host/pad.sh join")
        return 1
    print("The hub answered %d, so it may not have Gadgets yet." % code)
    return 1


def main(argv):
    if len(argv) != 2 or argv[1] not in ("run", "watch", "join", "status"):
        print("Usage: home-hub-pad run, or from ~/docker: bash host/pad.sh join|watch|status", file=sys.stderr)
        return 2
    return {"run": run, "watch": watch, "join": join, "status": status}[argv[1]]()


if __name__ == "__main__":
    sys.exit(main(sys.argv))
