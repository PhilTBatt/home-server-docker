export type Rating = { id: string; value: number; unit: string; words: string; source: { title: string; url: string } | null; confirmed: boolean };

const vishayLed = { title: "Vishay TLHR540x / TLHY540x 5 mm LED datasheet (doc 83012)", url: "https://wwwlegacy.vishay.com/docs/83012/tlhr540x_tlhy540x.pdf" };
const creeLed = { title: "Cree C503R-WAN white 5 mm LED datasheet", url: "https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/946/C503R-WAN.pdf" };
const yageo = { title: "Yageo CFR carbon film resistor specification", url: "https://cdn.sparkfun.com/assets/a/9/3/0/e/yageo-cfr_datasheet.pdf" };
const rp2040 = { title: "RP2040 datasheet, section 5.5.3", url: "https://pip-assets.raspberrypi.com/categories/814-rp2040/documents/RP-008371-DS-2-rp2040-datasheet.pdf" };
const picoSheet = { title: "Raspberry Pi Pico datasheet", url: "https://pip-assets.raspberrypi.com/categories/610-raspberry-pi-pico/documents/RP-008307-DS-3-pico-datasheet.pdf" };
const usb = { title: "Wikipedia: USB hardware", url: "https://en.wikipedia.org/wiki/USB_hardware" };
const pn2222a = { title: "onsemi PN2222A datasheet", url: "https://www.onsemi.com/pdf/datasheet/pn2222a-d.pdf" };
const irlz44n = { title: "Infineon IRLZ44NPbF datasheet", url: "https://www.infineon.com/dgdl/irlz44npbf.pdf?fileId=5546d462533600a40153567217c32725" };
const diode1n4148 = { title: "Vishay 1N4148 datasheet (doc 81857)", url: "https://www.vishay.com/docs/81857/1n4148.pdf" };
const capacitors = { title: "SparkFun: Capacitors", url: "https://learn.sparkfun.com/tutorials/capacitors" };
const buzzerSheet = { title: "TMB12A05 active buzzer datasheet", url: "https://www.electrokit.com/upload/quick/0a/0c/a15b_41037353-tds.pdf" };
const pololuMotor = { title: "Pololu 1117: 130-size brushed DC motor", url: "https://www.pololu.com/product/1117" };
const breadboard = { title: "Wikipedia: Breadboard", url: "https://en.wikipedia.org/wiki/Breadboard" };
const neopixelPower = { title: "Adafruit NeoPixel Uberguide: powering NeoPixels", url: "https://learn.adafruit.com/adafruit-neopixel-uberguide/powering-neopixels" };
const hcsr04 = { title: "HC-SR04 ultrasonic ranging module datasheet", url: "https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf" };
const sg90 = { title: "SG90 micro servo datasheet (a university's copy)", url: "https://tams.informatik.uni-hamburg.de/lehre/2023ss/vorlesung/es/doc/sg90.pdf" };
const ws2812b = { title: "WS2812B datasheet (Adafruit-hosted copy)", url: "https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf" };

function rating(id: string, value: number, unit: string, words: string, source: Rating["source"], confirmed = true): Rating {
  return { id, value, unit, words, source, confirmed };
}

