import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { createEars } from "./ears.js";
import type { Recording, Stopped } from "./recorder.js";
import { mutedByButtonWhy, mutedByHubWhy, startEarsServer } from "./server.js";

const token = "t".repeat(64);

function recording(): Recording {
  let finish: (stopped: Stopped) => void = () => {};
  const ended = new Promise<Stopped>((resolve) => (finish = resolve));
  return {
    pid: 7,
    ended,
    stop(reason) {
      finish({ reason, failed: false, bytes: 64000, ms: 2000, sound: Uint8Array.of(1, 2) });
      return ended;
    },
  };
}

test("POST /mute mutes ears with the hub's reason and ends a recording; it needs the token, and there's no way to unmute", async () => {
  const ears = createEars({ microphone: "pretend", record: recording, log: () => {} });
  const server = await startEarsServer(ears, token, 0, "127.0.0.1");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string, headers: Record<string, string> = { authorization: `Bearer ${token}` }) => {
    const response = await fetch(`${base}${path}`, { method, headers });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  try {
    await ears.unmute();
    assert.equal(ears.view().state, "idle");
    assert.equal((await call("POST", "/mute", {})).status, 401);
    assert.equal((await call("POST", "/mute", { authorization: "Bearer wrong" })).status, 401);
    assert.equal(ears.view().state, "idle");
    assert.equal((await call("GET", "/mute")).status, 405);
    assert.equal((await call("POST", "/recording/start")).status, 200);
    const muted = await call("POST", "/mute");
    assert.deepEqual([muted.status, muted.body.state, muted.body.reason], [200, "muted", mutedByHubWhy]);
    assert.equal(ears.view().state, "muted");
    assert.equal((await call("POST", "/mute")).status, 200, "muting again is fine");
    for (const path of ["/unmute", "/mute/undo"]) assert.equal((await call("POST", path)).status, 404, path);
    assert.equal(ears.view().state, "muted");
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("POST /mute?by=button mutes ears saying a gadget's button did it, and anything else in by keeps the hub's reason", async () => {
  const ears = createEars({ microphone: "pretend", record: recording, log: () => {} });
  const server = await startEarsServer(ears, token, 0, "127.0.0.1");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string) => {
    const response = await fetch(`${base}${path}`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  try {
    await ears.unmute();
    const muted = await call("/mute?by=button");
    assert.deepEqual([muted.status, muted.body.state, muted.body.reason], [200, "muted", mutedByButtonWhy]);
    assert.match(mutedByButtonWhy, /bash host\/ears\.sh unmute$/);
    await ears.unmute();
    const other = await call("/mute?by=anyone");
    assert.deepEqual([other.body.state, other.body.reason], ["muted", mutedByHubWhy]);
    for (const path of ["/mute?by=button&on=0", "/mute?unmute=1", "/mute?by=unmute"]) assert.equal((await call(path)).body.state, "muted", path);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
