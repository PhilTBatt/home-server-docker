import assert from "node:assert/strict";
import { test } from "node:test";
import fastify from "fastify";
import { createLeads, driveSays, leadOf, lightsSaid, placeTiles, slowLeadMs, type LeadParts } from "./leads.js";
import { listedPages, placesOf } from "../look/listed.js";
import { createLook, hidesNothing } from "../look/look.js";
import { bodyOf, failedBody, pageOf } from "../look/parts.js";
import { lookLocked, lookNotForJarvis, lookRoutes } from "../look/routes.js";
import type { LookHome, LookReader } from "../look/types.js";

const now = new Date("2026-05-12T17:24:00Z");
const later = (ms: number) => new Date(now.getTime() + ms);
const everyId = placesOf.flatMap((place) => place.ids);
const settle = async () => {
  for (let i = 0; i < 80; i++) await new Promise((resolve) => setImmediate(resolve));
};

function homeOf(guest: boolean): LookHome {
  const tab = (id: string, big: string, tone: "watch" | "bad" = "watch") => ({ id, name: id, body: bodyOf({ kick: id, big, tone }) });
  return { kind: "home", home: pageOf({ id: "home", title: "Home", under: "", now, guest, tabs: [tab("train", "07:24"), tab("outside", "4°, dry"), tab("server", "An app’s stopped", "bad"), tab("print", "64%")] }), notes: guest ? [] : [{ tone: "bad", what: "An app’s stopped", since: "Since 17:52", tab: "server" }, { tone: "next", what: "Green bin", since: "Tonight", tab: "bins" }, { tone: "next", what: "A parcel", since: "Today", tab: "parcel" }], morning: null, leave: null, night: null };
}

function made(more: Partial<LeadParts> = {}) {
  const reads: string[] = [];
  const reader = (id: string): LookReader => async (ask) => {
    reads.push(`${ask.guest ? "guest " : ""}${id}`);
    return pageOf({ id, title: id, under: "", now: ask.now, guest: ask.guest, tabs: [{ id, name: id, body: bodyOf({ kick: `kick ${id}`, big: `${ask.guest ? "guest" : "his"} ${id}`, tone: "watch" }) }] });
  };
  const leads = createLeads({
    pages: Object.fromEntries(everyId.map((id) => [id, reader(id)])),
    title: (id) => listedPages.find((page) => page.id === id)?.title ?? null,
    there: (id) => id !== "sky" && id !== "drive",
    home: async ({ guest }) => homeOf(guest),
    departures: () => ["Northgate", "Midtown"],
    bench: () => bodyOf({ kick: "Step 4 of 9", big: "Drill stand", tone: "media" }),
    ...more,
  });
  const says = async (id: string, guest = false, at = now) => (await leads.read({ guest, now: at }, hidesNothing)).places.flatMap((place) => place.tiles).find((tile) => tile.id === id)?.says;
  return { leads, reads, says };
}

test("every place comes with its pages and its four tiles, and what isn't there is left out of both", async () => {
  const { leads } = made();
  const got = await leads.read({ guest: false, now }, hidesNothing);
  assert.deepEqual(got.places.map((place) => place.name), ["Home", "Your day", "Travel", "House", "Watch and play", "Workshop", "Server", "Jarvis", "Settings"]);
  assert.deepEqual(got.places[1].pages.map((page) => page.id), ["daymap", "calendar", "weather"]);
  assert.deepEqual(got.places[1].tiles.map((tile) => tile.id), ["daymap", "calendar", "weather"]);
  assert.deepEqual(got.places[3].tiles.map((tile) => [tile.id, tile.place]), [["myroom", "house"], ["inbox", "house"], ["dealwatch", "house"], ["weather", "day"]]);
  for (const [id, tiles] of Object.entries(placeTiles)) assert.ok(tiles.length === 4 && new Set(tiles).size === 4 && tiles.every((one) => everyId.includes(one)), id);
  const sky = await made({ there: (id) => id !== "drive" }).leads.read({ guest: false, now }, hidesNothing);
  assert.deepEqual(sky.places[1].also, [{ id: "overnight", name: "While you slept", on: "sky" }]);
  assert.deepEqual([sky.places[5].pages, sky.places[5].tiles].map((ones) => ones.map((one) => one.id)), [["printer", "bench", "robots"], ["printer", "bench", "robots"]], "drive mode's switched off");
  const all = await made({ there: () => true }).leads.read({ guest: false, now }, hidesNothing);
  assert.deepEqual([all.places[5].pages.at(-1), all.places[5].tiles.at(-1)], [{ id: "drive", name: "Drive mode" }, { id: "drive", name: "Drive mode", place: "workshop", says: [driveSays], bad: false }]);
  const none = await made({ there: (id) => id === "settings" }).leads.read({ guest: false, now }, hidesNothing);
  assert.deepEqual(none.places.map((place) => place.id), ["home", "settings"], "a place with no page of its own isn't there");
});

