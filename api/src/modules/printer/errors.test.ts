import assert from "node:assert/strict";
import { test } from "node:test";
import { hmsWords, printErrorWords, tableChecked } from "./errors-table.js";
import { faultLine, faultsOf, hmsCode, hmsFault, hmsLink, mostFaults, noWords, printErrorCode, printFault, verificationFailed } from "./errors.js";

test("an HMS fault's two numbers are written as four groups of four hex digits", () => {
  assert.equal(hmsCode(0x05000500, 0x00010007), "0500-0500-0001-0007");
  assert.equal(hmsCode(0x07ff2000, 0x00020001), "07FF-2000-0002-0001");
  assert.equal(hmsCode(0, 0), "0000-0000-0000-0000");
  assert.equal(hmsCode(0xffffffff, 0xffffffff), "FFFF-FFFF-FFFF-FFFF");
  assert.equal(hmsCode(83887360, 65543), verificationFailed);
  for (const bad of [-1, 1.5, 0x100000000, "83887360", null, undefined, Number.NaN, {}]) {
    assert.equal(hmsCode(bad, 1), null);
    assert.equal(hmsCode(1, bad), null);
  }
});

test("a print error is its eight hex digits in two groups, and 0 is no error", () => {
  assert.equal(printErrorCode(0x0300400c), "0300-400C");
  assert.equal(printErrorCode(50348044), "0300-400C");
  assert.equal(printErrorCode(0x0500c010), "0500-C010");
  assert.equal(printErrorCode(1), "0000-0001");
  for (const none of [0, -5, 2.5, "50348044", null, undefined, 0x100000000]) assert.equal(printErrorCode(none), null);
});

test("a known fault has plain words, its level and Bambu's wiki page for the code", () => {
  const fault = hmsFault(0x05000500, 0x00010007)!;
  assert.deepEqual({ kind: fault.kind, code: fault.code, known: fault.known, level: fault.level, link: fault.link }, { kind: "hms", code: "0500-0500-0001-0007", known: true, level: "fatal", link: "https://wiki.bambulab.com/en/x1/troubleshooting/hmscode/0500_0500_0001_0007" });
  assert.match(fault.text, /Developer Mode/);
  assert.equal(faultLine(fault), fault.text);
  assert.equal(hmsFault(0x07ff2000, 0x00020001)!.level, "serious");
  assert.equal(hmsFault(0x03000300, 0x00030001)!.level, "common");
  assert.equal(hmsFault(0x03000300, 0x00040001)!.level, "info");
  assert.equal(hmsFault(0x03000300, 0x00090001)!.level, "unknown");
  assert.equal(printFault(0x0300400c)!.text, "The print was cancelled.");
  assert.equal(printFault(0x0300400c)!.link, null);
  assert.equal(hmsLink("not a code"), null);
  assert.equal(hmsLink("0500-0500-0001-0007/../x"), null);
});

test("a fault the table doesn't hold says so, with the code", () => {
  const fault = hmsFault(0x0abc0000, 0x00010099)!;
  assert.equal(fault.known, false);
  assert.equal(fault.text, noWords);
  assert.equal(fault.text, "The printer reports a fault the hub doesn't have words for");
  assert.equal(faultLine(fault), "The printer reports a fault the hub doesn't have words for (0ABC-0000-0001-0099)");
  assert.equal(faultLine(printFault(0x0abc0001)!), "The printer reports a fault the hub doesn't have words for (0ABC-0001)");
  for (const name of ["__proto__", "constructor", "toString"]) assert.equal(Object.hasOwn(hmsWords, name), false);
});

test("the faults of a report are the print error then each HMS entry once, wrong shapes left out, twenty at most", () => {
  const faults = faultsOf([{ attr: 0x07ff2000, code: 0x00020001 }, { attr: 0x07ff2000, code: 0x00020001 }, { attr: "x", code: 1 }, null, 5, "text", { attr: 0x03000100, code: 0x00010003, extra: "ignored" }], 0x0300400c);
  assert.deepEqual(faults.map((fault) => fault.code), ["0300-400C", "07FF-2000-0002-0001", "0300-0100-0001-0003"]);
  assert.deepEqual(faultsOf(undefined, 0), []);
  assert.deepEqual(faultsOf("hms", "error"), []);
  assert.deepEqual(faultsOf({ attr: 1, code: 1 }, undefined), []);
  assert.equal(faultsOf(Array.from({ length: 200 }, (_, at) => ({ attr: at, code: 1 })), 0).length, mostFaults);
});

test("the table is plain sentences keyed by well-formed codes, and says it hasn't been checked against the printer yet", () => {
  assert.equal(tableChecked, false);
  assert.equal(Object.keys(hmsWords).length >= 40, true);
  assert.equal(Object.keys(printErrorWords).length >= 30, true);
  for (const [code, words] of Object.entries(hmsWords)) {
    assert.match(code, /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
    assert.match(words, /^[A-Z][ -~]{10,160}\.$/, code);
  }
  for (const [code, words] of Object.entries(printErrorWords)) {
    assert.match(code, /^[0-9A-F]{4}-[0-9A-F]{4}$/);
    assert.match(words, /^[A-Z][ -~]{10,160}\.$/, code);
  }
  assert.equal(Object.hasOwn(hmsWords, verificationFailed), true);
});
