import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ownFiles } from "../../../hub/gadgets-pico.js";
import { buttons, limits, sticksKinds, stopWords, times } from "../../../hub/drive-shared.js";

const read = (file) => readFileSync(new URL(`../shared/${file}`, import.meta.url), "utf8");
const header = read("shared.h");
const code = read("shared.c");
const number = (name) => {
  const found = new RegExp(`#define ${name} ([^\\n]+)`).exec(header)?.[1];
  return found === undefined ? undefined : Function(`return ${found}`)();
};
const listed = (name) => {
  const from = code.slice(code.indexOf(name));
  return [...from.slice(from.indexOf("{"), from.indexOf("}")).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((one) => one[1]).filter((one) => one !== "");
};

test("the 3DS holds the hub's own numbers", () => {
  const same = { STICKS_EVERY_MS: times.sticksEveryMs, HAND_OVER_MS: times.handOverMs, LOOK_EVERY_MS: times.lookEveryMs, LOOK_WAIT_MS: times.lookWaitMs, PICTURE_WAIT_MS: times.pictureWaitMs, PICTURE_OLD_MS: times.pictureOldMs, PICTURE_FORGET_MS: times.pictureForgetMs, PICTURE_BYTES: limits.pictureBytes, ECHOES_MOST: limits.echoesMost, TOP_LEAST: limits.topLeast, TOP_MOST: limits.topMost };
  for (const [name, want] of Object.entries(same)) assert.equal(number(name), want, name);
  assert.ok(1000 / number("STICKS_LEAST_MS") <= limits.sticksASecond, "never faster than the hub takes");
  assert.equal(number("STICKS_REST_MS"), 500, "twice a second with nothing held");
});

test("the 3DS says the hub's own words for why it's stopped, and has its buttons", () => {
  assert.deepEqual(Object.fromEntries(listed("stop_names").map((name, i) => [name, listed("stop_words")[i]])), { ...stopWords });
  assert.deepEqual(Object.fromEntries([...header.matchAll(/button_(\w+) = (\d+)/g)].map((one) => [one[1], Number(one[2])])), { ...buttons });
  assert.ok(sticksKinds.includes("handheld"));
  assert.ok(read("sticks.c").includes('\\"kind\\":\\"handheld\\"'));
});

test("the Gadgets page sends the key to the folder the app looks in", () => {
  const folder = /#define FOLDER "sdmc:\/([^"]+)"/.exec(read("../source/main.c"))?.[1];
  assert.equal(folder, "3ds/home-hub-drive");
  assert.ok(ownFiles.handheld.steps[0].includes(`the card's ${folder} folder`));
  assert.ok(read("screens.c").includes(`the card's ${folder} folder`));
});

test("no picture is ever written down: the only file the app writes is its own setting", () => {
  const files = ["app.c", "hub.c", "json.c", "key.c", "link.c", "look.c", "map.c", "paint.c", "picture.c", "screens.c", "settings.c", "shared.c", "sticks.c"].map((file) => [file, read(file)]);
  const writes = files.filter(([, text]) => /fopen\([^)]*"[wa]/.test(text) || /\bfwrite\(/.test(text)).map(([file]) => file);
  assert.deepEqual(writes, ["settings.c"]);
});

test("the certificate check can't be left out", () => {
  const link = read("link.c");
  assert.ok(link.includes("MBEDTLS_SSL_VERIFY_REQUIRED"));
  assert.equal(/VERIFY_NONE|VERIFY_OPTIONAL/.test(link), false);
  assert.ok(link.includes("mbedtls_ssl_set_hostname(&l->tls, l->key->hub)"));
  assert.equal(link.split("Authorization: Bearer").length, 2, "the key is written in one place");
});
