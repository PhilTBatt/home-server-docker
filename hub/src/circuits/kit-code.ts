import { starters } from "./starters.js";

const pause = "import time\n";

function starterCode(id: string): string {
  return starters.find((one) => one.id === id)?.circuit.code ?? "";
}

export function swapped(code: string, from: string, to: string): string {
  if (code.split(from).length !== 2) throw new Error(`the starter's code no longer has ${JSON.stringify(from)} once`);
  return code.replace(from, () => to);
}

const saying = (id: string, words: string) => swapped(starterCode(id), `${pause}\n`, `${pause}\nprint(${JSON.stringify(words)})\n`);

const bus = "i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)\n";

const waitFor = `
def wait_for(*wanted):
    while True:
        found = i2c.scan()
        for address in wanted:
            if address in found:
                print("answers at", hex(address))
                return address
        print("nothing answers: check power, GND, SDA on GP4 and SCL on GP5")
        time.sleep(2)

`;

const picoCode = `from machine import ADC, Pin
import time

led = Pin("LED", Pin.OUT)
sensor = ADC(ADC.CORE_TEMP)

def joined():
    try:
        network = __import__("network")
    except ImportError:
        return "no, this Pico has no Wi-Fi"
    return "yes" if network.WLAN(network.STA_IF).isconnected() else "no"

print("Wi-Fi joined:", joined())

while True:
    led.toggle()
    volts = sensor.read_u16() * 3.3 / 65535
    print("chip", round(27 - (volts - 0.706) / 0.001721, 1))
    time.sleep(1)
`;

const joinedCode = `from machine import Pin
import time

probe = Pin(15, Pin.IN, Pin.PULL_UP)
last = None

while True:
    time.sleep_ms(100)
    now = probe.value()
    if now != last:
        print("not joined" if now else "joined")
        last = now
`;

const ledCode = `from machine import Pin
import time

led = Pin(15, Pin.OUT)
print("GP15 goes on and off: the LED should follow")

while True:
    led.toggle()
    print("on" if led.value() else "off")
    time.sleep(1)
`;

const resistorCode = `from machine import ADC
import time

KNOWN = 10000
middle = ADC(26)

while True:
    share = middle.read_u16() / 65535
    if share < 0.02:
        print("GP26 is at 0 V: no 10k in yet, or this one is under 200 ohms")
    elif share > 0.98:
        print("GP26 is at 3.3 V: nothing joins it to GND, or it is over 300k")
    else:
        print("ohms", round(KNOWN * share / (1 - share)))
    time.sleep(1)
`;

const buttonCode = `from machine import Pin
import time

button = Pin(14, Pin.IN, Pin.PULL_UP)
last = 1
print("Press the button")

while True:
    now = button.value()
    if now != last:
        print("let go" if now else "pressed")
        last = now
    time.sleep_ms(20)
`;

const switchCode = `from machine import Pin
import time

middle = Pin(14, Pin.IN, Pin.PULL_UP)
last = None
print("Slide it to one end, then the other")

while True:
    time.sleep_ms(100)
    now = middle.value()
    if now != last:
        print("away from the GND leg" if now else "towards the GND leg")
        last = now
`;

const potCode = `from machine import ADC
import time

knob = ADC(26)
print("Turn it from end to end: 0 to 100")

while True:
    print("knob", round(knob.read_u16() * 100 / 65535))
    time.sleep_ms(400)
`;

const lightCode = `from machine import ADC
import time

middle = ADC(26)
print("Cover it with a finger, then shine a torch on it")

while True:
    print("light", round(middle.read_u16() * 100 / 65535))
    time.sleep_ms(400)
`;

