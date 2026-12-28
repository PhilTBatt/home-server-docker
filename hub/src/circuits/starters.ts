import { boardPrograms, gadgetProgram } from "./board-files.js";
import { footprint, type Circuit, type Hole, type Part, type Wire } from "./model.js";
import { gadgetStarters } from "./gadget-starters.js";

export type Starter = { id: string; name: string; about: string; circuit: Circuit };

const picoAt = footprint("pico", "full", "c1", 0) as Hole[];
export const practiceStarter = "practice";

export const boardParts: Readonly<Record<string, readonly Part[]>> = {
  room: [
    { id: "pico1", kind: "pico", at: [...picoAt] },
    { id: "lux1", kind: "lux", at: ["a42", "a41", "a40", "a39", "a38", "a37"], set: 0.5 },
    { id: "sht1", kind: "sht", at: ["a34", "a33", "a32", "a31", "a30"], value: 21, set: 0.45 },
    { id: "pir1", kind: "pir", at: ["a48", "a47", "a46"], set: 0 },
  ],
  "filament-box": [
    { id: "pico1", kind: "pico", at: [...picoAt] },
    { id: "sht1", kind: "sht", at: ["a34", "a33", "a32", "a31", "a30"], value: 21, set: 0.15 },
  ],
  "room-door": [
    { id: "pico1", kind: "pico", at: [...picoAt] },
    { id: "reed1", kind: "reed", at: ["a30", "a31"], set: 1 },
  ],
  "room-window": [
    { id: "pico1", kind: "pico", at: [...picoAt] },
    { id: "reed1", kind: "reed", at: ["a30", "a31"], set: 1 },
  ],
  doorway: [
    { id: "pico1", kind: "pico", at: [...picoAt] },
    { id: "reed1", kind: "reed", at: ["a30", "a31"], set: 1 },
    { id: "beam1", kind: "beam", at: ["a36", "a37", "a38", "a39", "a40"], set: 1 },
  ],
  "room-box": [
    { id: "pico1", kind: "pico", at: [...picoAt] },
    { id: "bme1", kind: "bme", at: ["a30", "a31", "a32", "a33", "a34", "a35"], value: 21, set: 0.45, count: 43 },
    { id: "veml1", kind: "veml", at: ["a41", "a40", "a39", "a38", "a37"], set: 0.5 },
    { id: "pir1", kind: "pir", at: ["a48", "a47", "a46"], set: 0 },
  ],
};

export const boardWires: Readonly<Record<string, readonly Wire[]>> = {
  room: [
    { id: "w1", from: "j5", to: "bp5", colour: "red" },
    { id: "w2", from: "j3", to: "bn3", colour: "black" },
    { id: "w3", from: "e34", to: "bp34", colour: "red" },
    { id: "w4", from: "e32", to: "bn32", colour: "black" },
    { id: "w5", from: "b7", to: "b31", colour: "yellow" },
    { id: "w6", from: "b6", to: "b30", colour: "blue" },
    { id: "w7", from: "e42", to: "bp42", colour: "red" },
    { id: "w8", from: "e40", to: "bn40", colour: "black" },
    { id: "w9", from: "c31", to: "c39", colour: "yellow" },
    { id: "w10", from: "c30", to: "c38", colour: "blue" },
    { id: "w11", from: "e48", to: "bp48", colour: "red" },
    { id: "w12", from: "e46", to: "bn46", colour: "black" },
    { id: "w13", from: "b20", to: "d47", colour: "green" },
  ],
  "filament-box": [
    { id: "w1", from: "j5", to: "e34", colour: "red" },
    { id: "w2", from: "b3", to: "d32", colour: "black" },
    { id: "w3", from: "b7", to: "b31", colour: "yellow" },
    { id: "w4", from: "b6", to: "e30", colour: "blue" },
  ],
  "room-door": [
    { id: "w1", from: "b19", to: "b30", colour: "yellow" },
    { id: "w2", from: "b18", to: "b31", colour: "black" },
  ],
  "room-window": [
    { id: "w1", from: "b19", to: "b30", colour: "green" },
    { id: "w2", from: "b18", to: "b31", colour: "black" },
  ],
  doorway: [
    { id: "w1", from: "b19", to: "b30", colour: "yellow" },
    { id: "w2", from: "b18", to: "b31", colour: "black" },
    { id: "w3", from: "j20", to: "e36", colour: "orange" },
    { id: "w4", from: "j18", to: "e37", colour: "purple" },
    { id: "w5", from: "j5", to: "e38", colour: "red" },
    { id: "w6", from: "j19", to: "e39", colour: "white" },
    { id: "w7", from: "j13", to: "e40", colour: "green" },
  ],
  "room-box": [
    { id: "w1", from: "j5", to: "bp5", colour: "red" },
    { id: "w2", from: "j3", to: "bn3", colour: "black" },
    { id: "w3", from: "e30", to: "bp30", colour: "red" },
    { id: "w4", from: "e31", to: "bn31", colour: "black" },
    { id: "w5", from: "b6", to: "b32", colour: "blue" },
    { id: "w6", from: "b7", to: "b33", colour: "yellow" },
    { id: "w7", from: "e41", to: "bp41", colour: "red" },
    { id: "w8", from: "e39", to: "bn39", colour: "black" },
    { id: "w9", from: "c33", to: "c38", colour: "yellow" },
    { id: "w10", from: "c32", to: "c37", colour: "blue" },
    { id: "w11", from: "e48", to: "bp48", colour: "red" },
    { id: "w12", from: "e46", to: "bn46", colour: "black" },
    { id: "w13", from: "b20", to: "d47", colour: "green" },
  ],
};

