# The board, the parts and the limits

All from `hub/src/circuits/model.ts` (the format, the catalogue and the Pico's pinout) and `hub/src/circuits/ratings.ts` (the limits and their sources). If a refusal disagrees with this file, the hub is right: say so to Phil and go by its words.

## Parts
`at` lists the legs' holes in the order given here. A part takes only its own fields. `add` fills in any you leave out with the default.

| kind | id | legs, in order | footprint | fields (default) |
|---|---|---|---|---|
| `battery` | `bat1` | `p n` | leads | `value` volts: 3, 4.5, 6 or 9 (9) |
| `supply` (USB 5 V) | `usb1` | `p n` | leads | `value` amps it can give: 0.5, 1, 2 or 3 (1) |
| `resistor` | `r1` | `a b` | bends | `value` ohms, 1 to 10,000,000 (330) |
| `pot` | `pot1` | `a w b` | row | `value` ohms, 100 to 1,000,000 (10,000); `set` 0 to 1, the wiper, 0 at `a` (0.5) |
| `led` | `led1` | `a k` (`a` is plus) | bends | `colour`: red, yellow, green, blue or white (red) |
| `capacitor` | `c1` | `p n` | bends | `value` farads, 0.00000000001 to 0.0047 (0.00001); drawn polarised from 1 µF |
| `button` | `btn1` | `a1 a2 b1 b2` | across the gap (below) | none |
| `switch` (slide) | `sw1` | `a c b` | row | `set` 0 or 1: 0 joins `c` to `a`, 1 joins `c` to `b` (0) |
| `diode` (1N4148) | `d1` | `a k` (`k` is the stripe) | bends | none |
| `npn` (PN2222A) | `q1` | `e b c` | row | none |
| `nmos` (IRLZ44N) | `m1` | `g d s` | row | none |
| `motor` (small DC) | `mot1` | `p n` | leads | none |
| `buzzer` (active, 5 V) | `bz1` | `p n` | bends | none |
| `ldr` (light sensor) | `ldr1` | `a b` | bends | `set` 0 to 1, the light on it, 0 dark (0.5) |
| `pico` | `pico1` | `p1` to `p40` | across the gap (below) | none; one per circuit |
| `strip` (WS2812B) | `px1` | `v d g` (5 V, data, ground) | leads | `count` LEDs, 1 to 60 (8) |
| `imu` (MPU-6050 on a GY-521) | `imu1` | `vcc gnd scl sda xda xcl ad0 int` | row | none; two on one pair of wires need one's `ad0` on 3V3(OUT), which moves it to 0x69 |
| `sht` (SHT40 temperature and humidity) | `sht1` | `vin 3vo gnd scl sda` | row | `value` degrees C, -10 to 50 (21); `set` 0 to 1, the humidity (0.45); one per circuit |
| `lux` (BH1750 light sensor) | `lux1` | `vin 3vo gnd scl sda addr` | row | `set` 0 to 1, the light, 0 dark to about 31,600 lux (0.5); one per circuit |
| `pir` (mini PIR) | `pir1` | `vcc out gnd` | row | `set` 0 or 1: 1 is movement, `out` high (0) |
| `joystick` (two-axis joystick) | `joy1` | `gnd vcc vrx vry sw` | leads | `set` 0 to 1 across and `value` 0 to 1 up (0.5 each); feed it 3V3, and VRx and VRy only read on GP26 to GP28 |
| `keypad` (4 by 4 keypad) | `kp1` | `r1 r2 r3 r4 c1 c2 c3 c4` | leads | none; keys are held on the phone only |
| `lcd` (LCD1602, 16 pins) | `lcd1` | `vss vdd v0 rs rw e d0 d1 d2 d3 d4 d5 d6 d7 a k` | leads | none; needs 5 V, RW on ground and V0 near ground |
| `servo` (hobby servo) | `srv1` | `gnd v sig` | leads | none; needs 5 V on `v` |
| `sonar` (HC-SR04) | `dist1` | `vcc trig echo gnd` | leads | `value` 2 to 400 cm (20), 400 being nothing in range; needs 5 V, and Echo needs two resistors before a Pico pin |
| `reed` (door contact) | `reed1` | `a b` | leads | `set` 0 or 1: 1 is shut, the leads joined (1) |
| `beam` (infrared break beam pair) | `beam1` | `led ledgnd vcc out gnd` | leads | `set` 0 or 1: 1 is clear, the receiver seeing the sender (1) |
| `bme` (BME280 temperature, humidity and pressure) | `bme1` | `vcc gnd sda scl addr cs` | row | `value` degrees C, -10 to 50 (21); `set` 0 to 1, the humidity (0.45); `count` 1 to 60, the pressure in hPa less 970 (43). I2C 0x77, or 0x76 with `addr` wired to ground |
| `veml` (VEML7700 light sensor) | `veml1` | `vin 3vo gnd scl sda` | row | `set` 0 to 1, the light, 0 dark to about 31,600 lux (0.5). I2C 0x10 |
| `oled` (0.96 inch 128 by 64 screen) | `oled1` | `gnd vcc scl sda`, in either order on the board (below) | row | `set` 0 or 1: 0 is an SSD1306, 1 an SH1106 (0). I2C 0x3C |
| `dial` (rotary encoder board) | `dial1` | `gnd 3v3 sda scl` | row | `value` 48 to 55, its I2C address, 0x30 to 0x37 (48) |

**Footprints**
- **Bends:** any two different holes at most 12 apart, counted on the grid. Columns count one each. Counted down from the top, rows sit at `bn` 0, `bp` 1, `j` to `f` 3 to 7, `e` to `a` 10 to 14, `tn` 16 and `tp` 17. So `a30` to `j30` (11) fits, and `tp3` to `j3` (14) doesn't.
- **Leads:** any different holes, rails included.
- **Row:** next-door columns of one row from `a` to `j`, never a rail, left to right in leg order or exactly reversed. In row `a` put a sensor in reversed, so its board hangs off the edge instead of over the holes its wires need; a `bme`, an `oled` or a `dial` left to right. The motion sensor takes 8 columns.
- **The small screen's two orders:** real `oled` boards have their pins as VCC GND SCL SDA or GND VCC SCL SDA. `at` is always `gnd vcc scl sda`, so the holes say which: `[a31, a30, a32, a33]` is VCC first, as Phil's is and as a new one should be, and `[a30, a31, a32, a33]` is GND first. Tell him to read the four letters on his board before he wires it. To change the order, `move` it to the other four and move its two power wires with it, or let him tap the screen and pick.
- **Button:** either `[eN, eN+2, fN, fN+2]`, or turned right round, `[fN, fN-2, eN, eN-2]`. `a1` and `b1` are always joined, and so are `a2` and `b2`. Pressed joins `a1` to `a2`, so column N to column N+2 (N-2 turned).
- **Pico:** either `p1` to `p20` at `cN` to `cN+19` and `p21` to `p40` at `hN+19` back to `hN`, or turned right round, `p1` to `p20` at `hN` to `hN-19` and `p21` to `p40` at `cN-19` up to `cN`. On a half board, N runs from 1 to 11 the usual way round.

**Ids:** parts are their prefix plus 1 to 999, and wires `w1` to `w999`. A new one gets the lowest free number.

## The Pico at `c1` (as in the lessons)
GP pins are what code names: `Pin(15)` is GP15. Every other hole in a pin's strip is that pin.

| pin | name | hole | | pin | name | hole |
|---|---|---|---|---|---|---|
| 1 | GP0 | c1 | | 21 | GP16 | h20 |
| 2 | GP1 | c2 | | 22 | GP17 | h19 |
| 3 | GND | c3 | | 23 | GND | h18 |
| 4 | GP2 | c4 | | 24 | GP18 | h17 |
| 5 | GP3 | c5 | | 25 | GP19 | h16 |
| 6 | GP4 | c6 | | 26 | GP20 | h15 |
| 7 | GP5 | c7 | | 27 | GP21 | h14 |
| 8 | GND | c8 | | 28 | GND | h13 |
| 9 | GP6 | c9 | | 29 | GP22 | h12 |
| 10 | GP7 | c10 | | 30 | RUN | h11 |
| 11 | GP8 | c11 | | 31 | GP26 (ADC0) | h10 |
| 12 | GP9 | c12 | | 32 | GP27 (ADC1) | h9 |
| 13 | GND | c13 | | 33 | AGND | h8 |
| 14 | GP10 | c14 | | 34 | GP28 (ADC2) | h7 |
| 15 | GP11 | c15 | | 35 | ADC_VREF | h6 |
| 16 | GP12 | c16 | | 36 | 3V3(OUT) | h5 |
| 17 | GP13 | c17 | | 37 | 3V3_EN | h4 |
| 18 | GND | c18 | | 38 | GND | h3 |
| 19 | GP14 | c19 | | 39 | VSYS | h2 |
| 20 | GP15 | c20 | | 40 | VBUS | h1 |

**At another column:** for N other than 1, pins 1 to 20 are at `c(N+pin-1)` and pins 21 to 40 at `h(N+40-pin)`. `get_circuit` gives every pin's hole anyway: use those.

**How the simulator runs the pins:**
- VBUS is a 5 V source (it folds back at 0.5 A), and 3V3(OUT) is a 3.3 V source (it folds back at 0.3 A).
- All the GND pins and AGND are one ground.
- A GP pin set as an output is 3.3 V or 0 behind 40 ohms.
- A pull-up or pull-down is 60 kilohms.
- An input reads 1 at 2.0 V or more and 0 at 0.8 V or less.
- RUN, ADC_VREF, 3V3_EN and VSYS are left open.

## Checklist for each edit
1. The hole is on this board: rows `a` to `j`, or `tp`, `tn`, `bp`, `bn`; columns 1 to 30 on a half board, 1 to 63 on a full one.
2. Nothing else is in it after the edits before this one: no part's leg and no wire's end.
3. The legs are in the kind's order and the footprint fits.
4. Only the kind's own fields, with values from the table.
5. Each part's legs sit in different strips, and so do each wire's two ends.
6. The part reaches what it should. Its strip holds the leg or wire it's meant to meet, and an LED's `a` faces the plus side.
7. 8 edits or fewer in the call, and the circuit makes sense after it.

## Readings, states and faults
- **Readings:**
  - a two-legged part's `volts` are its first leg minus its second (an LED's `a` minus `k`, so negative means backwards);
  - a transistor's are collector minus emitter, a MOSFET's drain minus source, a strip's `v` minus `g`, and a motion sensor's `vcc` minus `gnd`;
  - a pot, button, switch or Pico gives the volts and amps of whichever piece of it carries the most current;
  - `amps` are the current through it;
  - a battery's or supply's `amps` are what it gives;
  - a Pico's `amps` are the most through any one pin.