const warmthCode = `from machine import ADC
import math
import time

KIND = "bead"
middle = ADC(26)

def celsius(share):
    if KIND == "LM35":
        return share * 330
    if KIND == "TMP36":
        return share * 330 - 50
    ohms = 10000 * (1 - share) / share
    return 1 / (math.log(ohms / 10000) / 3950 + 1 / 298.15) - 273.15

while True:
    share = middle.read_u16() / 65535
    if share < 0.01 or share > 0.99:
        print("nothing sensible on GP26: check both legs and the 10k")
    else:
        print("temperature", round(celsius(share), 1))
    time.sleep(1)
`;

const capacitorCode = `from machine import ADC, Pin
import time

OHMS = 10000
fill = Pin(15, Pin.OUT, value=0)
level = ADC(26)
print("Filling it through the 10k, for up to 5 seconds")

while True:
    fill.off()
    for _ in range(100):
        if level.read_u16() < 700:
            break
        time.sleep_ms(100)
    fill.on()
    start = time.ticks_us()
    took = 0
    while level.read_u16() < 41427 and took < 5000000:
        time.sleep_us(max(20, took // 100))
        took = time.ticks_diff(time.ticks_us(), start)
    if took >= 5000000:
        print("GP26 never filled: check the 10k, or it is over 500 uF")
    elif took < 200:
        print("nothing between GP26 and GND, or under 0.02 uF")
    else:
        print("uF", round(took / OHMS, 2))
    time.sleep(1)
`;

const diodeCode = `from machine import Pin
import time

def passes(start, end):
    low = Pin(end, Pin.OUT, value=0)
    high = Pin(start, Pin.IN, Pin.PULL_UP)
    time.sleep_ms(300)
    answer = high.value() == 0
    low.init(Pin.IN)
    return answer

while True:
    one = passes(14, 15)
    other = passes(15, 14)
    if one and other:
        print("passes both ways: broken, or the wires touch")
    elif one or other:
        print("works: the band is at GP" + ("15" if one else "14"))
    else:
        print("nothing passes: check both legs, or it is broken")
    time.sleep(1)
`;

const transistorCode = `from machine import Pin
import time

PINS = (13, 14, 15)

def follow(low):
    pins = {n: Pin(n, Pin.IN, Pin.PULL_UP) for n in PINS}
    pins[low].init(Pin.OUT, value=0)
    time.sleep_ms(300)
    return [n for n in PINS if n != low and pins[n].value() == 0]

while True:
    pulled = {n: follow(n) for n in PINS}
    found = "no transistor found: one leg each to GP13, GP14 and GP15"
    for base in PINS:
        a, b = [n for n in PINS if n != base]
        if not pulled[base] and base in pulled[a] and base in pulled[b]:
            found = "NPN, and its base is on GP" + str(base)
        elif len(pulled[base]) == 2 and not pulled[a] and not pulled[b]:
            found = "PNP, and its base is on GP" + str(base)
    print(found)
    time.sleep(1)
`;

const buzzerCode = `from machine import PWM, Pin
import time

while True:
    print("steady: a sealed one beeps, an open one only ticks")
    Pin(15, Pin.OUT, value=1)
    time.sleep(1)
    print("a tone: an open one sings")
    tone = PWM(Pin(15), freq=2000, duty_u16=32768)
    time.sleep(1)
    tone.deinit()
    print("quiet")
    Pin(15, Pin.OUT, value=0)
    time.sleep(2)
`;

const relayCode = `from machine import Pin
import time

switch = Pin(15, Pin.OUT, value=0)
print("Listen for a click each time")

while True:
    switch.toggle()
    print("on" if switch.value() else "off")
    time.sleep(2)
`;

const motorCode = `from machine import PWM, Pin
import time

motor = PWM(Pin(15), freq=1000, duty_u16=0)

while True:
    print("speeding up")
    for percent in range(0, 101, 5):
        motor.duty_u16(65535 * percent // 100)
        time.sleep_ms(50)
    print("full speed")
    time.sleep(1)
    print("stopping")
    motor.duty_u16(0)
    time.sleep(3)
`;

