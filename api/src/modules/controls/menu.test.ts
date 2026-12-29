import assert from "node:assert/strict";
import { test } from "node:test";
import { isNever, readRef } from "../gadgets/moves.js";
import { homeItem, lightLevels, menuOf, mostItems, mostTitle, quickIn, timerMinutes, type MenuParts } from "./menu.js";
import { sectionIds, sectionTitles, usualOrder, type MenuOrder } from "./order.js";
import { itemPattern } from "./steps.js";

const groups = [{ name: "Home", tone: "next" as const, pages: [{ id: homeItem, title: "Home" }] }, { name: "The server", tone: "civic" as const, pages: [{ id: "server", title: "The server" }, { id: "security", title: "Security" }] }];
const parts = (more: Partial<MenuParts> = {}, order: Partial<MenuOrder> = {}): MenuParts => ({
  order: () => ({ order: [...usualOrder.order], off: [], ...order }),
  guest: () => false,
  pages: () => groups,
  favourites: () => [{ id: "server", title: "The server" }],
  music: () => true,
  lights: () => true,
  scenes: async () => [{ id: "film-night", name: "film night" }],
  timer: () => true,
  nunchuk: () => ({ pin: "auto", music: true, lights: false, pointer: true }),
  jarvis: () => ({ muted: false }),
  ...more,
});
const ids = async (more: Partial<MenuParts> = {}, order: Partial<MenuOrder> = {}) => (await menuOf(parts(more, order))).sections.map((section) => section.id);
const without = (...gone: string[]) => sectionIds.filter((id) => !gone.includes(id));

test("the menu with everything set up: his sections in order, each thing a page to open, Home to go to, or a move that's on the one list and suits a press", async () => {
  const { sections } = await menuOf(parts());
  assert.deepEqual(sections.map((section) => [section.id, section.title]), sectionIds.map((id) => [id, sectionTitles[id]]));
  assert.deepEqual(sections[0].items, [{ id: "fav-server", title: "The server", do: { open: "server" }, star: true }]);
  assert.deepEqual(sections[1].items, [{ id: "page-home", title: "Home", do: { home: true }, group: "Home", tone: "next" }, { id: "page-server", title: "The server", do: { open: "server" }, group: "The server", tone: "civic", star: true }, { id: "page-security", title: "Security", do: { open: "security" }, group: "The server", tone: "civic" }], "Home is gone to, never opened as a page, and a favourite is starred in the list too");
  assert.deepEqual(sections[3].items.map((item) => item.title), ["On", "Off", ...lightLevels.map(([title]) => title)]);
  assert.deepEqual(sections[4].items, [{ id: "scene-film-night", title: "Film night", do: { run: "scene", with: "film-night" } }]);
  assert.deepEqual(sections[5].items.map((item) => [item.title, "run" in item.do && item.do.with]), timerMinutes.map((minutes) => [`${minutes} minutes`, minutes]));
  const all = sections.flatMap((section) => section.items);
  assert.equal(new Set(all.map((item) => item.id)).size, all.length, "each has a name of its own for the highlight to be on");
  for (const item of all) {
    assert.match(item.id, itemPattern);
    if (!("run" in item.do)) continue;
    assert.deepEqual([isNever(item.do.run), readRef({ move: item.do.run, ...(item.do.with === undefined ? {} : { with: item.do.with }) }, "press") !== null], [false, true], item.id);
  }
});

test("each part that isn't set up, has nothing in it or breaks takes only its own section away", async () => {
  assert.deepEqual(await ids({ favourites: () => [] }), without("favourites"));
  assert.deepEqual(await ids({ pages: () => [] }), without("pages"));
  assert.deepEqual(await ids({ music: () => false }), without("music"));
  assert.deepEqual(await ids({ lights: () => false }), without("lights", "scenes"), "a scene is mostly the lights, so with none there's none to set");
  assert.deepEqual(await ids({ scenes: async () => [] }), without("scenes"));
  assert.deepEqual(await ids({ timer: () => false }), without("timer"));
  assert.deepEqual(await ids({ nunchuk: () => null }), without("nunchuk"), "one that's never been heard has nothing to set");
  assert.deepEqual(await ids({ jarvis: () => null }), without("jarvis"), "he isn't running");
  const broken = () => {
    throw new Error("broken");
  };
  assert.deepEqual(await ids({ favourites: broken }), without("favourites", "pages"), "the pages say which are favourites, so both need that list");
  assert.deepEqual(await ids({ pages: async () => broken() }), without("pages"));
  assert.deepEqual(await ids({ music: broken }), without("music"));
  assert.deepEqual(await ids({ scenes: async () => broken() }), without("scenes"));
  assert.deepEqual(await ids({ timer: broken }), without("timer"));
  assert.deepEqual(await ids({ jarvis: broken }), without("jarvis"));
  assert.deepEqual(await menuOf(parts({ favourites: () => [], pages: () => [], music: () => false, lights: () => false, timer: () => false, nunchuk: () => null, jarvis: () => null })), { sections: [] });
});

