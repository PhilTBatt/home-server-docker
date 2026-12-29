// @ts-check
export const picoVendor = 0x2e8a;
export const stopTries = 8;
export const quietMs = 10_000;
export const setUpSaid = "Set up. Restarting.";
const commClass = 2;
const serialSubclass = 2;
const dataClass = 10;
const setLine = 0x20;
const setReady = 0x22;
const readBytes = 4096;
const writeBytes = 1024;
const banner = "raw REPL; CTRL-B to exit\r\n>";
const bootNames = /** @type {Record<number, "rp2040" | "rp2350">} */ ({ 0x0003: "rp2040", 0x000f: "rp2350" });
const encoder = new TextEncoder();

/**
 * @typedef {{ direction: "in" | "out", type: string, endpointNumber: number, packetSize: number }} Endpoint
 * @typedef {{ interfaceNumber: number, alternate: { interfaceClass: number, interfaceSubclass: number, interfaceProtocol: number, endpoints: Endpoint[] } }} UsbInterface
 * @typedef {{ requestType: "class" | "vendor" | "standard", recipient: "interface" | "device", request: number, value: number, index: number }} Setup
 * @typedef {{ vendorId: number, productId: number, opened: boolean, configuration: { interfaces: UsbInterface[] } | null, open: () => Promise<void>, close: () => Promise<void>, selectConfiguration: (value: number) => Promise<void>, claimInterface: (number: number) => Promise<void>, clearHalt?: (direction: "in" | "out", endpoint: number) => Promise<void>, controlTransferOut: (setup: Setup, data?: Uint8Array) => Promise<{ status?: string }>, controlTransferIn: (setup: Setup, length: number) => Promise<{ status?: string, data?: DataView }>, transferIn: (endpoint: number, length: number) => Promise<{ status?: string, data?: DataView }>, transferOut: (endpoint: number, data: Uint8Array) => Promise<{ status?: string, bytesWritten?: number }> }} UsbDevice
 * @typedef {{ getDevices: () => Promise<UsbDevice[]>, requestDevice: (ask: { filters: { vendorId: number }[] }) => Promise<UsbDevice> }} Usb
 * @typedef {"none" | "taken" | "lost" | "stuck" | "failed" | "strange"} Why
 * @typedef {{ machine: string, wifi: boolean, gadget: boolean, own: string[] }} Board
 */

export class PicoFault extends Error {
  /**
   * @param {Why} why
   * @param {string} [said]
   */
  constructor(why, said = "") {
    super(said === "" ? why : said);
    this.why = why;
  }
}

/** @returns {boolean} */
const onAndroid = () => /\bAndroid\b/.test(navigator.userAgent ?? "");

/**
 * @returns {Usb | null}
 */
export function usbHere() {
  const usb = /** @type {{ usb?: Usb }} */ (navigator);
  return usb.usb !== undefined && onAndroid() ? usb.usb : null;
}

/** @returns {boolean} */
export const chromeCould = () => onAndroid() && usbHere() === null;

/**
 * @param {UsbDevice} device
 * @returns {"python" | "rp2040" | "rp2350" | "other"}
 */
export function deviceKind(device) {
  if (device.vendorId !== picoVendor) return "other";
  return bootNames[device.productId] ?? (device.productId === 0x0005 ? "python" : "other");
}

/**
 * @param {Usb} usb
 * @returns {Promise<UsbDevice>}
 */
