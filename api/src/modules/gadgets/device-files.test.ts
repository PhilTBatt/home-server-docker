import assert from "node:assert/strict";
import test from "node:test";
import { deviceFiles } from "./device-files.js";
import { gadgetsApp, page, phone } from "./test-app.js";

const root = "TUFERS1VUC1ST09ULUZPUi1BLVRFU1Q=";
const wifi = { wifiName: "made-up \"wifi\"", wifiPassword: "made up \\ words", address: "192.168.50.2" };
const tap = { cookies: phone, headers: page };

test("a camera board and a handheld are added on the phone like any gadget, and each gets its own kind of file with a key of its own", async () => {
  const { app, gadgets } = await gadgetsApp({ PICO_GADGETS: "on" }, { root: async () => root });
  for (const kind of ["camera", "handheld"] as const) {
    assert.equal((await app.inject({ method: "POST", url: "/gadgets/pico", ...tap, payload: { kind, name: `My ${kind}`, parts: [] } })).statusCode, 201);
    const setUp = (payload: object) => app.inject({ method: "POST", url: `/gadgets/${kind}-1/setup`, ...tap, payload });
    const [takes, not] = kind === "camera" ? [wifi, { address: wifi.address }] : [{ address: wifi.address }, wifi];
    assert.equal((await setUp(not)).statusCode, 400, `what a ${kind} doesn't use isn't taken`);
    const made = await setUp(takes);
    assert.equal(made.statusCode, 200);
    const { name, text } = made.json() as { name: string; text: string };
    assert.equal(name, deviceFiles[kind]?.name);
    const token = kind === "camera" ? /TOKEN\[\] = "([^"]+)"/.exec(text)?.[1] : (JSON.parse(text) as { token: string }).token;
    assert.equal(gadgets.whose(token ?? "")?.id, `${kind}-1`, "the key in the file is that gadget's");
  }
  await app.close();
});

test("the camera's file is C that holds the Wi-Fi as it was typed, and the handheld's has no Wi-Fi in it at all", () => {
  const more = { id: "camera-1", hub: "hub.home", server: "made-up-server", token: "made-up-token", root };
  const camera = deviceFiles.camera?.text(wifi, more) ?? "";
  assert.match(camera, /^#pragma once$/m);
  assert.ok(camera.includes(String.raw`WIFI_NAME[] = "made-up \"wifi\"";`));
  assert.ok(camera.includes(String.raw`WIFI_PASSWORD[] = "made up \\ words";`));
  assert.ok(camera.includes(`-----BEGIN CERTIFICATE-----\\n${root}\\n-----END CERTIFICATE-----\\n`));
  const handheld = deviceFiles.handheld?.text(wifi, { ...more, id: "handheld-1" }) ?? "";
  assert.deepEqual(JSON.parse(handheld), { v: 1, id: "handheld-1", hub: "hub.home", addresses: ["192.168.50.2"], port: 443, relayPort: 8443, token: "made-up-token", root });
  assert.equal(handheld.includes("wifi"), false);
});
