import assert from "node:assert/strict";
import { test } from "node:test";
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig, type Config } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { createDogLog } from "../dogs/log.js";
import { createLists } from "../lists/lists.js";
import { createParty } from "../party/party.js";
import { createShared } from "../shared/shared.js";
import { createJarvisLogDesk } from "./jarvis.js";
import { deckLeftHolds, deliveriesLeftHolds, leftoverFilesIn, leftovers, leftoverStores, notebookLeftNoForget } from "./leftover.js";
import { noStore, notInGuest, phoneOnly } from "./routes.js";
import { footballNoForget, guidesNoForget } from "./setup.js";
import { createPrivacyStores, goneKept, goneTitle, leftHolds, leftKept, leftOn, leftTitle, mostStores } from "./stores.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const phone = { hub_token: "test-token-0123456789abcdef0123456789" };
const at = new Date("2026-11-30T12:00:00.000Z");
const mark = "words-only-he-should-see";
const neverLeft = ["diary", "mail", "calendar", "jarvis-answers", "jarvis-look-ups", "jarvis-cant-do", "app-opens", "circuits", "bench-builds", "pc", "do-it-later", "jarvis-changes", "thinking-out-loud", "jarvis-recent", "phone-cant-do", "print-list", "five-a-side", "model-library", "model-steps", "model-designs", "renders", "workshop-log", "flights"];

type Row = { id: string; title: string; holds: string; kept: string; items: number | null; unit: string; bytes: number | null; forget: string; why: string | null };

const noStores: Partial<Config> = { dogLog: undefined, lists: undefined, shared: undefined };

async function folderOf() {
  const dir = await mkdtemp(join(tmpdir(), "left-"));
  return { dir, dogs: join(dir, "dogs.json"), shared: join(dir, "shared.json"), lists: join(dir, "lists.json"), party: join(dir, "party.json") };
}

async function appWith(env: Record<string, string>, files: Awaited<ReturnType<typeof folderOf>>, guest = false, without: Partial<Config> = noStores) {
  const config = { ...readConfig({ ...fewest, ...env }), ...without };
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (guest) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  return buildApp({ logger: false, config, modes, privacyJarvis: createJarvisLogDesk(), privacyFiles: { ...leftoverFilesIn(files.dir), dogs: files.dogs, shared: files.shared, lists: files.lists, party: files.party }, sharedFile: files.shared, listsFile: files.lists, partyFile: files.party });
}

const rowsOf = async (app: Awaited<ReturnType<typeof appWith>>): Promise<Row[]> => (await app.inject({ url: "/privacy", headers: hub })).json().stores;
const allOn = { PARTY: "on" };
const four = ["dogs", "shared", "lists", "party"];

