import assert from "node:assert/strict";
import { test } from "node:test";
import { askJson, networkCallMs, replyMostBytes } from "./ask.js";
import { readAdguard } from "./adguard.js";
import { createTailscale } from "./tailscale.js";

test("every outside call follows no redirect and has its own five-second limit", async () => {
  const seen: RequestInit[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    seen.push(init);
    const path = new URL(url).pathname;
    if (path === "/api/v2/oauth/token") return Response.json({ access_token: "test-access-token-x", expires_in: 3600 });
    if (path === "/api/v2/tailnet/-/devices") return Response.json({ devices: [] });
    return Response.json(path === "/control/querylog" ? { data: [] } : {});
  }) as typeof fetch;
  await readAdguard({ url: "http://adguard.example:3000", user: "u", password: "p", since: 0, fetcher });
  await createTailscale({ clientId: "k", clientSecret: "s", fetcher }).devices();
  assert.equal(seen.length, 6);
  for (const init of seen) {
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.signal.aborted, false);
  }
  assert.equal(networkCallMs, 5_000);
});

test("a reply bigger than the limit is refused, whether it says so or not", async () => {
  const big = (sayIt: boolean) => (async () => new Response(new ReadableStream({ start(controller) {
    for (let sent = 0; sent <= replyMostBytes; sent += 1024 * 1024) controller.enqueue(new Uint8Array(1024 * 1024));
    controller.close();
  } }), { headers: sayIt ? { "content-length": String(replyMostBytes + 1) } : {} })) as unknown as typeof fetch;
  for (const sayIt of [true, false]) await assert.rejects(askJson("http://adguard.example/control/stats", { headers: {} }, "AdGuard", () => "", { fetcher: big(sayIt) }), { message: "AdGuard's reply was too big" });
});
