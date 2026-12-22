import assert from "node:assert/strict";
import { test } from "node:test";
import { privateIPv4, readConfig, switchKeys } from "../../config.js";
import { mostMoreStrips, readStrips } from "../wled/settings.js";
import { bulbsRule, readBulbs, stripsRule } from "./settings.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])) };
const refused = (what: string) => ({ message: `Settings in api/.env with a value that isn't allowed: ${what}` });

test("bulbs are name@address, ceiling: marks a ceiling light, and only private IPv4 addresses are taken", () => {
  assert.deepEqual(readBulbs("ceiling:big light@192.168.1.50, Desk Lamp@192.168.1.51", privateIPv4), [{ id: "big-light", name: "big light", role: "ceiling", host: "192.168.1.50" }, { id: "desk-lamp", name: "desk lamp", role: "lamp", host: "192.168.1.51" }]);
  assert.deepEqual(readBulbs("", privateIPv4), []);
  for (const bad of ["desk@8.8.8.8", "desk@192.168.1.255", "desk@192.168.1.0", "desk@bulb.local", "desk@192.168.1.51:38899", "@192.168.1.51", "desk", "lights@192.168.1.51", "ceiling@192.168.1.51", "ceiling:lamp@192.168.1.51", "the desk@192.168.1.51", "a b c d@192.168.1.51", "desk!@192.168.1.51", "desk@192.168.1.51,desk@192.168.1.52", "desk@192.168.1.51,bed@192.168.1.51", "floor:desk@192.168.1.51", Array.from({ length: 13 }, (_, i) => `b${i}@192.168.1.${60 + i}`).join(",")]) assert.equal(readBulbs(bad, privateIPv4), null, bad);
});

test("more strips are name@address with an optional port, four at most", () => {
  assert.deepEqual(readStrips("shelf@192.168.1.41,bed head@192.168.1.42:8080"), [{ id: "shelf", name: "shelf", url: "http://192.168.1.41" }, { id: "bed-head", name: "bed head", url: "http://192.168.1.42:8080" }]);
  for (const bad of ["shelf@http://192.168.1.41", "shelf@1.2.3.4", "strip@192.168.1.41", "shelf@192.168.1.41,shelf@192.168.1.42", "shelf@192.168.1.41,desk@192.168.1.41", "a@192.168.1.41,b@192.168.1.42,c@192.168.1.43,d@192.168.1.44,e@192.168.1.45"]) assert.equal(readStrips(bad), null, bad);
});

test("with nothing new set the config is as it was, and WLED_URL stays the first strip", () => {
  assert.ok(!("room" in readConfig(fewest)));
  const one = readConfig({ ...fewest, WLED: "on", WLED_URL: "http://192.168.1.40" });
  assert.deepEqual([one.wled, "room" in one], [{ url: "http://192.168.1.40" }, false]);
  assert.ok(!("room" in readConfig({ ...fewest, LIGHTS: "off", LIGHTS_BULBS: "desk@192.168.1.51" })), "bulbs are left unread while the switch is off");
  const more = readConfig({ ...fewest, WLED: "on", WLED_URL: "http://192.168.1.40", WLED_STRIPS: "shelf@192.168.1.41" });
  assert.deepEqual(more.room, { strips: [{ id: "strip", name: "strip", url: "http://192.168.1.40" }, { id: "shelf", name: "shelf", url: "http://192.168.1.41" }], lights: null, wake: null });
  assert.deepEqual(more.wled, { url: "http://192.168.1.40" });
});

test("LIGHTS on its own waits for lights; with bulbs and strips they're all the room's", () => {
  assert.deepEqual(readConfig({ ...fewest, LIGHTS: "on" }).room, { strips: [], lights: { bulbs: [] }, wake: null });
  const all = readConfig({ ...fewest, LIGHTS: "on", LIGHTS_BULBS: "ceiling:big light@192.168.1.50,desk@192.168.1.51", WLED: "on", WLED_URL: "http://192.168.1.40" });
  assert.deepEqual(all.room, { strips: [{ id: "strip", name: "strip", url: "http://192.168.1.40" }], lights: { bulbs: [{ id: "big-light", name: "big light", role: "ceiling", host: "192.168.1.50" }, { id: "desk", name: "desk", role: "lamp", host: "192.168.1.51" }] }, wake: null });
});

test("a wrong value stops the API with the rule, never the value", () => {
  assert.throws(() => readConfig({ ...fewest, LIGHTS: "yes" }), refused("LIGHTS (off or on)"));
  assert.throws(() => readConfig({ ...fewest, LIGHTS: "on", LIGHTS_BULBS: "desk@8.8.8.8" }), refused(`LIGHTS_BULBS (${bulbsRule})`));
  assert.throws(() => readConfig({ ...fewest, WLED_STRIPS: "shelf@192.168.1.41" }), refused("WLED_STRIPS (needs WLED=on and WLED_URL too, which is the first strip)"));
  assert.throws(() => readConfig({ ...fewest, WLED: "on", WLED_URL: "http://192.168.1.40", WLED_STRIPS: "shelf@192.168.1.40" }), refused(`WLED_STRIPS (${stripsRule})`));
  assert.throws(() => readConfig({ ...fewest, WLED: "on", WLED_URL: "http://192.168.1.40", WLED_STRIPS: "shelf@example.com" }), refused(`WLED_STRIPS (${stripsRule})`));
  assert.throws(() => readConfig({ ...fewest, LIGHTS: "on", LIGHTS_BULBS: "desk@192.168.1.40", WLED: "on", WLED_URL: "http://192.168.1.40" }), refused("LIGHTS_BULBS (a bulb can't share a name or an address with a WLED strip)"));
  assert.throws(() => readConfig({ ...fewest, LIGHTS: "on", LIGHTS_BULBS: "shelf@192.168.1.51", WLED: "on", WLED_URL: "http://192.168.1.40", WLED_STRIPS: "shelf@192.168.1.41" }), refused("LIGHTS_BULBS (a bulb can't share a name or an address with a WLED strip)"));
  for (const rule of [bulbsRule, stripsRule]) assert.doesNotMatch(rule, /8\.8\.8\.8|example\.com/);
  assert.ok(stripsRule.startsWith(`up to ${mostMoreStrips} more`));
});