test("a store whose switch is off but whose file is still there is listed as switched off, and Forget empties it without switching anything on", async () => {
  const files = await folderOf();
  const on = await appWith(allOn, files, false, {});
  await createDogLog({ file: files.dogs }).log("fed", "phone", new Date(Date.now() - 60_000));
  await createShared({ file: files.shared }).add({ title: "A page", text: mark, link: null, print: false }, at);
  await createLists({ file: files.lists }).add("shopping", mark, at);
  const party = createParty({ file: files.party });
  await party.addGame({ name: "Chess", players: 2, rules: null }, at);
  await party.start(2, at);
  await party.play({ name: "Chess" }, "phone", at);
  const titles = new Map((await rowsOf(on)).map((row) => [row.id, row.title]));
  await on.close();
  for (const id of four) assert.equal((await stat(files[id as "dogs"])).size > 0, true, id);

  const off = await appWith({}, files);
  const rows = await rowsOf(off);
  for (const id of four) {
    const row = rows.find((one) => one.id === id);
    assert.ok(row, `${id} is still listed with its switch off`);
    assert.equal(row.title, leftTitle(titles.get(id) as string), id);
    assert.deepEqual([row.kept, row.items, row.unit, (row.bytes ?? 0) > 0, row.forget, row.why], [leftKept, 1, "files", true, "yes", null], id);
  }
  assert.equal(rows.find((one) => one.id === "dogs")?.holds, leftHolds);
  const token = await off.inject({ method: "POST", url: "/privacy/shared/forget", headers: hub, payload: { yes: "shared" } });
  assert.deepEqual([token.statusCode, token.json()], [403, phoneOnly], "a token still never forgets");
  for (const id of ["dogs", "shared", "lists"]) {
    const done = await off.inject({ method: "POST", url: `/privacy/${id}/forget`, cookies: phone, payload: { yes: id } });
    assert.deepEqual([done.statusCode, done.json().done, done.json().row.items, done.json().row.bytes], [200, "forgot", 0, 0], id);
    await assert.rejects(stat(files[id as "dogs"]), /ENOENT/, id);
  }
  const played = await off.inject({ method: "POST", url: "/privacy/party/forget", cookies: phone, payload: { yes: "party" } });
  assert.equal(played.statusCode, 200);
  const saved = JSON.parse(await readFile(files.party, "utf8"));
  assert.deepEqual([saved.games.length, saved.played], [1, []], "the party's plays go and its games list stays, as when it's on");
  assert.deepEqual((await rowsOf(off)).map((row) => row.id).filter((id) => ["dogs", "shared", "lists"].includes(id)), [], "nothing left, so no row");
  const again = await off.inject({ method: "POST", url: "/privacy/dogs/forget", cookies: phone, payload: { yes: "dogs" } });
  assert.deepEqual([again.statusCode, again.json()], [404, noStore]);
  for (const url of ["/dogs", "/shared", "/lists"]) assert.equal((await off.inject({ url, headers: hub })).statusCode, 404, `${url} is still switched off`);
  assert.deepEqual((await readdir(files.dir)).sort(), ["party.json"], "forgetting wrote nothing back");
  await off.close();
});

test("a store whose switch is off with nothing saved isn't listed and has no Forget, and an emptied file counts as nothing", async () => {
  const files = await folderOf();
  await writeFile(files.lists, "");
  const off = await appWith({}, files);
  const ids = (await rowsOf(off)).map((row) => row.id);
  for (const id of four) assert.equal(ids.includes(id), false, id);
  const reply = await off.inject({ method: "POST", url: "/privacy/dogs/forget", cookies: phone, payload: { yes: "dogs" } });
  assert.deepEqual([reply.statusCode, reply.json()], [404, noStore]);
  await off.close();
});

test("a switched-off store is as hidden in guest mode as any other, and one that's on keeps its own row", async () => {
  const files = await folderOf();
  await writeFile(files.dogs, JSON.stringify({ entries: [] }));
  const guest = await appWith({}, files, true);
  for (const reply of [await guest.inject({ url: "/privacy", headers: hub }), await guest.inject({ method: "POST", url: "/privacy/dogs/forget", cookies: phone, payload: { yes: "dogs" } })]) assert.deepEqual([reply.statusCode, reply.json()], [409, notInGuest]);
  assert.equal((await stat(files.dogs)).size > 0, true);
  await guest.close();
  const on = await appWith({}, files, false, {});
  assert.equal((await rowsOf(on)).find((row) => row.id === "dogs")?.title, "The dog log");
  await on.close();
});

