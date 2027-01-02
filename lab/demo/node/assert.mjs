import { isDeepStrictEqual } from "./util.mjs";
export class AssertionError extends Error {
  constructor(options) {
    super(options?.message ?? "Failed");
    Object.assign(this, { name: "AssertionError", code: "ERR_ASSERTION" });
  }
}
const fail = (message) => {
  throw message instanceof Error ? message : new AssertionError({ message });
};
const assert = (value, message) => void (value || fail(message));
Object.assign(assert, {
  AssertionError,
  ok: assert,
  fail,
  equal: (one, other, message) => assert(one == other, message ?? `${one} isn't ${other}`),
  notEqual: (one, other, message) => assert(one != other, message),
  strictEqual: (one, other, message) => assert(Object.is(one, other), message ?? `${one} isn't ${other}`),
  notStrictEqual: (one, other, message) => assert(!Object.is(one, other), message),
  deepEqual: (one, other, message) => assert(isDeepStrictEqual(one, other), message),
  deepStrictEqual: (one, other, message) => assert(isDeepStrictEqual(one, other), message),
});
assert.strict = assert;
export const { ok, equal, notEqual, strictEqual, notStrictEqual, deepEqual, deepStrictEqual } = assert;
export { fail };
export const strict = assert;
export default assert;
