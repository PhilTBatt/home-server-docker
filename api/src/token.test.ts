import assert from "node:assert/strict";
import crypto, { createHash } from "node:crypto";
import { syncBuiltinESMExports } from "node:module";
import { mock, test } from "node:test";
import { isAuthorized, tokenFromHeader } from "./token.js";

test("isAuthorized accepts the right token", () => {
  assert.equal(isAuthorized("test-token", "test-token"), true);
});

test("isAuthorized rejects a wrong token of the same length", () => {
  assert.equal(isAuthorized("test-tokeX", "test-token"), false);
});

test("isAuthorized rejects tokens of a different length", () => {
  assert.equal(isAuthorized("test", "test-token"), false);
  assert.equal(isAuthorized("", "test-token"), false);
});

test("isAuthorized rejects the right token with anything before or after it, or cut short", () => {
  for (const given of ["test-tokenX", "test-token ", "test-token\u0000", "Xtest-token", " test-token", "test-toke", "test-token".repeat(2)]) {
    assert.equal(isAuthorized(given, "test-token"), false, JSON.stringify(given));
  }
});

test("isAuthorized refuses everything when the expected token is empty", () => {
  assert.equal(isAuthorized("", ""), false);
  assert.equal(isAuthorized("anything", ""), false);
});

test("isAuthorized compares SHA-256 digests in constant time whatever the lengths, so a wrong length isn't answered any sooner than a wrong token", () => {
  const calls: [Uint8Array, Uint8Array][] = [];
  const real = crypto.timingSafeEqual;
  const spy = mock.method(crypto, "timingSafeEqual", (a: Uint8Array, b: Uint8Array) => {
    calls.push([a, b]);
    return real(a, b);
  });
  syncBuiltinESMExports();
  try {
    const expected = "test-token-0123456789abcdef0123456789";
    const tried: [string, boolean][] = [[expected, true], [`${expected.slice(0, -1)}X`, false], ["short", false], [`${expected}${expected}`, false], ["", false], ["\u00e9".repeat(expected.length), false]];
    for (const [given, right] of tried) assert.equal(isAuthorized(given, expected), right, JSON.stringify(given));
    assert.equal(calls.length, tried.length, "every guess reaches the constant-time comparison, a wrong length too");
    for (const [a, b] of calls) assert.deepEqual([a.length, b.length], [32, 32]);
    const digest = createHash("sha256").update(expected).digest();
    for (const [, b] of calls) assert.ok(Buffer.from(b).equals(digest));
    assert.ok(Buffer.from(calls[2][0]).equals(createHash("sha256").update("short").digest()));
    calls.length = 0;
    assert.equal(isAuthorized("anything", ""), false);
    assert.equal(isAuthorized("", ""), false);
  } finally {
    spy.mock.restore();
    syncBuiltinESMExports();
  }
});

test("tokenFromHeader returns undefined when no header was sent", () => {
  assert.equal(tokenFromHeader(undefined), undefined);
});

test("tokenFromHeader strips Bearer from a well-formed header", () => {
  assert.equal(tokenFromHeader("Bearer abc123"), "abc123");
});

test("tokenFromHeader returns an empty string for any other format", () => {
  assert.equal(tokenFromHeader("Basic abc123"), "");
  assert.equal(tokenFromHeader("bearer abc123"), "");
  assert.equal(tokenFromHeader("abc123"), "");
});