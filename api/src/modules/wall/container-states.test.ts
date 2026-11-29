import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelContainer, BeszelRead } from "../beszel/types.js";
import { containerTiles, joinState, matchesContainer, mostTileLine, worse } from "./container-states.js";
import { mapStates, serverNodes } from "./server-map.js";

const seenAt = "2026-11-30T07:00:00.000Z";
const box = (name: string, extra: Partial<BeszelContainer> = {}): BeszelContainer => ({ name, health: "none", status: "Up 3 hours", cpu: 3.2, memoryMB: 140.4, image: "example/image:1", seenAt, ...extra });
const always = serverNodes.filter((node) => node.container === "always").map((node) => node.id);
const sometimes = serverNodes.filter((node) => node.container === "sometimes").map((node) => node.id);
function beszelRead(containers: BeszelContainer[], extra: Partial<BeszelRead> = {}): BeszelRead {
  return { source: { state: "ok", why: null }, host: null, containers, dropped: 0, stale: 0, ...extra };
}

test("the containers each node runs as: always, sometimes (compose profiles), and none for the host and the internet", () => {
  assert.deepEqual([...always].sort(), ["adguard", "api", "beszel", "beszel-agent", "byparr", "caddy", "homepage", "jellyfin", "kuma", "prowlarr", "qbittorrent", "radarr", "seerr", "sonarr"]);
  assert.deepEqual([...sometimes].sort(), ["ears", "jarvis", "kokoro", "mcp", "openwakeword", "piper", "whisper"]);
  for (const node of serverNodes.filter((one) => one.group === "outside" || one.id === "tailscale")) assert.equal(node.container, undefined, node.id);
});

test("a container matches its node by its own name or compose's names, and look-alikes don't", () => {
  for (const name of ["api", "docker-api-1", "docker-api-12", "home_hub-api-1", "docker-api-run-3f2a9c1b0d4e", "docker-beszel-agent-1"]) assert.ok(matchesContainer(name.includes("beszel") ? "beszel-agent" : "api", name), name);
  for (const name of ["api-old", "x-api-1-extra", "docker-api", "docker-api-", "docker-api-x", "Docker-api-1", "-api-1", "docker-api-run-", "docker-api-run-XYZ", "api2", "docker-api-1 ", "docker-api-old-1"]) assert.ok(!matchesContainer("api", name), name);
  assert.ok(!matchesContainer("caddy", "caddy2"));
  assert.ok(!matchesContainer("beszel", "beszel-agent"));
  assert.ok(!matchesContainer("beszel", "docker-beszel-agent-1"));
  assert.ok(!matchesContainer("ears", "docker-jarvis-1"));
  assert.ok(!matchesContainer("api", `${"a".repeat(64)}-api-1`), "a project name past 63 characters");
  assert.ok(matchesContainer("api", `${"a".repeat(63)}-api-1`));
});

test("worse puts problem over warn over ok over off over not checked, either way round", () => {
  const order = ["unchecked", "off", "ok", "warn", "problem"] as const;
  for (const [i, a] of order.entries()) for (const [j, b] of order.entries()) {
    assert.equal(worse(a, b), order[Math.max(i, j)], `${a} ${b}`);
    assert.equal(worse(b, a), order[Math.max(i, j)], `${b} ${a}`);
  }
  assert.deepEqual([...order].sort(), [...mapStates].sort());
});

