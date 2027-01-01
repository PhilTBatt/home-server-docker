import math
import time

from drive_mix import bend, clamp

ADDRESS = 0x52
PLUS = 0x53
GYROS = (0x68, 0x69)
GYRO_IDS = (0x68, 0x70, 0x71, 0x72, 0x73, 0x98)
REST_US = 400
PLUS_REST_MS = 3
WAKE_MS = 20
RETRY_MS = 500
LOST_MS = 100
LEVEL_MS = 1000
LEAST = 8
DEAD = 4
FULL = 35
OTHER_WAY = 60
STICK_DEAD = 10
STICK_FULL = 75
STILL = 10
TURNING = 200
PLUS_STILL = 8063
PLUS_SLOW = 13.768
PLUS_FAST = PLUS_SLOW * 440 / 2000
GYRO_SCALE = 65.5
LEARN_FROM = 15
LEARNT = 1500
LEARN_KEEP = 12000
BOTH_WAYS = 0.1
MENU_MS = 1000
PUSHED = 0.5
LET_GO = 0.3
OLD_TAP_MS = 1500
LONG_AGO = 1 << 29
SWAP, MENU, SLOWER, FASTER = 1, 2, 4, 8
SETTLE_MS = 25
TAP_MS = 10
MOST_WAITING = 3
BOTH_MS = 120
DRAW_MS = 20
DRAW_MOST = 200
DRAW_GAP_MS = 300


def since(now, then):
    gone = time.ticks_diff(now, then)
    return gone if gone >= 0 else LONG_AGO


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def unit(a):
    size = math.sqrt(dot(a, a))
    return [one / size for one in a] if size > 0 else [0, 0, 1]


def without(a, along):
    much = dot(a, along)
    return [a[n] - much * along[n] for n in range(3)]


class Level:
    def __init__(self, up):
        self.up = unit(up)
        right = without([1, 0, 0], self.up)
        if dot(right, right) > 0.1:
            self.right = unit(right)
            self.ahead = cross(self.up, self.right)
        else:
            self.ahead = unit(without([0, 1, 0], self.up))
            self.right = cross(self.ahead, self.up)

    def tilt(self, up):
        high = dot(up, self.up)
        return math.degrees(math.atan2(-dot(up, self.ahead), high)), math.degrees(math.atan2(-dot(up, self.right), high))


class Axis:
    def __init__(self):
        self.sums = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
        self.much = 0
        self.up = None

    def learn(self, level, tilted, turned, ms):
        if dot(tilted, tilted) < LEARN_FROM * LEARN_FROM:
            return
        share = ms / 1000
        self.much += dot(tilted, tilted) * share
        keep = min(1, LEARN_KEEP / self.much)
        self.much *= keep
        for row in range(3):
            self.sums[row] = [(self.sums[row][n] + tilted[row] * turned[n] * share) * keep for n in range(3)]
        if self.much < LEARNT:
            return
        a, b, c = self.sums
        found = [cross(b, c), cross(c, a), cross(a, b)]
        up = [dot(level, [found[row][n] for row in range(3)]) for n in range(3)]
        if math.sqrt(dot(up, up)) > BOTH_WAYS * self.much * self.much / 4:
            self.up = unit(up)


