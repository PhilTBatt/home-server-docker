import { footprint, type Circuit, type Hole, type Part, type Wire } from "./model.js";

export type GadgetStarter = { id: string; name: string; about: string; circuit: Circuit };

const picoAt = footprint("pico", "full", "c1", 0) as Hole[];

const weatherCode = `from machine import I2C, Pin
import struct
import time

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
ADDR = 0x76 if 0x76 in i2c.scan() else 0x77


class BME280:
    def __init__(self, bus, addr):
        self.bus = bus
        self.addr = addr
        if bus.readfrom_mem(addr, 0xD0, 1)[0] != 0x60:
            raise OSError("no BME280 at " + hex(addr))
        low = bus.readfrom_mem(addr, 0x88, 26)
        high = bus.readfrom_mem(addr, 0xE1, 7)
        self.t = struct.unpack_from("<Hhh", low, 0)
        self.p = struct.unpack_from("<Hhhhhhhhh", low, 6)
        h4 = (high[3] << 4) | (high[4] & 15)
        h5 = (high[5] << 4) | (high[4] >> 4)
        h4 = h4 - 4096 if h4 > 2047 else h4
        h5 = h5 - 4096 if h5 > 2047 else h5
        self.h = (low[25], struct.unpack_from("<h", high, 0)[0], high[2], h4, h5, struct.unpack_from("<b", high, 6)[0])
        bus.writeto_mem(addr, 0xF2, b"\\x01")

    def read(self):
        self.bus.writeto_mem(self.addr, 0xF4, b"\\x25")
        time.sleep_ms(12)
        d = self.bus.readfrom_mem(self.addr, 0xF7, 8)
        raw_p = (d[0] << 12) | (d[1] << 4) | (d[2] >> 4)
        raw_t = (d[3] << 12) | (d[4] << 4) | (d[5] >> 4)
        raw_h = (d[6] << 8) | d[7]
        t1, t2, t3 = self.t
        fine = (raw_t / 16384 - t1 / 1024) * t2 + (raw_t / 131072 - t1 / 8192) ** 2 * t3
        p1, p2, p3, p4, p5, p6, p7, p8, p9 = self.p
        a = fine / 2 - 64000
        b = a * a * p6 / 32768 + a * p5 * 2
        b = b / 4 + p4 * 65536
        a = (p3 * a * a / 524288 + p2 * a) / 524288
        a = (1 + a / 32768) * p1
        pa = ((1048576 - raw_p) - b / 4096) * 6250 / a
        pa += (p9 * pa * pa / 2147483648 + pa * p8 / 32768 + p7) / 16
        h1, h2, h3, h4, h5, h6 = self.h
        w = fine - 76800
        w = (raw_h - (h4 * 64 + h5 / 16384 * w)) * (h2 / 65536 * (1 + h6 / 67108864 * w * (1 + h3 / 67108864 * w)))
        w = w * (1 - h1 * w / 524288)
        return fine / 5120, max(0, min(100, w)), pa / 100


sensor = BME280(i2c, ADDR)
print("BME280 at", hex(ADDR))

while True:
    temp, humidity, pressure = sensor.read()
    print("temp %.1f C  humidity %.0f %%  pressure %.1f hPa" % (temp, humidity, pressure))
    time.sleep(2)
`;

const lightCode = `from machine import I2C, Pin
import time

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
ADDR = 0x10
GAIN_EIGHTH = 0x1000
STEP = 0.0042 * (800 / 100) * (2 / 0.125)


def write(register, value):
    i2c.writeto_mem(ADDR, register, bytes([value & 255, value >> 8]))


def read(register):
    data = i2c.readfrom_mem(ADDR, register, 2)
    return data[0] | (data[1] << 8)


def lux():
    seen = read(4) * STEP
    return (((6.0135e-13 * seen - 9.3924e-9) * seen + 8.1488e-5) * seen + 1.0023) * seen


write(0, GAIN_EIGHTH)
time.sleep_ms(110)

while True:
    light = lux()
    print("light %.0f lux" % light, "(dark)" if light < 10 else "")
    time.sleep(1)
`;

const screenCode = `from machine import I2C, Pin
import framebuf
import time

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
ADDR = 0x3C
SHIFT = 0

buf = bytearray(1024)
screen = framebuf.FrameBuffer(buf, 128, 64, framebuf.MONO_VLSB)
ready = False


def command(*values):
    i2c.writeto(ADDR, bytes((0x00,) + values))


def draw():
    if not ready:
        command(0xAE, 0xD5, 0x80, 0xA8, 0x3F, 0xD3, 0x00, 0x40, 0x8D, 0x14, 0xA1, 0xC8)
        command(0xDA, 0x12, 0x81, 0xCF, 0xD9, 0xF1, 0xDB, 0x40, 0xA4, 0xA6, 0xAF)
    for page in range(8):
        command(0xB0 | page, SHIFT & 15, 0x10 | (SHIFT >> 4))
        i2c.writeto(ADDR, b"\\x40" + buf[page * 128:(page + 1) * 128])


def show():
    global ready
    for _ in range(3):
        try:
            draw()
            ready = True
            return
        except OSError:
            ready = False
            time.sleep_ms(5)
    print("the screen missed that: check its four wires")


count = 0
while True:
    screen.fill(0)
    screen.rect(0, 0, 128, 64, 1)
    screen.text("Home Hub", 32, 8)
    screen.text("count " + str(count), 16, 28)
    screen.fill_rect(16, 46, count % 97, 6, 1)
    show()
    print("drew", count)
    count += 1
    time.sleep_ms(500)
`;

