import { Buffer } from "./buffer.mjs";

const bytesOf = (value, encoding) => (typeof value === "string" ? Buffer.from(value, encoding) : value instanceof Uint8Array ? value : ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : new Uint8Array(value));
const turn = (value, by) => (value >>> by) | (value << (32 - by));
const primes = [];
for (let next = 2; primes.length < 80; next += 1) if (primes.every((one) => next % one !== 0)) primes.push(next);
const rootBits = (prime, cube) => {
  let least = 0n;
  let most = 1n << 72n;
  const wanted = BigInt(prime) << (cube ? 192n : 128n);
  while (most - least > 1n) {
    const middle = (least + most) >> 1n;
    if ((cube ? middle * middle * middle : middle * middle) <= wanted) least = middle;
    else most = middle;
  }
  return least & 0xffffffffffffffffn;
};
const starts = primes.slice(0, 8).map((prime) => rootBits(prime, false));
const adds = primes.map((prime) => rootBits(prime, true));
const starts256 = starts.map((one) => Number(one >> 32n) | 0);
const adds256 = Int32Array.from(adds.slice(0, 64), (one) => Number(one >> 32n) | 0);

const kinds = {
  sha256: {
    block: 64,
    big: true,
    start: () => Int32Array.from(starts256),
    round(state, view, at, words) {
      for (let index = 0; index < 16; index += 1) words[index] = view.getInt32(at + index * 4);
      for (let index = 16; index < 64; index += 1) {
        const near = words[index - 15];
        const late = words[index - 2];
        words[index] = (words[index - 16] + (turn(near, 7) ^ turn(near, 18) ^ (near >>> 3)) + words[index - 7] + (turn(late, 17) ^ turn(late, 19) ^ (late >>> 10))) | 0;
      }
      let [a, b, c, d, e, f, g, h] = state;
      for (let index = 0; index < 64; index += 1) {
        const one = (h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + adds256[index] + words[index]) | 0;
        const two = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g;
        g = f;
        f = e;
        e = (d + one) | 0;
        d = c;
        c = b;
        b = a;
        a = (one + two) | 0;
      }
      const given = [a, b, c, d, e, f, g, h];
      for (let index = 0; index < 8; index += 1) state[index] += given[index];
    },
  },
  sha1: {
    block: 64,
    big: true,
    start: () => Int32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0),
    round(state, view, at, words) {
      for (let index = 0; index < 16; index += 1) words[index] = view.getInt32(at + index * 4);
      for (let index = 16; index < 80; index += 1) words[index] = turn(words[index - 3] ^ words[index - 8] ^ words[index - 14] ^ words[index - 16], 31);
      let [a, b, c, d, e] = state;
      for (let index = 0; index < 80; index += 1) {
        const [mix, add] = index < 20 ? [(b & c) | (~b & d), 0x5a827999] : index < 40 ? [b ^ c ^ d, 0x6ed9eba1] : index < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
        const next = (turn(a, 27) + mix + e + add + words[index]) | 0;
        e = d;
        d = c;
        c = turn(b, 2);
        b = a;
        a = next;
      }
      const given = [a, b, c, d, e];
      for (let index = 0; index < 5; index += 1) state[index] += given[index];
    },
  },
  md5: {
    block: 64,
    big: false,
    start: () => Int32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476),
    round(state, view, at, words) {
      const by = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
      for (let index = 0; index < 16; index += 1) words[index] = view.getInt32(at + index * 4, true);
      let [a, b, c, d] = state;
      for (let index = 0; index < 64; index += 1) {
        const part = index >> 4;
        const [mix, from] = part === 0 ? [(b & c) | (~b & d), index] : part === 1 ? [(d & b) | (~d & c), (5 * index + 1) % 16] : part === 2 ? [b ^ c ^ d, (3 * index + 5) % 16] : [c ^ (b | ~d), (7 * index) % 16];
        const sum = (a + mix + Math.floor(Math.abs(Math.sin(index + 1)) * 2 ** 32) + words[from]) | 0;
        a = d;
        d = c;
        c = b;
        b = (b + turn(sum, 32 - by[part * 4 + (index % 4)])) | 0;
      }
      const given = [a, b, c, d];
      for (let index = 0; index < 4; index += 1) state[index] += given[index];
    },
  },
  sha512: {
    block: 128,
    big: true,
    start: () => BigUint64Array.from(starts),
    round(state, view, at) {
      const right = (value, by) => ((value >> by) | (value << (64n - by))) & 0xffffffffffffffffn;
      const words = new BigUint64Array(80);
      for (let index = 0; index < 16; index += 1) words[index] = view.getBigUint64(at + index * 8);
      for (let index = 16; index < 80; index += 1) {
        const near = words[index - 15];
        const late = words[index - 2];
        words[index] = words[index - 16] + (right(near, 1n) ^ right(near, 8n) ^ (near >> 7n)) + words[index - 7] + (right(late, 19n) ^ right(late, 61n) ^ (late >> 6n));
      }
      const now = BigUint64Array.from(state);
      const two = new BigUint64Array(2);
      for (let index = 0; index < 80; index += 1) {
        const [a, b, c, , e, f, g, h] = now;
        two[0] = h + (right(e, 14n) ^ right(e, 18n) ^ right(e, 41n)) + ((e & f) ^ (~e & 0xffffffffffffffffn & g)) + adds[index] + words[index];
        two[1] = (right(a, 28n) ^ right(a, 34n) ^ right(a, 39n)) + ((a & b) ^ (a & c) ^ (b & c));
        now.copyWithin(1, 0, 7);
        now[4] += two[0];
        now[0] = two[0] + two[1];
      }
      for (let index = 0; index < 8; index += 1) state[index] += now[index];
    },
  },
};