class Nunchuk:
    def __init__(self, bus):
        self.bus = bus
        self.there = False
        self.heard = False
        self.plus = False
        self.gyro = None
        self.due = time.ticks_ms()
        self.six = bytearray(6)
        self.fourteen = bytearray(14)
        self.forget()

    def forget(self):
        self.level = None
        self.x = self.y = 0
        self.c = self.z = self.free = False
        self.felt = False, False
        self.up = None
        self.turned = None
        self.own_up = None
        self.axis = Axis()
        self.sums = [0] * 8
        self.count = 0
        self.turns = 0
        self.middle = (128, 128)
        self.still = (0, 0, 0)
        self.last = None

    def say(self, address, data):
        self.bus.writeto(address, data)

    def answers(self, address, data):
        try:
            self.say(address, data)
            return True
        except OSError:
            return False

    def wake(self):
        self.answers(ADDRESS, b"\xf0\x55")
        time.sleep_ms(WAKE_MS)
        plain = self.answers(ADDRESS, b"\xfb\x00")
        self.plus = self.answers(PLUS, b"\xf0\x55")
        if self.plus:
            time.sleep_ms(WAKE_MS)
            self.plus = self.answers(PLUS, b"\xfe\x05")
            time.sleep_ms(WAKE_MS)
        self.gyro = None if self.plus or not plain else self.find_gyro()
        return plain or self.plus

    def find_gyro(self):
        for address in GYROS:
            try:
                if self.bus.readfrom_mem(address, 0x75, 1)[0] not in GYRO_IDS:
                    continue
                self.say(address, b"\x6b\x00")
                self.say(address, b"\x1b\x08")
                self.say(address, b"\x1a\x03")
                return address
            except OSError:
                pass
        return None

    def report(self):
        six = self.six
        self.say(ADDRESS, b"\x00")
        time.sleep_us(REST_US)
        self.bus.readfrom_into(ADDRESS, six)
        if all(one == 0xFF for one in six) or not any(six):
            return None
        if self.plus and six[5] & 2:
            return "turn"
        if self.plus:
            tilt = six[2] << 2 | (six[5] >> 3) & 2, six[3] << 2 | (six[5] >> 4) & 2, (six[4] & 0xFE) << 2 | (six[5] >> 5) & 6
            held = six[5] >> 2
        else:
            tilt = six[2] << 2 | (six[5] >> 2) & 3, six[3] << 2 | (six[5] >> 4) & 3, six[4] << 2 | six[5] >> 6
            held = six[5]
        if not all(0 < one < 1020 for one in tilt):
            return None
        self.raw = six[0], six[1], tilt[0], tilt[1], tilt[2], not held & 2, not held & 1
        return "held"

    def plus_turn(self):
        six = self.six
        slow = six[3] & 1, six[4] & 2, six[3] & 2
        counts = six[2] | (six[5] & 0xFC) << 6, six[1] | (six[4] & 0xFC) << 6, six[0] | (six[3] & 0xFC) << 6
        return [(counts[n] - PLUS_STILL) / (PLUS_SLOW if slow[n] else PLUS_FAST) for n in range(3)]

    def gyro_turn(self, share):
        self.bus.readfrom_mem_into(self.gyro, 0x3B, self.fourteen)
        words = [self.fourteen[n] << 8 | self.fourteen[n + 1] for n in range(0, 14, 2)]
        words = [one - 65536 if one & 0x8000 else one for one in words]
        self.own_up = self.toward(self.own_up, words[:3], share / 8)
        return [one / GYRO_SCALE for one in words[4:]]

    def toward(self, was, now, share):
        return list(now) if was is None else [was[n] + share * (now[n] - was[n]) for n in range(3)]

    def look(self, now):
        self.heard = False
        if not self.there:
            if time.ticks_diff(now, self.due) < 0:
                return False
            self.due = time.ticks_add(now, RETRY_MS)
            if not self.wake():
                return False
            self.there = True
            self.forget()
            now = time.ticks_ms()
            self.began = self.good = now
        ms = 10 if self.last is None else clamp(time.ticks_diff(now, self.last), 1, LOST_MS)
        self.last = now
        share = 1 - 0.8 ** (ms / 10)
        held = False
        turn = None
        try:
            for go in range(2 if self.plus else 1):
                if go:
                    time.sleep_ms(PLUS_REST_MS)
                what = self.report()
                if what == "held":
                    held = True
                elif what == "turn":
                    turn = self.plus_turn()
        except OSError:
            pass
        if self.gyro:
            try:
                turn = self.gyro_turn(share)
            except OSError:
                self.gyro = None
                self.turned = None
        self.heard = held
        if held:
            self.good = now
        elif time.ticks_diff(now, self.good) > LOST_MS:
            self.there = False
            self.due = time.ticks_add(now, RETRY_MS)
            self.forget()
            return False
        self.take(held, turn, share, ms, now)
        return True

    def feel(self):
        c, z = self.raw[5:]
        was_c, was_z = self.felt
        self.felt = c, z
        self.z = z and was_z
        self.free = not z and not was_z
        if c == was_c:
            self.c = c

    def take(self, held, turn, share, ms, now):
        if held:
            self.feel()
        if self.level is None:
            if held:
                self.count += 1
                for n in range(5):
                    self.sums[n] += self.raw[n]
            if turn:
                self.turns += 1
                for n in range(3):
                    self.sums[5 + n] += turn[n]
            if self.count >= LEAST and time.ticks_diff(now, self.began) >= LEVEL_MS:
                self.settle()
            return
        was = self.up
        if held:
            x, y, side, back, high = self.raw[:5]
            self.x = bend(x - self.middle[0], STICK_DEAD, STICK_FULL)
            self.y = bend(y - self.middle[1], STICK_DEAD, STICK_FULL)
            self.up = self.toward(was, (512 - side, 512 - back, high - 512), share)
        if turn:
            self.turned = self.toward(self.turned, [turn[n] - self.still[n] for n in range(3)], share)
        if self.plus and held and self.turned:
            new = unit(self.up)
            old = unit(was)
            moved = [math.degrees(new[n] - old[n]) * 1000 / ms for n in range(3)]
            self.axis.learn(self.level.up, cross(moved, new), self.turned, ms)

    def settle(self):
        middle = [one / self.count for one in self.sums[:5]]
        self.middle = tuple(one if 88 <= one <= 168 else 128 for one in middle[:2])
        self.up = [512 - middle[2], 512 - middle[3], middle[4] - 512]
        self.level = Level(self.up)
        if self.turns:
            self.still = tuple(one / self.turns for one in self.sums[5:])

    def again(self):
        self.level = Level(self.up)
        self.axis = Axis()

    def tilt(self):
        return self.level.tilt(unit(self.up))

    def twist(self):
        if self.turned is None:
            return 0
        up = self.axis.up if self.plus else unit(self.own_up)
        return 0 if up is None else -dot(self.turned, up)