const stepperCode = `from machine import Pin
import time

ORDER = ((1, 0, 0, 0), (1, 1, 0, 0), (0, 1, 0, 0), (0, 1, 1, 0), (0, 0, 1, 0), (0, 0, 1, 1), (0, 0, 0, 1), (1, 0, 0, 1))
coils = [Pin(n, Pin.OUT, value=0) for n in (10, 11, 12, 13)]

def turn(steps, way):
    for n in range(steps):
        for coil, on in zip(coils, ORDER[n * way % 8]):
            coil.value(on)
        time.sleep_ms(2)
    for coil in coils:
        coil.off()

while True:
    print("a quarter turn")
    turn(1024, 1)
    time.sleep(1)
    print("and back")
    turn(1024, -1)
    time.sleep(1)
`;

const distanceCode = `from machine import Pin, time_pulse_us
import time

trigger = Pin(14, Pin.OUT, value=0)
echo = Pin(15, Pin.IN)

while True:
    trigger.on()
    time.sleep_us(10)
    trigger.off()
    took = time_pulse_us(echo, 1, 30000)
    if took == -2:
        print("no answer: check VCC on VBUS, GND, Trig and Echo")
    elif took == -1:
        print("nothing in range")
    else:
        print("distance", round(took / 58.3, 1))
    time.sleep_ms(500)
`;

const motionCode = (gpio: number) => `from machine import Pin
import time

out = Pin(${gpio}, Pin.IN, Pin.PULL_DOWN)
last = None
print("Wave at it, then keep still")

while True:
    now = out.value()
    if now != last:
        print("movement" if now else "still")
        last = now
    time.sleep_ms(50)
`;

const tiltCode = `from machine import I2C, Pin
import struct
import time

${bus}${waitFor}
address = wait_for(0x68, 0x69)
i2c.writeto_mem(address, 0x6B, b"\\x00")
time.sleep_ms(100)

while True:
    sides = struct.unpack(">3h", i2c.readfrom_mem(address, 0x3B, 6))
    print("x %.1f  y %.1f  z %.1f" % tuple(round(side / 16384, 1) + 0 for side in sides))
    time.sleep_ms(500)
`;

const dampCode = `from machine import Pin
import dht
import time

sensor = dht.DHT11(Pin(14, Pin.IN, Pin.PULL_UP))

while True:
    try:
        sensor.measure()
        print("temperature", sensor.temperature())
        print("humidity", sensor.humidity())
    except Exception:
        print("no answer: check 3V3, GND and the data wire on GP14")
    time.sleep(2)
`;

const keypadCode = `from machine import Pin
import time

KEYS = ("123A", "456B", "789C", "*0#D")
rows = [Pin(n, Pin.OPEN_DRAIN, value=1) for n in (2, 3, 4, 5)]
columns = [Pin(n, Pin.IN, Pin.PULL_UP) for n in (6, 7, 8, 9)]
seen = set()
last = None
print("Press every key once: 16 in all")

while True:
    now = None
    for r, row in enumerate(rows):
        row.off()
        for c, column in enumerate(columns):
            if column.value() == 0:
                now = KEYS[r][c]
        row.on()
    if now is not None and now != last:
        seen.add(now)
        print("key", now, "and that's", len(seen), "of 16")
    last = now
    time.sleep_ms(20)
`;

const tagCode = `from machine import SPI, Pin
import time

spi = SPI(0, baudrate=1000000, sck=Pin(18), mosi=Pin(19), miso=Pin(16))
select = Pin(17, Pin.OUT, value=1)
reset = Pin(20, Pin.OUT, value=0)
time.sleep_ms(10)
reset.on()
time.sleep_ms(50)

def write(register, value):
    select.off()
    spi.write(bytes((register << 1, value)))
    select.on()

def read(register):
    select.off()
    spi.write(bytes((0x80 | register << 1,)))
    value = spi.read(1)[0]
    select.on()
    return value

def tag():
    for register, value in ((0x01, 0x00), (0x04, 0x7F), (0x0A, 0x80), (0x09, 0x52), (0x01, 0x0C), (0x0D, 0x87)):
        write(register, value)
    for _ in range(30):
        if read(0x04) & 0x20:
            return True
        time.sleep_ms(1)
    return False

while read(0x37) in (0x00, 0xFF):
    print("the reader doesn't answer: check 3V3, GND and all five wires")
    time.sleep(2)
print("the reader answers: hold the fob on it")

for register, value in ((0x2A, 0x80), (0x2B, 0xA9), (0x2C, 0x03), (0x2D, 0xE8), (0x15, 0x40), (0x11, 0x3D), (0x14, 0x83)):
    write(register, value)

last = False
while True:
    now = tag() or tag()
    if now != last:
        print("a tag is on it" if now else "the tag is gone")
        last = now
    time.sleep_ms(200)
`;

