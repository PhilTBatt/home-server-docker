import assert from "node:assert/strict";
import { request as ask } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import { fetchBoard } from "../trains/board.js";
import { fetchOpenMeteo } from "../forecast/openmeteo.js";
import { recentOf, steamPaths, steamUrl, summaryOf, achievementsOf } from "../steam/read.js";
import { fetchCommits } from "../catchup/github.js";
import { postToNtfy } from "../notify/notifier.js";
import { sendHeartbeat } from "../notify/heartbeat.js";
import { createEbaySource } from "../deals/ebay.js";
import { readSearches } from "../deals/searches.js";
import { readScoutText } from "../devices/scout.js";
import { labFetch, labTargetHeader } from "./fetch.js";
import { answer, countsPath, serveStandin, writeScout, type Counts } from "./standin.js";
import { binaryStl } from "../modellibrary/fixtures.js";
import { askByFetch, blenderUrl, createBlender } from "../renders/blender.js";
import { labJpg, labMp4 } from "./blender-files.js";
import { createRenderer } from "../design/render.js";
import { fixtureFor, labGames, labPlace, labStl } from "./fixtures.js";

const now = new Date("2026-11-30T09:00:00Z");

async function withStandin(run: (lab: typeof fetch, base: string, counts: Counts) => Promise<void>) {
  const { server, counts } = serveStandin({ now: () => now });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await run(labFetch(globalThis.fetch, base), base, counts);
  } finally {
    await new Promise((done) => server.close(done));
  }
}

test("the trains board's stand-in is read by the real board reader", async () => {
  await withStandin(async (lab) => {
    const board = await fetchBoard({ key: "test-rail-key", from: "AAA", to: "BBB", boardUrl: "https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetDepartureBoard" }, undefined, lab);
    assert.equal(board.from, labPlace.from);
    assert.equal(board.to, labPlace.to);
    assert.equal(board.departures.length, 5);
    assert.equal(board.departures[0].due, "09:12");
    assert.equal(board.departures.filter((one) => one.cancelled).length, 1);
    assert.equal(board.departures[1].expected, "09:33");
    assert.equal(board.messages.length, 1);
  });
});

test("the forecast's stand-in is read by the real Open-Meteo reader", async () => {
  await withStandin(async (lab) => {
    const read = await fetchOpenMeteo(10.004, 20.004, { fetcher: lab });
    assert.equal(read.hours.length, 48);
    assert.equal(read.days.length, 7);
    assert.equal(read.now?.at, "2026-11-30T09:00:00.000Z");
  });
});

test("Steam's stand-in is read by the real Steam readers", async () => {
  await withStandin(async (lab) => {
    const settings = { on: true as const, key: "0123456789ABCDEF0123456789ABCDEF", id: "76561190000000001" };
    const summary = summaryOf(await (await lab(steamUrl(settings, steamPaths.summary, { steamids: settings.id }))).json());
    assert.deepEqual([summary.presence, summary.public, summary.gameName], ["online", true, labGames[0].name]);
    const recent = recentOf(await (await lab(steamUrl(settings, steamPaths.recent, { steamid: settings.id }))).json(), now.getTime());
    assert.equal(recent.games.length, 2);
    const got = achievementsOf(await (await lab(steamUrl(settings, steamPaths.achievements, { steamid: settings.id, appid: "620" }))).json(), 620, "", now.getTime());
    assert.deepEqual([got?.name, got?.unlocked, got?.total], [labGames[1].name, 1, 2]);
  });
});

test("GitHub's stand-in is read by catch-up's commit reader", async () => {
  await withStandin(async (lab) => {
    const read = await fetchCommits("example/home-hub", new Date("2026-11-23T00:00:00Z"), { token: "", fetcher: lab });
    assert.deepEqual(read.commits.map((one) => one.message), ["Lab commit one", "Lab commit two", "Lab commit three"]);
  });
});

test("ntfy, Healthchecks and eBay answer through the API's own senders while fetch is the lab's", async () => {
  await withStandin(async (lab, _base, counts) => {
    mock.method(globalThis, "fetch", lab);
    try {
      await postToNtfy("test-topic", { title: "Lab", message: "a message", tags: "test_tube" });
      await sendHeartbeat("https://hc-ping.com/00000000-0000-4000-8000-000000000000");
      const search = readSearches(JSON.stringify({ searches: [{ id: "lab", name: "Lab", switch: "on", query: "lab thing" }] }), ["ebay"]).searches[0];
      const found = await createEbaySource({ clientId: "lab-client-id", clientSecret: "lab-client-secret", environment: "production" }).search(search, 1);
      assert.deepEqual(found.listings.map((one) => one.title), ["Lab listing number 1", "Lab listing number 2", "Lab listing number 3"]);
    } finally {
      mock.restoreAll();
    }
    assert.equal(counts.answered["ntfy.sh"], 1);
    assert.equal(counts.answered["hc-ping.com"], 1);
    assert.ok((counts.answered["api.ebay.com"] ?? 0) >= 2);
  });
});

