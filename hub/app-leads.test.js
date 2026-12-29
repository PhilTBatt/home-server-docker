// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createLeads, forHim, headTabs, leadsOldMs, noteGoes, nothingYet, readLeads } from "./app-leads.js";
import { lookHome, lookPlaces } from "./app-look-replies.js";
import { drawings } from "./app-thumbs.js";
import { pageOf, settled } from "./sections.js";
import { featuresOf } from "./page-replies.js";
import { thumbs } from "./wall-look-thumbs.js";

const api = (/** @type {string} */ name) => readFileSync(new URL(`../api/src/modules/${name}`, import.meta.url), "utf8");

test("what counts as his is what the wall counts, and every kind of note has a picture and a page that's really there", () => {
  assert.deepEqual(forHim, JSON.parse(/export const forHim[^=]*= (\[[^\]]*\])/.exec(api("wallpages/inbox.ts"))?.[1] ?? "null"));
  const kinds = JSON.parse(/export const noteKinds = (\[[^\]]*\])/.exec(api("look/pages/home-notes.ts"))?.[1] ?? "null");
  assert.deepEqual(Object.keys(noteGoes).sort(), [...kinds].sort());
  assert.deepEqual(Object.entries(noteGoes).filter(([, goes]) => goes.route === null).map(([kind, goes]) => [kind, goes.act]), [["jarvis", ""]], "Health says nothing about Jarvis, so his note has no button");
  for (const [kind, goes] of Object.entries(noteGoes)) {
    if (goes.route === null) continue;
    assert.notEqual(pageOf(goes.route.page), null, kind);
    if (goes.route.view !== null) assert.equal(settled(goes.route, featuresOf("all")).view, goes.route.view, kind);
    assert.ok(goes.art in thumbs || goes.art in drawings, kind);
  }
});

test("the notes are split into what needs him and what's only good to know, worst named as the hub names it", () => {
  const read = readLeads(lookPlaces, lookHome);
  assert.equal(read.asked, true);
  assert.deepEqual(read.needs.map((one) => [one.name, one.bad, one.act]), [["Jellyfin's stopped", true, "See why"], ["Bins go out tonight", false, "The bins"]]);
  assert.deepEqual(read.known.map((one) => one.name), ["The lab open day"]);
  assert.deepEqual(read.leads.get("travel"), { says: "08:31", bad: false });
  assert.deepEqual([read.opens, read.lights], ["train", "40%"]);
});

test("the top of a place is only taken from a page the wall could read", () => {
  const read = readLeads(lookPlaces, lookHome);
  assert.deepEqual(read.heads.get(headTabs.day)?.facts, [["Ends", "09:45"]]);
  assert.equal(read.heads.has(headTabs.workshop), false, "the print's page failed, so its place says what it's for instead");
  assert.equal(read.heads.get("outside")?.art, "rain");
});

test("with guests here nothing of his is counted or named, and a reply that makes no sense says nothing", () => {
  for (const [places, home] of [[{ ...lookPlaces, guest: true }, lookHome], [lookPlaces, { ...lookHome, home: { ...lookHome.home, guest: true } }], [null, lookHome]]) {
    const read = readLeads(places, home);
    assert.deepEqual([read.needs, read.known, read.asked], [[], [], false]);
  }
  for (const odd of [null, 3, "places", [], { places: 4 }, { places: [null, { tiles: [{}] }] }, { home: { tabs: [null, { id: 3 }] } }]) assert.deepEqual(readLeads(odd, odd), { ...nothingYet() });
});

test("a lockdown wipes what was read, a failed read leaves it, and an answer from before it was forgotten is never used", async () => {
  /** @type {Record<string, () => Response | Promise<Response>>} */
  const gives = { "/api/wall/look/places": () => Response.json(lookPlaces), "/api/wall/look/home": () => Response.json(lookHome) };
  /** @type {number[]} */
  const heard = [];
  const leads = createLeads({ fetch: async (path) => gives[path](), heard: (now) => void heard.push(now.needs.length) });
  await leads.read();
  assert.equal(leads.now().needs.length, 2);
  gives["/api/wall/look/places"] = gives["/api/wall/look/home"] = () => Promise.reject(new Error("offline"));
  await leads.read();
  assert.equal(leads.now().needs.length, 2);
  gives["/api/wall/look/home"] = () => new Response("{}", { status: 423 });
  await leads.read();
  assert.deepEqual(leads.now(), nothingYet());
  /** @type {(response: Response) => void} */
  let answer = () => {};
  gives["/api/wall/look/places"] = () => Response.json(lookPlaces);
  gives["/api/wall/look/home"] = () => new Promise((done) => (answer = done));
  const late = leads.read();
  leads.forget();
  answer(Response.json(lookHome));
  await late;
  assert.deepEqual(leads.now(), nothingYet());
  assert.deepEqual(heard, [2, 0, 0]);
});

test("with the hub out of reach what was read is dropped after a minute and a half, so an old train is never said as if it were now", async () => {
  let at = 0;
  let up = true;
  const leads = createLeads({ clock: () => at, heard: () => {}, fetch: async (path) => {
    if (!up) throw new Error("offline");
    return Response.json(path.endsWith("home") ? lookHome : lookPlaces);
  } });
  await leads.read();
  up = false;
  at = leadsOldMs - 1;
  await leads.read();
  assert.equal(leads.now().asked, true);
  at = leadsOldMs;
  await leads.read();
  assert.deepEqual(leads.now(), nothingYet());
});