class Hash {
  constructor(name) {
    this.kind = kinds[String(name).toLowerCase().replace("-", "")];
    if (this.kind === undefined) throw new Error(`The demo has no ${name}`);
    this.state = this.kind.start();
    this.words = new Int32Array(80);
    this.left = new Uint8Array(0);
    this.total = 0;
  }
  copy() {
    const made = Object.assign(Object.create(Hash.prototype), this);
    made.state = this.state.slice();
    made.words = new Int32Array(80);
    return made;
  }
  update(value, encoding) {
    const bytes = bytesOf(value, encoding);
    this.total += bytes.length;
    this.feed(this.left.length === 0 ? bytes : Buffer.concat([this.left, bytes]));
    return this;
  }
  feed(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    for (; at + this.kind.block <= bytes.length; at += this.kind.block) this.kind.round(this.state, view, at, this.words);
    this.left = bytes.slice(at);
  }
  digest(encoding) {
    const { block, big } = this.kind;
    const count = block / 8;
    const last = new Uint8Array(this.left.length + 1 + count <= block ? block : block * 2);
    last.set(this.left);
    last[this.left.length] = 128;
    new DataView(last.buffer).setBigUint64(last.length - 8, BigInt(this.total) * 8n, !big);
    this.feed(last);
    const size = this.state.BYTES_PER_ELEMENT;
    const out = Buffer.alloc(this.state.length * size);
    const view = new DataView(out.buffer);
    this.state.forEach((word, index) => (size === 8 ? view.setBigUint64(index * 8, word) : view.setInt32(index * 4, word, !big)));
    return encoding === undefined || encoding === "buffer" ? out : out.toString(encoding);
  }
}
export const createHash = (name) => new Hash(name);
export const hash = (name, value, encoding = "hex") => new Hash(name).update(value).digest(encoding);

class Hmac {
  constructor(name, key) {
    const block = new Hash(name).kind.block;
    const given = bytesOf(key);
    const short = given.length > block ? new Hash(name).update(given).digest() : given;
    const whole = new Uint8Array(block);
    whole.set(short);
    this.inner = new Hash(name).update(whole.map((byte) => byte ^ 0x36));
    this.outer = new Hash(name).update(whole.map((byte) => byte ^ 0x5c));
  }
  update(value, encoding) {
    this.inner.update(value, encoding);
    return this;
  }
  digest(encoding) {
    return this.outer.update(this.inner.digest()).digest(encoding);
  }
}
export const createHmac = (name, key) => new Hmac(name, key);

