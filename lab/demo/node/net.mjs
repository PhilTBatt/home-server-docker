import { EventEmitter } from "./events.mjs";

export const isIPv4 = (text) => /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?!$)|$)){4}$/.test(String(text));
export function isIPv6(text) {
  const plain = String(text).replace(/%[0-9a-zA-Z.-]+$/, "");
  if (!/^[0-9a-f:.]+$/i.test(plain) || !plain.includes(":")) return false;
  try {
    return new URL(`http://[${plain}]/`).hostname.startsWith("[");
  } catch {
    return false;
  }
}
export const isIP = (text) => (isIPv4(text) ? 4 : isIPv6(text) ? 6 : 0);

const numberOf = (text) => {
  if (isIPv4(text)) return { kind: "ipv4", value: text.split(".").reduce((sum, part) => sum * 256n + BigInt(part), 0n), bits: 32n };
  const whole = new URL(`http://[${text}]/`).hostname.slice(1, -1);
  const [head, tail] = whole.split("::").map((part) => (part === "" ? [] : part.split(":")));
  const groups = tail === undefined ? head : [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail];
  return { kind: "ipv6", value: groups.reduce((sum, part) => sum * 65536n + BigInt(`0x${part}`), 0n), bits: 128n };
};
export class BlockList {
  constructor() {
    this.rules = [];
  }
  addAddress(address) {
    const one = numberOf(address);
    this.rules.push({ kind: one.kind, from: one.value, to: one.value });
  }
  addRange(from, to) {
    this.rules.push({ kind: numberOf(from).kind, from: numberOf(from).value, to: numberOf(to).value });
  }
  addSubnet(address, prefix) {
    const one = numberOf(address);
    const size = 1n << (one.bits - BigInt(prefix));
    const from = (one.value / size) * size;
    this.rules.push({ kind: one.kind, from, to: from + size - 1n });
  }
  check(address) {
    if (isIP(address) === 0) return false;
    const one = numberOf(address);
    const has = (kind, value) => this.rules.some((rule) => rule.kind === kind && value >= rule.from && value <= rule.to);
    if (has(one.kind, one.value)) return true;
    return one.kind === "ipv6" && one.value >> 32n === 0xffffn && has("ipv4", one.value & 0xffffffffn);
  }
}
const shut = () => Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED", syscall: "connect" });
export class Socket extends EventEmitter {
  constructor() {
    super();
    this.destroyed = false;
  }
  connect() {
    queueMicrotask(() => this.destroy(shut()));
    return this;
  }
  write() {
    return false;
  }
  end() {
    return this.destroy();
  }
  destroy(error) {
    if (this.destroyed) return this;
    this.destroyed = true;
    queueMicrotask(() => {
      if (error) this.emit("error", error);
      this.emit("close", Boolean(error));
    });
    return this;
  }
}
for (const name of ["setTimeout", "setKeepAlive", "setNoDelay", "setEncoding", "pause", "resume", "ref", "unref"]) Socket.prototype[name] = function same() {
  return this;
};
export const connect = () => new Socket().connect();
export const createConnection = connect;
export class Server extends EventEmitter {
  listen() {
    queueMicrotask(() => this.emit("error", shut()));
    return this;
  }
  close(done) {
    done?.();
    return this;
  }
  address() {
    return null;
  }
}
export const createServer = () => new Server();
export const checkServerIdentity = () => undefined;
export const createSecureContext = () => ({});
export const rootCertificates = [];
export class TLSSocket extends Socket {}
export default { isIP, isIPv4, isIPv6, BlockList, Socket, connect, createConnection, Server, createServer, checkServerIdentity, createSecureContext, rootCertificates, TLSSocket };
