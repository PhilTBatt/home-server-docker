import time

from machine import PWM, SPI, Pin

WIDTH = 240
HEIGHT = 240
LEFT = 4
BLACK = b"\x00\x00"
WHITE = b"\xff\xff"
GREY = b"\x84\x10"
BLUE = b"\x2b\xdf"
AMBER = b"\xfd\xa0"
FONT = (
    b"\x00\x00\x00\x00\x00\x00\x00\x5f\x00\x00\x00\x07\x00\x07\x00\x14\x7f\x14\x7f\x14\x24\x2a\x7f\x2a\x12\x23\x13\x08\x64\x62\x36\x49\x55\x22\x50\x00\x05\x03\x00\x00"
    b"\x00\x1c\x22\x41\x00\x00\x41\x22\x1c\x00\x14\x08\x3e\x08\x14\x08\x08\x3e\x08\x08\x00\x50\x30\x00\x00\x08\x08\x08\x08\x08\x00\x60\x60\x00\x00\x20\x10\x08\x04\x02"
    b"\x3e\x51\x49\x45\x3e\x00\x42\x7f\x40\x00\x42\x61\x51\x49\x46\x21\x41\x45\x4b\x31\x18\x14\x12\x7f\x10\x27\x45\x45\x45\x39\x3c\x4a\x49\x49\x30\x01\x71\x09\x05\x03"
    b"\x36\x49\x49\x49\x36\x06\x49\x49\x29\x1e\x00\x36\x36\x00\x00\x00\x56\x36\x00\x00\x08\x14\x22\x41\x00\x14\x14\x14\x14\x14\x00\x41\x22\x14\x08\x02\x01\x51\x09\x06"
    b"\x32\x49\x79\x41\x3e\x7e\x11\x11\x11\x7e\x7f\x49\x49\x49\x36\x3e\x41\x41\x41\x22\x7f\x41\x41\x22\x1c\x7f\x49\x49\x49\x41\x7f\x09\x09\x09\x01\x3e\x41\x49\x49\x7a"
    b"\x7f\x08\x08\x08\x7f\x00\x41\x7f\x41\x00\x20\x40\x41\x3f\x01\x7f\x08\x14\x22\x41\x7f\x40\x40\x40\x40\x7f\x02\x0c\x02\x7f\x7f\x04\x08\x10\x7f\x3e\x41\x41\x41\x3e"
    b"\x7f\x09\x09\x09\x06\x3e\x41\x51\x21\x5e\x7f\x09\x19\x29\x46\x46\x49\x49\x49\x31\x01\x01\x7f\x01\x01\x3f\x40\x40\x40\x3f\x1f\x20\x40\x20\x1f\x3f\x40\x38\x40\x3f"
    b"\x63\x14\x08\x14\x63\x07\x08\x70\x08\x07\x61\x51\x49\x45\x43\x00\x7f\x41\x41\x00\x02\x04\x08\x10\x20\x00\x41\x41\x7f\x00\x04\x02\x01\x02\x04\x40\x40\x40\x40\x40"
    b"\x00\x01\x02\x04\x00\x20\x54\x54\x54\x78\x7f\x48\x44\x44\x38\x38\x44\x44\x44\x20\x38\x44\x44\x48\x7f\x38\x54\x54\x54\x18\x08\x7e\x09\x01\x02\x0c\x52\x52\x52\x3e"
    b"\x7f\x08\x04\x04\x78\x00\x44\x7d\x40\x00\x20\x40\x44\x3d\x00\x7f\x10\x28\x44\x00\x00\x41\x7f\x40\x00\x7c\x04\x18\x04\x78\x7c\x08\x04\x04\x78\x38\x44\x44\x44\x38"
    b"\x7c\x14\x14\x14\x08\x08\x14\x14\x18\x7c\x7c\x08\x04\x04\x08\x48\x54\x54\x54\x20\x04\x3f\x44\x40\x20\x3c\x40\x40\x20\x7c\x1c\x20\x40\x20\x1c\x3c\x40\x30\x40\x3c"
    b"\x44\x28\x10\x28\x44\x0c\x50\x50\x50\x3c\x44\x64\x54\x4c\x44\x00\x08\x36\x41\x00\x00\x00\x7f\x00\x00\x00\x41\x36\x08\x00\x08\x04\x08\x10\x08"
)


def fit(words, big, most):
    return big if len(words) <= most else big - 1


def lines(words, most):
    out = []
    line = ""
    for word in words.split():
        word = word[:most]
        if line and len(line) + 1 + len(word) > most:
            out.append(line)
            line = word
        else:
            line = line + " " + word if line else word
    if line:
        out.append(line)
    return out


class Screen:
    def __init__(self):
        self.spi = SPI(1, baudrate=40000000, polarity=0, phase=0, sck=Pin(10), mosi=Pin(11))
        self.cs = Pin(9, Pin.OUT, value=1)
        self.dc = Pin(8, Pin.OUT, value=1)
        self.rst = Pin(12, Pin.OUT, value=1)
        self.light = PWM(Pin(13))
        self.light.freq(1000)
        self.light.duty_u16(0)
        self.row = bytearray(WIDTH * 2)
        self.blanks = {}
        self.rst.value(0)
        time.sleep_ms(10)
        self.rst.value(1)
        time.sleep_ms(120)
        self.tell(0x11)
        time.sleep_ms(120)
        self.tell(0x3A, b"\x55")
        self.tell(0x36, b"\x70")
        self.tell(0x21)
        self.tell(0x13)
        self.tell(0x29)

    def tell(self, command, data=None):
        self.cs.value(0)
        self.dc.value(0)
        self.spi.write(bytes((command,)))
        self.dc.value(1)
        if data:
            self.spi.write(data)
        self.cs.value(1)

    def bright(self, percent):
        self.light.duty_u16(65535 * percent // 100)

    def sleep(self):
        self.bright(0)
        self.tell(0x28)
        self.tell(0x10)

    def wake(self):
        self.tell(0x11)
        time.sleep_ms(120)
        self.tell(0x29)

    def blank(self, paper):
        found = self.blanks.get(paper)
        if found is None:
            found = paper * WIDTH
            self.blanks[paper] = found
        return found

    def band(self, y, height, words, size, ink, paper):
        tall = 8 * size
        above = (height - tall) // 2 if words else height
        blank = self.blank(paper)
        self.tell(0x2A, bytes((0, 0, 0, WIDTH - 1)))
        self.tell(0x2B, bytes((0, y, 0, y + height - 1)))
        self.tell(0x2C)
        self.cs.value(0)
        write = self.spi.write
        for _ in range(above):
            write(blank)
        if words:
            row = self.row
            inks = ink * size
            wide = 2 * size
            for bit in range(7):
                row[:] = blank
                mask = 1 << bit
                spot = LEFT * 2
                for letter in words:
                    if spot + 10 * size > WIDTH * 2:
                        break
                    at = (ord(letter) - 32) * 5
                    if at < 0 or at > 470:
                        at = 155
                    for column in range(5):
                        if FONT[at + column] & mask:
                            here = spot + column * wide
                            row[here:here + wide] = inks
                    spot += 6 * wide
                for _ in range(size):
                    write(row)
            for _ in range(height - above - 7 * size):
                write(blank)
        self.cs.value(1)
