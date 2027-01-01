import assert from "node:assert/strict";
import { test } from "node:test";
import type { WallPicture } from "../wall/picture.js";
import { gatedFetch, localHost, lockedOutWhy, lockedPicture, LockedOut, wallLockedOut, whileOpen, withLockdown } from "./gate.js";

test("home network names and addresses count as local; everything else is outside", () => {
  for (const host of ["qbittorrent", "jellyfin", "api", "hub.home", "beszel.home", "printer.local", "localhost", "127.0.0.1", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.40", "169.254.1.1", "100.64.0.7", "100.127.1.1", "[::1]", "fd12:3456::1", "fe80::1", "::ffff:192.168.1.2", "HUB.HOME", "hub.home.", "home"]) assert.equal(localHost(host), true, host);
  for (const host of ["ntfy.sh", "api.github.com", "api.spotify.com", "www.googleapis.com", "api.xbl.io", "api.tailscale.com", "8.8.8.8", "172.32.0.1", "100.128.0.1", "192.169.0.1", "2001:4860::8888", "::ffff:8.8.8.8", "evil.home.example.com", "", "a b"]) assert.equal(localHost(host), false, host);
});

test("an address that only shares half of a home range is outside, and so is an address with a home one inside it", () => {
  for (const host of ["8.168.1.1", "172.15.255.255", "172.8.8.8", "8.16.0.1", "8.31.0.1", "169.253.1.1", "169.255.1.1", "8.254.1.1", "100.63.255.255", "100.8.8.8", "8.64.0.1", "8.127.0.1", "192.167.1.1", "11.0.0.1", "126.0.0.1", "128.0.0.1"]) assert.equal(localHost(host), false, host);
  for (const host of ["2001:db8:fd12::1", "2001:db8:fc00::1", "2001:db8:fe80::1", "fec0::1", "fe00::1", "::2", "1::ffff:192.168.1.2", "::ffff:8.168.1.1", "::ffff:100.8.8.8"]) assert.equal(localHost(host), false, host);
  for (const host of ["172.16.0.0", "172.31.0.1", "100.64.0.0", "100.127.255.255", "fc00::1", "fe90::1", "febf::1", "::ffff:10.0.0.1"]) assert.equal(localHost(host), true, host);
});

function counted() {
  const asked: string[] = [];
  const inner = (async (input: Parameters<typeof fetch>[0]) => {
    asked.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    return new Response("{}");
  }) as typeof fetch;
  return { asked, inner };
}

test("while open every request goes as before; while locked only the home network and the listed origins go", async () => {
  let shut = false;
  const { asked, inner } = counted();
  const gated = gatedFetch(inner, () => shut, ["https://ntfy.sh", "https://hc-ping.com/abc-123"]);
  await gated("https://api.github.com/repos/x/y");
  shut = true;
  await gated("http://qbittorrent:8081/api/v2/torrents/info");
  await gated(new URL("https://hub.home/x"));
  await gated(new Request("http://192.168.1.40/json/state"));
  await gated("https://ntfy.sh/topic");
  await gated("https://hc-ping.com/abc-123");
  for (const outside of ["https://api.github.com/repos/x/y", "https://api.spotify.com/v1/me/player", "https://ntfy.sh.example.com/topic", "http://ntfy.sh/topic", "https://hc-ping.com:444/x", "not a url", "ftp://192.168.1.2/x", "file:///etc/passwd"]) {
    await assert.rejects(gated(outside), (error: unknown) => error instanceof LockedOut && error.message === lockedOutWhy, outside);
  }
  assert.deepEqual(asked, ["https://api.github.com/repos/x/y", "http://qbittorrent:8081/api/v2/torrents/info", "https://hub.home/x", "http://192.168.1.40/json/state", "https://ntfy.sh/topic", "https://hc-ping.com/abc-123"]);
  shut = false;
  await gated("https://api.spotify.com/v1/me/player");
  assert.equal(asked.at(-1), "https://api.spotify.com/v1/me/player", "undone, it goes again");
});

test("a listed address that can't be read opens nothing, and the refusals say the hub is locked down", async () => {
  const { asked, inner } = counted();
  const gated = gatedFetch(inner, () => true, ["not an address", "https://ntfy.sh"]);
  await assert.rejects(gated("https://api.github.com/x"), LockedOut);
  await assert.rejects(gated("not an address"), LockedOut);
  await gated("https://ntfy.sh/topic");
  assert.deepEqual(asked, ["https://ntfy.sh/topic"]);
  assert.match(lockedOutWhy, /locked down/);
  assert.match(wallLockedOut.error, /locked down/);
});

test("whileOpen skips a poller's turn while locked", () => {
  let shut = false;
  let ran = 0;
  const tick = whileOpen(() => shut, () => void ran++);
  tick();
  shut = true;
  tick();
  tick();
  assert.equal(ran, 1);
});

const picture: WallPicture = {
  at: "2026-11-30T21:00:00.000Z",
  clock: "21:00",
  day: "Monday 30 November",
  phase: "daytime",
  mode: "normal",
  modeUntil: null,
  speaking: "wobble",
  remote: true,
  wand: true,
  weatherTop: "on",
  standby: 20,
  notes: { days: 3, count: 4 } as unknown as WallPicture["notes"],
  music: { look: "bars" } as unknown as WallPicture["music"],
  items: [{ key: "server", needs: true } as unknown as WallPicture["items"][number]],
  train: { due: "08:01" } as unknown as WallPicture["train"],
  timers: [{ id: "a" } as unknown as WallPicture["timers"][number]],
  playing: { title: "A song", by: "A band" },
  morning: { phase: "speaking", at: "06:45", snoozedUntil: null },
  bigTimer: true,
  lowPower: true,
  voice: true,
  surfaces: true,
  sky: true,
  friends: { on: 1 } as unknown as WallPicture["friends"],
  sparks: [{ id: "x" } as unknown as NonNullable<WallPicture["sparks"]>[number]],
};

test("a locked picture keeps the clock, the mode and low power, and nothing else the room could read", () => {
  assert.deepEqual(lockedPicture(picture), { at: picture.at, clock: "21:00", day: "Monday 30 November", phase: "daytime", mode: "normal", modeUntil: null, speaking: "wobble", remote: false, wand: false, weatherTop: "off", standby: 20, notes: null, music: null, items: [], train: null, timers: [], playing: null, morning: null, lowPower: true, lockdown: true });
  assert.equal("lowPower" in lockedPicture({ ...picture, lowPower: undefined }), false);
  assert.equal(lockedPicture({ ...picture, look: "new" }).look, "new", "a locked wall keeps the look it has");
  assert.equal(lockedPicture({ ...picture, glow: "dim" }).glow, "dim", "a locked wall keeps its glow");
});

test("withLockdown changes the picture only while locked", async () => {
  let shut = false;
  const shown = withLockdown(async () => picture, () => shut);
  assert.equal(await shown(), picture);
  shut = true;
  assert.equal((await shown()).lockdown, true);
  let flip = false;
  const late = withLockdown(async () => {
    flip = true;
    return picture;
  }, () => flip);
  assert.equal((await late()).lockdown, true, "a lock while the picture was being made still blanks it");
});

test("while locked an allowed request never follows a redirect, so it can't be bounced outside; open, the caller's choice stands", async () => {
  let shut = true;
  const seen: (RequestRedirect | undefined)[] = [];
  const inner = (async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    seen.push(init?.redirect);
    return new Response("{}");
  }) as typeof fetch;
  const gated = gatedFetch(inner, () => shut, ["https://ntfy.sh"]);
  await gated("https://ntfy.sh/t", { method: "POST" });
  await gated("http://qbittorrent:8081/x", { redirect: "follow" });
  await gated("http://192.168.1.4/x", { redirect: "manual" });
  await gated("https://hub.home/x");
  shut = false;
  await gated("https://api.github.com/x", { redirect: "follow" });
  await gated("https://api.github.com/x");
  assert.deepEqual(seen, ["error", "error", "manual", "error", "follow", undefined]);
});