export const ratings = {
  ledMaxAmps: rating("ledMaxAmps", 0.03, "A", "A 5 mm LED is rated for 30 mA at the very most.", vishayLed),
  ledMaxAmpsWhite: rating("ledMaxAmpsWhite", 0.025, "A", "A white 5 mm LED is rated for 25 mA at the very most.", creeLed),
  ledWarnAmps: rating("ledWarnAmps", 0.02, "A", "20 mA is the current LED datasheets measure at. It is plenty.", vishayLed),
  resistorWatts: rating("resistorWatts", 0.25, "W", "An ordinary through-hole resistor is a quarter-watt part.", yageo),
  pinMaxAmps: rating("pinMaxAmps", 0.012, "A", "12 mA is the strongest drive setting a Pico pin has. Past it the pin's voltage stops being dependable; it is not the point it breaks.", rp2040),
  pinsTotalAmps: rating("pinsTotalAmps", 0.05, "A", "All the Pico's pins together may give 50 mA, and take 50 mA.", rp2040),
  pinMaxVolts: rating("pinMaxVolts", 3.8, "V", "A Pico pin's absolute maximum is half a volt above its 3.3 V supply.", rp2040),
  pinBelowGroundVolts: rating("pinBelowGroundVolts", 0.5, "V", "A Pico pin may go no more than half a volt below ground.", rp2040),
  pinHighVolts: rating("pinHighVolts", 2, "V", "A Pico input is sure to read high at 2 V or more.", rp2040),
  pinLowVolts: rating("pinLowVolts", 0.8, "V", "A Pico input is sure to read low at 0.8 V or less.", rp2040),
  pico3v3Amps: rating("pico3v3Amps", 0.3, "A", "The Pico's 3V3 pin can spare 300 mA.", picoSheet),
  usbAmps: rating("usbAmps", 0.5, "A", "A USB 2.0 port gives up to 500 mA.", usb),
  npnMaxAmps: rating("npnMaxAmps", 0.5, "A", "A PN2222A is good for 500 mA through its collector.", pn2222a),
  npnMaxWatts: rating("npnMaxWatts", 0.625, "W", "A PN2222A can shed 625 mW of heat.", pn2222a),
  nmosMaxAmps: rating("nmosMaxAmps", 47, "A", "An IRLZ44N is rated for 47 A, far more than a breadboard will carry.", irlz44n),
  diodeMaxAmps: rating("diodeMaxAmps", 0.3, "A", "A 1N4148 carries 300 mA at most.", diode1n4148),
  capReverseVolts: rating("capReverseVolts", 1, "V", "A typical electrolytic capacitor puts up with about a volt the wrong way round, and not for long.", capacitors, false),
  buzzerMaxAmps: rating("buzzerMaxAmps", 0.03, "A", "The buzzer draws up to 30 mA.", buzzerSheet),
  buzzerMaxVolts: rating("buzzerMaxVolts", 7, "V", "The buzzer works from 3 V to 7 V.", buzzerSheet),
  motorStallAmps: rating("motorStallAmps", 0.8, "A", "A small DC motor pulls about 800 mA when it is held still at 6 V.", pololuMotor),
  motorRpm: rating("motorRpm", 11500, "rpm", "A small DC motor spins at about 11,500 rpm on 6 V with nothing on its shaft.", pololuMotor),
  adcPins: rating("adcPins", 3, "pins", "A Pico has three pins that can measure a voltage: GP26, GP27 and GP28.", picoSheet),
  sonarMinVolts: rating("sonarMinVolts", 5, "V", "An HC-SR04 works from 5 V.", hcsr04),
  servoMinVolts: rating("servoMinVolts", 4.8, "V", "An SG90 servo is made for 4.8 V.", sg90),
  lcdMinVolts: rating("lcdMinVolts", 4.5, "V", "A typical LCD1602 wants about 4.5 V, both as its supply and between VDD and its contrast pin.", null, false),
  breadboardAmps: rating("breadboardAmps", 1, "A", "A typical breadboard clip is good for about 1 A.", breadboard, false),
  shortOhms: rating("shortOhms", 1, "Ω", "The studio's own rule, typical of a dead short: under 1 Ω between a supply's plus and minus counts as one.", null, false),
  stripAmpsEach: rating("stripAmpsEach", 0.06, "A", "Each LED on a WS2812B strip takes up to 60 mA at full white.", neopixelPower),
  stripMinVolts: rating("stripMinVolts", 3.5, "V", "A typical WS2812B strip needs about 3.5 V before it does anything.", ws2812b, false),
} as const satisfies Readonly<Record<string, Rating>>;

export type RatingId = keyof typeof ratings;

export function ledLimit(colour: string | undefined): Rating {
  return colour === "white" ? ratings.ledMaxAmpsWhite : ratings.ledMaxAmps;
}

export function pinLevel(volts: number, last: 0 | 1): 0 | 1 {
  if (volts >= ratings.pinHighVolts.value) return 1;
  if (volts <= ratings.pinLowVolts.value) return 0;
  return last;
}
