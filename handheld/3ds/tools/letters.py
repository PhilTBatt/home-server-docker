import io
import struct
import sys

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

fonts, out = sys.argv[1], sys.argv[2]
latin = [*range(32, 127), *range(160, 256), 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026]
sizes = [("sora-latin-500-normal.woff2", 11, latin), ("sora-latin-600-normal.woff2", 14, latin), ("sora-latin-600-normal.woff2", 21, latin)]


def opened(name, size):
    font = TTFont(f"{fonts}/{name}")
    font.flavor = None
    held = io.BytesIO()
    font.save(held)
    held.seek(0)
    return ImageFont.truetype(held, size), set(font.getBestCmap())


data = b"HHL1"
for name, size, codes in sizes:
    font, has = opened(name, size)
    rise, fall = font.getmetrics()
    table, dots = b"", b""
    for code in codes:
        if code not in has:
            continue
        letter = chr(code)
        left, top, right, bottom = font.getbbox(letter)
        wide, tall = max(0, right - left), max(0, bottom - top)
        picture = Image.new("L", (wide or 1, tall or 1))
        ImageDraw.Draw(picture).text((-left, -top), letter, font=font, fill=255)
        values = [round(one / 17) for one in picture.tobytes()] if wide and tall else []
        packed = bytes((values[i] | (values[i + 1] << 4 if i + 1 < len(values) else 0)) for i in range(0, len(values), 2))
        table += struct.pack("<HHBBbBBB", code, len(dots), wide, tall, left, round(font.getlength(letter)) + (1 if code == 32 else 0), max(0, top), 0)
        dots += packed
    if len(dots) > 65535:
        sys.exit("too many dots for one size")
    data += struct.pack("<BBHI", rise + fall, rise, len(table) // 10, len(dots)) + table + dots
open(out, "wb").write(data)
print(len(data), "bytes")