- **States:**
  - `lit` is an LED above 0.5 mA, and `off` is no;
  - `sounding` is a buzzer at 3 V or more;
  - `spinning` is a motor above a tenth of 11,500 rpm;
  - `burnt`, `smoking`, `pressed` and `ok` come only in the phone's numbers.
- **Faults:**
  - `led-burnt`: too much current went through it. It stays open until "Fit a new one".
  - `resistor-hot`: smoking, at more than 0.25 W. It still conducts.
  - `short`: a battery, supply or Pico power pin is giving over 50 mA into a path under 1 ohm.
  - `pin-over`: a Pico pin is past its limits below.
  - `supply-limited`: the supply can't give that much, and is folding back.
  - `reversed-cap`: a capacitor of 1 µF or more has over 1 V the wrong way.
  - `transistor-over`: a transistor is carrying more than it's rated for.
  - `wired-wrong`: a joystick, screen, servo or distance sensor is wired in a way that harms nothing but can't work (the wrong voltage, a contrast pin left loose, a divider that leaves too little).

  The hub's own numbers only ever give `led-burnt`, `resistor-hot` and `supply-limited`. The rest come from the phone.

## Figures for sums
LED volts at 20 mA, typical and not confirmed (`docs/circuits.md`, Part models): red 2.0, yellow 2.1, green 2.2, blue and white 3.3. The resistor is (supply volts - LED volts) / current. For example (9 - 2.0) / 0.02 = 350 ohm, so use the next value up.

