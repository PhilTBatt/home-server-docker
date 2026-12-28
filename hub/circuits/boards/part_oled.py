import time

import framebuf
from machine import I2C, Pin

ADDRESS = 0x3C
WIDE = 128
HIGH = 64
SHOW_MS = 20000
TRIES = 3
PAUSE_MS = 5
OWED_MS = 1000
PIECE = 16
BOTH = (0xAE, 0xD5, 0x80, 0xA8, 0x3F, 0xD3, 0x00, 0x40, 0xA1, 0xC8, 0xDA, 0x12, 0x81, 0x7F, 0xD9, 0xF1, 0xDB, 0x30, 0xA4, 0xA6)
SSD1306 = (0x20, 0x02, 0x8D, 0x14)
SH1106 = (0xAD, 0x8B)
SIZES = ((3, 3), (2, 2), (1, 2), (1, 1))
SMALL = 9
UNDER = 3
SPACE = 3

link = None
mine = None
bus = None
shift = 0
lit = False
until = 0
owed = None
given = 0
buffer = bytearray(WIDE * HIGH // 8)
canvas = framebuf.FrameBuffer(buffer, WIDE, HIGH, framebuf.MONO_VLSB)
shown = bytearray(len(buffer))
row = bytearray(PIECE + 1)
letter = bytearray(8)
glyph = framebuf.FrameBuffer(letter, 8, 8, framebuf.MONO_VLSB)
strokes = {}


def command(codes):
    bus.writeto(ADDRESS, b"\x00" + bytes(codes))


def send(whole=True):
    row[0] = 0x40
    for page in range(HIGH // 8):
        if not whole and shown[page * WIDE:(page + 1) * WIDE] == buffer[page * WIDE:(page + 1) * WIDE]:
            continue
        command((0xB0 | page, shift & 0x0F, 0x10 | (shift >> 4)))
        for at in range(page * WIDE, (page + 1) * WIDE, PIECE):
            row[1:] = buffer[at:at + PIECE]
            bus.writeto(ADDRESS, row)
    shown[:] = buffer


def draw():
    global lit
    if not lit:
        command(BOTH + (SH1106 if shift else SSD1306))
    send(not lit)
    if not lit:
        command((0xAF,))
        lit = True


def show(owing=False):
    global lit, until, owed, given
    now = time.ticks_ms()
    if not owing:
        given = time.ticks_add(now, SHOW_MS)
    for left in range(TRIES - 1, -1, -1):
        try:
            draw()
            owed = None
            until = time.ticks_add(time.ticks_ms(), SHOW_MS)
            return
        except OSError as problem:
            lit = False
            if left:
                time.sleep_ms(PAUSE_MS)
            elif not owing:
                print("the small screen didn't answer:", problem)
    owed = time.ticks_add(now, OWED_MS) if time.ticks_diff(given, now) > 0 else None


def glass(faint=False):
    command(BOTH[1:] + (SH1106 if shift else SSD1306) + ((0x81, 0x00) if faint else ()))
    send()
    command((0xAF,))


def dark():
    command((0xAE,))


def plain(text):
    return "".join(one if 32 <= ord(one) < 127 else "'" if ord(one) == 8217 else "?" for one in str(text))


def big(text, x, y, scale):
    for one in text:
        glyph.fill(0)
        glyph.text(one, 0, 0, 1)
        for across in range(8):
            for down in range(8):
                if glyph.pixel(across, down):
                    canvas.fill_rect(x + across * scale, y + down * scale, scale, scale, 1)
        x += 8 * scale


def wrap(text, most):
    lines = []
    line = ""
    for word in text.split(" "):
        while len(word) > most:
            if line:
                lines.append(line)
                line = ""
            lines.append(word[:most])
            word = word[most:]
        if line and len(line) + 1 + len(word) > most:
            lines.append(line)
            line = word
        else:
            line = line + " " + word if line else word
    if line:
        lines.append(line)
    return lines


def write(text):
    text = plain(text)
    canvas.fill(0)
    lines = wrap(text, 8)
    if len(lines) <= 4:
        top = (HIGH - 16 * len(lines)) // 2
        for n, line in enumerate(lines):
            big(line, (WIDE - 16 * len(line)) // 2, top + 16 * n, 2)
    else:
        for n, line in enumerate(wrap(text, 16)[:8]):
            canvas.text(line, 0, 8 * n, 1)
    show()


def stroke(one):
    if one not in strokes:
        glyph.fill(0)
        glyph.text(one, 0, 0, 1)
        first, last = 0, 8
        while first < 8 and not letter[first]:
            first += 1
        while last > first and not letter[last - 1]:
            last -= 1
        strokes[one] = bytes(letter[first:last]) if last > first else bytes(SPACE)
    return strokes[one]


def across(text):
    return sum(len(stroke(one)) + 1 for one in text) - 1


def lined(text, most, whole=True):
    lines = []
    line = ""
    for word in text.split():
        if across(word) > most:
            if whole:
                return None
            while across(word) > most:
                word = word[:-1]
        longer = line + " " + word if line else word
        if across(longer) <= most:
            line = longer
        else:
            lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines


def put(line, y, wide, high):
    x = (WIDE - across(line) * wide) // 2
    for one in line:
        for column in stroke(one):
            for down in range(8):
                if column >> down & 1:
                    canvas.fill_rect(x, y + down * high, wide, high, 1)
            x += wide
        x += wide


def page(title, under=""):
    canvas.fill(0)
    small = lined(plain(under), WIDE, False)[:UNDER]
    room = HIGH - (SMALL * len(small) + 3 if small else 0)
    for wide, high in SIZES:
        lines = lined(plain(title), WIDE // wide, high > 1)
        most = (room + high) // (9 * high)
        if lines is not None and (len(lines) <= most or high == 1):
            break
    lines = lines[:most]
    y = (room - 9 * high * len(lines) + high) // 2
    for line in lines:
        put(line, y, wide, high)
        y += 9 * high
    y = HIGH - SMALL * len(small) + 1
    for line in small:
        put(line, y, 1, 1)
        y += SMALL


def level(text, percent):
    percent = max(0, min(100, int(percent)))
    canvas.fill(0)
    canvas.text(plain(text)[:16], 0, 0, 1)
    number = "%d%%" % percent
    big(number, (WIDE - 32 * len(number)) // 2, 14, 4)
    canvas.rect(0, 52, WIDE, 12, 1)
    canvas.fill_rect(2, 54, (WIDE - 4) * percent // 100, 8, 1)
    show()


def hear(action, reply):
    if reply is None:
        write(link.said())
        return
    said = reply.get("said")
    if not said:
        return
    if reply.get("level") is not None:
        level(said, reply["level"])
    else:
        write(said)


def fit(the_mine):
    global mine, bus, shift
    mine = the_mine
    if "bus0" not in mine:
        mine["bus0"] = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
    bus = mine["bus0"]
    shift = 2 if mine.get("options", {}).get("shifted", False) else 0


def start(the_link, the_mine):
    global link
    link = the_link
    fit(the_mine)
    mine.setdefault("heard", []).append(hear)
    write(mine.get("name", "Ready"))
    print("small screen at", hex(ADDRESS), "as an SH1106" if shift else "as an SSD1306")


def rest():
    write("Updating")


def step(now):
    global lit, until
    if owed is not None and time.ticks_diff(now, owed) >= 0:
        show(True)
    if lit and time.ticks_diff(now, until) >= 0:
        try:
            command((0xAE,))
            lit = False
        except OSError:
            until = time.ticks_add(now, 1000)
