import assert from "node:assert/strict";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { defaultDigestsPath, digestsWhys, mostDigestsBytes, readDigestsFile, readRunning, DigestsFailed } from "./digests.js";
import { digestsJob, isImageJob, neverWatched, shortDigest, updateJobOf, watchedImages, watchedServices } from "./images.js";

const dirs: string[] = [];
const one = `sha256:${"1".repeat(64)}`;

async function folder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "b84-digests-"));
  dirs.push(dir);
  return dir;
}

after(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

test("the running digests are read from the chores' results folder, which the API mounts read-only", () => {
  assert.equal(defaultDigestsPath, "/chores/results/image-digests.json");
});

test("the watched list is fixed, only :latest images, never Beszel's hub, whose version must match its pinned agent", () => {
  assert.deepEqual(watchedServices, ["adguard", "homepage", "jellyfin", "qbittorrent", "prowlarr", "sonarr", "radarr", "byparr", "seerr"]);
  for (const image of watchedImages) {
    assert.match(image.image, /:latest$/);
    assert.match(image.notes, /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9-]+\/releases$/);
  }
  assert.deepEqual([...neverWatched], ["beszel"]);
  assert.ok(!watchedServices.includes("beszel"));
});

test("the image jobs are the digests chore and an update for a watched service only", () => {
  assert.equal(isImageJob(digestsJob), true);
  assert.equal(isImageJob(updateJobOf("jellyfin")), true);
  for (const job of ["update-beszel", "update-kokoro", "update-api", "update-", "update-jellyfin;ls", "update-Jellyfin", "pull-images"]) assert.equal(isImageJob(job), false, job);
  assert.equal(shortDigest(one), `sha256:${"1".repeat(12)}`);
  assert.equal(shortDigest(null), null);
});

test("a good file gives each watched service's digest, null for one not running, and drops services not on the list", () => {
  const text = JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: { jellyfin: one, sonarr: null, kokoro: one } });
  assert.deepEqual(readRunning(text), { checkedAt: "2026-11-29T10:00:00.000Z", running: { jellyfin: one, sonarr: null }, pinned: [] });
});

test("the runner's list of pinned services is kept for watched services only, once each, and a file from before it had one counts none as pinned", () => {
  const text = JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: { jellyfin: one }, pinned: ["jellyfin", "beszel", "sonarr", "jellyfin", "kokoro"] });
  assert.deepEqual(readRunning(text).pinned, ["jellyfin", "sonarr"]);
  assert.deepEqual(readRunning(JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: {} })).pinned, []);
});

test("anything odd is refused whole", () => {
  for (const text of ["", "[]", "{}", JSON.stringify({ checkedAt: "yesterday", running: {} }), JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: [] }), JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: { jellyfin: "sha256:abc" } }), JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: { jellyfin: 3 } }), JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: {}, pinned: null }), JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: {}, pinned: "jellyfin" }), JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: {}, pinned: { jellyfin: true } }), JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: {}, pinned: ["jellyfin", 3] })]) {
    assert.throws(() => readRunning(text), (error: unknown) => error instanceof DigestsFailed && error.message === digestsWhys.odd, text);
  }
});

test("no file says to look at the runner, a link or a big file is refused", async () => {
  const dir = await folder();
  await assert.rejects(readDigestsFile(join(dir, "none.json")), { message: digestsWhys.notYet });
  const real = join(dir, "real.json");
  await writeFile(real, JSON.stringify({ checkedAt: "2026-11-29T10:00:00Z", running: {} }));
  assert.deepEqual(await readDigestsFile(real), { checkedAt: "2026-11-29T10:00:00.000Z", running: {}, pinned: [] });
  await symlink(real, join(dir, "link.json"));
  await assert.rejects(readDigestsFile(join(dir, "link.json")), { message: digestsWhys.unreadable });
  await writeFile(join(dir, "big.json"), " ".repeat(mostDigestsBytes + 1));
  await assert.rejects(readDigestsFile(join(dir, "big.json")), { message: digestsWhys.tooBig });
  await assert.rejects(readDigestsFile(dir), { message: digestsWhys.notFile });
});
