import assert from "node:assert/strict";
import { inspect } from "node:util";
import { test } from "node:test";
import { forms, hidden, PrinterSettings, readPrinterSettings, settingNames } from "./settings.js";

const host = "192.168.47.203";
const serial = "03919ZTESTSERIAL";
const code = "Zx81Qw7k";
const good = { PRINTER_HOST: host, PRINTER_SERIAL: serial, PRINTER_ACCESS_CODE: code };

test("all three settings, well formed, give the printer's settings", () => {
  const read = readPrinterSettings(good);
  assert.deepEqual([read.missing, read.notAllowed], [[], []]);
  assert.equal(read.settings!.host(), host);
  assert.equal(read.settings!.serial(), serial);
  assert.equal(read.settings!.accessCode(), code);
  assert.equal(readPrinterSettings({ ...good, PRINTER_HOST: ` ${host} ` }).settings!.host(), host);
  assert.deepEqual([...settingNames], ["PRINTER_HOST", "PRINTER_SERIAL", "PRINTER_ACCESS_CODE"]);
});

test("any one missing gives no settings and names what's missing", () => {
  assert.deepEqual(readPrinterSettings({}), { settings: null, missing: ["PRINTER_HOST", "PRINTER_SERIAL", "PRINTER_ACCESS_CODE"], notAllowed: [] });
  for (const name of settingNames) {
    const read = readPrinterSettings({ ...good, [name]: "" });
    assert.equal(read.settings, null);
    assert.deepEqual(read.missing, [name]);
  }
});

test("the address is a private IPv4 address of one device and nothing else", () => {
  for (const address of ["10.0.0.5", "172.16.4.9", "172.31.255.254", "192.168.0.50"]) assert.notEqual(readPrinterSettings({ ...good, PRINTER_HOST: address }).settings, null, address);
  for (const address of ["8.8.8.8", "172.32.0.1", "192.169.1.1", "127.0.0.1", "169.254.1.1", "100.64.0.1", "192.168.1.0", "192.168.1.255", "192.168.1", "192.168.1.1.1", "192.168.01.1", "printer.local", "http://192.168.1.5", "192.168.1.5:8883", "192.168.1.5/", "::1", "fe80::1", "192.168.1.5\n10.0.0.1", "0x7f.0.0.1"]) {
    const read = readPrinterSettings({ ...good, PRINTER_HOST: address });
    assert.equal(read.settings, null, address);
    assert.deepEqual(read.notAllowed, [forms.PRINTER_HOST]);
  }
});

test("the serial is 12 to 20 capitals and numbers, the access code 8 letters and numbers", () => {
  for (const value of ["0391AB", "03919zTESTSERIAL", "03919Z-TESTSERIA", "A".repeat(21), "03919ZTESTSER/AL", "03919ZTESTSERIA+"]) assert.deepEqual(readPrinterSettings({ ...good, PRINTER_SERIAL: value }).notAllowed, [forms.PRINTER_SERIAL], value);
  for (const value of ["1234567", "123456789", "1234 678", "1234-678", "abcdefg!", "é2345678"]) assert.deepEqual(readPrinterSettings({ ...good, PRINTER_ACCESS_CODE: value }).notAllowed, [forms.PRINTER_ACCESS_CODE], value);
  for (const value of ["12345678", "a1b2c3d4", "ABCD1234"]) assert.notEqual(readPrinterSettings({ ...good, PRINTER_ACCESS_CODE: value }).settings, null);
});

test("what's wrong is said by name and form, never with the value that was given", () => {
  const planted = { PRINTER_HOST: "203.0.113.77", PRINTER_SERIAL: "bad-serial-0391", PRINTER_ACCESS_CODE: "s3cr3t-code!" };
  const read = readPrinterSettings(planted);
  const said = JSON.stringify(read);
  assert.equal(read.notAllowed.length, 3);
  for (const value of Object.values(planted)) assert.equal(said.includes(value), false);
  for (const name of settingNames) assert.equal(read.notAllowed.some((line) => line.startsWith(`${name} (`)), true);
});

test("the settings can't be printed, logged as JSON, inspected or spread: only asked for one at a time", () => {
  const settings = readPrinterSettings(good).settings!;
  const shown = [JSON.stringify(settings), JSON.stringify({ settings }), String(settings), `${settings}`, inspect(settings, { showHidden: true, depth: 5 }), JSON.stringify({ ...settings }), JSON.stringify(Object.entries(settings)), new Error(`failed with ${settings}`).message].join("\n");
  for (const value of [host, serial, code]) assert.equal(shown.includes(value), false);
  assert.equal(JSON.stringify(settings), `"${hidden}"`);
  assert.equal(settings instanceof PrinterSettings, true);
});

test("hide takes all three out of any words", () => {
  const settings = readPrinterSettings(good).settings!;
  assert.equal(settings.hide(`connect ECONNREFUSED ${host}:8883 as ${serial} with ${code} and ${code}`), `connect ECONNREFUSED ${hidden}:8883 as ${hidden} with ${hidden} and ${hidden}`);
  assert.equal(settings.hide("nothing here"), "nothing here");
});
