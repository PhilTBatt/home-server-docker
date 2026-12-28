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


def command(codes):
    bus.writeto(ADDRESS, b"\x00" + bytes(codes))


def draw():
    global lit
    if not lit:
        command(BOTH + (SH1106 if shift else SSD1306))
    row[0] = 0x40
    for page in range(HIGH // 8):
        if lit and shown[page * WIDE:(page + 1) * WIDE] == buffer[page * WIDE:(page + 1) * WIDE]:
            continue
        command((0xB0 | page, shift & 0x0F, 0x10 | (shift >> 4)))
        for at in range(page * WIDE, (page + 1) * WIDE, PIECE):
            row[1:] = buffer[at:at + PIECE]
            bus.writeto(ADDRESS, row)
    if not lit:
        command((0xAF,))
        lit = True
    shown[:] = buffer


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


def start(the_link, the_mine):
    global link, mine, bus, shift
    link = the_link
    mine = the_mine
    if "bus0" not in mine:
        mine["bus0"] = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
    bus = mine["bus0"]
    shifted = mine.get("options", {}).get("shifted", False)
    shift = 2 if shifted else 0
    mine.setdefault("heard", []).append(hear)
    write(mine.get("name", "Ready"))
    print("small screen at", hex(ADDRESS), "as an SH1106" if shifted else "as an SSD1306")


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
