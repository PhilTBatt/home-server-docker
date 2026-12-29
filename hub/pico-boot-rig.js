// @ts-check
import { families, flashStart, mostFlash, sectorBytes } from "./pico-boot.js";

/**
 * @param {"rp2040" | "rp2350"} chip
 * @param {{ at: number, bytes: Uint8Array }[]} pages
 * @param {number} [family]
 * @returns {ArrayBuffer}
 */
export function uf2(chip, pages, family = families[chip]) {
  const file = new DataView(new ArrayBuffer(pages.length * 512));
  pages.forEach(({ at, bytes }, one) => {
    [0x0a324655, 0x9e5d5157, 0x00002000, at, bytes.length, one, pages.length, family].forEach((word, place) => file.setUint32(one * 512 + place * 4, word, true));
    new Uint8Array(file.buffer).set(bytes, one * 512 + 32);
    file.setUint32(one * 512 + 508, 0x0ab16f30, true);
  });
  return /** @type {ArrayBuffer} */ (file.buffer);
}

/**
 * @param {"rp2040" | "rp2350"} chip
 * @param {{ goneAfter?: number, quietAfter?: number, stuckAt?: number, taken?: boolean }} [how]
 */
export function bootPico(chip, how = {}) {
  const flash = new Uint8Array(mostFlash * 2).fill(0xff);
  const lost = () => Promise.reject(new DOMException("gone", "NetworkError"));
  const stall = { status: "stall" };
  /** @type {{ command: number, size: number, at: number, length: number } | null} */
  let waiting = null;
  /** @type {Uint8Array | null} */
  let giving = null;
  let ack = "";
  let alone = false;
  let left = false;
  let claimed = false;
  let cleared = 0;
  let reset = false;
  let asks = 0;
  const state = { restarted: false };
  const gone = () => state.restarted || asks > (how.goneAfter ?? Infinity);
  const inFlash = (/** @type {number} */ at, /** @type {number} */ size) => alone && left && at >= 0 && at + size <= flash.length && at % 256 === 0;
  const take = (/** @type {Uint8Array} */ bytes) => {
    if (bytes.length !== 32) return false;
    const packet = new DataView(bytes.buffer, bytes.byteOffset);
    const word = (/** @type {number} */ place) => packet.getUint32(place, true);
    if (word(0) !== 0x431fd10b) return false;
    const command = packet.getUint8(8);
    const sizes = /** @type {Record<number, number>} */ ({ 1: 1, 3: 8, 5: 8, 6: 0, 0x84: 8, ...(chip === "rp2040" ? { 2: 12 } : { 10: 16 }) });
    if (packet.getUint8(9) !== sizes[command]) return false;
    const at = word(16) - flashStart;
    const size = word(20);
    const length = word(12);
    if (length !== (command === 5 || command === 0x84 ? size : 0)) return false;
    if (command === 1) alone = packet.getUint8(16) === 1;
    if (command === 6) left = true;
    if (command === 3) {
      if (!inFlash(at, size) || at % sectorBytes !== 0 || size % sectorBytes !== 0) return false;
      flash.fill(0xff, at, at + size);
    }
    if (command === 5) {
      if (!inFlash(at, size)) return false;
      waiting = { command, size, at, length };
      return true;
    }
    if (command === 0x84) {
      if (!inFlash(at, size)) return false;
      giving = flash.slice(at, at + size);
      return true;
    }
    if (command === 2 && !(word(16) === 0 && word(20) === 0x20042000)) return false;
    if (command === 10 && word(16) !== 0) return false;
    ack = command === 2 || command === 10 ? "last" : "in";
    return true;
  };
  const device = {
    vendorId: 0x2e8a,
    productId: chip === "rp2040" ? 3 : 15,
    opened: false,
    configuration: { interfaces: [
      { interfaceNumber: 0, alternate: { interfaceClass: 8, interfaceSubclass: 6, interfaceProtocol: 80, endpoints: [{ direction: "in", type: "bulk", endpointNumber: 1, packetSize: 64 }, { direction: "out", type: "bulk", endpointNumber: 2, packetSize: 64 }] } },
      { interfaceNumber: 1, alternate: { interfaceClass: 255, interfaceSubclass: 0, interfaceProtocol: 0, endpoints: [{ direction: "out", type: "bulk", endpointNumber: 3, packetSize: 64 }, { direction: "in", type: "bulk", endpointNumber: 4, packetSize: 64 }] } },
    ] },
    open: async () => void (device.opened = true),
    close: async () => void (device.opened = false),
    selectConfiguration: async () => {},
    claimInterface: async (/** @type {number} */ number) => (how.taken === true || number !== 1 ? lost() : void (claimed = true)),
    clearHalt: async () => void (cleared += 1),
    async controlTransferOut(/** @type {{ request: number, index: number }} */ { request, index }) {
      reset = request === 0x41 && index === 1 && cleared === 2;
      return { status: "ok" };
    },
    controlTransferIn: async () => ({ status: "ok" }),
    async transferIn(/** @type {number} */ from, /** @type {number} */ length) {
      if (gone() || !claimed || from !== 4) return lost();
      if (asks > (how.quietAfter ?? Infinity)) return new Promise(() => {});
      if (giving !== null) {
        const piece = giving.slice(0, Math.min(length, 1024));
        giving = giving.length > piece.length ? giving.slice(piece.length) : null;
        if (giving === null) ack = "out";
        return { status: "ok", data: new DataView(piece.buffer) };
      }
      if (ack !== "in" && ack !== "last") return stall;
      if (ack === "last") state.restarted = true;
      ack = "";
      return { status: "ok", data: new DataView(new ArrayBuffer(0)) };
    },
    async transferOut(/** @type {number} */ to, /** @type {Uint8Array} */ bytes) {
      if (!claimed || !reset || to !== 3) return lost();
      const fine = { status: "ok", bytesWritten: bytes.length };
      if (waiting !== null) {
        if (gone()) return lost();
        const { at, size } = waiting;
        if (bytes.length !== size) return stall;
        bytes.forEach((byte, one) => (flash[at + one] &= byte));
        if (how.stuckAt !== undefined) flash[how.stuckAt] = 0;
        waiting = null;
        ack = "in";
        return fine;
      }
      if (ack === "out") {
        ack = "";
        return bytes.length <= 1 ? fine : stall;
      }
      asks += 1;
      if (gone()) return lost();
      return ack === "" && giving === null && take(bytes) ? fine : stall;
    },
  };
  return { device, flash, get restarted() { return state.restarted; } };
}