test("what Home already read is said straight away, the rest is read one at a time in the background, and departures and the bench are never opened for it", async () => {
  const { reads, says } = made();
  assert.deepEqual([await says("train"), await says("weather"), await says("printer"), await says("departures"), await says("bench"), await says("inbox"), await says("music")], [["07:24", "train"], ["4°, dry", "outside"], ["64%", "print"], ["Northgate"], ["Drill stand", "Step 4 of 9"], ["2 things"], []]);
  await settle();
  assert.deepEqual(await says("music"), ["his music", "kick music"]);
  assert.deepEqual([...reads].sort(), ["ask", "calendar", "daymap", "dealwatch", "games", "how", "library", "maze", "music", "myroom", "robots", "security", "settings"]);
});

test("music and the room are read again after half a minute and the others after five, and nothing is once no screen has asked for a while", async () => {
  const { reads, says } = made();
  await says("music");
  await settle();
  reads.length = 0;
  await says("music", false, later(31_000));
  await settle();
  assert.deepEqual([...reads].sort(), ["music", "myroom"]);
  reads.length = 0;
  await settle();
  assert.deepEqual(reads, []);
  await says("music", false, later(slowLeadMs + 1_000));
  await settle();
  assert.equal(reads.length, 13);
});

test("a guest never sees what was read for him, nor the notes that need him, and forgetting drops the lot, also what was still being read", async () => {
  let finish: () => void = () => undefined;
  const slow: LookReader = async (ask) => {
    await new Promise<void>((resolve) => (finish = resolve));
    return pageOf({ id: "music", title: "", under: "", now: ask.now, guest: ask.guest, tabs: [{ id: "music", name: "", body: bodyOf({ kick: "", big: "His song", tone: "media" }) }] });
  };
  const { leads, says } = made();
  await says("music");
  await settle();
  assert.deepEqual(await says("music", true), []);
  const guest = await leads.read({ guest: true, now }, { ...hidesNothing, page: (id) => id === "inbox" || id === "myroom", homeTab: (id) => id === "train" });
  assert.deepEqual([guest.mail, guest.places.flatMap((place) => place.tiles).some((tile) => ["inbox", "myroom"].includes(tile.id)), guest.places.flatMap((place) => place.tiles).find((tile) => tile.id === "train")?.says], [{ count: 0, bad: false, rows: [], more: 0, says: { lights: "", music: "", timer: "Not on" } }, false, []]);
  leads.forget();
  assert.deepEqual(await says("music"), []);
  const late = made({ pages: { music: slow } });
  await late.says("music");
  await settle();
  late.leads.forget();
  finish();
  await settle();
  assert.deepEqual(await late.says("music"), []);
});

test("a page that failed says nothing, one that's wrong marks its place, and a slow or broken one costs only its own words", async () => {
  assert.deepEqual([leadOf(failedBody("Spotify")), leadOf(null), leadOf(bodyOf({ kick: "", big: "Down", tone: "bad" }))], [{ says: [], bad: false }, { says: [], bad: false }, { says: ["Down"], bad: true }]);
  const { leads, says } = made({ pages: { music: async () => Promise.reject(new Error("no")), games: async ({ guest }) => pageOf({ id: "games", title: "", under: "", now, guest, tabs: [{ id: "games", name: "", body: bodyOf({ kick: "", big: "Chess", tone: "watch" }) }] }) }, departures: async () => Promise.reject(new Error("no")), bench: async () => Promise.reject(new Error("no")) });
  await says("music");
  await settle();
  assert.deepEqual([await says("music"), await says("games"), await says("departures"), await says("bench")], [[], ["Chess"], [], []]);
  const got = await leads.read({ guest: false, now }, hidesNothing);
  assert.deepEqual([got.places.filter((place) => place.bad).map((place) => place.id), got.mail.count, got.mail.bad], [["server"], 2, true]);
});

