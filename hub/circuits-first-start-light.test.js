// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { hubSilent, noWifi, pad, password, setupFor, shutOut, started, wrongPassword } from "./circuits-first-start-bench.js";
import { bench } from "./circuits-pico-bench.js";

test("the Pico's own light tells a Wi-Fi it can't get on from a hub it can't find, as the Gadgets page and the lessons say to read it: in the minute after its lead goes back in it starts again and again, or it stops for good", () => {
  const page = /id="gadgets-file-trouble"[^>]*>([^<]+)</.exec(readFileSync(new URL("./index.html", import.meta.url), "utf8"))?.[1] ?? "";
  const lesson = /export const neverHeard = "([^"]+)";/.exec(readFileSync(new URL("./src/circuits/setup-steps.ts", import.meta.url), "utf8"))?.[1] ?? "";
  for (const words of [page, lesson]) assert.match(words, /watch the Pico's own small light for a minute\. It keeps blinking, or stops and starts again: it can't get on (?:your|the) Wi-Fi, so the name or password.* It blinks for a few seconds, then stays off: it's on (?:your|the) Wi-Fi, so if (?:this|the) page still says nothing, the server's address was wrong\. It never blinks: its program isn't on it\./);
  const asked = { wifiName: "HOME-NET", wifiPassword: password, address: "192.0.2.10" };
  /** @param {Record<string, string>} given @param {number} reply @returns {number[]} */
  const changes = (given, reply) => {
    const run = started(setupFor(pad, given), { reply });
    run.until(() => false, 60);
    assert.equal(run.state.error, null, run.state.text);
    return run.state.led;
  };
  for (const given of [asked, { ...asked, otherWifiName: "Phone", otherWifiPassword: password }]) {
    for (const reply of [noWifi, wrongPassword, shutOut]) {
      const led = changes(given, reply);
      for (const from of [0, 20, 40]) assert.ok(led.some((at) => at >= from && at < from + 20), `${reply}: nothing from ${from} s, only at ${led.map((at) => at.toFixed(1)).join(" ")}`);
    }
    const on = changes(given, hubSilent);
    assert.ok(on.length > 0 && Math.max(...on) < 5, `on the Wi-Fi, but still blinking at ${Math.max(...on)} s`);
  }
});

test("whoever is saying what's wrong is told as soon as it joins, however the moment falls", () => {
  const run = bench(`import gadget_link as link
heard = []
link.names["idle"] = link.nap
link.tell(lambda: heard.append(link.wlan.isconnected()))
link.join()
print("told", heard)
`, {});
  assert.equal(run.until(() => run.state.ended, 12), true, run.state.text);
  assert.ok(run.lines().includes("told [True]"), run.state.text);
});