const dialCode = `from machine import I2C, Pin
import struct
import time

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
ADDR = 0x30
NAMES = ("", "click", "double click", "long press", "let go")
led = Pin("LED", Pin.OUT)


def read():
    data = i2c.readfrom_mem(ADDR, 0, 5)
    return struct.unpack_from("<i", data, 0)[0], data[4]


start, state = read()
last = start
held = False
print("dial at", hex(ADDR))

while True:
    count, state = read()
    if count != last:
        print("turned", "right" if count > last else "left", "to", count - start)
        last = count
    if state == 1:
        led.toggle()
    if state in (1, 2, 4) or (state == 3 and not held):
        print(NAMES[state])
    held = state == 3
    time.sleep_ms(20)
`;

const power: readonly Wire[] = [
  { id: "w1", from: "j5", to: "bp5", colour: "red" },
  { id: "w2", from: "j3", to: "bn3", colour: "black" },
];

function made(parts: readonly Part[], wires: readonly Wire[], code: string): Circuit {
  return { v: 1, board: "full", parts: [{ id: "pico1", kind: "pico", at: [...picoAt] }, ...parts.map((part) => ({ ...part, at: [...part.at] }))], wires: [...power, ...wires].map((wire) => ({ ...wire })), code };
}

export const gadgetStarters: readonly GadgetStarter[] = [
  {
    id: "weather-sensor",
    name: "Weather sensor",
    about: "A BME280 on GP4 and GP5 prints temperature, humidity and air pressure every two seconds. It answers at 0x77, or 0x76 with ADDR wired to GND.",
    circuit: made(
      [{ id: "bme1", kind: "bme", at: ["a30", "a31", "a32", "a33", "a34", "a35"], value: 21, set: 0.45, count: 43 }],
      [
        { id: "w3", from: "e30", to: "bp30", colour: "red" },
        { id: "w4", from: "e31", to: "bn31", colour: "black" },
        { id: "w5", from: "b6", to: "b32", colour: "blue" },
        { id: "w6", from: "b7", to: "b33", colour: "yellow" },
      ],
      weatherCode,
    ),
  },
  {
    id: "light-meter",
    name: "Light meter",
    about: "A VEML7700 on GP4 and GP5 prints the light in lux once a second, with the maker's correction for bright light worked in.",
    circuit: made(
      [{ id: "veml1", kind: "veml", at: ["a34", "a33", "a32", "a31", "a30"], set: 0.5 }],
      [
        { id: "w3", from: "e34", to: "bp34", colour: "red" },
        { id: "w4", from: "e32", to: "bn32", colour: "black" },
        { id: "w5", from: "b7", to: "b31", colour: "yellow" },
        { id: "w6", from: "b6", to: "b30", colour: "blue" },
      ],
      lightCode,
    ),
  },
  {
    id: "small-screen",
    name: "Small screen",
    about: "Read its four letters before its first wire: if yours says GND first, tap it and pick that order. A small OLED on GP4 and GP5 that counts.",
    circuit: made(
      [{ id: "oled1", kind: "oled", at: ["a31", "a30", "a32", "a33"], set: 0 }],
      [
        { id: "w3", from: "e30", to: "bp30", colour: "red" },
        { id: "w4", from: "e31", to: "bn31", colour: "black" },
        { id: "w5", from: "b7", to: "b32", colour: "yellow" },
        { id: "w6", from: "b6", to: "b33", colour: "blue" },
      ],
      screenCode,
    ),
  },
  {
    id: "dial-board",
    name: "Dial",
    about: "A dial board on GP4 and GP5 prints each turn and press. A click flips the Pico's own LED, and the code keeps its own count.",
    circuit: made(
      [{ id: "dial1", kind: "dial", at: ["a30", "a31", "a32", "a33"], value: 48 }],
      [
        { id: "w3", from: "e30", to: "bn30", colour: "black" },
        { id: "w4", from: "e31", to: "bp31", colour: "red" },
        { id: "w5", from: "b6", to: "b32", colour: "blue" },
        { id: "w6", from: "b7", to: "b33", colour: "yellow" },
      ],
      dialCode,
    ),
  },
];
