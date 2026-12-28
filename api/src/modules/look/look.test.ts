import assert from "node:assert/strict";
import { test } from "node:test";
import fastify from "fastify";
import { createLook, hidesNothing, type LookHides } from "./look.js";
import { bodyOf, cut, emptyBody, failedBody, pageOf, rowsOf, within } from "./parts.js";
import { lookLocked, lookNotForJarvis, lookRoutes } from "./routes.js";
import type { LookAsk, LookHome, LookPage } from "./types.js";

const now = new Date("2026-05-12T17:24:00Z");
const ask: LookAsk = { tab: null, guest: false, now, picked: null };

function made(id: string, tabs: string[], more: Partial<LookPage> = {}): LookPage {
  return { ...pageOf({ id, title: id, under: "", now, guest: false, tabs: tabs.map((tab) => ({ id: tab, name: tab, body: bodyOf({ kick: tab, big: tab, tone: "watch" }) })) }), ...more };
}

function homeOf(tabs: string[]): LookHome {
  return { kind: "home", home: made("home", tabs), notes: [{ tone: "bad", what: "An app stopped", since: "Since 17:52", tab: "server" }, { tone: "next", what: "Bins go out", since: "Tonight" }], morning: made("morning", ["today"]), leave: made("leave", ["howlong"]), night: null };
}

const hiding = (more: Partial<LookHides>): LookHides => ({ ...hidesNothing, ...more });

test("words are cut to the room they have, at a space when there's one near", () => {
  assert.equal(cut("  a   short one ", 20), "a short one");
  assert.equal(cut("A really rather long name for a thing", 20), "A really rather…");
  assert.equal(cut("Supercalifragilistic", 10), "Supercali…");
  assert.equal(cut("x".repeat(400), 28).length, 28);
  assert.equal(cut("Leave in\n 16\u00a0min", 28), "Leave in 16\u00a0min");
});

test("a row with nothing in it is left out, and there are never more than three", () => {
  assert.deepEqual(rowsOf([["Walk", null], ["Ends", "20:00"], false, ["", undefined], ["A", "1"], ["B", "2"], ["C", "3"]]), [["Ends", "20:00"], ["A", "1"], ["B", "2"]]);
});

test("a part that fails or never answers is null, never a throw", async () => {
  assert.equal(await within(Promise.reject(new Error("no"))), null);
  assert.equal(await within(new Promise(() => undefined), 5), null);
  assert.equal(await within(undefined), null);
  assert.equal(await within(Promise.resolve(3)), 3);
});

test("a failed body says what didn't answer and when it last worked, and an empty one is its own state", () => {
  assert.equal(failedBody("the trains", "2026-05-12T17:05:00Z").sub, "It last worked at 18:05. I’ll keep trying.");
  assert.equal(failedBody("the trains").sub, "I’ll keep trying.");
  assert.equal(failedBody("the trains").draw, null);
  assert.equal(emptyBody({ kick: "a", big: "b", sub: "c" }).state, "empty");
});

test("a tab hidden from guests goes, with the ones that open from it, and the page opens on what's left", async () => {
  const page = made("server", ["server", "network", "health"]);
  page.tabs.push({ id: "blocked", name: "Blocked", of: "network", body: null });
  const look = createLook({ server: async () => page }, undefined);
  const shown = await look.read("server", ask, hiding({ tab: (_page, tab) => tab === "network" || tab === "server" }));
  assert.deepEqual(shown?.tabs.map((tab) => tab.id), ["health"]);
  assert.equal(shown?.opens, "health");
  assert.equal(await look.read("server", ask, hiding({ page: () => true })), null);
  assert.equal(await look.read("server", ask, hiding({ tab: () => true })), null);
});

test("a page that throws says the hub didn't answer, and the log has no words from it", async () => {
  const told: object[] = [];
  const look = createLook({ train: async () => { throw new Error("a private thing"); } }, undefined, (facts) => told.push(facts));
  const page = await look.read("train", ask, hidesNothing);
  assert.equal(page?.tabs[0].body?.state, "failed");
  assert.equal(JSON.stringify(told).includes("private"), false);
});