## Limits (`ratings.ts`, sources in `docs/circuits.md`, "Limits and where they come from")
| what | limit | source |
|---|---|---|
| LED | 30 mA at most (white 25 mA); 20 mA is plenty | Vishay TLHR540x / TLHY540x; Cree C503R-WAN |
| Resistor | 0.25 W | Yageo CFR |
| One Pico pin | 12 mA, the strongest drive setting; past it the voltage isn't dependable (lesson 7: a pin is set to give about 4 mA) | RP2040 datasheet, 5.5.3 |
| All Pico pins together | 50 mA out, 50 mA in | RP2040 datasheet, 5.5.3 |
| A Pico pin's voltage | 3.8 V at most, 0.5 V below ground at most: never 5 V | RP2040 datasheet, 5.5.3 |
| 3V3(OUT) | 300 mA | Pico datasheet |
| USB port (VBUS) | 500 mA | Wikipedia: USB hardware |
| PN2222A | 500 mA, 625 mW | onsemi PN2222A |
| IRLZ44N | 47 A (its sheet stops at a 4 V gate; at 3.3 V unconfirmed) | Infineon IRLZ44N |
| 1N4148 | 300 mA | Vishay 1N4148 |
| Buzzer | 30 mA, 3 to 7 V | TMB12A05 |
| Motor | about 800 mA held still at 6 V; 11,500 rpm free | Pololu 1117 |
| Breadboard clip | about 1 A, typical | Wikipedia: Breadboard |
| Strip LED | 60 mA at full white (planning figure; newer chips nearer 36 mA); dark below about 3.5 V, typical | Adafruit NeoPixel Uberguide; WS2812B datasheet |