class Drawn:
    def __init__(self):
        self.kept = bytearray(3 * DRAW_MOST)
        self.count = 0
        self.ready = False
        self.ended = 0

    def begin(self, now):
        self.count = 0
        self.ready = False
        self.due = time.ticks_add(now, DRAW_MS)
        self.sums = [0] * 4
        self.unsaid = [0] * 4
        self.last = self.shown = 0, 0, 0

    def mean(self, sums):
        side, back, high = [one / sums[3] for one in sums[:3]]
        return (512 - side) / 4, (512 - back) / 4, (high - 512) / 4 - 50

    def whole(self, felt):
        return tuple(clamp(round(one), -127, 127) for one in felt)

    def put(self, felt):
        if self.count < DRAW_MOST:
            at = 3 * self.count
            self.kept[at:at + 3] = bytes(one & 255 for one in self.whole(felt))
            self.count += 1
        self.due = time.ticks_add(self.due, DRAW_MS)

    def close(self):
        if self.sums[3]:
            self.last = self.mean(self.sums)
            self.sums = [0] * 4
            self.put(self.last)

    def add(self, raw, now):
        late = time.ticks_diff(now, self.due)
        if late > DRAW_GAP_MS:
            return False
        one = raw[2], raw[3], raw[4], 1
        if late >= 0:
            self.close()
            empty = time.ticks_diff(now, self.due) // DRAW_MS + 1
            was = self.last
            new = self.mean(one)
            for n in range(1, empty + 1):
                self.put([was[i] + (new[i] - was[i]) * n / (empty + 1) for i in range(3)])
        for sums in (self.sums, self.unsaid):
            for n in range(4):
                sums[n] += one[n]
        return True

    def full(self):
        return self.count >= DRAW_MOST

    def finish(self, now):
        self.close()
        self.ready = True
        self.ended = now

    def recent(self):
        if self.unsaid[3]:
            self.shown = self.whole(self.mean(self.unsaid))
            self.unsaid = [0] * 4
        return self.shown

    def felt(self):
        return [tuple((one ^ 128) - 128 for one in self.kept[at:at + 3]) for at in range(0, 3 * self.count, 3)]


class Held:
    def __init__(self, pad, tilts=True):
        self.pad = pad
        self.tilts = tilts
        self.drawn = Drawn()
        self.drawing = False
        self.dropped = None
        self.taps = []
        self.tapped = 0
        self.idle()

    def idle(self):
        self.go = False
        self.drive = self.slide = self.spin = self.y = 0
        self.ready = self.was_go = False
        self.free = self.was_c = False
        self.used = True
        self.speeds = False
        self.flicked = False
        self.since = self.z_at = 0
        self.after = False

    def drop(self, now):
        if self.drawing:
            self.drawing = False
            self.dropped = now
            self.after = True

    def draw(self, now):
        self.go = self.was_go = self.ready = False
        self.drive = self.slide = self.spin = self.y = 0
        self.was_c = self.free = self.speeds = self.flicked = False
        self.drawing = True
        self.dropped = None
        self.drawn.begin(now)

    def drew(self, now):
        pad = self.pad
        if pad.heard and not self.drawn.add(pad.raw, now):
            self.drop(now)
        elif not pad.c or pad.free or self.drawn.full():
            self.drawn.finish(now)
            self.drawing = False
            self.after = True
        return not self.drawing

    def tap(self, which, now):
        self.taps.append(which)
        self.tapped = now
        self.used = True

    def step(self, now):
        pad = self.pad
        if self.taps and since(now, self.tapped) > OLD_TAP_MS:
            del self.taps[:]
        if self.dropped is not None and since(now, self.dropped) > OLD_TAP_MS:
            self.dropped = None
        if not pad.look(now) or pad.level is None:
            self.drop(now)
            self.idle()
            return
        if self.drawing and not self.drew(now):
            return
        self.press(pad, now)
        if pad.free and not self.after:
            self.ready = True
        go = pad.z and self.ready
        if go and not self.was_go:
            self.z_at = now
        if go and pad.c and self.free and not self.used and time.ticks_diff(self.since, self.z_at) <= BOTH_MS:
            self.draw(now)
            self.drew(now)
            return
        if go and not self.was_go and self.tilts and max(abs(one) for one in pad.tilt()) > OTHER_WAY:
            pad.again()
        self.was_go = self.go = go
        self.y = 0 if self.speeds else pad.y
        if self.tilts:
            fore, lean = pad.tilt()
            self.drive = bend(fore, DEAD, FULL)
            self.slide = bend(lean, DEAD, FULL)
        else:
            self.drive = self.y
            self.slide = 0
        self.spin = clamp(pad.x + bend(pad.twist() if go else 0, STILL, TURNING), -1, 1)

    def press(self, pad, now):
        if not pad.c:
            if self.was_c and self.free and not self.used:
                self.tap(SWAP, now)
            self.free = True
            self.was_c = self.speeds = self.after = False
            return
        if not self.free:
            return
        if not self.was_c:
            self.was_c = True
            self.used = False
            self.flicked = False
            self.since = now
        if abs(pad.y) < LET_GO:
            self.speeds = True
            self.flicked = False
        elif self.speeds and not self.flicked and abs(pad.y) > PUSHED:
            self.flicked = True
            self.tap(FASTER if pad.y > 0 else SLOWER, now)
        if not self.used and time.ticks_diff(now, self.since) >= MENU_MS:
            self.tap(MENU, now)


