import assert from "node:assert/strict";
import { test } from "node:test";
import { askXbox, defaultXboxBase, listedPath, refusedWhy, validXboxBase, xboxBases, xboxPaths, xboxUrl, xboxWhys, XboxAskFailed, type XboxAsk } from "./ask.js";
import { createBudget } from "./budget.js";

const key = "test-xbox-key-0123456789abcdef";

function asking(reply: () => Response | Promise<Response>, budget = createBudget({ perHour: 10 })) {
  const calls: { url: string; init: RequestInit }[] = [];
  let paused: number | null = null;
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return reply();
  }) as typeof fetch;
  const ask: XboxAsk = { key, budget, fetcher, now: () => 1_000_000, pausedUntil: () => paused, pause: (until) => (paused = until) };
  return { ask, calls, paused: () => paused, budget };
}

test("only the five read-only addresses are on the list, each a fixed shape with ids of digits (the friends list since patch 120)", () => {
  assert.deepEqual(Object.keys(xboxPaths), ["account", "presence", "titleHistory", "achievements", "friends"]);
  for (const good of ["/account", "/2533274800000000/presence", "/player/titleHistory", "/achievements/player/2533274800000000/1234567890", "/friends"]) assert.ok(listedPath(good), good);
  assert.equal(xboxUrl("/account"), "https://xbl.io/api/v2/account");
  assert.equal(xboxUrl("/account", "https://api.xbl.io/v2"), "https://api.xbl.io/v2/account");
});

test("anything else is refused before it's asked: other OpenXBL addresses, the ones that write, queries, tricks and other hosts", async () => {
  const refused = [
    "/v2/account",
    "/api/v2/account",
    "/conversations",
    "/friends/add",
    "/friends/remove",
    "/friends/favorite",
    "/group/send",
    "/clubs/create",
    "/dvr/privacy",
    "/activity/share",
    "/generate/gamertag",
    "/player/stats",
    "/presence",
    "/friends/",
    "/friends?xuid=2533274800000000",
    "/friends/search/someone",
    "/2533274800000000/friends",
    "/account/2533274800000000",
    "/account?x=1",
    "/account#x",
    "/account/",
    "/../v2/account",
    "/../account",
    "/./account",
    "/%61ccount",
    "/player/titleHistory/2533274800000000",
    "/abc/presence",
    "/2533274800000000/presence/../../conversations",
    "/achievements/player/2533274800000000/1234567890?continuationToken=x",
    "//example.org/v2/account",
    "https://example.org/v2/account",
    "/V2/account",
    " /v2/account",
    "/account\n",
    "",
  ];
  for (const path of refused) {
    assert.ok(!listedPath(path), path);
    const { ask, calls, budget } = asking(() => Response.json({}));
    await assert.rejects(askXbox(path, ask), (error: Error) => error instanceof XboxAskFailed && error.message === xboxWhys.notListed);
    assert.equal(calls.length, 0, path);
    assert.equal(budget.used(), 0, path);
  }
  for (const odd of [undefined, null, 1, ["/account"], { path: "/account" }]) assert.ok(!listedPath(odd), String(odd));
});

