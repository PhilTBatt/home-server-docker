import assert from "node:assert/strict";
import test from "node:test";
import { sectionIds, sectionTitles } from "../controls/order.js";
import { wallPages } from "../wall/pages.js";
import { titleOfTarget } from "../wall/moves.js";
import { drivePage, mostScreenTitle, onTheWall, plainWords, screenView, wallMenuSaid, wholeWords } from "./screen.js";
import type { TvShown } from "./tv-moves.js";

const parts = (shown: TvShown) => ({ shown: async () => shown, muted: () => false, guest: () => false, locked: () => false });
const wallMenu = [
  { name: sectionTitles.favourites, entries: [{ id: "fav-trains", title: "Your trains" }, { id: "fav-weather", title: "Weather" }] },
  { name: sectionTitles.pages, entries: [{ id: "page-home", title: "Home" }, { id: "page-trains", title: "Your trains" }, { id: "page-drive", title: "Drive" }] },
  { name: sectionTitles.music, entries: [{ id: "music-play-pause", title: "Play or pause" }, { id: "music-next", title: "Next song" }] },
  { name: sectionTitles.jarvis, entries: [{ id: "jarvis-stop", title: "Stop him talking" }, { id: "jarvis-mute", title: "Mute (unmute on the server)" }] },
];
const shownAt = (at: string | null, open: string | null = null): TvShown => ({ open, tab: null, folder: null, menu: { up: true, at, groups: wallMenu } });

test("with the wall's own menu up, the small screen has the same rows in the same order as the wall: the starred pages and each section, then what's inside the one he opens", async () => {
  const top = [[sectionTitles.favourites, ["Your trains", "Weather"]], [wallMenuSaid, ["Every page", "Music", "Jarvis"]]];
  for (const [at, place] of [["fav-weather", 1], ["pages", 2], ["music", 3], ["jarvis", 4], [null, -1], ["gone", -1]] as const) {
    const view = await screenView(parts(shownAt(at)), "0");
    assert.deepEqual([view.menu, view.at, view.late], [top, place, true], String(at));
  }
  const inside = await screenView(parts(shownAt("page-trains")), "0");
  assert.deepEqual([inside.menu, inside.at], [[["Every page", ["Home", "Your trains", "Drive"]]], 1]);
  const jarvis = await screenView(parts(shownAt("jarvis-mute")), "0");
  assert.deepEqual([jarvis.menu, jarvis.at], [[["Jarvis", ["Stop him talking", "Mute"]]], 1]);
  assert.notEqual(inside.list, (await screenView(parts(shownAt("pages")), "0")).list, "the two levels are two lists, so the screen asks for the other one");
  const without = onTheWall(wallMenu.slice(1), "pages");
  assert.deepEqual(without.groups.map((group) => group.name), [wallMenuSaid], "with nothing starred there's no empty group");
  const moved = onTheWall([wallMenu[1], wallMenu[2], wallMenu[0], wallMenu[3]], "fav-weather");
  assert.deepEqual(moved.groups.map((group) => [group.name, group.entries.map((entry) => entry.title)]), [[wallMenuSaid, ["Every page", "Music"]], [sectionTitles.favourites, ["Your trains", "Weather"]], [wallMenuSaid, ["Jarvis"]]], "the starred pages stay where he put them");
  for (const id of sectionIds.slice(1)) assert.equal(onTheWall([{ name: sectionTitles[id], entries: [{ id: `${id}-one`, title: "One" }] }], id).groups[0].entries[0].id, id);
});

test("with no screen up the hub's own map of pages is sent as it always was, and only the wall's own menu is marked as a moment behind", async () => {
  const map = [{ name: "Home", entries: [{ id: "home", title: "Home" }] }, { name: "Jarvis", entries: [{ id: "how", title: "How Jarvis works" }] }];
  assert.deepEqual(onTheWall(map, "how"), { groups: map, at: "how", own: false });
  const view = await screenView(parts({ open: "pages", tab: null, folder: null, menu: { up: true, at: "how", groups: map } }), "0");
  assert.deepEqual([view.menu, view.at, "late" in view, "drive" in view], [[["Home", ["Home"]], ["Jarvis", ["How Jarvis works"]]], 1, false, false]);
  assert.deepEqual(onTheWall([], null), { groups: [], at: null, own: false });
});

test("the screen is told when the drive page is the one that's up, by the name its row has, and at no other time", async () => {
  const menu = { up: false, at: null, groups: [] };
  assert.equal((await screenView(parts({ open: drivePage, tab: null, folder: null, menu }))).drive, titleOfTarget(drivePage));
  assert.equal((await screenView(parts(shownAt("page-drive", drivePage)), "0")).drive, titleOfTarget(drivePage));
  const named = { up: true, at: drivePage, groups: [{ name: "Every page", entries: [{ id: drivePage, title: titleOfTarget(drivePage) }] }] };
  const both = await screenView(parts({ open: drivePage, tab: null, folder: null, menu: named }), "0");
  assert.equal(both.menu?.[0][1][both.at], both.drive);
  assert.equal("drive" in (await screenView(parts({ open: "trains", tab: null, folder: null, menu }))), false);
  assert.equal("drive" in (await screenView(parts(shownAt("page-drive")), "0")), false, "highlighted isn't open");
  assert.deepEqual(await screenView({ ...parts({ open: drivePage, tab: null, folder: null, menu }), locked: () => true }), { state: "locked", title: "", up: false, at: -1, list: "0" });
});

test("a name that's too long for a row ends at a whole word, and what's in brackets goes first", () => {
  assert.equal(mostScreenTitle, 19, "what fits across at the smaller of its two sizes");
  assert.equal(wholeWords("Mission control", 19), "Mission control");
  assert.equal(wholeWords("The window over the city", 19), "The window over the");
  assert.equal(wholeWords("Mute (unmute on the server)", 19), "Mute");
  assert.equal(wholeWords("Exactly nineteen it", 19), "Exactly nineteen it");
  assert.equal(wholeWords("Exactly nineteen its end", 19), "Exactly nineteen");
  assert.equal(wholeWords("Averyverylongsinglewordindeed", 19), "Averyverylongsingle");
  assert.equal(wholeWords("  caf\u00e9 \u2014 de\u200b luxe  ", 19), "cafe - de luxe");
  for (const page of wallPages) {
    const title = plainWords(titleOfTarget(page.id), 60);
    const cut = wholeWords(title, mostScreenTitle);
    assert.ok(cut.length <= mostScreenTitle && (title === cut || title.startsWith(`${cut} `)), title);
  }
});