class Extras:
    def __init__(self, pins, falling=None):
        self.pins = pins
        self.down = (1 << len(pins)) - 1
        self.free = 0
        self.fell = [None] * len(pins)
        self.moved = [None] * len(pins)
        self.waiting = [[] for _ in pins]
        self.asked = [0] * len(pins)
        self.stepped = None
        self.said = 0
        self.unsure = None
        if falling is not None:
            for n, pin in enumerate(pins):
                pin.irq(lambda pin, n=n: self.fall(n), falling)

    def fall(self, n):
        if not self.down >> n & 1 and self.fell[n] is None and not self.pins[n].value():
            self.fell[n] = time.ticks_ms()

    def step(self, now):
        looked = self.stepped
        away = looked is not None and since(now, looked) >= SETTLE_MS
        self.stepped = now
        for n, pin in enumerate(self.pins):
            bit = 1 << n
            fell = self.fell[n]
            if fell is not None and (self.down & bit or not away and pin.value()):
                self.fell[n] = None
                if not self.down & bit and self.moved[n] is not None and time.ticks_diff(looked, fell) >= TAP_MS:
                    self.down |= bit
                    self.moved[n] = None
                    self.press(n, fell)
            elif away and fell is not None:
                self.fell[n] = None
                self.down |= bit
                self.moved[n] = None
                self.press(n, now if time.ticks_diff(fell, now) > 0 else fell)
            if bool(self.down & bit) != bool(pin.value()):
                self.moved[n] = None
            elif self.moved[n] is None:
                self.moved[n] = now
            elif since(now, self.moved[n]) >= SETTLE_MS:
                self.moved[n] = None
                self.fell[n] = None
                self.down ^= bit
                if self.down & bit:
                    self.press(n, now)
                else:
                    self.free |= bit
            while self.waiting[n] and since(now, self.waiting[n][0]) > OLD_TAP_MS:
                self.waiting[n].pop(0)

    def press(self, n, now):
        if self.free >> n & 1 and len(self.waiting[n]) < MOST_WAITING:
            self.waiting[n].append(now)

    def one(self):
        for n, times in enumerate(self.waiting):
            if times:
                times.pop(0)
                return n + 1
        return 0

    def soon(self):
        return any(self.waiting) or bool(self.said & ~self.down)

    def busy(self):
        return bool(self.said) or self.unsure is not None

    def bits(self, now):
        if self.unsure is not None:
            for n, asked in enumerate(self.asked):
                if since(now, asked) > OLD_TAP_MS:
                    self.said &= ~(1 << n)
            return self.said
        out = 0
        for n, times in enumerate(self.waiting):
            bit = 1 << n
            if self.said & bit:
                if not times and self.down & bit:
                    out |= bit
            elif times:
                self.asked[n] = times.pop(0)
                out |= bit
        self.said = out
        return out

    def heard(self, yes, now):
        if yes or not self.said:
            self.unsure = None
        elif self.unsure is None:
            self.unsure = now

    def forget(self):
        self.said = 0
        self.unsure = None