test("every store that a switch can turn off has a switched-off row: listed while anything is left, forgotten file by file, and never more stores than the list takes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "left-all-"));
  const files = leftoverFilesIn(dir);
  const all = leftovers(files);
  assert.equal(new Set(all.map((one) => one.id)).size, all.length);
  assert.deepEqual(all.map((one) => one.id).filter((id) => neverLeft.includes(id)), []);
  assert.ok(all.length + neverLeft.length <= mostStores, `${all.length} that can be switched off and ${neverLeft.length} others must fit in ${mostStores}`);
  const stores = createPrivacyStores({ forgetOn: true });
  for (const store of leftoverStores(files)) stores.add(store);
  assert.deepEqual(stores.ids(), [], "nothing saved, nothing listed");
  assert.deepEqual(await stores.list(at), []);
  const seeded: string[] = [];
  for (const one of all)
    for (const path of one.paths) {
      const file = /\.jsonl?$/.test(path) ? path : join(path, "2026-11-29.json");
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, mark);
      seeded.push(file);
    }
  await rm(files.party);
  const party = createParty({ file: files.party });
  await party.start(2, at);
  await party.play({ name: mark }, "phone", at);
  assert.equal((await readFile(files.party, "utf8")).includes(mark), true);
  await writeFile(`${files.phoneInbox}.bad`, mark);
  const seen = [{ key: "aaaaaaaaaaaaaaaa", at: at.toISOString() }];
  await writeFile(files.deliveries, JSON.stringify({ deliveries: [{ id: "0a1b2c3d", shop: mark, ref: null, item: null, status: "dispatched", day: null, lastDay: null, at: at.toISOString(), since: at.toISOString(), messages: [] }], seen }));
  assert.equal((await readFile(files.deliveries, "utf8")).includes(mark), true);
  const rows = await stores.list(at);
  assert.deepEqual(rows.map((row) => row.id), all.map((one) => one.id));
  for (const row of rows) assert.deepEqual([row.title.endsWith(row.id === "deck" ? " (taken out)" : " (switched off)"), row.kept, row.read, row.unit, (row.items ?? 0) > 0, (row.bytes ?? 0) > 0, row.place], [true, row.id === "deck" ? goneKept : leftKept, "ok", "files", true, true, "disk"], row.id);
  assert.equal(rows.find((row) => row.id === "phone-inbox")?.items, 2, "a set-aside .bad copy is counted too");
  assert.deepEqual(rows.filter((row) => row.forget === "no").map((row) => [row.id, row.why]), [["football", footballNoForget], ["deal-guides", guidesNoForget], ["notebook", notebookLeftNoForget]]);
  const kept = ["football", "deal-guides", "notebook"];
  for (const one of all) {
    const result = await stores.forget(one.id, at);
    if (kept.includes(one.id)) assert.deepEqual(result, { refused: "no forget" }, one.id);
    else assert.equal("done" in result && result.done, "forgot", one.id);
  }
  const left: string[] = [];
  for (const file of [...seeded, `${files.phoneInbox}.bad`, `${files.devices}.bad`]) if ((await readFile(file, "utf8").catch(() => "")).includes(mark)) left.push(file);
  assert.deepEqual(left.sort(), seeded.filter((file) => kept.some((id) => all.find((one) => one.id === id)?.paths.some((path) => file.startsWith(path)))).sort(), "only what can't be forgotten from here still holds its words");
  assert.deepEqual(JSON.parse(await readFile(files.deliveries, "utf8")), { deliveries: [], seen }, "the deliveries go and the subject fingerprints stay, so switching it back on doesn't pick them all up again");
  assert.equal(rows.find((row) => row.id === "deliveries")?.holds, deliveriesLeftHolds);
  assert.deepEqual(stores.ids().sort(), ["deal-guides", "deliveries", "devices", "football", "notebook", "party"], "deliveries, devices and the party keep their file for the fingerprints, the device list and the games list");
  assert.deepEqual(leftOn([join(dir, "nothing-here.json")]), []);
});

test("a link is never followed: one pointing at a folder or file outside isn't listed, counted or removed through", async () => {
  const dir = await mkdtemp(join(tmpdir(), "left-link-"));
  const outside = await mkdtemp(join(tmpdir(), "left-outside-"));
  await writeFile(join(outside, "2026-11-29.jsonl"), mark);
  await writeFile(join(outside, "dogs.json"), mark);
  const files = leftoverFilesIn(dir);
  await symlink(outside, files.events);
  await symlink(join(outside, "dogs.json"), files.dogs);
  await mkdir(files.claudePages, { recursive: true });
  await symlink(join(outside, "dogs.json"), join(files.claudePages, "draft.claude-code.linked.json"));
  assert.deepEqual(leftOn([files.events, files.dogs, files.claudePages]), []);
  const stores = createPrivacyStores({ forgetOn: true });
  for (const store of leftoverStores(files)) stores.add(store);
  assert.deepEqual(stores.ids(), []);
  for (const id of ["events", "dogs", "claude-pages"]) assert.deepEqual(await stores.forget(id, at), { refused: "unknown" }, id);
  await writeFile(join(files.claudePages, "draft.claude-code.real.json"), mark);
  assert.deepEqual(stores.ids(), ["claude-pages"]);
  assert.equal((await stores.list(at))[0].items, 1);
  assert.equal("done" in (await stores.forget("claude-pages", at)), true);
  assert.deepEqual((await readdir(outside)).sort(), ["2026-11-29.jsonl", "dogs.json"]);
  assert.equal(await readFile(join(outside, "dogs.json"), "utf8"), mark);
  assert.equal((await lstat(files.events)).isSymbolicLink(), true, "the link itself is left alone");
});