export const roomBoxFitted: readonly string[] = ["sensors"];
export const roomBoxCode = `import secrets

${roomBoxFitted.map((part) => `import part_${part}`).join("\n")}

secrets.GADGET = True
secrets.FITTED = ${JSON.stringify(roomBoxFitted)}

${gadgetProgram}`;

function board(id: string): Circuit {
  return { v: 1, board: "full", parts: (boardParts[id] ?? []).map((part) => ({ ...part, at: [...part.at] })), wires: (boardWires[id] ?? []).map((wire) => ({ ...wire })), code: boardPrograms[id] ?? "" };
}
const picoNearEnd = footprint("pico", "full", "c3", 0) as Hole[];

const blinkCode = `from machine import Pin
import time

board = Pin("LED", Pin.OUT)
red = Pin(15, Pin.OUT)
red.on()

while True:
    board.toggle()
    red.toggle()
    time.sleep_ms(500)
`;

const buttonCode = `from machine import Pin
import time

button = Pin(14, Pin.IN, Pin.PULL_UP)
led = Pin(16, Pin.OUT)
last = 1

while True:
    now = button.value()
    led.value(not now)
    if now != last:
        print("pressed" if now == 0 else "released")
        last = now
    time.sleep_ms(10)
`;

const fadeCode = `from machine import Pin, PWM
import time

led = PWM(Pin(15))
led.freq(10000)

while True:
    for level in range(0, 256, 4):
        led.duty_u16(level * level)
        time.sleep_ms(15)
    for level in range(255, -1, -4):
        led.duty_u16(level * level)
        time.sleep_ms(15)
`;

const rainbowCode = `from machine import Pin
import neopixel, time

COUNT = 8
LEVEL = 80

np = neopixel.NeoPixel(Pin(0), COUNT)

def colour(hue):
    hue %= 768
    if hue < 256:
        r, g, b = 255 - hue, hue, 0
    elif hue < 512:
        r, g, b = 0, 511 - hue, hue - 256
    else:
        r, g, b = hue - 512, 0, 767 - hue
    return (int(r * LEVEL / 255), int(g * LEVEL / 255), int(b * LEVEL / 255))

shift = 0
while True:
    for i in range(COUNT):
        np[i] = colour(shift + i * 96)
    np.write()
    shift = (shift + 16) % 768
    time.sleep_ms(40)
`;