test("the designer's stand-in answers its health and gives the same small model for any render, so the lab needs no OpenSCAD container", async () => {
  await withStandin(async (lab, _base, counts) => {
    const renderer = createRenderer({ fetcher: lab });
    assert.equal(await renderer.running(), true);
    const made = await renderer.render("width = 30;\ncube(width);", { width: 40 });
    assert.ok("stl" in made);
    assert.equal(made.stl.toString("latin1"), labStl);
    assert.equal(counts.answered.openscad, 2);
  });
});

test("Blender's stand-in answers its health and progress and gives a picture and a film the API's own reader takes, so the lab needs no Blender container", async () => {
  await withStandin(async (lab, _base, counts) => {
    const blender = createBlender({ ask: askByFetch(lab, blenderUrl) });
    assert.deepEqual([await blender.running(), await blender.progress()], [true, { busy: false, done: 0, of: 1 }]);
    const body = { data: binaryStl(), bytes: binaryStl().length };
    for (const [kind, file] of [["still", labJpg], ["turn", labMp4]] as const) {
      const made = await blender.render(kind, body, "#8c97a3", new AbortController().signal);
      assert.ok("data" in made, kind);
      assert.ok(made.data.equals(file));
    }
    assert.equal(counts.answered.blender, 4);
  });
});

test("an address with no fixture is answered 404, counted, and never passed on", async () => {
  await withStandin(async (lab, base, counts) => {
    for (const url of ["https://accounts.spotify.com/api/token", "http://192.168.1.40/json/state", "https://xbl.io/api/v2/account", "https://api.github.com/user"]) {
      const reply = await lab(url, { method: "POST", body: "{}" });
      assert.equal(reply.status, 404, url);
      assert.deepEqual(await reply.json(), { lab: "not in the lab yet" });
    }
    assert.deepEqual({ ...counts.notInLab }, { "accounts.spotify.com": 1, "192.168.1.40": 1, "xbl.io": 1, "api.github.com": 1 });
    const seen = await (await fetch(`${base}${countsPath}`)).json();
    assert.deepEqual(seen, { answered: { ...counts.answered }, notInLab: { ...counts.notInLab } });
    const blind = await fetch(`${base}/anything`);
    assert.equal(blind.status, 400);
    const odd = await fetch(`${base}/anything`, { headers: { [labTargetHeader]: "evil example" } });
    assert.equal(odd.status, 400);
    for (const name of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      assert.equal(fixtureFor(name), null, name);
      assert.deepEqual(answer("GET", name, new URL("http://lab-standin.invalid/x"), "", now), { status: 404, body: { lab: "not in the lab yet" } }, name);
    }
    assert.equal((await fetch(`${base}/anything`, { headers: { [labTargetHeader]: "__proto__" } })).status, 400, "underscores aren't a host name");
    for (const name of ["constructor", "toString", "hasOwnProperty"]) {
      const reply = await fetch(`${base}/anything`, { headers: { [labTargetHeader]: name } });
      assert.equal(reply.status, 404, name);
      assert.deepEqual(await reply.json(), { lab: "not in the lab yet" });
    }
    assert.equal((await fetch(`${base}${countsPath}`)).status, 200, "the stand-in is still up");
    assert.equal(Object.hasOwn(counts.notInLab, "constructor") && counts.notInLab.constructor, 1);
  });
});

test("the scout's stand-in file is read by the real scout reader", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lab-scout-"));
  try {
    const path = join(dir, "scout", "scout.json");
    await writeScout(path, now);
    const read = readScoutText(await readFile(path, "utf8"), now.getTime());
    assert.equal(read.state, "ok");
    assert.equal(read.state === "ok" ? read.neigh?.seen.length : 0, 3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a path that can't be read is refused, and the stand-in carries on", async () => {
  await withStandin(async (_lab, base) => {
    const status = await new Promise((done, fail) => {
      ask(base, { path: "//", signal: AbortSignal.timeout(5_000) }, (answer) => {
        answer.resume();
        done(answer.statusCode);
      }).on("error", fail).end();
    });
    assert.equal(status, 400);
    assert.equal((await fetch(`${base}${countsPath}`)).status, 200);
  });
});
