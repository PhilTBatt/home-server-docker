import assert from "node:assert/strict";
import test from "node:test";
import { firstFiles, readSetupAsk, secretsText, setupText } from "./pico-setup.js";
import { manifestOf, programTexts } from "./pico.js";
import { gadgetsApp, page, phone } from "./test-app.js";

const home = { wifiName: "made-up wifi", wifiPassword: "made up words", address: "192.168.50.2" };
const both = { ...home, otherWifiName: "made-up hotspot", otherWifiPassword: "other made up words" };
const more = { server: "made-up-server", token: "made-up-token", root: "bWFkZS11cA==", since: 1 };
const tap = { cookies: phone, headers: page };

test("a set-up takes a second Wi-Fi's name and password, both or neither, each held to the same limits as the first", () => {
  assert.deepEqual(readSetupAsk(home), home);
  assert.deepEqual(readSetupAsk(both), both);
  assert.deepEqual(readSetupAsk({ ...both, otherWifiPassword: "" }), { ...both, otherWifiPassword: "" }, "a hotspot with no password");
  for (const wrong of [
    { ...home, otherWifiName: "only a name" },
    { ...home, otherWifiPassword: "only a password" },
    { ...both, otherWifiName: "" },
    { ...both, otherWifiName: "n".repeat(33) },
    { ...both, otherWifiName: "\u00e9".repeat(17) },
    { ...both, otherWifiName: "a\u202eb" },
    { ...both, otherWifiName: 5 },
    { ...both, otherWifiName: null },
    { ...both, otherWifiPassword: "p".repeat(64) },
    { ...both, otherWifiPassword: "a\nb" },
    { ...both, otherAddress: "192.168.50.3" },
  ]) assert.equal(readSetupAsk(wrong), null, JSON.stringify(wrong));
});

test("one that joins the Wi-Fi by its own settings is asked for the server's address and nothing else", () => {
  assert.deepEqual(readSetupAsk({ address: home.address }, true), { wifiName: "", wifiPassword: "", address: home.address });
  for (const wrong of [home, both, {}, { address: "203.0.113.9" }, { address: 5 }, null]) assert.equal(readSetupAsk(wrong, true), null, JSON.stringify(wrong));
  assert.equal(readSetupAsk({ address: home.address }), null, "any other gadget still needs its Wi-Fi");
});

test("the gadget's own file holds the second Wi-Fi beside the first, quoted safely, and without one it is the file it always was", () => {
  const asBefore = 'WIFI_NAME = "made-up wifi"\nWIFI_PASSWORD = "made up words"\nHUB = "hub.home"\nSERVER = "made-up-server"\nADDRESS = "192.168.50.2"\nTOKEN = "made-up-token"\nROOT = "bWFkZS11cA=="\nSINCE = 1\nGADGET = True\n';
  assert.equal(secretsText(home, more), asBefore);
  assert.equal(secretsText(both, more), asBefore.replace('HUB = ', 'OTHER_WIFI_NAME = "made-up hotspot"\nOTHER_WIFI_PASSWORD = "other made up words"\nHUB = '));
  const odd = secretsText({ ...both, otherWifiName: 'a "quoted" \\ one', otherWifiPassword: "'); import os #" }, more);
  assert.ok(odd.includes('OTHER_WIFI_NAME = "a \\"quoted\\" \\\\ one"\nOTHER_WIFI_PASSWORD = "\'); import os #"\n'), odd);
  const link = programTexts["gadget_link.py"] ?? "";
  for (const name of ["OTHER_WIFI_NAME", "OTHER_WIFI_PASSWORD"]) assert.ok(link.includes(`getattr(secrets, "${name}", "")`), `the link reads ${name}, and does without it`);
  const manifest = manifestOf(["screen"]);
  assert.ok(manifest.files.filter((file) => (firstFiles as readonly string[]).includes(file.as)).length === firstFiles.length);
  assert.ok(setupText(secretsText(both, more), manifest, programTexts).includes("OTHER_WIFI_NAME"));
});

test("the hub hands the second Wi-Fi back in the one file and keeps it nowhere: not in another reply, a refusal or its data", async () => {
  const { app, dir, gadgets } = await gadgetsApp({ PICO_GADGETS: "on" }, { root: async () => "TUFERS1VUC1ST09ULUZPUi1BLVRFU1Q=" });
  const added = await gadgets.add({ name: "Sofa controller", kind: "controller" }, new Date());
  assert.ok(typeof added === "object");
  const made = await app.inject({ method: "POST", url: `/gadgets/${added.gadget.id}/setup`, ...tap, payload: both });
  assert.equal(made.statusCode, 200, made.body);
  assert.ok(made.json().text.includes("made-up hotspot") && made.json().text.includes("other made up words"));
  const half = await app.inject({ method: "POST", url: `/gadgets/${added.gadget.id}/setup`, ...tap, payload: { ...home, otherWifiName: "made-up hotspot" } });
  assert.equal(half.statusCode, 400);
  assert.equal(half.body.includes("made-up hotspot"), false, "a refusal doesn't say it back");
  for (const url of ["/gadgets", "/gadgets/pico", `/gadgets/${added.gadget.id}/files`]) assert.equal((await app.inject({ url, ...tap })).body.includes("made-up hotspot"), false, url);
  const { readdir, readFile } = await import("node:fs/promises");
  const names = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((one) => one.isFile());
  assert.ok(names.length > 0);
  for (const one of names) {
    const text = await readFile(`${one.parentPath}/${one.name}`, "utf8");
    assert.equal(text.includes("made-up hotspot") || text.includes("other made up words"), false, one.name);
  }
  await app.close();
});
