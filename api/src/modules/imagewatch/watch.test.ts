import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { readResult, type ChoreResult, type Chores, type Requested } from "../chores/chores.js";
import type { Notification } from "../notify/notifier.js";
import { watchedServices, type WatchedImage } from "./images.js";
import { RegistryFailed, registryWhys, type Registry } from "./registry.js";
import { createImageWatch, dayMs, pinnedWhy, readSaved, retryMs, updateNote, updatesNotification, watchWhys, type ImageWatch } from "./watch.js";

const dirs: string[] = [];
const old = `sha256:${"0".repeat(64)}`;
const fresh = `sha256:${"f".repeat(64)}`;
const at = new Date("2026-11-29T10:00:00.000Z");

after(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

type Setup = { dir: string; asked: string[]; sent: Notification[]; watch: ImageWatch; running: Record<string, string | null>; latest: Record<string, string>; failing: Set<string>; refuse: boolean; exit: number; writes: boolean; pinned?: string[] };

async function setUp(): Promise<Setup> {
  const dir = await mkdtemp(join(tmpdir(), "b84-watch-"));
  dirs.push(dir);
  await mkdir(join(dir, "results"));
  const setup = { dir, asked: [] as string[], sent: [] as Notification[], running: Object.fromEntries(watchedServices.map((service) => [service, old])) as Record<string, string | null>, latest: Object.fromEntries(watchedServices.map((service) => [service, old])) as Record<string, string>, failing: new Set<string>(), refuse: false, exit: 0, writes: true } as Setup;
  let clock = at;
  const chores: Chores = {
    async request(job, now): Promise<Requested | { refused: string; status: 409 | 500 }> {
      setup.asked.push(job);
      clock = now;
      if (setup.refuse) return { refused: "busy", status: 409 };
      if (job === "image-digests" && setup.writes) await writeFile(join(dir, "results", "image-digests.json"), JSON.stringify({ checkedAt: now.toISOString().replace(/\.\d{3}Z$/, "Z"), running: setup.running, ...(setup.pinned === undefined ? {} : { pinned: setup.pinned }) }));
      return { id: "0123456789abcdef", job, requestedAt: now.toISOString() };
    },
    async result(id): Promise<ChoreResult> {
      return { id, state: "done", job: null, exit: setup.exit, timedOut: false, seconds: 1, startedAt: clock.toISOString(), endedAt: clock.toISOString(), limitSeconds: 120, why: null, output: [] };
    },
    async latest() {
      return null;
    },
  };
  const registry: Registry = {
    async latest(image: WatchedImage) {
      if (setup.failing.has(image.service)) throw new RegistryFailed(registryWhys.limited);
      return setup.latest[image.service];
    },
  };
  setup.watch = createImageWatch({ chores, registry, send: async (notification) => void setup.sent.push(notification), digestsPath: join(dir, "results", "image-digests.json"), stateFile: join(dir, "state.json"), sleep: async () => undefined, startedAt: at });
  return setup;
}

test("before any check the view says so, with the first check two minutes after the start", async () => {
  const { watch } = await setUp();
  const view = await watch.view(at);
  assert.deepEqual(Object.keys(view), ["check", "runningAt", "runningWhy", "newer", "images"]);
  assert.deepEqual(view.check, { state: "never", why: null, at: null, next: "2026-11-29T10:02:00.000Z" });
  assert.equal(view.newer, 0);
  assert.equal(view.images.length, watchedServices.length);
  assert.deepEqual(Object.keys(view.images[0]), ["service", "image", "running", "latest", "newer", "pinned", "why", "notes"]);
  assert.equal(view.runningWhy, "The runner hasn't written the running digests yet: is home-hub-runner@<user>.path enabled?");
});

test("a check asks the runner for the digests, then each registry, and nothing is newer when they match", async () => {
  const setup = await setUp();
  assert.equal(await setup.watch.check(at), "ok");
  assert.deepEqual(setup.asked, ["image-digests"]);
  assert.equal(setup.sent.length, 0);
  const view = await setup.watch.view(at);
  assert.deepEqual(view.check, { state: "ok", why: null, at: at.toISOString(), next: new Date(at.getTime() + dayMs).toISOString() });
  assert.ok(view.images.every((row) => row.newer === false && row.why === null && row.running === `sha256:${"0".repeat(12)}`));
});

test("a newer digest tells the phone once, names only the containers, and is shown with its release notes", async () => {
  const setup = await setUp();
  setup.latest.jellyfin = fresh;
  setup.latest.sonarr = fresh;
  await setup.watch.check(at);
  assert.deepEqual(setup.sent, [updatesNotification(["jellyfin", "sonarr"])]);
  assert.equal(setup.sent[0].urgent, undefined);
  assert.match(setup.sent[0].message, /^Newer images for 2 containers: jellyfin, sonarr\. .*Nothing updates without your yes\.$/);
  const view = await setup.watch.view(at);
  assert.equal(view.newer, 2);
  const jellyfin = view.images.find((row) => row.service === "jellyfin");
  assert.deepEqual(jellyfin, { service: "jellyfin", image: "jellyfin/jellyfin:latest", running: `sha256:${"0".repeat(12)}`, latest: `sha256:${"f".repeat(12)}`, newer: true, pinned: false, why: null, notes: "https://github.com/jellyfin/jellyfin/releases" });
  await setup.watch.check(new Date(at.getTime() + dayMs));
  assert.equal(setup.sent.length, 1, "the same newer digest is never told twice");
  setup.latest.radarr = fresh;
  await setup.watch.check(new Date(at.getTime() + 2 * dayMs));
  assert.deepEqual(setup.sent[1], updatesNotification(["radarr"]));
  assert.equal(setup.sent[1].message.startsWith("A newer image for radarr."), true);
});

test("what was told is kept in a file of mode 600, so a restart doesn't tell the phone again", async () => {
  const setup = await setUp();
  setup.latest.jellyfin = fresh;
  await setup.watch.check(at);
  const file = join(setup.dir, "state.json");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const saved = readSaved(await readFile(file, "utf8"));
  assert.equal(saved?.told.jellyfin, fresh);
  assert.equal(saved?.checkedAt, at.toISOString());
  const again = createImageWatch({ chores: { request: async (job, now) => ({ id: "0123456789abcdef", job, requestedAt: now.toISOString() }), result: async () => null, latest: async () => null }, registry: { latest: async () => fresh }, send: async () => assert.fail("told twice"), digestsPath: join(setup.dir, "results", "image-digests.json"), stateFile: file, sleep: async () => undefined });
  const view = await again.view(at);
  assert.equal(view.check.state, "ok");
  assert.equal(view.images.find((row) => row.service === "jellyfin")?.newer, true);
});

test("an odd state file is ignored, not trusted", () => {
  assert.equal(readSaved("nope"), null);
  assert.deepEqual(readSaved(JSON.stringify({ checkedAt: null, latest: { jellyfin: fresh, kokoro: fresh, sonarr: "x" }, why: { jellyfin: "a\u0000b" }, told: {} })), { checkedAt: null, latest: { jellyfin: fresh }, why: {}, told: {} });
});

test("a busy runner, a failed chore or no new file fails the check and tries again in half an hour, without asking a registry", async () => {
  for (const change of [(setup: Setup) => (setup.refuse = true), (setup: Setup) => (setup.exit = 1), (setup: Setup) => (setup.writes = false)]) {
    const setup = await setUp();
    change(setup);
    let asked = 0;
    const counting = createImageWatch({ chores: { request: async () => (setup.refuse ? { refused: "busy", status: 409 } : { id: "0123456789abcdef", job: "image-digests", requestedAt: at.toISOString() }), result: async (id) => ({ id, state: "done", job: null, exit: setup.exit, timedOut: false, seconds: 1, startedAt: null, endedAt: null, limitSeconds: null, why: null, output: [] }), latest: async () => null }, registry: { latest: async () => (asked++, old) }, send: async () => undefined, digestsPath: join(setup.dir, "results", "image-digests.json"), stateFile: join(setup.dir, "state.json"), sleep: async () => undefined });
    assert.equal(await counting.check(at), "failed");
    assert.equal(asked, 0);
    const view = await counting.view(at);
    assert.equal(view.check.state, "failed");
    assert.equal(view.check.next, new Date(at.getTime() + retryMs).toISOString());
    assert.ok(view.check.why !== null && view.check.why.length <= 100);
  }
});

test("one registry failing keeps its why and the others still count", async () => {
  const setup = await setUp();
  setup.failing.add("homepage");
  setup.latest.jellyfin = fresh;
  assert.equal(await setup.watch.check(at), "ok");
  const view = await setup.watch.view(at);
  const homepage = view.images.find((row) => row.service === "homepage");
  assert.deepEqual([homepage?.newer, homepage?.why], [null, registryWhys.limited]);
  assert.equal(setup.sent.length, 1);
});

test("a check no registry answered is a failed one: it says so, keeps when it last worked and tries again in half an hour", async () => {
  const setup = await setUp();
  await setup.watch.check(at);
  for (const service of watchedServices) setup.failing.add(service);
  const next = new Date(at.getTime() + dayMs);
  assert.equal(await setup.watch.check(next), "failed");
  const view = await setup.watch.view(next);
  assert.deepEqual(view.check, { state: "failed", why: "None of the registries could be read, so the check tries again in half an hour", at: at.toISOString(), next: new Date(next.getTime() + retryMs).toISOString() });
  assert.ok(view.images.every((row) => row.why === registryWhys.limited));
  assert.equal(readSaved(await readFile(join(setup.dir, "state.json"), "utf8"))?.checkedAt, at.toISOString());
  setup.failing.clear();
  assert.equal(await setup.watch.check(new Date(next.getTime() + retryMs)), "ok");
});

test("a container that isn't running shows as not running, never as newer", async () => {
  const setup = await setUp();
  setup.running.seerr = null;
  setup.latest.seerr = fresh;
  await setup.watch.check(at);
  const seerr = (await setup.watch.view(at)).images.find((row) => row.service === "seerr");
  assert.deepEqual([seerr?.running, seerr?.newer, seerr?.why], [null, null, watchWhys.notRunning]);
  assert.equal(setup.sent.length, 0);
});

test("an update asks the runner for that one container's chore, only when a newer image is known and only for a watched one", async () => {
  const setup = await setUp();
  assert.deepEqual(await setup.watch.update("beszel", at), { refused: watchWhys.unknownService, status: 400 });
  assert.deepEqual(await setup.watch.update("kokoro", at), { refused: watchWhys.unknownService, status: 400 });
  assert.deepEqual(await setup.watch.update("jellyfin", at), { refused: watchWhys.nothingNewer, status: 409 });
  setup.latest.jellyfin = fresh;
  await setup.watch.check(at);
  setup.asked.length = 0;
  assert.deepEqual(await setup.watch.update("jellyfin", at), { id: "0123456789abcdef", job: "update-jellyfin", requestedAt: at.toISOString() });
  assert.deepEqual(setup.asked, ["update-jellyfin"]);
  setup.running.jellyfin = fresh;
  await writeFile(join(setup.dir, "results", "image-digests.json"), JSON.stringify({ checkedAt: "2026-11-29T10:05:00Z", running: setup.running }));
  const after = (await setup.watch.view(at)).images.find((row) => row.service === "jellyfin");
  assert.equal(after?.newer, false, "once the runner writes the new digest the row is up to date");
});

test("two checks at once share one run", async () => {
  const setup = await setUp();
  const [one, two] = await Promise.all([setup.watch.check(at), setup.watch.check(at)]);
  assert.deepEqual([one, two, setup.asked.length], ["ok", "ok", 1]);
});

test("a pinned service still shows a newer build, but the phone hears it must be moved by hand and an update is refused without asking the runner", async () => {
  const setup = await setUp();
  setup.pinned = [...watchedServices];
  setup.latest.jellyfin = fresh;
  await setup.watch.check(at);
  assert.deepEqual(setup.sent, [updatesNotification(["jellyfin"], watchedServices)]);
  assert.equal(setup.sent[0].message, "A newer image for jellyfin. jellyfin is pinned by digest, so the hub can't update it: move its pin by hand, as README's \"Pinned images\" says. The release notes are on the app's Updates page.");
  assert.ok(!setup.sent[0].message.includes(updateNote));
  const view = await setup.watch.view(at);
  const jellyfin = view.images.find((row) => row.service === "jellyfin");
  assert.deepEqual([jellyfin?.newer, jellyfin?.pinned], [true, true]);
  assert.equal(view.newer, 1);
  setup.asked.length = 0;
  assert.deepEqual(await setup.watch.update("jellyfin", at), { refused: pinnedWhy("jellyfin"), status: 409 });
  assert.deepEqual(await setup.watch.update("sonarr", at), { refused: pinnedWhy("sonarr"), status: 409 });
  assert.deepEqual(setup.asked, []);
  assert.equal(pinnedWhy("jellyfin"), "jellyfin is pinned by digest: move its pin by hand to update it (README, \"Pinned images\")");
  assert.ok(watchedServices.every((service) => pinnedWhy(service).length <= 120), "short enough for the hub card's why");
});

test("with some pinned, the phone hears how to update the others and which must be moved by hand, and the unpinned one updates as before", async () => {
  const setup = await setUp();
  setup.pinned = ["sonarr", "radarr"];
  setup.latest.jellyfin = fresh;
  setup.latest.sonarr = fresh;
  setup.latest.radarr = fresh;
  await setup.watch.check(at);
  assert.equal(setup.sent[0].message, `Newer images for 3 containers: jellyfin, sonarr, radarr. ${updateNote} sonarr, radarr are pinned by digest, so the hub can't update them: move their pins by hand, as README's "Pinned images" says.`);
  setup.asked.length = 0;
  assert.deepEqual(await setup.watch.update("jellyfin", at), { id: "0123456789abcdef", job: "update-jellyfin", requestedAt: at.toISOString() });
  assert.deepEqual(setup.asked, ["update-jellyfin"]);
});

test("with nothing pinned, or a digests file from a runner from before pins were listed, the message and rows are as before", async () => {
  for (const pinned of [[], undefined]) {
    const setup = await setUp();
    setup.pinned = pinned;
    setup.latest.jellyfin = fresh;
    await setup.watch.check(at);
    assert.equal(setup.sent[0].message, `A newer image for jellyfin. ${updateNote}`);
    assert.ok((await setup.watch.view(at)).images.every((row) => row.pinned === false));
    assert.equal(updatesNotification(["jellyfin"]).message, setup.sent[0].message);
  }
});

test("the runner's refusal of a pinned update is read by the API as a refusal, with its exit and its why whole", () => {
  const id = "0123456789abcdef";
  const line = `{"id":"${id}","job":"update-qbittorrent","state":"refused","why":"qbittorrent is pinned by digest: move its pin by hand to update it (README, Pinned images)","exit":75,"timedOut":false,"seconds":2,"startedAt":"2026-12-03T10:00:00Z","endedAt":"2026-12-03T10:00:02Z","limitSeconds":1200}`;
  const read = readResult(id, line);
  assert.deepEqual([read?.state, read?.job, read?.exit, read?.why], ["refused", "update-qbittorrent", 75, "qbittorrent is pinned by digest: move its pin by hand to update it (README, Pinned images)"]);
});