const matrixCode = `from machine import Pin
import time

ROWS = (9, 14, 8, 12, 1, 7, 2, 5)
COLUMNS = (13, 3, 4, 10, 6, 11, 15, 16)

def dot(row, column, high):
    a = Pin(row - 1, Pin.OUT, value=high)
    b = Pin(column - 1, Pin.OUT, value=not high)
    time.sleep_ms(60)
    a.init(Pin.IN)
    b.init(Pin.IN)

while True:
    for high in (True, False):
        print("rows", "high" if high else "low", "- 64 dots, one at a time")
        for row in ROWS:
            for column in COLUMNS:
                dot(row, column, high)
        time.sleep(1)
`;

const segmentCode = (commons: string) => `from machine import Pin
import time

PIECES = ("a, top", "b, top right", "c, bottom right", "d, bottom", "e, bottom left", "f, top left", "g, middle", "the dot")
COMMONS = ${commons}

while True:
    for high in (True, False):
        print("this pass lights", "common cathode" if high else "common anode", "displays")
        for digit, common in enumerate(COMMONS):
            shared = Pin(common, Pin.OUT, value=not high)
            print("digit", digit + 1)
            for n, name in enumerate(PIECES):
                piece = Pin(n, Pin.OUT, value=high)
                print(name)
                time.sleep_ms(400)
                piece.init(Pin.IN)
            shared.init(Pin.IN)
`;

const barCode = `from machine import Pin
import time

bars = [Pin(n, Pin.OUT, value=0) for n in range(10)]
print("One bar at a time, from GP0 to GP9")

while True:
    for n, bar in enumerate(bars):
        bar.on()
        print("bar on GP" + str(n))
        time.sleep_ms(400)
        bar.off()
`;

const shiftCode = `from machine import Pin
import time

data = Pin(10, Pin.OUT, value=0)
clock = Pin(11, Pin.OUT, value=0)
latch = Pin(12, Pin.OUT, value=0)
back = Pin(13, Pin.IN, Pin.PULL_UP)

def push(bit):
    data.value(bit)
    clock.on()
    clock.off()

while True:
    for sent in (0b10110010, 0b01001101):
        for n in range(8):
            push(sent >> (7 - n) & 1)
        latch.on()
        latch.off()
        time.sleep_ms(500)
        got = 0
        for n in range(8):
            got = got << 1 | back.value()
            push(0)
        if got == sent:
            print("works: all eight stages gave their bit back")
        else:
            print("sent {:08b}, got {:08b}: check the wires".format(sent, got))
`;

const lampCode = `from machine import PWM, Pin
import time

light = PWM(Pin(22), freq=1000, duty_u16=0)

while True:
    print("brighter")
    for percent in range(0, 101, 2):
        light.duty_u16(65535 * percent // 100)
        time.sleep_ms(40)
    print("dimmer")
    for percent in range(100, -1, -2):
        light.duty_u16(65535 * percent // 100)
        time.sleep_ms(40)
`;

const buzzCode = `from machine import Pin
import time

motor = Pin(22, Pin.OUT, value=0)

while True:
    print("buzz")
    motor.on()
    time.sleep_ms(200)
    motor.off()
    time.sleep(2)
`;

