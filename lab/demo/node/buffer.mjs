const encoder = new TextEncoder();
const loose = new TextDecoder("utf-8", { ignoreBOM: true });
const normal = (encoding) => {
  const name = String(encoding ?? "utf8").toLowerCase();
  return { "utf-8": "utf8", binary: "latin1", "ucs-2": "utf16le", ucs2: "utf16le", "utf-16le": "utf16le" }[name] ?? name;
};
const plain = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const safe = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const values = new Int16Array(128).fill(-1);
for (let index = 0; index < 64; index += 1) {
  values[plain.charCodeAt(index)] = index;
  values[safe.charCodeAt(index)] = index;
}

function fromBase64(text) {
  const out = [];
  let held = 0;
  let bits = 0;
  for (const letter of text) {
    if (letter === "=") break;
    const value = letter.charCodeAt(0) < 128 ? values[letter.charCodeAt(0)] : -1;
    if (value < 0) continue;
    held = ((held << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((held >> bits) & 255);
    }
  }
  return Uint8Array.from(out);
}
function toBase64(bytes, letters, padded) {
  const out = [];
  for (let at = 0; at < bytes.length; at += 3) {
    const left = bytes.length - at;
    const three = (bytes[at] << 16) | ((bytes[at + 1] ?? 0) << 8) | (bytes[at + 2] ?? 0);
    out.push(letters[three >> 18], letters[(three >> 12) & 63], left > 1 ? letters[(three >> 6) & 63] : padded ? "=" : "", left > 2 ? letters[three & 63] : padded ? "=" : "");
  }
  return out.join("");
}
function fromHex(text) {
  const out = [];
  for (let at = 0; at + 1 < text.length; at += 2) {
    const pair = text.slice(at, at + 2);
    if (!/^[0-9a-f]{2}$/i.test(pair)) break;
    out.push(Number.parseInt(pair, 16));
  }
  return Uint8Array.from(out);
}
function bytesOf(text, encoding) {
  const name = normal(encoding);
  if (name === "utf8") return encoder.encode(text);
  if (name === "hex") return fromHex(text);
  if (name === "base64" || name === "base64url") return fromBase64(text);
  if (name === "latin1" || name === "ascii") return Uint8Array.from(text, (letter) => letter.charCodeAt(0) & 255);
  if (name === "utf16le") return new Uint8Array(Uint16Array.from({ length: text.length }, (_, index) => text.charCodeAt(index)).buffer);
  throw Object.assign(new TypeError(`Unknown encoding: ${encoding}`), { code: "ERR_UNKNOWN_ENCODING" });
}
const over = (most) => Object.assign(new RangeError(`The value of "offset" is out of range. It must be >= 0 and <= ${most}.`), { code: "ERR_OUT_OF_RANGE" });

export class Buffer extends Uint8Array {
  static from(value, second, third) {
    if (typeof value === "string") return Buffer.over(bytesOf(value, second));
    if (value instanceof ArrayBuffer || (typeof SharedArrayBuffer !== "undefined" && value instanceof SharedArrayBuffer)) return new Buffer(value, second ?? 0, third ?? value.byteLength - (second ?? 0));
    if (value?.type === "Buffer" && Array.isArray(value.data)) return Buffer.from(value.data);
    if (value === null || value === undefined || typeof value === "number") throw Object.assign(new TypeError('The first argument must be of type string or an instance of Buffer, ArrayBuffer, or Array'), { code: "ERR_INVALID_ARG_TYPE" });
    const made = new Buffer(value.length);
    for (let index = 0; index < value.length; index += 1) made[index] = value[index];
    return made;
  }
  static over(bytes) {
    return new Buffer(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  static of(...bytes) {
    return Buffer.from(bytes);
  }
  static alloc(size, fill, encoding) {
    const made = new Buffer(size);
    return fill === undefined ? made : made.fill(fill, encoding);
  }
  static allocUnsafe(size) {
    return new Buffer(size);
  }
  static allocUnsafeSlow(size) {
    return new Buffer(size);
  }
  static isBuffer(value) {
    return value instanceof Buffer;
  }
  static isEncoding(name) {
    return ["utf8", "hex", "base64", "base64url", "latin1", "ascii", "utf16le"].includes(normal(name));
  }
  static byteLength(value, encoding) {
    return typeof value === "string" ? bytesOf(value, encoding).length : value.byteLength;
  }
  static concat(list, total = list.reduce((sum, one) => sum + one.length, 0)) {
    const made = new Buffer(total);
    let at = 0;
    for (const one of list) {
      if (at >= total) break;
      made.set(one.subarray(0, total - at), at);
      at += one.length;
    }
    return made;
  }
  static compare(one, other) {
    const shared = Math.min(one.length, other.length);
    for (let index = 0; index < shared; index += 1) if (one[index] !== other[index]) return one[index] < other[index] ? -1 : 1;
    return Math.sign(one.length - other.length);
  }
  toString(encoding, start = 0, end = this.length) {
    const part = start === 0 && end >= this.length ? this : this.subarray(Math.max(0, start), Math.max(start, end));
    const name = normal(encoding);
    if (name === "utf8") return loose.decode(part);
    if (name === "hex") return Array.from(part, (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (name === "base64") return toBase64(part, plain, true);
    if (name === "base64url") return toBase64(part, safe, false);
    const mask = name === "ascii" ? 127 : 255;
    const out = [];
    if (name === "utf16le") for (let at = 0; at + 1 < part.length; at += 2) out.push(String.fromCharCode(part[at] | (part[at + 1] << 8)));
    else if (name === "latin1" || name === "ascii") for (const byte of part) out.push(String.fromCharCode(byte & mask));
    else throw Object.assign(new TypeError(`Unknown encoding: ${encoding}`), { code: "ERR_UNKNOWN_ENCODING" });
    return out.join("");
  }
  toJSON() {
    return { type: "Buffer", data: Array.from(this) };
  }
  equals(other) {
    return Buffer.compare(this, other) === 0;
  }
  compare(other) {
    return Buffer.compare(this, other);
  }
  slice(start, end) {
    return this.subarray(start, end);
  }
  copy(target, at = 0, start = 0, end = this.length) {
    const part = this.subarray(start, Math.min(end, start + target.length - at));
    target.set(part, at);
    return part.length;
  }
  write(text, at = 0, length, encoding) {
    if (typeof at === "string") [at, length, encoding] = [0, undefined, at];
    if (typeof length === "string") [length, encoding] = [undefined, length];
    const bytes = bytesOf(text, encoding).subarray(0, Math.min(length ?? Infinity, this.length - at));
    this.set(bytes, at);
    return bytes.length;
  }
  fill(value, start, end, encoding) {
    if (typeof value !== "string" && !(value instanceof Uint8Array)) return super.fill(value, start, end);
    if (typeof start === "string") [start, encoding] = [undefined, start];
    const bytes = typeof value === "string" ? bytesOf(value, encoding) : value;
    if (bytes.length === 0) return super.fill(0, start, end);
    for (let index = start ?? 0, turn = 0; index < (end ?? this.length); index += 1, turn += 1) this[index] = bytes[turn % bytes.length];
    return this;
  }
  indexOf(value, from = 0, encoding) {
    if (typeof value === "number") return super.indexOf(value & 255, from);
    const wanted = typeof value === "string" ? bytesOf(value, encoding) : value;
    const first = from < 0 ? Math.max(0, this.length + from) : from;
    if (wanted.length === 0) return Math.min(first, this.length);
    for (let at = super.indexOf(wanted[0], first); at !== -1 && at + wanted.length <= this.length; at = super.indexOf(wanted[0], at + 1)) {
      let same = 1;
      while (same < wanted.length && this[at + same] === wanted[same]) same += 1;
      if (same === wanted.length) return at;
    }
    return -1;
  }
  lastIndexOf(value, from = this.length, encoding) {
    const wanted = typeof value === "number" ? Uint8Array.of(value) : typeof value === "string" ? bytesOf(value, encoding) : value;
    for (let at = Math.min(from, this.length - wanted.length); at >= 0; at -= 1) {
      let same = 0;
      while (same < wanted.length && this[at + same] === wanted[same]) same += 1;
      if (same === wanted.length) return at;
    }
    return -1;
  }
  includes(value, from, encoding) {
    return this.indexOf(value, from, encoding) !== -1;
  }
  readUIntBE(at, length) {
    let value = 0;
    for (let index = 0; index < length; index += 1) value = value * 256 + this.byteAt(at + index);
    return value;
  }
  readUIntLE(at, length) {
    let value = 0;
    for (let index = length - 1; index >= 0; index -= 1) value = value * 256 + this.byteAt(at + index);
    return value;
  }
  byteAt(at) {
    if (at < 0 || at >= this.length) throw over(this.length - 1);
    return this[at];
  }
  writeUIntBE(value, at, length) {
    for (let index = length - 1, left = value; index >= 0; index -= 1, left = Math.floor(left / 256)) this[at + index] = left;
    return at + length;
  }
  writeUIntLE(value, at, length) {
    for (let index = 0, left = value; index < length; index += 1, left = Math.floor(left / 256)) this[at + index] = left;
    return at + length;
  }
}
Object.defineProperty(Buffer, Symbol.species, { value: Buffer });

const sized = [["Uint8", 1, ""], ["Int8", 1, ""], ...["BE", "LE"].flatMap((end) => [["Uint16", 2, end], ["Int16", 2, end], ["Uint32", 4, end], ["Int32", 4, end], ["BigUint64", 8, end], ["BigInt64", 8, end], ["Float32", 4, end], ["Float64", 8, end]])];
const nodeNames = { Uint8: ["UInt8", "Uint8"], Uint16: ["UInt16", "Uint16"], Uint32: ["UInt32", "Uint32"], BigUint64: ["BigUInt64", "BigUint64"], Float32: ["Float"], Float64: ["Double"] };
for (const [kind, size, end] of sized) {
  for (const name of nodeNames[kind] ?? [kind]) {
    Object.defineProperty(Buffer.prototype, `read${name}${end}`, { value(at = 0) {
      if (at < 0 || at + size > this.length) throw over(this.length - size);
      return new DataView(this.buffer, this.byteOffset, this.byteLength)[`get${kind}`](at, end === "LE");
    } });
    Object.defineProperty(Buffer.prototype, `write${name}${end}`, { value(value, at = 0) {
      if (at < 0 || at + size > this.length) throw over(this.length - size);
      new DataView(this.buffer, this.byteOffset, this.byteLength)[`set${kind}`](at, value, end === "LE");
      return at + size;
    } });
  }
}
export const isUtf8 = (bytes) => {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
};
export const constants = { MAX_LENGTH: 2 ** 32, MAX_STRING_LENGTH: 2 ** 29 - 24 };
export const kMaxLength = constants.MAX_LENGTH;
export const Blob = globalThis.Blob;
export const File = globalThis.File;
export const atob = globalThis.atob;
export const btoa = globalThis.btoa;
export default { Buffer, isUtf8, constants, kMaxLength, Blob, File, atob, btoa };
