import assert from "node:assert/strict";
import type { RequestOptions } from "node:https";
import { test } from "node:test";
import { standInSite } from "./outside-stand-in.js";
import { chosenAddress, fetchOutside, outsideAddress, outsideAgent, publicAddress, type OutsideOptions } from "./outside.js";
import { unsubscribeOnce } from "./unsubscribe.js";

const far = "93.184.215.14";
const base = (over: Partial<OutsideOptions> = {}): OutsideOptions => ({ most: 1000, ms: 5_000, accept: "image/*", locked: () => false, lookup: async () => [far], ...over });
const never = () => {
  throw new Error("nothing should have been asked");
};

test("an address inside the house, the tailnet or a reserved range is never public", () => {
  const shut = ["0.0.0.0", "0.1.2.3", "10.0.0.1", "100.64.0.1", "100.100.100.100", "100.127.255.255", "127.0.0.1", "127.9.9.9", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.0.0.1", "192.0.2.1", "192.168.0.1", "192.168.1.254", "198.18.0.1", "198.51.100.1", "203.0.113.1", "224.0.0.1", "239.255.255.255", "240.0.0.1", "255.255.255.255", "::", "::1", "::ffff:8.8.8.8", "::ffff:192.168.0.1", "::ffff:c0a8:1", "::192.168.0.1", "64:ff9b::c0a8:1", "64:ff9b::192.168.0.1", "2002:c0a8:1::1", "2001::1", "2001:db8::1", "3fff::1", "fc00::1", "fd00::1", "fd7a:115c:a1e0::1", "fe80::1", "fe80::1%eth0", "ff02::1", "100::1", "4000::1", "nonsense", ""];
  for (const address of shut) assert.equal(publicAddress(address), false, address);
  for (const address of [far, "8.8.8.8", "100.63.255.255", "100.128.0.0", "172.15.0.1", "172.32.0.1", "192.167.1.1", "2606:4700:4700::1111", "2a00:1450:4009:81f::200e"]) assert.equal(publicAddress(address), true, address);
});

test("only an https address with a real name on the usual port is taken", () => {
  const refused = ["http://shop.example/u", "https://shop.example:8443/u", "https://me:pass@shop.example/u", "https://me@shop.example/u", "https://93.184.215.14/u", "https://[2606:4700:4700::1111]/u", "https://2130706433/u", "https://0x7f.1/u", "https://localhost/u", "https://router/u", "https://hub.home/u", "https://printer.local/u", "https://nas.lan/u", "https://api.internal/u", "https://a.localhost/u", "https://server.tail1234.ts.net/u", "https://1.0.168.192.in-addr.arpa/u", "https://shop.example./u", "https://sh_op.example/u", "https://shop..example/u", "https://shop.123/u", "ftp://shop.example/u", "javascript:alert(1)", "data:text/plain,hi", "//shop.example/u", "", `https://shop.example/${"a".repeat(9000)}`];
  for (const address of refused) assert.equal(outsideAddress(address), null, address.slice(0, 60));
  for (const address of ["https://shop.example/u?a=1", "https://shop.example:443/u", "HTTPS://Shop.Example/u", "https://xn--caf-dma.example/u"]) assert.notEqual(outsideAddress(address), null, address);
});

test("a name in the house is refused before it's ever looked up", async () => {
  for (const address of ["https://hub.home/u", "https://router/u", "https://nas.lan/u", "https://192.168.0.1/u"]) assert.deepEqual(await fetchOutside(address, base({ lookup: never, request: never })), { ok: false, why: "unsafe" });
});

test("a name that leads into the house is never connected to, nor one with a single private address among good ones", async () => {
  for (const found of [["192.168.1.1"], [far, "192.168.1.1"], ["10.0.0.4", far], [far, "::1"], [far, "fd7a:115c:a1e0::5"], ["2606:4700:4700::1111", "fe80::1"], ["::ffff:192.168.1.1"], [far, "0.0.0.0"], [far, "not an address"]]) {
    assert.deepEqual(await fetchOutside("https://shop.example/u", base({ lookup: async () => found, request: never })), { ok: false, why: "unsafe" }, found.join());
  }
  assert.equal(chosenAddress([]), "not-found");
  assert.equal(chosenAddress(["0.0.0.0", "::"]), "blocked");
  assert.equal(chosenAddress(["2606:4700:4700::1111", far]), far);
});

test("a name that changes after it's looked up changes nothing: the connection goes to the address that was checked", async () => {
  const answers = [[far], ["192.168.1.1"], ["192.168.1.1"]];
  let looked = 0;
  const site = await standInSite("shop.example", (_asked, reply) => reply.end("hello"));
  const seen: RequestOptions[] = [];
  try {
    const got = await fetchOutside("https://shop.example/pic?x=1", base({ lookup: async () => answers[looked++], request: (options, answered) => (seen.push(options), site.request(options, answered)) }));
    assert.deepEqual(got, { ok: true, status: 200, body: Buffer.from("hello") });
    assert.equal(looked, 1);
    assert.deepEqual(site.connected, [far]);
    const all: unknown[] = [];
    seen[0].lookup?.("shop.example", { all: true }, (_problem, address) => all.push(address));
    assert.deepEqual(all, [[{ address: far, family: 4 }]]);
    assert.equal(seen[0].port, 443);
    assert.equal(seen[0].rejectUnauthorized, true);
    assert.equal(site.asked[0].serverName, "shop.example");
    assert.equal(site.asked[0].url, "/pic?x=1");
    assert.equal(site.asked[0].method, "GET");
  } finally {
    await site.close();
  }
});

test("nothing about the hub or him goes with it: a plain agent, no cookie, no referrer", async () => {
  const site = await standInSite("shop.example", (_asked, reply) => reply.end("ok"));
  try {
    await fetchOutside("https://shop.example/", base({ request: site.request }));
    assert.deepEqual(Object.keys(site.asked[0].headers).sort(), ["accept", "accept-encoding", "connection", "host", "user-agent"]);
    assert.equal(site.asked[0].headers["user-agent"], outsideAgent);
    assert.doesNotMatch(outsideAgent, /hub|home|jarvis|node|phil/i);
  } finally {
    await site.close();
  }
});

test("a certificate for another name is refused", async () => {
  const site = await standInSite("other.example", (_asked, reply) => reply.end("ok"));
  try {
    assert.deepEqual(await fetchOutside("https://shop.example/", base({ request: site.request })), { ok: false, why: "failed" });
    assert.equal(site.asked.length, 0);
  } finally {
    await site.close();
  }
});

test("a redirect is never followed, even to the same site", async () => {
  const site = await standInSite("shop.example", (_asked, reply) => reply.writeHead(302, { location: "https://192.168.1.1/admin" }).end());
  try {
    assert.deepEqual(await fetchOutside("https://shop.example/", base({ request: site.request })), { ok: false, why: "redirect" });
    assert.equal(site.asked.length, 1);
    assert.equal(await unsubscribeOnce({ address: "https://shop.example/u", host: "shop.example" }, { locked: () => false, lookup: async () => [far], request: site.request }), "refused");
    assert.equal(site.asked.length, 2);
  } finally {
    await site.close();
  }
});

test("a huge reply is dropped, whether it says how big it is or not", async () => {
  const site = await standInSite("shop.example", (asked, reply) => {
    if (asked.url === "/says") return void reply.writeHead(200, { "content-length": "5000" }).end(Buffer.alloc(5000));
    reply.writeHead(200);
    const more = () => {
      while (!reply.destroyed && reply.write(Buffer.alloc(400)));
      if (!reply.destroyed) reply.once("drain", more);
    };
    more();
  });
  try {
    assert.deepEqual(await fetchOutside("https://shop.example/says", base({ request: site.request })), { ok: false, why: "too-big" });
    assert.deepEqual(await fetchOutside("https://shop.example/endless", base({ request: site.request })), { ok: false, why: "too-big" });
    assert.equal(await unsubscribeOnce({ address: "https://shop.example/endless", host: "shop.example" }, { locked: () => false, lookup: async () => [far], request: site.request }), "asked");
  } finally {
    await site.close();
  }
});

test("a slow one is given up on: a slow name, a slow start and a slow drip", async () => {
  const site = await standInSite("shop.example", (asked, reply) => {
    if (asked.url === "/drip") reply.writeHead(200).write("a");
  });
  try {
    assert.deepEqual(await fetchOutside("https://shop.example/", base({ ms: 60, lookup: () => new Promise(() => undefined), request: never })), { ok: false, why: "too-slow" });
    assert.deepEqual(await fetchOutside("https://shop.example/never", base({ ms: 150, request: site.request })), { ok: false, why: "too-slow" });
    assert.deepEqual(await fetchOutside("https://shop.example/drip", base({ ms: 150, request: site.request })), { ok: false, why: "too-slow" });
  } finally {
    await site.close();
  }
});

test("a lockdown stops it before the look-up, and between the look-up and the connection", async () => {
  assert.deepEqual(await fetchOutside("https://shop.example/", base({ locked: () => true, lookup: never, request: never })), { ok: false, why: "locked" });
  let shut = false;
  const lookup = async () => {
    shut = true;
    return [far];
  };
  assert.deepEqual(await fetchOutside("https://shop.example/", base({ locked: () => shut, lookup, request: never })), { ok: false, why: "locked" });
});

test("one-press unsubscribing is one POST with the standard's own words, and only a 2xx counts as asked", async () => {
  const site = await standInSite("shop.example", (asked, reply) => void reply.writeHead(asked.url === "/gone" ? 410 : asked.url === "/broken" ? 500 : 202).end("anything"));
  const options = { locked: () => false, lookup: async () => [far], request: site.request };
  try {
    assert.equal(await unsubscribeOnce({ address: "https://shop.example/u?opaque=1", host: "shop.example" }, options), "asked");
    assert.equal(site.asked[0].method, "POST");
    assert.equal(site.asked[0].body, "List-Unsubscribe=One-Click");
    assert.equal(site.asked[0].headers["content-type"], "application/x-www-form-urlencoded");
    assert.equal(site.asked[0].headers["content-length"], "26");
    assert.equal(await unsubscribeOnce({ address: "https://shop.example/gone", host: "shop.example" }, options), "refused");
    assert.equal(await unsubscribeOnce({ address: "https://shop.example/broken", host: "shop.example" }, options), "refused");
    assert.equal(await unsubscribeOnce({ address: "https://shop.example/u", host: "shop.example" }, { ...options, lookup: async () => ["192.168.1.1"] }), "unsafe");
    assert.equal(await unsubscribeOnce({ address: "http://shop.example/u", host: "shop.example" }, options), "unsafe");
    assert.equal(await unsubscribeOnce({ address: "https://shop.example/u", host: "shop.example" }, { ...options, lookup: async () => Promise.reject(new Error("no")) }), "failed");
    assert.equal(await unsubscribeOnce({ address: "https://shop.example/u", host: "shop.example" }, { ...options, locked: () => true }), "failed");
    assert.equal(site.asked.length, 3);
  } finally {
    await site.close();
  }
});
