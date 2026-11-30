import assert from "node:assert/strict";
import { test } from "node:test";
import { labFetch, labTargetHeader, startLab } from "./fetch.js";

type Seen = { url: string; method: string; headers: Headers; body: string; redirect: string };

function recorder() {
  const seen: Seen[] = [];
  const real: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    seen.push({ url: request.url, method: request.method, headers: request.headers, body: await request.text(), redirect: request.redirect });
    return new Response("{}", { status: 200 });
  };
  return { real, seen };
}

test("every outside address goes to the stand-in, keeping its path, query, method, headers, body and redirect rule", async () => {
  const { real, seen } = recorder();
  const lab = labFetch(real, "http://lab-standin.invalid:8080");
  await lab("https://api1.raildata.org.uk/a/b/GetDepartureBoard/AAA?numRows=5&filterCrs=BBB", { headers: { "x-apikey": "test-rail-key" }, redirect: "error" });
  await lab(new URL("https://ntfy.sh/test-topic"), { method: "POST", headers: { Title: "Hello" }, body: "a message" });
  await lab(new Request("http://192.168.1.40/json/state", { method: "POST", body: "{\"on\":true}" }));
  await lab("http://adguard:3000/control/clients");
  assert.deepEqual(seen.map((one) => one.url), ["http://lab-standin.invalid:8080/a/b/GetDepartureBoard/AAA?numRows=5&filterCrs=BBB", "http://lab-standin.invalid:8080/test-topic", "http://lab-standin.invalid:8080/json/state", "http://lab-standin.invalid:8080/control/clients"]);
  assert.deepEqual(seen.map((one) => one.headers.get(labTargetHeader)), ["api1.raildata.org.uk", "ntfy.sh", "192.168.1.40", "adguard"]);
  assert.equal(seen[0].headers.get("x-apikey"), "test-rail-key");
  assert.equal(seen[0].redirect, "error");
  assert.deepEqual([seen[1].method, seen[1].body, seen[1].headers.get("title")], ["POST", "a message", "Hello"]);
  assert.deepEqual([seen[2].method, seen[2].body], ["POST", "{\"on\":true}"]);
});

test("a path that looks like another address still goes to the stand-in", async () => {
  const { real, seen } = recorder();
  const lab = labFetch(real, "http://lab-standin.invalid:8080");
  await lab("https://api.github.com//evil.example/x");
  await lab("https://api.github.com/..//evil.example/x");
  for (const one of seen) assert.equal(new URL(one.url).host, "lab-standin.invalid:8080", one.url);
});

test("the stand-in's own address is passed on as it is", async () => {
  const { real, seen } = recorder();
  await labFetch(real, "http://lab-standin.invalid:8080")("http://lab-standin.invalid:8080/_lab/counts");
  assert.equal(seen[0].url, "http://lab-standin.invalid:8080/_lab/counts");
  assert.equal(seen[0].headers.get(labTargetHeader), null);
});

test("with lab mode off nothing changes: fetch is left exactly as it was", async () => {
  const { real, seen } = recorder();
  const target = { fetch: real };
  assert.equal(startLab(undefined, target), false);
  assert.equal(target.fetch, real);
  await target.fetch("https://ntfy.sh/test-topic", { method: "POST", body: "x" });
  assert.equal(seen[0].url, "https://ntfy.sh/test-topic");
  assert.equal(startLab({ standin: "http://lab-standin.invalid:8080" }, target), true);
  assert.notEqual(target.fetch, real);
  await target.fetch("https://ntfy.sh/test-topic", { method: "POST", body: "x" });
  assert.equal(seen[1].url, "http://lab-standin.invalid:8080/test-topic");
});