const tiltCode = `from machine import Pin, I2C
import math, struct, time

ADDR = 0x68
LIMIT = 30

bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
bus.writeto_mem(ADDR, 0x6B, b"\\x00")
warn = Pin(16, Pin.OUT)

while True:
    ax, ay, az = struct.unpack(">3h", bus.readfrom_mem(ADDR, 0x3B, 6))
    pitch = math.degrees(math.atan2(ay, az))
    roll = math.degrees(math.atan2(ax, az))
    print("pitch %.1f roll %.1f" % (pitch, roll))
    warn.value(abs(pitch) > LIMIT or abs(roll) > LIMIT)
    time.sleep_ms(200)
`;

const nightCode = `from machine import ADC, Pin
import time

DARK = 20000

light = ADC(26)
lamp = Pin(15, Pin.OUT)

while True:
    level = light.read_u16()
    lamp.value(level < DARK)
    print("light", level)
    time.sleep_ms(250)
`;

const joystickCode = `from machine import ADC, Pin
import time

across = ADC(26)
up = ADC(27)
press = Pin(16, Pin.IN, Pin.PULL_UP)

while True:
    x = round(across.read_u16() * 100 / 65535)
    y = round(up.read_u16() * 100 / 65535)
    print("across", x, "up", y, "pressed" if press.value() == 0 else "")
    time.sleep_ms(200)
`;

const keypadCode = `from machine import Pin
import time

KEYS = ("123A", "456B", "789C", "*0#D")
rows = [Pin(n, Pin.IN, Pin.PULL_UP) for n in (2, 3, 4, 5)]
columns = [Pin(n, Pin.IN, Pin.PULL_UP) for n in (6, 7, 8, 9)]


def once():
    found = set()
    for r, row in enumerate(rows):
        row.init(Pin.OUT, value=0)
        time.sleep_us(50)
        for c, column in enumerate(columns):
            if column.value() == 0:
                found.add(KEYS[r][c])
        row.init(Pin.IN, Pin.PULL_UP)
    return found


def held():
    found = once()
    for _ in range(7):
        if not found:
            break
        time.sleep_ms(3)
        found &= once()
    return found


last = set()
while True:
    keys = held()
    if keys != last:
        if len(keys) > 2:
            print("too many keys at once")
        else:
            for key in sorted(keys - last):
                print("key", key)
        last = keys
    time.sleep_ms(10)
`;

const lcdCode = `from machine import Pin
import time

rs = Pin(10, Pin.OUT)
enable = Pin(11, Pin.OUT)
data = [Pin(n, Pin.OUT) for n in (12, 13, 14, 15)]

def half(value):
    for bit in range(4):
        data[bit].value((value >> bit) & 1)
    enable.on()
    time.sleep_us(2)
    enable.off()
    time.sleep_us(100)

def send(value, letter=False):
    rs.value(letter)
    half(value >> 4)
    half(value & 15)

def command(value):
    send(value)
    time.sleep_ms(2)

def start():
    time.sleep_ms(50)
    rs.off()
    for wait in (5, 1, 1):
        half(3)
        time.sleep_ms(wait)
    half(2)
    command(0x28)
    command(0x0C)
    command(0x06)
    command(0x01)

def show(row, text):
    command(0x80 | (0x40 * row))
    for letter in text:
        send(ord(letter), True)

start()
show(0, "Circuit studio")
count = 0
while True:
    show(1, "count " + str(count) + "  ")
    count += 1
    time.sleep(1)
`;

const servoCode = `from machine import Pin, PWM
import time

servo = PWM(Pin(15))
servo.freq(50)

def turn(degrees):
    servo.duty_ns(500000 + round(degrees * 2000000 / 180))

while True:
    for degrees in (0, 90, 180, 90):
        turn(degrees)
        print("horn at", degrees)
        time.sleep(1)
`;

const distanceCode = `from machine import Pin, time_pulse_us
import time

trigger = Pin(14, Pin.OUT, value=0)
echo = Pin(15, Pin.IN)

def measure():
    trigger.on()
    time.sleep_us(10)
    trigger.off()
    took = time_pulse_us(echo, 1, 30000)
    if took < 0:
        return None
    return took / 58.3

while True:
    cm = measure()
    print("nothing in range" if cm is None else "{:.1f} cm".format(cm))
    time.sleep_ms(500)
`;

