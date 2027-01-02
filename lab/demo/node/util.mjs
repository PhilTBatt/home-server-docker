const plainOf = (value) => Object.prototype.toString.call(value);
export function isDeepStrictEqual(one, other) {
  if (Object.is(one, other)) return true;
  if (typeof one !== "object" || typeof other !== "object" || one === null || other === null) return false;
  if (Object.getPrototypeOf(one) !== Object.getPrototypeOf(other) || plainOf(one) !== plainOf(other)) return false;
  if (one instanceof Date) return one.getTime() === other.getTime();
  if (one instanceof RegExp) return String(one) === String(other);
  if (one instanceof Map) return one.size === other.size && [...one].every(([key, value]) => other.has(key) && isDeepStrictEqual(value, other.get(key)));
  if (one instanceof Set) return one.size === other.size && [...one].every((value) => other.has(value) || [...other].some((more) => isDeepStrictEqual(value, more)));
  const names = Object.keys(one);
  return names.length === Object.keys(other).length && names.every((name) => Object.hasOwn(other, name) && isDeepStrictEqual(one[name], other[name]));
}
const custom = Symbol.for("nodejs.util.promisify.custom");
export const promisify = (run) => run[custom] ?? ((...args) => new Promise((done, refuse) => run(...args, (error, value) => (error ? refuse(error) : done(value)))));
promisify.custom = custom;
export const inspect = (value) => {
  if (typeof value === "string") return `'${value}'`;
  if (value instanceof Error) return value.stack ?? String(value);
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
};
inspect.custom = Symbol.for("nodejs.util.inspect.custom");
export function format(first, ...rest) {
  if (typeof first !== "string") return [first, ...rest].map((one) => (typeof one === "string" ? one : inspect(one))).join(" ");
  const text = first.replace(/%([sdifjoOc%])/g, (whole, kind) => {
    if (kind === "%") return "%";
    if (rest.length === 0) return whole;
    const value = rest.shift();
    if (kind === "s") return typeof value === "string" ? value : inspect(value);
    if (kind === "d" || kind === "i" || kind === "f") return String(kind === "i" ? Number.parseInt(value, 10) : Number(value));
    return kind === "c" ? "" : inspect(value);
  });
  return [text, ...rest.map((one) => (typeof one === "string" ? one : inspect(one)))].join(" ");
}
export const inherits = (kind, over) => {
  Object.defineProperty(kind, "super_", { value: over, writable: true, configurable: true });
  Object.setPrototypeOf(kind.prototype, over.prototype);
};
export const deprecate = (run) => run;
export const debuglog = () => Object.assign(() => undefined, { enabled: false });
export const debug = debuglog;
export const types = {
  isPromise: (value) => value instanceof Promise,
  isDate: (value) => value instanceof Date,
  isRegExp: (value) => value instanceof RegExp,
  isMap: (value) => value instanceof Map,
  isSet: (value) => value instanceof Set,
  isNativeError: (value) => value instanceof Error,
  isUint8Array: (value) => value instanceof Uint8Array,
  isTypedArray: (value) => ArrayBuffer.isView(value) && !(value instanceof DataView),
  isArrayBuffer: (value) => value instanceof ArrayBuffer,
  isAnyArrayBuffer: (value) => value instanceof ArrayBuffer,
  isProxy: () => false,
};
export const stripVTControlCharacters = (text) => text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");
export const TextDecoder = globalThis.TextDecoder;
export const TextEncoder = globalThis.TextEncoder;
export default { isDeepStrictEqual, promisify, inspect, format, inherits, deprecate, debuglog, debug, types, stripVTControlCharacters, TextDecoder, TextEncoder };
