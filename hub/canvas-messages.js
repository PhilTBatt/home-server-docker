// @ts-check

export const messageTypes = ["answered", "done", "next"];
export const mostValueLength = 16;
export const mostDropped = 20;
export const mostMessages = 10;
export const perMs = 10000;

const keys = ["hub", "v", "type", "value"];
const valueShape = /^[A-Za-z0-9 .,:%+_-]*$/;
const unsafeText = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;

/** @typedef {{ type: string, value: string | number | boolean | null }} PageMessage */
/** @typedef {{ times: number[], dropped: number }} RateState */
/** @typedef {{ ok: true, message: PageMessage } | { ok: false, why: string }} Checked */

/** @returns {RateState} */
export function newRateState() {
  return { times: [], dropped: 0 };
}

/**
 * @param {unknown} data
 * @param {readonly string[]} declared
 * @returns {Checked}
 */
export function checkShape(data, declared) {
  if (data === null || typeof data !== "object" || Array.isArray(data)) return { ok: false, why: "not an object" };
  if (Object.getPrototypeOf(data) !== Object.prototype) return { ok: false, why: "not a plain object" };
  const own = Reflect.ownKeys(data);
  if (own.some((key) => typeof key !== "string" || !keys.includes(key))) return { ok: false, why: "unknown field" };
  const record = /** @type {Record<string, unknown>} */ (data);
  if (record.hub !== "page") return { ok: false, why: "hub must be page" };
  if (record.v !== 1) return { ok: false, why: "v must be 1" };
  const type = record.type;
  if (typeof type !== "string" || !messageTypes.includes(type)) return { ok: false, why: "unknown type" };
  if (!declared.includes(type)) return { ok: false, why: "type not declared" };
  if (!("value" in record) || record.value === undefined || record.value === null) return { ok: true, message: { type, value: null } };
  const value = record.value;
  if (typeof value === "boolean") return { ok: true, message: { type, value } };
  if (typeof value === "number") return Number.isFinite(value) ? { ok: true, message: { type, value } } : { ok: false, why: "number not finite" };
  if (typeof value === "string") {
    if ([...value].length > mostValueLength) return { ok: false, why: "value too long" };
    if (unsafeText.test(value)) return { ok: false, why: "value has control characters" };
    if (!valueShape.test(value)) return { ok: false, why: "value may only hold letters, digits, spaces and . , : % + _ -" };
    return { ok: true, message: { type, value } };
  }
  return { ok: false, why: "value must be text, a number or true or false" };
}

/**
 * @param {RateState} state
 * @param {number} now
 * @returns {boolean}
 */
export function takeTurn(state, now) {
  state.times = state.times.filter((time) => now - time < perMs);
  if (state.times.length >= mostMessages) {
    state.dropped += 1;
    return false;
  }
  state.times.push(now);
  return true;
}

/**
 * @param {RateState} state
 * @returns {boolean}
 */
export function shouldClose(state) {
  return state.dropped >= mostDropped;
}

/**
 * @param {{ source: unknown, origin: string, data: unknown, ports?: ArrayLike<unknown> }} event
 * @param {unknown} frameWindow
 * @param {readonly string[]} declared
 * @param {RateState} state
 * @param {number} now
 * @returns {Checked}
 */
export function checkPageMessage(event, frameWindow, declared, state, now) {
  if (frameWindow === null || event.source !== frameWindow) return { ok: false, why: "not from the page" };
  if (event.origin !== "null") return { ok: false, why: "page is not sandboxed" };
  if (event.ports && event.ports.length > 0) {
    state.dropped += 1;
    return { ok: false, why: "messages may not carry ports" };
  }
  const checked = checkShape(event.data, declared);
  if (!checked.ok) {
    state.dropped += 1;
    return checked;
  }
  if (!takeTurn(state, now)) return { ok: false, why: "too many messages" };
  return checked;
}