test("what the workshop's switched features leave behind is listed: every file each one keeps, the camera's pictures included, and the sensor boards' tokens stay", async () => {
  const dir = await mkdtemp(join(tmpdir(), "left-workshop-"));
  const files = leftoverFilesIn(dir);
  const seeds: [string, string][] = [["scenes", "scenes.json"], ["sensors", "sensor-readings.json"], ["model-search", "model-pictures/a.jpg"], ["print-files", "printer/files/a.3mf"], ["print-files", "printer/files.json"], ["print-frames", "printer/frames/a.jpg"], ["past-prints", "printer/prints.json"], ["print-lapses", "printer/timelapses/a-0001.jpg"], ["printer-upkeep", "printer/upkeep.json"], ["filament", "filament.json"]];
  for (const [, path] of [...seeds, ["", "sensor-boards.json"], ["", "printer/pin.json"]]) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), mark);
  }
  const stores = createPrivacyStores({ forgetOn: true });
  for (const store of leftoverStores(files)) stores.add(store);
  const ids = [...new Set(seeds.map(([id]) => id))];
  assert.deepEqual(stores.ids().sort(), [...ids].sort());
  for (const id of ids) assert.equal("done" in (await stores.forget(id, at)), true, id);
  for (const [id, path] of seeds) await assert.rejects(stat(join(dir, path)), /ENOENT/, id);
  for (const path of ["sensor-boards.json", "printer/pin.json"]) assert.equal(await readFile(join(dir, path), "utf8"), mark, "the boards' tokens and the printer's certificate aren't his data, and stay");
  assert.deepEqual(stores.ids(), []);
});

test("the old Stream Deck's press counts stay on the disk, are listed as taken out while they're there, and Forget removes them", async () => {
  const files = await folderOf();
  const file = join(files.dir, "deck", "presses.json");
  const none = await appWith({}, files);
  assert.equal((await rowsOf(none)).some((row) => row.id === "deck"), false, "nothing saved, so no row");
  await none.close();
  const saved = JSON.stringify({ since: "2026-11-01T08:00:00.000Z", presses: { back: 3 } });
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, saved);
  for (const env of [{}, { DECK: "on", DECK_KEYS: "15" }] as Record<string, string>[]) {
    const app = await appWith(env, files);
    const row = (await rowsOf(app)).find((one) => one.id === "deck");
    assert.deepEqual([row?.title, row?.holds, row?.kept, row?.items, row?.bytes, row?.forget], [goneTitle("The old Stream Deck's press counts"), deckLeftHolds, goneKept, 1, saved.length, "yes"]);
    assert.equal(await readFile(file, "utf8"), saved, "starting the hub leaves the file as it is");
    await app.close();
  }
  const guest = await appWith({}, files, true);
  assert.equal((await guest.inject({ method: "POST", url: "/privacy/deck/forget", cookies: phone, payload: { yes: "deck" } })).statusCode, 409);
  await guest.close();
  const app = await appWith({}, files);
  assert.equal((await app.inject({ method: "POST", url: "/privacy/deck/forget", headers: hub, payload: { yes: "deck" } })).statusCode, 403);
  const done = await app.inject({ method: "POST", url: "/privacy/deck/forget", cookies: phone, payload: { yes: "deck" } });
  assert.deepEqual([done.statusCode, done.json().done], [200, "forgot"]);
  await assert.rejects(stat(file), /ENOENT/);
  assert.equal((await rowsOf(app)).some((row) => row.id === "deck"), false);
  await app.close();
});