export async function pickPico(usb) {
  const known = (await usb.getDevices()).filter((one) => deviceKind(one) !== "other");
  if (known.length === 1) return known[0];
  try {
    return await usb.requestDevice({ filters: [{ vendorId: picoVendor }] });
  } catch {
    throw new PicoFault("none");
  }
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
const rest = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * @param {UsbDevice} device
 */
export async function openDevice(device) {
  try {
    if (!device.opened) await device.open();
    if (device.configuration === null) await device.selectConfiguration(1);
  } catch {
    throw new PicoFault("taken");
  }
}

/**
 * @param {UsbDevice} device
 */
export async function openSerial(device) {
  await openDevice(device);
  const faces = device.configuration?.interfaces ?? [];
  const at = faces.findIndex((one) => one.alternate.interfaceClass === commClass && one.alternate.interfaceSubclass === serialSubclass);
  const comm = faces[at];
  const data = faces.slice(at + 1).find((one) => one.alternate.interfaceClass === dataClass);
  const from = data?.alternate.endpoints.find((one) => one.direction === "in" && one.type === "bulk")?.endpointNumber;
  const to = data?.alternate.endpoints.find((one) => one.direction === "out" && one.type === "bulk")?.endpointNumber;
  if (comm === undefined || data === undefined || from === undefined || to === undefined) throw new PicoFault("strange");
  const ask = /** @type {const} */ ({ requestType: "class", recipient: "interface", index: comm.interfaceNumber });
  try {
    await device.claimInterface(comm.interfaceNumber);
    await device.claimInterface(data.interfaceNumber);
    await device.controlTransferOut({ ...ask, request: setLine, value: 0 }, new Uint8Array([0x00, 0xc2, 0x01, 0x00, 0, 0, 8]));
    await device.controlTransferOut({ ...ask, request: setReady, value: 3 });
  } catch {
    await device.close().catch(() => undefined);
    throw new PicoFault("taken");
  }
  /** @type {number[]} */
  let heard = [];
  let gone = false;
  let wake = () => {};
  const listen = async () => {
    while (!gone) {
      try {
        const got = await device.transferIn(from, readBytes);
        if (got.status === "stall") await device.clearHalt?.("in", from);
        if (got.data !== undefined) for (let one = 0; one < got.data.byteLength; one += 1) heard.push(got.data.getUint8(one));
      } catch {
        gone = true;
      }
      wake();
    }
  };
  void listen();
  return {
    /**
     * @param {number} ms
     * @returns {Promise<number | null>}
     */
    async byte(ms) {
      if (heard.length === 0 && !gone) {
        await new Promise((/** @type {(value?: unknown) => void} */ done) => {
          const late = setTimeout(done, ms);
          wake = () => {
            if (heard.length === 0 && !gone) return;
            clearTimeout(late);
            done();
          };
        });
        wake = () => {};
      }
      const one = heard.shift();
      if (one !== undefined) return one;
      if (gone) throw new PicoFault("lost");
      return null;
    },
    waiting: () => heard.length,
    forget() {
      heard = [];
    },
    /** @param {string | Uint8Array} what */
    async send(what) {
      const bytes = typeof what === "string" ? encoder.encode(what) : what;
      for (let at = 0; at < bytes.length; at += writeBytes) {
        const piece = bytes.slice(at, at + writeBytes);
        const sent = await device.transferOut(to, piece).catch(() => null);
        if (sent === null || (sent.bytesWritten ?? piece.length) !== piece.length) throw new PicoFault("lost");
      }
    },
    async close() {
      gone = true;
      wake();
      await device.close().catch(() => undefined);
    },
  };
}

/** @typedef {Awaited<ReturnType<typeof openSerial>>} Link */

/**
 * @param {Link} link
 * @param {number} ms
 * @returns {Promise<number>}
 */
async function next(link, ms = quietMs) {
  const one = await link.byte(ms);
  if (one === null) throw new PicoFault("stuck");
  return one;
}

/**
 * @param {Link} link
 */
export async function stopIt(link) {
  for (let go = 0; go < stopTries; go += 1) {
    await link.send("\r\x03\x03");
    await rest(60);
    link.forget();
    await link.send("\x01");
    let tail = "";
    for (;;) {
      const one = await link.byte(400);
      if (one === null) break;
      tail = `${tail}${String.fromCharCode(one)}`.slice(-banner.length);
      if (tail === banner) return;
    }
  }
  throw new PicoFault("stuck");
}

/**
 * @param {Link} link
 * @param {string} code
 * @param {(text: string) => void} [saying]
 * @param {(share: number) => void} [sending]
 * @returns {Promise<string>}
 */
export async function runOn(link, code, saying = () => {}, sending = () => {}) {
  const bytes = encoder.encode(code);
  await link.send("\x05A\x01");
  if ((await next(link)) !== 0x52 || (await next(link)) !== 1) throw new PicoFault("strange");
  const step = (await next(link)) | ((await next(link)) << 8);
  let room = step;
  let at = 0;
  let cut = false;
  while (at < bytes.length) {
    while (!cut && (room === 0 || link.waiting() > 0)) {
      const one = await next(link);
      if (one === 1) room += step;
      else if (one === 4) cut = true;
    }
    if (cut) break;
    const piece = bytes.slice(at, at + room);
    await link.send(piece);
    at += piece.length;
    room -= piece.length;
    sending(at / bytes.length);
  }
  await link.send("\x04");
  if (!cut) while ((await next(link)) !== 4);
  const until = async (/** @type {(text: string) => void} */ each) => {
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const one = await next(link);
      if (one === 4) return text;
      const more = decoder.decode(new Uint8Array([one]), { stream: true });
      text += more;
      if (one === 10) each(text);
    }
  };
  const said = (await until(saying)).replace(/\r\n/g, "\n");
  const wrong = (await until(() => {})).trim();
  while ((await next(link)) !== 0x3e);
  if (wrong !== "") throw new PicoFault("failed", wrong.split(/\r?\n/).at(-1));
  return said;
}