test("guests get the pages they may see and the lights, and nothing of the music, the scenes, a timer or Jarvis", async () => {
  const asked: boolean[] = [];
  let scenes = 0;
  const guests = { guest: () => true, pages: (guest: boolean) => (asked.push(guest), groups), scenes: async () => (scenes++, [{ id: "film", name: "film" }]) };
  assert.deepEqual(await ids(guests), ["favourites", "pages", "lights"]);
  assert.deepEqual([asked, scenes], [[true], 0], "the pages are asked for as a guest's, and the scenes aren't asked for at all");
});

test("mute is there unless he's muted already, since nothing on the wall can undo it, and a mute the hub isn't sure of can still be asked for", async () => {
  const jarvis = async (muted: boolean | null) => (await menuOf(parts({ jarvis: () => ({ muted }) }))).sections.at(-1)?.items.map((item) => item.id);
  assert.deepEqual(await jarvis(true), ["jarvis-quieter", "jarvis-louder", "jarvis-stop"]);
  for (const muted of [false, null]) assert.deepEqual(await jarvis(muted), ["jarvis-quieter", "jarvis-louder", "jarvis-stop", "jarvis-mute"], String(muted));
});

test("the Nunchuk's part says which set it's on now, and offers music and the pointer only where the hub has them", async () => {
  const items = async (held: { pin: "auto" | "music"; music: boolean; lights?: boolean; pointer: boolean }) => (await menuOf(parts({ nunchuk: () => ({ lights: false, ...held }) }))).sections.find((one) => one.id === "nunchuk")?.items.map((item) => [item.title, "run" in item.do && item.do.with]);
  assert.deepEqual(await items({ pin: "music", music: true, lights: false, pointer: true }), [["Follow the screen", "auto"], ["Menus", "menus"], ["Music (now)", "music"], ["Pointer", "pointer"]]);
  assert.deepEqual((await items({ pin: "auto", music: false, lights: true, pointer: false }))?.at(-1), ["Lights", "lights"], "and the lights only once there are some");
  assert.deepEqual(await items({ pin: "auto", music: false, pointer: false }), [["Follow the screen (now)", "auto"], ["Menus", "menus"]]);
});

test("long and odd names are cut and never cut in half, a scene whose name can't be a button's is left out, and a section stops at its most", async () => {
  const long = `${"a".repeat(mostTitle - 1)}\u{1F408}tail`;
  const many = Array.from({ length: mostItems + 5 }, (_, n) => ({ id: `s${n}`, name: `scene ${n}` }));
  const { sections } = await menuOf(parts({ favourites: () => [{ id: "server", title: long }], scenes: async () => [{ id: "Bad Id", name: "bad" }, { id: "x".repeat(35), name: "long" }, { id: "", name: "none" }, ...many] }));
  const of = (id: string) => sections.find((section) => section.id === id)?.items ?? [];
  assert.equal(of("favourites")[0].title, `${"a".repeat(mostTitle - 1)}\u{1F408}`);
  assert.deepEqual([of("scenes").length, of("scenes")[0].id], [mostItems, "scene-s0"]);
});

test("his own order is the menu's, and what he switched off is never even asked for", async () => {
  assert.deepEqual(await ids({}, { order: [...sectionIds].reverse() }), [...sectionIds].reverse());
  let asked = 0;
  assert.deepEqual(await ids({ scenes: async () => (asked++, []) }, { off: ["scenes", "pages"] }), without("scenes", "pages"));
  assert.equal(asked, 0);
  assert.deepEqual(await ids({}, { off: [...sectionIds] }), []);
});

test("what may be run from the wall is what's in the menu now, to the very amount", async () => {
  const menu = await menuOf(parts());
  assert.equal(quickIn(menu, "timer", 10)?.id, "timer-10");
  assert.equal(quickIn(menu, "scene", "film-night")?.id, "scene-film-night");
  assert.equal(quickIn(menu, "lights-on", undefined)?.id, "lights-on");
  for (const [run, amount] of [["timer", 11], ["timer", "10"], ["timer", undefined], ["lights-dim", 21], ["lights-on", 1], ["scene", "other"], ["open-page", "server"], ["door-open", undefined]] as const) assert.equal(quickIn(menu, run, amount), null, `${run} ${amount}`);
  assert.equal(quickIn(await menuOf(parts({}, { off: ["timer"] })), "timer", 10), null, "and nothing from a section he switched off");
});