test("home drops the tabs and notes that are hidden, and guests never get the morning or leave now", async () => {
  const look = createLook({}, async () => homeOf(["next", "server"]));
  const guest = await look.home({ ...ask, guest: true }, hiding({ homeTab: (id) => id === "next", note: (tab) => tab === "server" }));
  assert.deepEqual(guest?.home.tabs.map((tab) => tab.id), ["server"]);
  assert.equal(guest?.home.opens, "server");
  assert.deepEqual(guest?.notes.map((note) => note.what), ["Bins go out"]);
  assert.equal(guest?.morning, null);
  assert.equal(guest?.leave, null);
  assert.equal((await look.home(ask, hidesNothing))?.notes.length, 2);
});

test("the tabs that are there are remembered from what he sees, never from a guest's", async () => {
  const look = createLook({ sky: async (given) => made("sky", given.guest ? ["sky"] : ["sky", "moon"]) }, undefined);
  assert.equal(look.tabsThere("sky"), undefined);
  await look.read("sky", { ...ask, guest: true }, hidesNothing);
  assert.equal(look.tabsThere("sky"), undefined);
  await look.read("sky", ask, hidesNothing);
  assert.deepEqual(look.tabsThere("sky"), ["sky", "moon"]);
});

test("a page is read only while it's open, home always, and private ones are refused", async () => {
  const app = fastify();
  let open: string | null = null;
  let hides = hidesNothing;
  await app.register(lookRoutes, { prefix: "/look", look: createLook({ sky: async (given) => made("sky", [given.tab ?? "sky"]) }, async () => homeOf(["next"])), on: true, guest: () => false, hides: () => hides, open: () => open, now: () => now });
  assert.equal((await app.inject("/look/home")).statusCode, 200);
  assert.equal((await app.inject("/look/sky")).statusCode, 404);
  open = "sky";
  const got = await app.inject("/look/sky?tab=moon");
  assert.equal(got.statusCode, 200);
  assert.equal(got.headers["cache-control"], "no-store");
  assert.equal(got.json().tabs[0].id, "moon");
  assert.equal((await app.inject("/look/sky?tab=MOON")).statusCode, 400);
  assert.equal((await app.inject("/look/house")).statusCode, 404);
  hides = hiding({ page: () => true });
  assert.equal((await app.inject("/look/sky")).statusCode, 403);
  await app.close();
});

test("Jarvis's token reads no page at all, nobody reads one in a lockdown, and nothing is read for either", async () => {
  const app = fastify();
  let caller = "jarvis";
  let locked = false;
  let reads = 0;
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = caller as typeof request.caller));
  await app.register(lookRoutes, { prefix: "/look", look: createLook({ sky: async () => (reads++, made("sky", ["sky"])) }, async () => (reads++, homeOf(["next"]))), on: true, guest: () => false, hides: () => hidesNothing, locked: () => locked, open: () => "sky" });
  for (const url of ["/look/home", "/look/sky"]) assert.deepEqual([(await app.inject(url)).statusCode, (await app.inject(url)).json()], [403, lookNotForJarvis], url);
  caller = "login";
  locked = true;
  for (const url of ["/look/home", "/look/sky"]) assert.deepEqual([(await app.inject(url)).statusCode, (await app.inject(url)).json()], [423, lookLocked], url);
  assert.equal(reads, 0);
  locked = false;
  for (const who of ["wall", "login", "hub"]) {
    caller = who;
    for (const url of ["/look/home", "/look/sky"]) assert.equal((await app.inject(url)).statusCode, 200, `${who} ${url}`);
  }
  await app.close();
});

test("a page with nothing to draw this time says it's only this time, so a screen asks again the next time it's opened", async () => {
  const app = fastify();
  await app.register(lookRoutes, { prefix: "/look", look: createLook({ sky: async () => made("sky", []) }, async () => homeOf(["next"])), on: true, guest: () => false, hides: () => hidesNothing, open: () => "sky", now: () => now });
  const empty = (await app.inject("/look/sky")).json();
  assert.deepEqual([empty.none, empty.thisTime], [true, true]);
  const never = (await app.inject("/look/house")).json();
  assert.deepEqual([never.none, never.thisTime], [true, undefined]);
  await app.close();
});