const lookCode = `import json
import os
import machine
names = os.listdir()
if "slot" in names:
    machine.WDT(timeout=8000)
try:
    import network
    wifi = True
except ImportError:
    wifi = False
own = []
ours = "slot" in names
if not ours and "secrets.py" in names:
    try:
        with open("secrets.py") as file:
            ours = "\\nGADGET = True\\n" in file.read()
    except (OSError, ValueError):
        pass
if not ours:
    for name in ("main.py", "secrets.py", "mine.json"):
        if name in names and os.stat(name)[6] > 0:
            own.append(name)
    for place in ("a", "b"):
        try:
            own += [place + "/" + name for name in os.listdir(place)]
        except OSError:
            pass
print(json.dumps([os.uname().machine, wifi, "slot" in names, own]))
`;

const readCode = (/** @type {string[]} */ names) => `import sys
names = ${JSON.stringify(names)}
for name in names:
    if len(names) > 1:
        print("# ==== " + name + " ====")
    try:
        with open(name) as file:
            while True:
                piece = file.read(256)
                if not piece:
                    break
                sys.stdout.write(piece.replace("\\x04", ""))
    except (OSError, ValueError):
        print("(this one isn't words, so it isn't in this copy)")
    if len(names) > 1:
        print()
`;

/**
 * @param {Link} link
 * @returns {Promise<Board>}
 */
export async function lookAt(link) {
  /** @type {unknown} */
  let said = null;
  try {
    said = JSON.parse(await runOn(link, lookCode));
  } catch (problem) {
    if (problem instanceof PicoFault) throw problem;
  }
  if (!Array.isArray(said) || typeof said[0] !== "string" || !Array.isArray(said[3])) throw new PicoFault("strange");
  const [machine, wifi, gadget, own] = said;
  return { machine: machine.replace(/[^\x20-\x7e]/g, "").slice(0, 80), wifi: wifi === true, gadget: gadget === true, own: own.map(String) };
}

/**
 * @param {Link} link
 * @param {string[]} names
 * @returns {Promise<string>}
 */
export const readOwn = (link, names) => runOn(link, readCode(names));

/**
 * @param {Link} link
 * @param {string} text
 * @param {(share: number) => void} sending
 * @param {(wrote: number) => void} writing
 */
export async function putOn(link, text, sending, writing) {
  const files = [...text.matchAll(/^ {4}"/gm)].length;
  let told = "";
  try {
    told = await runOn(link, text, (said) => {
      told = said;
      writing([...said.matchAll(/^wrote /gm)].length);
    }, sending);
  } catch (problem) {
    if (!(problem instanceof PicoFault) || problem.why !== "lost") throw problem;
  }
  const wrote = [...told.matchAll(/^wrote /gm)].length;
  if (told.includes(setUpSaid) || (files > 0 && wrote === files)) return;
  throw new PicoFault("lost", wrote === 0 ? "" : `${wrote} of ${files}`);
}
