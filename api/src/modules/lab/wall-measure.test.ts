import assert from "node:assert/strict";
import { test } from "node:test";
import { pathToFileURL, fileURLToPath } from "node:url";
import { join } from "node:path";

const folder = fileURLToPath(new URL("../../../../lab/measure/", import.meta.url));
const load = async (name: string): Promise<Record<string, any>> => (await import(pathToFileURL(join(folder, name)).href)) as Record<string, any>;

test("the pretend hub the wall is measured on gives the page it's told to, waits like the real one, and counts what it's asked", async () => {
  const { standInHub } = await load("wall-hub.mjs");
  const hub = await standInHub({ looks: { home: { kind: "home", home: { id: "home" } }, weather: { id: "weather", title: "Weather" } }, also: { night: { id: "night" } }, longest: 60_000 }, { quick: true });
  const ask = async (path: string) => {
    const response = await fetch(`http://127.0.0.1:${hub.port}${path}`);
    return { status: response.status, body: (await response.json()) as any };
  };
  try {
    const first = (await ask("/wall/jarvis?after=-1")).body;
    assert.equal(first.page, null);
    const waited = performance.now();
    assert.equal((await ask(`/wall/jarvis?after=${first.seq}`)).body.seq, first.seq);
    assert.ok(performance.now() - waited >= 30, "with nothing new it holds the ask before it answers");
    hub.show("weather", "week");
    const open = (await ask(`/wall/jarvis?after=${first.seq}`)).body;
    assert.deepEqual([open.page.id, open.page.tab, open.opens, open.page.shownMs], ["weather", "week", first.opens + 1, 60_000]);
    assert.equal((await ask("/wall/look/weather")).body.title, "Weather");
    assert.deepEqual([(await ask("/wall/look/example")).status, (await ask("/elsewhere")).status], [404, 404]);
    hub.show("night");
    assert.deepEqual([(await ask("/wall")).body.phase, (await ask("/wall/look/home")).body.night.id], ["bedtime", "night"]);
    hub.asks();
    hub.show("locked");
    const locked = await ask("/wall/look/home");
    assert.deepEqual([locked.status, (await ask("/wall")).body.lockdown], [423, true]);
    assert.deepEqual(hub.asks().map((one: { path: string; bytes: number }) => [one.path, one.bytes > 10]), [["/wall/look/home", true], ["/wall", true]]);
    assert.deepEqual(hub.asks(), [], "each look at the count starts it again");
  } finally {
    await hub.close();
  }
});