test("each node gets its state: running, healthy, starting, unhealthy, and missing ones by whether they always run", () => {
  const tiles = containerTiles(beszelRead([
    box("docker-api-1", { cpu: 3.2, memoryMB: 140.4 }),
    box("docker-caddy-1", { health: "healthy", cpu: 0.4, memoryMB: 1536 }),
    box("docker-jellyfin-1", { health: "starting" }),
    box("docker-sonarr-1", { health: "unhealthy" }),
    box("docker-jarvis-1", { cpu: null, memoryMB: null }),
    box("docker-kokoro-1", { cpu: 12.6, memoryMB: null }),
  ]));
  assert.deepEqual(tiles.get("api"), { state: "ok", line: "Running \u00b7 3% CPU \u00b7 140 MB" });
  assert.deepEqual(tiles.get("caddy"), { state: "ok", line: "Running \u00b7 0% CPU \u00b7 1.5 GB" });
  assert.deepEqual(tiles.get("jellyfin"), { state: "warn", line: "Starting" });
  assert.deepEqual(tiles.get("sonarr"), { state: "problem", line: "Unhealthy" });
  assert.deepEqual(tiles.get("jarvis"), { state: "ok", line: "Running" });
  assert.deepEqual(tiles.get("kokoro"), { state: "ok", line: "Running \u00b7 13% CPU" });
  assert.deepEqual(tiles.get("radarr"), { state: "problem", line: "Not running" });
  assert.deepEqual(tiles.get("whisper"), { state: "off", line: "Not running" });
  assert.equal(tiles.get("tailscale"), undefined);
  assert.equal(tiles.get("Claude"), undefined);
  assert.equal(tiles.size, always.length + sometimes.length);
});

test("two containers for one node show the worse one, and memory from 1024 MB reads in GB", () => {
  const tiles = containerTiles(beszelRead([box("docker-api-1"), box("docker-api-run-abc123", { health: "unhealthy" }), box("docker-radarr-1", { memoryMB: 1023.4 }), box("docker-sonarr-1", { memoryMB: 1024 })]));
  assert.equal(tiles.get("api")?.state, "problem");
  assert.equal(tiles.get("radarr")?.line, "Running \u00b7 3% CPU \u00b7 1023 MB");
  assert.equal(tiles.get("sonarr")?.line, "Running \u00b7 3% CPU \u00b7 1.0 GB");
});

test("nothing is said about containers when Beszel is off, failed or wasn't read", () => {
  assert.equal(containerTiles(null).size, 0);
  assert.equal(containerTiles(beszelRead([box("api")], { source: { state: "failed", why: "Beszel can't reach its agent just now" } })).size, 0);
  assert.equal(containerTiles(beszelRead([box("api")], { source: { state: "off", why: null } })).size, 0);
});

test("every line fits the wall's 40, however big the numbers", () => {
  const tiles = containerTiles(beszelRead(always.map((id) => box(`${"p".repeat(60)}-${id}-1`, { cpu: 100, memoryMB: 9_999_999_999, image: `example.org/${"x".repeat(70)}`, status: "Up ".padEnd(40, "s") }))));
  for (const [id, tile] of tiles) assert.ok(tile.line.length <= mostTileLine && mostTileLine === 40, `${id}: ${tile.line}`);
  assert.equal(tiles.get("api")?.state, "ok");
});

test("joining with the hub's own check: the worse wins with its line, a tie keeps the check's line, and answering nodes stay OK unless Beszel says otherwise", () => {
  const check = { state: "problem" as const, line: "Not answering." };
  assert.deepEqual(joinState(check, { state: "ok", line: "Running" }, false), check, "the check's problem beats Beszel's running");
  assert.deepEqual(joinState({ state: "ok", line: "Answering, 120 films." }, { state: "problem", line: "Unhealthy" }, false), { state: "problem", line: "Unhealthy" }, "Beszel's problem beats the check's OK");
  assert.deepEqual(joinState({ state: "ok", line: "Answering, 120 films." }, { state: "ok", line: "Running" }, false), { state: "ok", line: "Answering, 120 films." });
  assert.deepEqual(joinState({ state: "unchecked", line: "Not checked" }, { state: "off", line: "Not running" }, false), { state: "off", line: "Not running" });
  assert.deepEqual(joinState({ state: "off", line: "Switched off" }, { state: "off", line: "Not running" }, false), { state: "off", line: "Switched off" });
  assert.deepEqual(joinState({ state: "warn", line: "Slow." }, undefined, false), { state: "warn", line: "Slow." });
  const answering = { state: "ok" as const, line: "Answering" };
  assert.deepEqual(joinState(answering, { state: "off", line: "Not running" }, true), answering);
  assert.deepEqual(joinState(answering, { state: "warn", line: "Starting" }, true), { state: "warn", line: "Starting" });
  assert.deepEqual(joinState(answering, { state: "problem", line: "Not running" }, true), { state: "problem", line: "Not running" });
});