export const starters: readonly Starter[] = [
  {
    id: "one-led",
    name: "One LED",
    about: "A 9 V battery, a 470 Ω resistor and a red LED: about 15 mA.",
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 },
        { id: "r1", kind: "resistor", at: ["tp8", "c8"], value: 470 },
        { id: "led1", kind: "led", at: ["d8", "d12"], colour: "red" },
      ],
      wires: [{ id: "w1", from: "a12", to: "tn12", colour: "black" }],
      code: "",
    },
  },
  {
    id: "two-leds",
    name: "Two LEDs, one switch",
    about: "A slide switch sends the current to the red LED or the green one.",
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "bat1", kind: "battery", at: ["tp14", "tn14"], value: 9 },
        { id: "sw1", kind: "switch", at: ["c10", "c11", "c12"], set: 0 },
        { id: "r1", kind: "resistor", at: ["b10", "b6"], value: 470 },
        { id: "led1", kind: "led", at: ["c6", "c2"], colour: "red" },
        { id: "r2", kind: "resistor", at: ["b12", "b16"], value: 470 },
        { id: "led2", kind: "led", at: ["c16", "c20"], colour: "green" },
      ],
      wires: [
        { id: "w1", from: "tp11", to: "a11", colour: "red" },
        { id: "w2", from: "a2", to: "tn2", colour: "black" },
        { id: "w3", from: "a20", to: "tn20", colour: "black" },
      ],
      code: "",
    },
  },
  {
    id: "light-up-button",
    name: "Light-up button",
    about: "Press the button and the LED lights, through the rails.",
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 },
        { id: "r1", kind: "resistor", at: ["tp10", "c10"], value: 470 },
        { id: "btn1", kind: "button", at: ["e10", "e12", "f10", "f12"] },
        { id: "led1", kind: "led", at: ["g12", "g16"], colour: "red" },
      ],
      wires: [
        { id: "w1", from: "j16", to: "bn16", colour: "black" },
        { id: "w2", from: "bn28", to: "tn28", colour: "black" },
      ],
      code: "",
    },
  },
  {
    id: "dimmer",
    name: "Dimmer",
    about: "A 10 kΩ pot in series with the LED: turn it to dim the light. The 470 Ω keeps the LED safe at full.",
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 },
        { id: "pot1", kind: "pot", at: ["d8", "d9", "d10"], value: 10000, set: 0.2 },
        { id: "r1", kind: "resistor", at: ["b9", "b13"], value: 470 },
        { id: "led1", kind: "led", at: ["c13", "c17"], colour: "yellow" },
      ],
      wires: [
        { id: "w1", from: "tp8", to: "a8", colour: "red" },
        { id: "w2", from: "a17", to: "tn17", colour: "black" },
      ],
      code: "",
    },
  },
  {
    id: "charge-a-capacitor",
    name: "Charge a capacitor",
    about: "Hold the button to fill the 470 µF capacitor; let go and it keeps the LED lit as it empties.",
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 },
        { id: "btn1", kind: "button", at: ["e6", "e8", "f6", "f8"] },
        { id: "r1", kind: "resistor", at: ["g8", "g12"], value: 220 },
        { id: "c1", kind: "capacitor", at: ["h12", "h14"], value: 0.00047 },
        { id: "r2", kind: "resistor", at: ["i12", "i16"], value: 1000 },
        { id: "led1", kind: "led", at: ["g16", "g20"], colour: "green" },
      ],
      wires: [
        { id: "w1", from: "tp6", to: "a6", colour: "red" },
        { id: "w2", from: "j14", to: "bn14", colour: "black" },
        { id: "w3", from: "j20", to: "bn20", colour: "black" },
        { id: "w4", from: "bn28", to: "tn28", colour: "black" },
      ],
      code: "",
    },
  },
  {
    id: "transistor-switch",
    name: "Transistor switch",
    about: "A button turns on an NPN transistor, which runs the motor. The diode across the motor catches its kick when it stops.",
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 6 },
        { id: "btn1", kind: "button", at: ["e8", "e10", "f8", "f10"] },
        { id: "r1", kind: "resistor", at: ["g10", "g17"], value: 470 },
        { id: "q1", kind: "npn", at: ["h16", "h17", "h18"] },
        { id: "mot1", kind: "motor", at: ["bp21", "j18"] },
        { id: "d1", kind: "diode", at: ["i18", "bp18"] },
      ],
      wires: [
        { id: "w1", from: "tp8", to: "a8", colour: "red" },
        { id: "w2", from: "j16", to: "bn16", colour: "black" },
        { id: "w3", from: "tp27", to: "bp27", colour: "red" },
        { id: "w4", from: "tn28", to: "bn28", colour: "black" },
      ],
      code: "",
    },
  },
  {
    id: "pico-blink",
    name: "Pico blink",
    about: "The Pico's own LED and a red LED on GP15, through 330 Ω, take turns at half a second each.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "r1", kind: "resistor", at: ["b20", "b24"], value: 330 },
        { id: "led1", kind: "led", at: ["c24", "c26"], colour: "red" },
      ],
      wires: [
        { id: "w1", from: "b18", to: "tn18", colour: "black" },
        { id: "w2", from: "a26", to: "tn26", colour: "black" },
      ],
      code: blinkCode,
    },
  },
  {
    id: "button-and-led",
    name: "Button and LED",
    about: "GP14 reads the button through the Pico's own pull-up. Hold it down and the LED on GP16 comes on.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "btn1", kind: "button", at: ["e28", "e30", "f28", "f30"] },
        { id: "r1", kind: "resistor", at: ["i20", "i24"], value: 330 },
        { id: "led1", kind: "led", at: ["h24", "h26"], colour: "green" },
      ],
      wires: [
        { id: "w1", from: "a19", to: "a28", colour: "yellow" },
        { id: "w2", from: "j30", to: "bn30", colour: "black" },
        { id: "w3", from: "j18", to: "bn18", colour: "black" },
        { id: "w4", from: "j26", to: "bn26", colour: "black" },
      ],
      code: buttonCode,
    },
  },
  {
    id: "fading-led",
    name: "Fading LED",
    about: "PWM on GP15 turns the duty up and down in small steps, so the LED breathes about once every two seconds.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "r1", kind: "resistor", at: ["b20", "b24"], value: 330 },
        { id: "led1", kind: "led", at: ["c24", "c26"], colour: "red" },
      ],
      wires: [
        { id: "w1", from: "b18", to: "tn18", colour: "black" },
        { id: "w2", from: "a26", to: "tn26", colour: "black" },
      ],
      code: fadeCode,
    },
  },
  {
    id: "rainbow-strip",
    name: "Rainbow strip",
    about: "Eight WS2812B pixels on GP0, through 330 Ω, run a slow rainbow. They share USB's 500 mA, so the code keeps them dim, at about 60 mA.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoNearEnd] },
        { id: "px1", kind: "strip", at: ["tp1", "a1", "a5"], count: 8 },
        { id: "r1", kind: "resistor", at: ["b1", "b3"], value: 330 },
      ],
      wires: [
        { id: "w1", from: "j3", to: "bp3", colour: "red" },
        { id: "w2", from: "bp24", to: "tp24", colour: "red" },
      ],
      code: rainbowCode,
    },
  },
  {
    id: "tilt-sensor",
    name: "Tilt sensor",
    about: "An MPU-6050 on I2C0, on 3V3, prints pitch and roll. Past 30° either way the LED on GP16 lights.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "r1", kind: "resistor", at: ["i20", "i24"], value: 330 },
        { id: "led1", kind: "led", at: ["h24", "h26"], colour: "red" },
        { id: "imu1", kind: "imu", at: ["a37", "a36", "a35", "a34", "a33", "a32", "a31", "a30"] },
      ],
      wires: [
        { id: "w1", from: "j5", to: "bp5", colour: "red" },
        { id: "w2", from: "j3", to: "bn3", colour: "black" },
        { id: "w3", from: "e37", to: "bp37", colour: "red" },
        { id: "w4", from: "b7", to: "c35", colour: "yellow" },
        { id: "w5", from: "e36", to: "bn36", colour: "black" },
        { id: "w6", from: "a6", to: "b34", colour: "blue" },
        { id: "w7", from: "j26", to: "bn26", colour: "black" },
      ],
      code: tiltCode,
    },
  },
  {
    id: "night-light",
    name: "Night light",
    about: "A light sensor over 10 kΩ makes a divider into GP26. When the reading falls in the dark, the LED on GP15 comes on.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "ldr1", kind: "ldr", at: ["g22", "g25"], set: 0.8 },
        { id: "r2", kind: "resistor", at: ["h25", "h29"], value: 10000 },
        { id: "r1", kind: "resistor", at: ["b20", "b24"], value: 330 },
        { id: "led1", kind: "led", at: ["c24", "c26"], colour: "yellow" },
      ],
      wires: [
        { id: "w1", from: "j5", to: "bp5", colour: "red" },
        { id: "w2", from: "j3", to: "bn3", colour: "black" },
        { id: "w3", from: "j22", to: "bp22", colour: "red" },
        { id: "w4", from: "j29", to: "bn29", colour: "black" },
        { id: "w5", from: "i10", to: "i25", colour: "green" },
        { id: "w6", from: "b18", to: "tn18", colour: "black" },
        { id: "w7", from: "a26", to: "tn26", colour: "black" },
      ],
      code: nightCode,
    },
  },
  ...gadgetStarters,
  {
    id: "joystick",
    name: "Joystick",
    about: "A joystick on 3V3: across into GP26, up and down into GP27, its press on GP16 with a pull-up. Slide it and watch the numbers.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "joy1", kind: "joystick", at: ["j24", "j25", "j26", "j27", "j28"], value: 0.5, set: 0.5 },
      ],
      wires: [
        { id: "w1", from: "i24", to: "j3", colour: "black" },
        { id: "w2", from: "i25", to: "j5", colour: "red" },
        { id: "w3", from: "i26", to: "j10", colour: "yellow" },
        { id: "w4", from: "i27", to: "j9", colour: "green" },
        { id: "w5", from: "i28", to: "j20", colour: "blue" },
      ],
      code: joystickCode,
    },
  },
  {
    id: "keypad",
    name: "Keypad",
    about: "A 4 by 4 keypad: rows on GP2 to GP5, columns on GP6 to GP9. The code pulls one row low at a time and prints the key you hold.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "kp1", kind: "keypad", at: ["j24", "j25", "j26", "j27", "j28", "j29", "j30", "j31"] },
      ],
      wires: [
        { id: "w1", from: "f24", to: "b4", colour: "white" },
        { id: "w2", from: "f25", to: "b5", colour: "white" },
        { id: "w3", from: "f26", to: "b6", colour: "white" },
        { id: "w4", from: "f27", to: "b7", colour: "white" },
        { id: "w5", from: "f28", to: "b9", colour: "yellow" },
        { id: "w6", from: "f29", to: "b10", colour: "yellow" },
        { id: "w7", from: "f30", to: "b11", colour: "yellow" },
        { id: "w8", from: "f31", to: "b12", colour: "yellow" },
      ],
      code: keypadCode,
    },
  },
  {
    id: "lcd-screen",
    name: "LCD screen",
    about: "The 16 by 2 screen in four-bit mode on GP10 to GP15, on USB's 5 V. On the real one put 220 Ω in line with A: its backlight may have none.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "lcd1", kind: "lcd", at: ["a24", "a25", "a26", "a27", "a28", "a29", "a30", "a31", "a32", "a33", "a34", "a35", "a36", "a37", "a38", "a39"] },
        { id: "r1", kind: "resistor", at: ["d26", "g26"], value: 2200 },
      ],
      wires: [
        { id: "w1", from: "j1", to: "bp1", colour: "red" },
        { id: "w2", from: "j3", to: "bn3", colour: "black" },
        { id: "w3", from: "e24", to: "bn24", colour: "black" },
        { id: "w4", from: "e25", to: "bp25", colour: "red" },
        { id: "w5", from: "j26", to: "bn26", colour: "black" },
        { id: "w6", from: "e27", to: "b14", colour: "green" },
        { id: "w7", from: "e28", to: "bn28", colour: "black" },
        { id: "w8", from: "e29", to: "b15", colour: "blue" },
        { id: "w9", from: "e34", to: "b16", colour: "orange" },
        { id: "w10", from: "e35", to: "b17", colour: "orange" },
        { id: "w11", from: "e36", to: "b19", colour: "orange" },
        { id: "w12", from: "e37", to: "b20", colour: "orange" },
        { id: "w13", from: "e38", to: "bp38", colour: "red" },
        { id: "w14", from: "e39", to: "bn39", colour: "black" },
      ],
      code: lcdCode,
    },
  },
  {
    id: "servo-sweep",
    name: "Servo sweep",
    about: "A servo fed from USB's 5 V, with its signal on GP15. The code sends 50 pulses a second and the horn goes to 0, 90 and 180 degrees.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "srv1", kind: "servo", at: ["a24", "a25", "a26"] },
      ],
      wires: [
        { id: "w1", from: "b24", to: "b3", colour: "black" },
        { id: "w2", from: "b25", to: "j1", colour: "red" },
        { id: "w3", from: "b26", to: "b20", colour: "orange" },
      ],
      code: servoCode,
    },
  },
  {
    id: "distance-sensor",
    name: "Distance sensor",
    about: "An HC-SR04 on USB's 5 V. Trig is on GP14, and Echo comes down through 1 kΩ and 2 kΩ to GP15, because it answers at 5 V.",
    circuit: {
      v: 1,
      board: "full",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "dist1", kind: "sonar", at: ["j24", "j25", "j26", "j27"], value: 20 },
        { id: "r1", kind: "resistor", at: ["h26", "h30"], value: 1000 },
        { id: "r2", kind: "resistor", at: ["g30", "g34"], value: 2000 },
      ],
      wires: [
        { id: "w1", from: "i24", to: "j1", colour: "red" },
        { id: "w2", from: "i25", to: "b19", colour: "yellow" },
        { id: "w3", from: "i30", to: "b20", colour: "green" },
        { id: "w4", from: "i27", to: "j3", colour: "black" },
        { id: "w5", from: "i34", to: "i3", colour: "black" },
      ],
      code: distanceCode,
    },
  },
  {
    id: "room-board",
    name: "Room sensor board",
    about: "An SHT40, a BH1750 and a mini PIR on one Pico. It would post temperature, humidity, light and motion to the hub: here it prints them.",
    circuit: board("room"),
  },
  {
    id: "filament-box-board",
    name: "Filament box board",
    about: "An SHT40 on GP4 and GP5 reads the box's temperature and humidity once a minute and prints what it would post to the hub.",
    circuit: board("filament-box"),
  },
  {
    id: "door-board",
    name: "Door board",
    about: "A magnet switch between GP14 and GND, read through the Pico's own pull-up. Open or shut is posted the moment it changes.",
    circuit: board("room-door"),
  },
  {
    id: "window-board",
    name: "Window board",
    about: "The door board again for the window, with its own name. A broken wire reads as open, never as shut.",
    circuit: board("room-window"),
  },
  {
    id: "doorway-board",
    name: "Doorway board",
    about: "A beam across the doorway and a contact on the frame, for the door. The hub asks it, and a cut wire reads as not clear.",
    circuit: board("doorway"),
  },
  {
    id: "room-box-board",
    name: "Room box",
    about: "A BME280, a VEML7700 and a small motion sensor on one Pico, run by the room box's own program. It prints what it would post.",
    circuit: { ...board("room-box"), code: roomBoxCode },
  },
  {
    id: practiceStarter,
    name: "Practice board",
    about: "The Pico's 3V3 lights a red LED through 330 Ω, with no program: a short one to try building with Jarvis, on a screen or for real.",
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "pico1", kind: "pico", at: [...picoAt] },
        { id: "r1", kind: "resistor", at: ["bp21", "h21"], value: 330 },
        { id: "led1", kind: "led", at: ["f21", "f23"], colour: "red" },
      ],
      wires: [
        { id: "w1", from: "j5", to: "bp5", colour: "red" },
        { id: "w2", from: "j13", to: "bn13", colour: "black" },
        { id: "w3", from: "j23", to: "bn23", colour: "black" },
      ],
      code: "",
    },
  },
];
