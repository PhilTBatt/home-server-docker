#!/usr/bin/python3

import fcntl
import http.client
import json
import os
import re
import secrets
import select
import signal
import stat
import struct
import sys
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
MOST_A_SECOND = 40
READ_BYTES = EVENT.size * 128
SLEPT = 5.0
PACE_MS = (50, 5000)
HOLD_MS = (100, 5000)

event_name = re.compile(r"^event[0-9]{1,4}$")
hub_address = re.compile(r"^http://(localhost|127\.0\.0\.1)(:([0-9]{1,5}))?$")
token_shape = re.compile(r"^[A-Za-z0-9_-]{43}$")
code_shape = re.compile(r"^[0-9]{4}$")
part_shape = re.compile(r"^[A-Za-z0-9_-]{1,128}$")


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

    def right_kind(self, mode):
        return stat.S_ISCHR(mode)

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

    def right_kind(self, mode):
        return stat.S_ISFIFO(mode)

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
        if looks_like_pad(keys, rel):
            found[name] = clean(text_of(os.path.join(base, "name"), 512))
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
    def __init__(self, address, token_path):
        match = hub_address.match(address)
        if not match:
            raise ValueError("the hub's address must be this machine")
        self.host = match.group(1)
        self.port = int(match.group(3) or 80)
        self.token_path = token_path
        self.link = None
        self.kept = (None, None)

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
                if attempt == 0 and reused and stale:
                    continue
                return None, None, sent
        return None, None, sent


def wrong_door(status, data):
    return status == 401 and data is not None and data.get("door") in DOORS


def why_of(data):
    return clean(str(data.get("error", ""))) if data else ""


def whole_ms(value, bounds):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return None
    return int(min(max(value, bounds[0]), bounds[1]))


class Press:
    def __init__(self, at):
        self.at = at
        self.mode = "plain"
        self.next = None
        self.pace = None


class Service:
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
        except (OSError, ValueError):
            try:
                os.close(fd)
            except OSError:
                pass
            return
        self.shut.discard(name)
        self.say("A game controller is plugged in. %d now." % len(self.pads))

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
        try:
            os.close(pad.fd)
        except OSError:
            pass
        self.say("A game controller has gone. %d now." % len(self.pads))

    def scan(self, edges):
        found = candidates(self.devices)
        for name in list(self.pads):
            if name not in found:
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
        for name in gone:
            self.lose(name, edges)
            self.scan_at = 0.0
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

    def run(self):
        reader, writer = os.pipe()
        os.set_blocking(reader, False)
        os.set_blocking(writer, False)
        self.wake = reader
        signal.set_wakeup_fd(writer, warn_on_full_buffer=False)

        def asked(number, frame):
            self.stopping = True

        signal.signal(signal.SIGTERM, asked)
        signal.signal(signal.SIGINT, asked)
        signal.signal(signal.SIGHUP, asked)
        try:
            while not self.stopping:
                self.step()
        finally:
            self.stop()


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
    print("Waiting for game controllers.", flush=True)
    service.run()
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
            print("To join it afresh, remove it on your phone first (More, then Gadgets, then Remove), and run this again.", flush=True)
            hub.drop()
            return 0
        if wrong_door(status, data):
            print("This server's pad has already joined the hub, but the hub won't take its token over http://localhost, so nothing was changed. Joining again wouldn't help: it would only make a second pad.", file=sys.stderr)
            print("What to check: bash host/pad.sh status", file=sys.stderr)
            print("To join it afresh all the same, remove it on your phone first (More, then Gadgets, then Remove), and run this again.", file=sys.stderr)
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
    print("On your phone open More, then Gadgets. Check it shows %s, and tap Allow. Waiting up to 2 minutes." % code, flush=True)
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
