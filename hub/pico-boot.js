// @ts-check
import { PicoFault, openDevice } from "./pico-usb.js";

export const flashStart = 0x10000000;
export const pageBytes = 256;
export const sectorBytes = 4096;
export const mostFlash = 2 * 1024 * 1024;
export const families = /** @type {Record<"rp2040" | "rp2350", number>} */ ({ rp2040: 0xe48bff56, rp2350: 0xe48bff59 });
const blockBytes = 512;
const first = 0x0a324655;
const second = 0x9e5d5157;
const last = 0x0ab16f30;
const notFlash = 0x00000001;
const hasFamily = 0x00002000;
const magic = 0x431fd10b;
const commands = { alone: 0x01, restart: 0x02, erase: 0x03, write: 0x05, leaveXip: 0x06, restart2: 0x0a, read: 0x84 };
const resetFace = 0x41;
const stackTop = 0x20042000;
const restartMs = 500;
export const bootMostMs = 10_000;

/** @typedef {import("./pico-usb.js").UsbDevice} UsbDevice */
/** @typedef {{ at: number, bytes: Uint8Array }} Sector */

/**
 * @param {ArrayBuffer} file
 * @param {"rp2040" | "rp2350"} chip
 * @returns {Sector[]}
 */
export function sectorsOf(file, chip) {
  const wrong = () => new PicoFault("failed", "MicroPython's file isn't one this Pico takes.");
  if (file.byteLength === 0 || file.byteLength % blockBytes !== 0) throw wrong();
  const view = new DataView(file);
  /** @type {Map<number, Uint8Array>} */
  const found = new Map();
  let pages = 0;
  for (let at = 0; at < file.byteLength; at += blockBytes) {
    const word = (/** @type {number} */ place) => view.getUint32(at + place, true);
    if (word(0) !== first || word(4) !== second || word(blockBytes - 4) !== last) throw wrong();
    if ((word(8) & notFlash) !== 0 || (word(8) & hasFamily) === 0 || word(28) !== families[chip]) continue;
    const to = word(12) - flashStart;
    const size = word(16);
    if (size !== pageBytes || to < 0 || to % pageBytes !== 0 || to + size > mostFlash) throw wrong();
    const sector = to - (to % sectorBytes);
    const bytes = found.get(sector) ?? new Uint8Array(sectorBytes).fill(0xff);
    bytes.set(new Uint8Array(file, at + 32, size), to - sector);
    found.set(sector, bytes);
    pages += 1;
  }
  if (pages === 0 || !found.has(0)) throw wrong();
  return [...found].sort(([one], [other]) => one - other).map(([at, bytes]) => ({ at: flashStart + at, bytes }));
}

/**
 * @template T
 * @param {Promise<T>} going
 * @returns {Promise<T>}
 */
function soon(going) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let late;
  const stuck = new Promise((/** @type {(value: never) => void} */ _done, failed) => {
    late = setTimeout(() => failed(new PicoFault("stuck")), bootMostMs);
  });
  return Promise.race([going.catch(() => Promise.reject(new PicoFault("lost"))), stuck]).finally(() => clearTimeout(late));
}

/**
 * @param {UsbDevice} device
 */
export async function openBoot(device) {
  await openDevice(device);
  const face = device.configuration?.interfaces.find((one) => one.alternate.interfaceClass === 255);
  const from = face?.alternate.endpoints.find((one) => one.direction === "in")?.endpointNumber;
  const to = face?.alternate.endpoints.find((one) => one.direction === "out")?.endpointNumber;
  if (face === undefined || from === undefined || to === undefined) throw new PicoFault("strange");
  try {
    await device.claimInterface(face.interfaceNumber);
    await device.clearHalt?.("in", from);
    await device.clearHalt?.("out", to);
    await device.controlTransferOut({ requestType: "vendor", recipient: "interface", request: resetFace, value: 0, index: face.interfaceNumber });
  } catch {
    await device.close().catch(() => undefined);
    throw new PicoFault("taken");
  }
  let token = 0;
  const refused = () => new PicoFault("failed", "it wouldn't take a piece of MicroPython.");
  const sent = async (/** @type {Uint8Array} */ bytes) => {
    const done = await soon(device.transferOut(to, bytes));
    if (done.status !== "ok" || (done.bytesWritten ?? bytes.length) !== bytes.length) throw refused();
  };
  /**
   * @param {number} command
   * @param {number[]} words
   * @param {{ give?: Uint8Array, take?: number, size?: number }} [more]
   * @returns {Promise<Uint8Array>}
   */
  const ask = async (command, words, more = {}) => {
    const { give, take = 0, size = words.length * 4 } = more;
    const packet = new DataView(new ArrayBuffer(32));
    token += 1;
    packet.setUint32(0, magic, true);
    packet.setUint32(4, token, true);
    packet.setUint8(8, command);
    packet.setUint8(9, size);
    packet.setUint32(12, give?.length ?? take, true);
    words.forEach((word, at) => packet.setUint32(16 + at * 4, word >>> 0, true));
    await sent(new Uint8Array(packet.buffer));
    if (give !== undefined) await sent(give);
    if (take === 0) {
      const done = await soon(device.transferIn(from, 64));
      if (done.status !== "ok") throw refused();
      return new Uint8Array(0);
    }
    const got = new Uint8Array(take);
    for (let at = 0; at < take;) {
      const piece = await soon(device.transferIn(from, take - at));
      if (piece.status !== "ok" || piece.data === undefined || piece.data.byteLength === 0) throw refused();
      got.set(new Uint8Array(piece.data.buffer, piece.data.byteOffset, piece.data.byteLength), at);
      at += piece.data.byteLength;
    }
    await sent(new Uint8Array([0]));
    return got;
  };
  return { ask, close: () => device.close().catch(() => undefined) };
}

/**
 * @param {UsbDevice} device
 * @param {"rp2040" | "rp2350"} chip
 * @param {ArrayBuffer} file
 * @param {(share: number) => void} [going]
 */
export async function putPython(device, chip, file, going = () => {}) {
  const sectors = sectorsOf(file, chip);
  const boot = await openBoot(device);
  try {
    await boot.ask(commands.alone, [1], { size: 1 });
    await boot.ask(commands.leaveXip, []);
    const start = sectors[0];
    const later = sectors.slice(1);
    await boot.ask(commands.erase, [start.at, sectorBytes]);
    let done = 0;
    for (const sector of [...later, start]) {
      if (sector !== start) await boot.ask(commands.erase, [sector.at, sectorBytes]);
      await boot.ask(commands.write, [sector.at, sectorBytes], { give: sector.bytes });
      const back = await boot.ask(commands.read, [sector.at, sectorBytes], { take: sectorBytes });
      if (!back.every((byte, at) => byte === sector.bytes[at])) throw new PicoFault("failed", "What the Pico read back wasn't what was sent.");
      done += 1;
      going(done / sectors.length);
    }
    if (chip === "rp2040") await boot.ask(commands.restart, [0, stackTop, restartMs]);
    else await boot.ask(commands.restart2, [0, restartMs, 0, 0]);
  } finally {
    await boot.close();
  }
}