test("the places are read like the rest of the look: never by Jarvis's token, never while locked, and not there in the old look", async () => {
  const { leads } = made();
  let locked = false;
  let caller = "wall";
  const app = async (places?: typeof leads.read) => {
    const one = fastify();
    one.decorateRequest("caller", "wall");
    one.addHook("onRequest", async (request) => void Object.assign(request, { caller }));
    await one.register(lookRoutes, { prefix: "/wall/look", look: createLook({}, undefined), on: true, guest: () => false, locked: () => locked, hides: () => hidesNothing, open: () => null, places, now: () => now });
    return one;
  };
  const on = await app(leads.read);
  const got = await on.inject({ url: "/wall/look/places" });
  assert.deepEqual([got.statusCode, got.json().kind, got.headers["cache-control"]], [200, "places", "no-store"]);
  locked = true;
  const shut = await on.inject({ url: "/wall/look/places" });
  assert.deepEqual([shut.statusCode, shut.json()], [423, lookLocked]);
  locked = false;
  caller = "jarvis";
  const his = await on.inject({ url: "/wall/look/places" });
  assert.deepEqual([his.statusCode, his.json()], [403, lookNotForJarvis]);
  caller = "wall";
  assert.equal((await (await app()).inject({ url: "/wall/look/places" })).statusCode, 404);
});

test("the inbox panel's own rows are the first three things, each with the page it opens if he can see it, and how many more there are", async () => {
  const note = (tab: string, tone: "bad" | "next") => ({ tone, what: `About ${tab}`, since: "Since 17:52", tab });
  const home = async ({ guest }: { guest: boolean }) => ({ ...homeOf(guest), notes: guest ? [] : [note("server", "bad"), note("alerts", "bad"), note("bins", "next"), note("print", "bad"), note("timer", "next"), note("countdown", "next")] });
  const light = (on: boolean, brightness: number | null, answering = true) => ({ id: "one", name: "Lamp", kind: "bulb" as const, role: "lamp" as const, answering, on, brightness, warmth: null, colour: null }) as unknown as Awaited<ReturnType<NonNullable<LeadParts["lights"]>>>[number];
  const { leads } = made({ home, lights: async () => [light(true, 40), light(false, null)], there: (id) => id !== "security" && id !== "train" });
  const { mail } = await leads.read({ guest: false, now }, hidesNothing);
  assert.deepEqual([mail.count, mail.rows.map((row) => [row.name, row.open]), mail.more, mail.says.lights, mail.says.timer], [4, [["About server", "server"], ["About alerts", "health"], ["About bins", undefined]], 3, "40%", "Running"]);
  const shut = await made({ home, there: (id) => id !== "server" }).leads.read({ guest: false, now }, { ...hidesNothing, note: (id) => id === "timer" });
  assert.deepEqual([shut.mail.rows.map((row) => row.open), shut.mail.more, shut.mail.says.timer], [[undefined, undefined, undefined], 2, "Not on"], "a page he can't see is never offered, and nor is a note that's hidden");
  assert.deepEqual([lightsSaid([]), lightsSaid([light(false, 10)]), lightsSaid([light(true, null)]), lightsSaid([light(true, 60, false)])], ["", "Off", "On", ""]);
  const none = await made({ lights: async () => Promise.reject(new Error("no")) }).leads.read({ guest: false, now }, hidesNothing);
  assert.equal(none.mail.says.lights, "");
});

test("a tile only says what its page would show: a tab kept from guests is never read out on it", async () => {
  const library: LookReader = async (ask) => pageOf({ id: "library", title: "", under: "", now: ask.now, guest: ask.guest, tabs: [{ id: "media", name: "", body: bodyOf({ kick: "", big: "A new film", tone: "media" }) }, { id: "shelves", name: "", body: bodyOf({ kick: "", big: "40 films", tone: "media" }) }] });
  const { leads } = made({ pages: { library } });
  const hides = { ...hidesNothing, tab: (_page: string, tab: string) => tab === "media" };
  const says = async () => (await leads.read({ guest: true, now }, hides)).places.flatMap((place) => place.tiles).find((tile) => tile.id === "library")?.says;
  await says();
  await settle();
  assert.deepEqual(await says(), ["40 films"]);
  const told: string[] = [];
  await createLook({ library }, undefined, undefined, (page) => void told.push(page.opens)).read("library", { tab: null, guest: true, now, picked: null }, hides);
  assert.deepEqual(told, ["shelves"]);
});