test("a listed address is a GET with the key only in its header, never following a redirect", async () => {
  const { ask, calls, budget } = asking(() => Response.json({ profileUsers: [] }));
  assert.deepEqual(await askXbox("/account", ask), { profileUsers: [] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://xbl.io/api/v2/account");
  assert.ok(!calls[0].url.includes(key));
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.redirect, "error");
  assert.equal(calls[0].init.body, undefined);
  assert.equal((calls[0].init.headers as Record<string, string>)["x-authorization"], key);
  assert.equal(budget.used(), 1);
});

test("each call takes one from the budget, and none is made once it's used up", async () => {
  const { ask, calls } = asking(() => Response.json({}), createBudget({ perHour: 2 }));
  await askXbox("/account", ask);
  await askXbox("/account", ask);
  await assert.rejects(askXbox("/account", ask), { message: xboxWhys.budget });
  assert.equal(calls.length, 2);
});

test("refusals and failures are fixed words, never the key or OpenXBL's reply", async () => {
  const secret = "reply text that must not leak";
  for (const [status, why] of [[401, xboxWhys.keyRefused], [403, xboxWhys.keyRefused], [404, xboxWhys.notFound], [500, xboxWhys.replied(500)], [429, xboxWhys.tooOften(429)]] as const) {
    const { ask } = asking(() => new Response(`${secret} ${key}`, { status }));
    await assert.rejects(askXbox("/account", ask), (error: Error) => error.message === why && !error.message.includes(secret) && !error.message.includes(key) && !(error.stack ?? "").includes(key));
  }
  const notJson = asking(() => new Response(`${secret} ${key}`, { status: 200 }));
  await assert.rejects(askXbox("/account", notJson.ask), { message: xboxWhys.notJson });
  const down = asking(() => {
    throw new TypeError(`fetch failed ${key}`);
  });
  await assert.rejects(askXbox("/account", down.ask), (error: Error) => error.message === xboxWhys.unreachable && !(error.stack ?? "").includes(key));
  const big = asking(() => new Response("{}", { status: 200, headers: { "content-length": String(10 * 1024 * 1024) } }));
  await assert.rejects(askXbox("/account", big.ask), { message: xboxWhys.tooBig });
  assert.equal(refusedWhy(418), "OpenXBL replied 418");
});

test("a 429 pauses the asking for as long as it says, and a paused ask makes no call", async () => {
  const limited = asking(() => new Response("", { status: 429, headers: { "retry-after": "120" } }));
  await assert.rejects(askXbox("/account", limited.ask));
  assert.equal(limited.paused(), 1_000_000 + 120_000);
  await assert.rejects(askXbox("/account", limited.ask), { message: xboxWhys.waiting });
  assert.equal(limited.calls.length, 1);
  const last = asking(() => Response.json({}, { headers: { "x-ratelimit-remaining": "0" } }));
  await askXbox("/account", last.ask);
  assert.ok((last.paused() ?? 0) >= 1_000_000 + 60_000, "the last call of OpenXBL's hour waits at least a minute");
});

test("OpenXBL's base is one of exactly two, xbl.io/api/v2 (its docs' own paths) by default or api.xbl.io/v2, and the list follows it", async () => {
  assert.deepEqual([...xboxBases], ["https://xbl.io/api/v2", "https://api.xbl.io/v2"]);
  assert.equal(defaultXboxBase, "https://xbl.io/api/v2");
  for (const base of xboxBases) assert.ok(validXboxBase(base), base);
  for (const bad of ["", "https://xbl.io/api/v2/", "http://xbl.io/api/v2", "https://xbl.io/api/v3", "https://api.xbl.io/v2/", "https://api.xbl.io", "https://xbl.io", "https://example.org/api/v2", "https://xbl.io.example.org/api/v2", "https://api.xbl.io/v2?x=1", "HTTPS://XBL.IO/api/v2", " https://xbl.io/api/v2", undefined, null, 2]) assert.ok(!validXboxBase(bad), String(bad));
  for (const base of xboxBases) assert.ok(listedPath("/account", base), base);
  for (const bad of ["https://example.org/api/v2", "https://xbl.io/api/v2/"]) {
    assert.ok(!listedPath("/account", bad as never), bad);
    assert.throws(() => xboxUrl("/account", bad as never), { message: xboxWhys.notListed });
  }
  const { ask, calls } = asking(() => Response.json({}));
  await askXbox("/account", { ...ask, base: "https://api.xbl.io/v2" });
  await askXbox("/account", ask);
  assert.deepEqual(calls.map((call) => call.url), ["https://api.xbl.io/v2/account", "https://xbl.io/api/v2/account"]);
  const sneaky = asking(() => Response.json({}));
  await assert.rejects(askXbox("/account", { ...sneaky.ask, base: "https://example.org/api/v2" as never }), { message: xboxWhys.notListed });
  assert.equal(sneaky.calls.length, 0);
});