export function pbkdf2Sync(secret, salt, rounds, length, name) {
  const out = [];
  for (let block = 1, made = 0; made < length; block += 1) {
    const number = Buffer.alloc(4);
    number.writeUInt32BE(block);
    let last = createHmac(name, secret).update(salt).update(number).digest();
    const sum = Buffer.from(last);
    for (let index = 1; index < rounds; index += 1) {
      last = createHmac(name, secret).update(last).digest();
      last.forEach((byte, at) => (sum[at] ^= byte));
    }
    out.push(sum);
    made += sum.length;
  }
  return Buffer.concat(out).subarray(0, length);
}
function salsa(block) {
  const x = Int32Array.from(block);
  const left = (value, by) => (value << by) | (value >>> (32 - by));
  const quarter = (a, b, c, d) => {
    x[b] ^= left((x[a] + x[d]) | 0, 7);
    x[c] ^= left((x[b] + x[a]) | 0, 9);
    x[d] ^= left((x[c] + x[b]) | 0, 13);
    x[a] ^= left((x[d] + x[c]) | 0, 18);
  };
  for (let round = 0; round < 4; round += 1) {
    quarter(0, 4, 8, 12);
    quarter(5, 9, 13, 1);
    quarter(10, 14, 2, 6);
    quarter(15, 3, 7, 11);
    quarter(0, 1, 2, 3);
    quarter(5, 6, 7, 4);
    quarter(10, 11, 8, 9);
    quarter(15, 12, 13, 14);
  }
  for (let index = 0; index < 16; index += 1) block[index] = (block[index] + x[index]) | 0;
}
export function scryptSync(secret, salt, length, options = {}) {
  const cost = options.N ?? options.cost ?? 16384;
  const size = options.r ?? options.blockSize ?? 8;
  const lanes = options.p ?? options.parallelization ?? 1;
  const words = size * 32;
  const first = pbkdf2Sync(secret, salt, 1, lanes * words * 4, "sha256");
  const view = new DataView(first.buffer, first.byteOffset, first.length);
  const spare = new Int32Array(words);
  const mix = (whole) => {
    const block = whole.slice(words - 16);
    for (let index = 0; index < size * 2; index += 1) {
      for (let at = 0; at < 16; at += 1) block[at] ^= whole[index * 16 + at];
      salsa(block);
      spare.set(block, ((index >> 1) + (index % 2) * size) * 16);
    }
    whole.set(spare);
  };
  for (let lane = 0; lane < lanes; lane += 1) {
    const whole = Int32Array.from({ length: words }, (_, index) => view.getInt32((lane * words + index) * 4, true));
    const kept = new Int32Array(words * cost);
    for (let index = 0; index < cost; index += 1) {
      kept.set(whole, index * words);
      mix(whole);
    }
    for (let index = 0; index < cost; index += 1) {
      const from = (whole[words - 16] & (cost - 1)) * words;
      for (let at = 0; at < words; at += 1) whole[at] ^= kept[from + at];
      mix(whole);
    }
    whole.forEach((word, index) => view.setInt32((lane * words + index) * 4, word, true));
  }
  return pbkdf2Sync(secret, first, 1, length, "sha256");
}
export function scrypt(secret, salt, length, options, done) {
  const tell = done ?? options;
  const made = scryptSync(secret, salt, length, done === undefined ? {} : options);
  setTimeout(() => tell(null, made), 0);
}

export function randomBytes(size, done) {
  const made = Buffer.alloc(size);
  for (let at = 0; at < size; at += 65536) globalThis.crypto.getRandomValues(made.subarray(at, at + 65536));
  if (done === undefined) return made;
  setTimeout(() => done(null, made), 0);
}
export const randomFillSync = (bytes) => globalThis.crypto.getRandomValues(bytes);
export const randomUUID = () => {
  const text = randomBytes(16);
  text[6] = (text[6] & 15) | 64;
  text[8] = (text[8] & 63) | 128;
  return text.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
};
export function randomInt(least, most) {
  const [from, to] = typeof most === "number" ? [least, most] : [0, least];
  return from + Math.floor((randomBytes(6).readUIntBE(0, 6) / 2 ** 48) * (to - from));
}
export function timingSafeEqual(one, other) {
  if (one.byteLength !== other.byteLength) throw Object.assign(new RangeError("Input buffers must have the same byte length"), { code: "ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH" });
  let apart = 0;
  for (let index = 0; index < one.byteLength; index += 1) apart |= one[index] ^ other[index];
  return apart === 0;
}
const none = (what) => () => {
  throw new Error(`The demo has no ${what}`);
};
export const sign = none("signatures");
export const verify = none("signatures");
export const generateKeyPairSync = none("key pairs");
export const createPrivateKey = none("keys");
export const createPublicKey = none("keys");
export const X509Certificate = class {
  constructor() {
    none("certificates")();
  }
};
export const webcrypto = globalThis.crypto;
export const getRandomValues = (bytes) => globalThis.crypto.getRandomValues(bytes);
export default { createHash, hash, createHmac, pbkdf2Sync, scrypt, scryptSync, randomBytes, randomFillSync, randomUUID, randomInt, timingSafeEqual, sign, verify, generateKeyPairSync, createPrivateKey, createPublicKey, X509Certificate, webcrypto, getRandomValues };
