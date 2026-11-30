import assert from "node:assert/strict";
import { test } from "node:test";
import { escaped, field, validSsid, validWifiPassword, wifiPage, wifiText } from "./wifi.js";

test("the Wi-Fi text is the WIFI: format, WPA, with backslash before \\ ; , \" and :", () => {
  assert.equal(wifiText({ ssid: "Hub", password: "guest pass" }), "WIFI:T:WPA;S:Hub;P:guest pass;;");
  assert.equal(escaped('a\\b;c,d"e:f'), 'a\\\\b\\;c\\,d\\"e\\:f');
  assert.equal(wifiText({ ssid: "Home;Net", password: "p:w,1;2\"3\\" }), 'WIFI:T:WPA;S:Home\\;Net;P:p\\:w\\,1\\;2\\"3\\\\;;');
  assert.equal(field("CAFE"), '"CAFE"', "a name that could be read as hex is quoted, as ZXing's notes say");
  assert.equal(field("deadbeef12"), '"deadbeef12"');
  assert.equal(field("CAF"), "CAF");
  assert.equal(wifiText({ ssid: "ABCD", password: "0123456789" }), 'WIFI:T:WPA;S:"ABCD";P:"0123456789";;');
});

test("the network's name is 1 to 32 bytes with nothing hidden, and the password a WPA passphrase", () => {
  for (const good of ["Hub", "x".repeat(32), "Caf\u00e9 net", "a b"]) assert.ok(validSsid(good), good);
  for (const bad of ["", "x".repeat(33), "\u00e9".repeat(17), "a\nb", "a\u200bb", " Hub", "Hub "]) assert.equal(validSsid(bad), false, JSON.stringify(bad));
  for (const good of ["12345678", "x".repeat(63), "with spaces and ;:,\"\\ marks"]) assert.ok(validWifiPassword(good), good);
  for (const bad of ["1234567", "x".repeat(64), "caf\u00e9-caf\u00e9", "tab\there!", ""]) assert.equal(validWifiPassword(bad), false, JSON.stringify(bad));
});

test("the longest name and password, every character escaped, still fit in version 10", () => {
  const page = wifiPage({ ssid: ";".repeat(32), password: ";".repeat(63) }, true);
  assert.equal(page.state, "showing");
  assert.equal(page.size, 57);
});

test("outside guest mode the page has no code, no network and no password", () => {
  const page = wifiPage({ ssid: "Hub", password: "guest pass" }, false);
  assert.deepEqual(page, { kind: "wifi", state: "guest-only", network: null, size: 0, rows: [] });
  assert.ok(!JSON.stringify(page).includes("guest pass"));
});

test("in guest mode the page's keys and types are what the wall's fixture holds, and the password is never in it as text", () => {
  const page = wifiPage({ ssid: "Hub", password: "guest pass" }, true);
  assert.deepEqual(Object.keys(page), ["kind", "state", "network", "size", "rows"]);
  assert.equal(page.kind, "wifi");
  assert.equal(page.state, "showing");
  assert.equal(page.network, "Hub");
  assert.equal(page.size, 29);
  assert.equal(page.rows.length, 29);
  for (const row of page.rows) assert.match(row, /^[01]{29}$/);
  assert.equal(page.rows[0], "11111110011010011001101111111");
  assert.ok(!JSON.stringify(page).includes("guest pass"));
});