const screenCode = `from machine import SPI, Pin
import time

KEYS = {"up": 2, "down": 18, "left": 16, "right": 20, "press": 3, "A": 15, "B": 17, "X": 19, "Y": 21}
STRIPES = (b"\\xf8\\x00", b"\\x07\\xe0", b"\\x00\\x1f", b"\\xff\\xff")

spi = SPI(1, baudrate=20000000, sck=Pin(10), mosi=Pin(11))
select = Pin(9, Pin.OUT, value=1)
is_data = Pin(8, Pin.OUT, value=1)
reset = Pin(12, Pin.OUT, value=0)
time.sleep_ms(10)
reset.on()
time.sleep_ms(120)
Pin(13, Pin.OUT, value=1)

def tell(command, data=b""):
    select.off()
    is_data.off()
    spi.write(bytes((command,)))
    is_data.on()
    spi.write(data)
    select.on()

tell(0x11)
time.sleep_ms(120)
for command, data in ((0x3A, b"\\x55"), (0x36, b"\\x70"), (0x21, b""), (0x29, b""), (0x2A, b"\\x00\\x00\\x00\\xef"), (0x2B, b"\\x00\\x00\\x00\\xef"), (0x2C, b"")):
    tell(command, data)
select.off()
for stripe in STRIPES:
    for _ in range(60):
        spi.write(stripe * 240)
select.on()
print("Four stripes: red, green, blue, white")
print("Now push the stick every way, press it, and press A, B, X and Y")

keys = {name: Pin(n, Pin.IN, Pin.PULL_UP) for name, n in KEYS.items()}
seen = set()
while True:
    for name, key in keys.items():
        if key.value() == 0 and name not in seen:
            seen.add(name)
            print(name, "works, and that's", len(seen), "of 9")
    time.sleep_ms(20)
`;

const weatherCode = swapped(starterCode("weather-sensor"), "ADDR = 0x76 if 0x76 in i2c.scan() else 0x77\n", `${waitFor}ADDR = wait_for(0x77, 0x76)\n`);
const luxCode = swapped(starterCode("light-meter"), "write(0, GAIN_EIGHTH)\n", `${waitFor.trimStart()}\nwait_for(ADDR)\nwrite(0, GAIN_EIGHTH)\n`);
const oledCode = swapped(swapped(starterCode("small-screen"), "ADDR = 0x3C\n", `${waitFor}ADDR = wait_for(0x3C, 0x3D)\n`), 'print("drew", count)\n', 'print("count", count)\n');
const dialCode = swapped(starterCode("dial-board"), "ADDR = 0x30\n", `${waitFor}ADDR = wait_for(*range(0x30, 0x38))\n`);

export const kitCode = {
  pico: picoCode,
  joined: joinedCode,
  led: ledCode,
  resistor: resistorCode,
  button: buttonCode,
  switch: switchCode,
  pot: potCode,
  light: lightCode,
  warmth: warmthCode,
  capacitor: capacitorCode,
  diode: diodeCode,
  transistor: transistorCode,
  buzzer: buzzerCode,
  relay: relayCode,
  motor: motorCode,
  servo: starterCode("servo-sweep"),
  stepper: stepperCode,
  distance: distanceCode,
  motion: motionCode(14),
  tilt: tiltCode,
  damp: dampCode,
  joystick: saying("joystick", "Push the stick each way, then press it down"),
  keypad: keypadCode,
  tag: tagCode,
  lcd: saying("lcd-screen", "The screen should say Circuit studio, with a count under it"),
  matrix: matrixCode,
  digit: segmentCode("(8,)"),
  fourDigits: segmentCode("(8, 9, 10, 11)"),
  bar: barCode,
  shift: shiftCode,
  weather: weatherCode,
  lux: luxCode,
  oled: oledCode,
  dial: dialCode,
  smallMotion: motionCode(15),
  lamp: lampCode,
  buzz: buzzCode,
  screen: screenCode,
} as const;
