import assert from "node:assert/strict";
import { test } from "node:test";
import { serverMapPage } from "../wall/server-map.js";
import { tailscaleHome, type TailnetDevice } from "../whohome/home.js";
import { hubHostnameDefault, readHubHostname } from "./hostname.js";
import { kindOf, networkPage, serverName } from "./network.js";

test("unset, the server's name is a placeholder that names nobody's server", () => {
  assert.equal(hubHostnameDefault, "your-server");
  assert.equal(serverName, hubHostnameDefault);
  assert.equal(readHubHostname(undefined), null);
  assert.equal(readHubHostname(""), null);
  assert.equal(readHubHostname("Box"), "box");
  assert.equal(readHubHostname("box.example"), "bad");
});

test("the network page marks the device named by HUB_HOSTNAME as the server, and only it", () => {
  assert.equal(kindOf("my-box", "linux", "my-box"), "server");
  assert.equal(kindOf("My-Box.example-tailnet.ts.net", null, "my-box"), "server");
  assert.equal(kindOf("my-box", "linux"), "computer");
  assert.equal(kindOf("your-server", "linux", "my-box"), "computer");
  const reads = { adguard: { state: "off" as const }, tailscale: { state: "ok" as const, value: [{ name: "my-box", addresses: ["100.64.0.1"], os: "linux", connected: true, lastSeen: null }] } };
  assert.equal(networkPage(reads, false, new Date("2026-11-29T10:00:00Z"), "my-box").devices[0].kind, "server");
  assert.equal(networkPage(reads, false, new Date("2026-11-29T10:00:00Z")).devices[0].kind, "computer");
});

test("who's home compares the phone with the server HUB_HOSTNAME names", () => {
  const server: TailnetDevice = { name: "my-box", addresses: ["100.64.0.1"], connected: true, endpoints: ["203.0.113.9"] };
  const phone: TailnetDevice = { name: "phone", addresses: ["100.64.0.2"], connected: true, endpoints: ["203.0.113.9"] };
  assert.equal(tailscaleHome([server, phone], ["phone"], [], "my-box"), true);
  assert.equal(tailscaleHome([server, phone], ["phone"], []), null, "no device has the placeholder's name");
});

test("the server map's title is HUB_HOSTNAME, or the placeholder", () => {
  assert.equal(serverMapPage(null, undefined, "my-box").host, "my-box");
  assert.equal(serverMapPage(null).host, "your-server");
});
