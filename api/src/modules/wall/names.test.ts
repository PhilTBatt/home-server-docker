import assert from "node:assert/strict";
import { test } from "node:test";
import { cardOnlyPages, hiddenLook, hiddenNow, isPrivate, isPrivateName, privateIdsOf, privateNames, readPrivatePages, resolvePage, tabsOf, wallPages, withForcedPrivate } from "./pages.js";
import { alwaysPrivate, homeTabs, retiredPages, wallTabs } from "./tabs.js";
import { oldPagesOf, readsHidden } from "./places.js";

const oldNames = ["server", "train", "backup", "alerts", "deals", "reminder", "music", "switches", "security", "health", "code", "how", "brain", "timeline", "roadmap", "pages", "phone", "today", "network", "media", "weather", "github", "memory", "built", "modes", "remember", "wifi", "sky", "devices", "explorer", "playtime", "projects", "calendar", "mail", "sets", "growth", "window", "library", "football", "dealwatch", "connections", "commute", "house", "daymap", "wrapped", "mum", "showoff", "diagnostics", "mission", "room", "notebook", "goodnight", "party", "canvas", "claudepage", "departures", "map", "trams", "trainrun", "railradar", "reach", "traindiagram", "trainmap", "shared", "circuit", "pc", "printer", "model", "models", "sensors", "timelapse"];

const wentTo: Readonly<Record<string, { opens: string | null; shuts: readonly string[] }>> = {
  alerts: { opens: "server health", shuts: ["server health"] },
  devices: { opens: "server network", shuts: ["server network", "server blocked"] },
  github: { opens: "server code", shuts: ["server code"] },
  timeline: { opens: "server growth", shuts: ["server growth"] },
  remember: { opens: "calendar reminder", shuts: ["calendar reminder"] },
  trainrun: { opens: "train train", shuts: ["train train", "train nexttrains", "train commute"] },
  mum: { opens: "ask ask", shuts: ["ask ask", "ask doit", "ask findout", "ask makeme"] },
  playtime: { opens: "games games", shuts: ["games games", "games whichgames", "games gamenow"] },
  circuit: { opens: "bench bench", shuts: ["bench bench"] },
  pc: { opens: "bench bench", shuts: ["bench bench"] },
  model: { opens: "bench bench", shuts: [] },
  timelapse: { opens: "printer frame", shuts: ["printer frame"] },
  deals: { opens: "dealwatch dealwatch", shuts: ["dealwatch dealwatch", "dealwatch everydeal", "dealwatch onedeal"] },
  connections: { opens: "settings settings", shuts: ["settings settings"] },
  planets: { opens: "sky sky", shuts: ["sky sky"] },
  spacestation: { opens: "sky sky", shuts: ["sky sky"] },
  house: { opens: null, shuts: [] },
  notebook: { opens: null, shuts: [] },
  party: { opens: null, shuts: [] },
  railradar: { opens: null, shuts: [] },
  reach: { opens: null, shuts: [] },
  sets: { opens: null, shuts: [] },
  trams: { opens: null, shuts: [] },
  wrapped: { opens: null, shuts: [] },
  modes: { opens: null, shuts: [] },
};

const shutBy = (name: string) => wallTabs.filter((tab) => hiddenLook([name], "guest").tab(tab.page, tab.id)).map((tab) => `${tab.page} ${tab.id}`);

test("tabs have short names of their own, no two the same, and none shares one with another page or a folder", () => {
  const ids = wallTabs.map((tab) => tab.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const tab of wallTabs) {
    assert.match(tab.id, /^[a-z]{2,20}$/);
    assert.doesNotMatch(tab.id, /^(?:folder[a-z]*|project[a-z]?|kept[a-z])$/);
    assert.ok(tab.title.length > 0 && tab.title.length <= 60, tab.id);
    if (tab.of !== undefined) assert.ok(wallTabs.some((one) => one.page === tab.page && one.id === tab.of && one.of === undefined), `${tab.id} belongs to a tab on the bar`);
  }
  for (const page of new Set(wallTabs.map((tab) => tab.page))) {
    assert.ok(tabsOf(page).length <= 7 && (page === "daymap" || tabsOf(page)[0].id === page), `${page}: its first tab has the page's own name`);
    assert.ok(!retiredPages.some((one) => one.id === page), page);
  }
  assert.deepEqual(retiredPages.map((one) => one.id).filter((id) => ids.includes(id)), [], "a name is a tab or an old name, never both");
});

test("every page name there has ever been is still taken in WALL_PRIVATE_PAGES, with every new one, and nothing else is", () => {
  for (const id of oldNames) assert.deepEqual(readPrivatePages(id), [id], id);
  assert.deepEqual(readPrivatePages(privateNames.join(" , ")), [...privateNames]);
  for (const id of ["games", "bench", "ask", "settings", "overnight", "moon", "blocked"]) assert.ok(isPrivateName(id), id);
  for (const id of ["next", "outside", "print", "home", "stars", "Server", "folderday", "projecta", "__proto__", "constructor"]) assert.equal(readPrivatePages(id), null, id);
});

test("an old name opens where its page went, or nothing when it went nowhere", () => {
  for (const [id, { opens }] of Object.entries(wentTo)) {
    const place = resolvePage(id);
    assert.equal(place === null ? null : `${place.page} ${place.tab}`, opens, id);
  }
  assert.deepEqual(Object.keys(wentTo).sort(), retiredPages.map((one) => one.id).sort(), "every retired name is in this table");
  assert.deepEqual(resolvePage("model"), { page: "bench", tab: "bench", what: "model" }, "the thing to put on the workbench goes with it");
  assert.deepEqual([resolvePage("trainrun")?.what, resolvePage("circuit")?.what, resolvePage("pc")?.what, resolvePage("devices")?.what], ["trainrun", "circuit", "pc", undefined]);
  assert.deepEqual(resolvePage("memory"), { page: "server", tab: "memory" });
  assert.deepEqual(resolvePage("daymap"), { page: "daymap", tab: null }, "your day opens at the bit of the day it is now");
  assert.deepEqual(resolvePage("football"), { page: "football", tab: null });
  assert.deepEqual(resolvePage("wednesday"), { page: "calendar", tab: "wednesday" });
  for (const id of ["phone", "home", "stars", "", null, 3, "__proto__"]) assert.equal(resolvePage(id), null, String(id));
});

test("an old name in WALL_PRIVATE_PAGES still hides what it hid, wherever that went", () => {
  for (const [id, { shuts }] of Object.entries(wentTo)) {
    assert.deepEqual(shutBy(id), shuts, id);
    assert.equal(hiddenNow([id], "guest")(id), true, `${id} itself never opens`);
    assert.equal(hiddenNow([id], "normal")(id), false, id);
  }
  for (const id of oldNames.filter((one) => wentTo[one] === undefined && one !== "phone")) {
    const own = wallTabs.find((tab) => tab.id === id);
    const whole = own === undefined || own.page === id;
    assert.equal(hiddenNow([id], "guest")(id), true, id);
    if (own !== undefined && !whole) assert.deepEqual(shutBy(id), wallTabs.filter((tab) => tab.id === id || tab.of === id || tab.was?.includes(id) === true).map((tab) => `${tab.page} ${tab.id}`), `${id} hides its tab and any other that was the same old page`);
    if (own !== undefined && whole) assert.deepEqual(shutBy(id), wallTabs.filter((tab) => tab.page === id).map((tab) => `${tab.page} ${tab.id}`), `${id} is a page and its first tab, so it hides the whole page`);
  }
  assert.equal(isPrivate(["phone"], "phone"), true);
  assert.equal(isPrivate(["server"], "devices"), true, "and an old name is shut with the page it went to");
  assert.equal(isPrivate(["network"], "devices"), true);
  assert.equal(isPrivate(["memory"], "server"), false, "one private tab leaves the rest of its page");
  assert.equal(isPrivate(["connections"], "settings"), false);
  assert.equal(hiddenLook(["connections"], "guest").tab("settings", "settings"), true);
  assert.equal(isPrivate(tabsOf("games").map((tab) => tab.id).slice(1), "games"), false);
  assert.equal(isPrivate(tabsOf("settings").map((tab) => tab.id === "settings" ? "connections" : tab.id), "settings"), true, "a page with every tab hidden is hidden");
});

test("a name that's read from an old page is hidden whenever that old page is, for every name against every other", () => {
  const pairs = privateNames.flatMap((old) => privateNames.filter((name) => resolvePage(name) !== null && oldPagesOf(name).includes(old)).map((name) => [old, name] as const));
  assert.ok(pairs.length >= wallTabs.filter((tab) => tab.was !== undefined).length, "every tab with an old page is tried");
  assert.ok(pairs.some(([old, name]) => old === "media" && name === "downloads") && pairs.some(([old, name]) => old === "devices" && name === "blocked"));
  const open: string[] = [];
  const listedOpen: string[] = [];
  for (const [old, name] of pairs) {
    if (!readsHidden(name, hiddenNow([old], "guest"))) open.push(`${old} leaves ${name} open`);
    if (readsHidden(name, hiddenNow([old], "normal"))) open.push(`${old} shuts ${name} with no guests`);
    if (!isPrivate([old], name)) listedOpen.push(`${old} ${name}`);
  }
  assert.deepEqual(open, []);
  assert.deepEqual(listedOpen, ["connections settings"], "Settings stays a page guests can open, for its Wi-Fi tab, with its own first tab shut");
  assert.equal(hiddenLook(["connections"], "guest").tab("settings", "settings"), true);
  assert.deepEqual(privateIdsOf(["media"]).sort(), ["downloads", "media"]);
  assert.equal(isPrivate(["downloads"], "media"), false, "a new tab's name hides only itself");
  assert.equal(readsHidden("stars", () => false), false);
});

test("what's private for the new pages is private in code, tab by tab, and the rest isn't", () => {
  const forced = withForcedPrivate([]);
  assert.deepEqual(forced, [...alwaysPrivate]);
  assert.deepEqual(withForcedPrivate(["server", "health"]), ["server", ...["health"], ...alwaysPrivate.filter((id) => id !== "health")]);
  const guest = hiddenLook(forced, "guest");
  const shown = wallTabs.filter((tab) => !guest.tab(tab.page, tab.id)).map((tab) => `${tab.page} ${tab.id}`);
  for (const page of ["daymap", "security", "train", "games", "printer"]) assert.ok(guest.page(page) && !shown.some((one) => one.startsWith(`${page} `)), page);
  assert.deepEqual(shown.filter((one) => one.startsWith("server ")), ["server server"], "guests see the city and no more of the server");
  assert.deepEqual(shown.filter((one) => one.startsWith("how ")), ["how how", "how listens", "how thinks", "how answers", "how tiny"]);
  assert.deepEqual(shown.filter((one) => one.startsWith("settings ")), ["settings wifi"], "guests get the Wi-Fi and none of the switches");
  assert.ok(!shown.includes("calendar reminder") && shown.includes("calendar month"));
  for (const page of ["calendar", "weather", "departures", "ask", "library", "music", "bench", "sky", "dealwatch", "settings"]) assert.equal(guest.page(page), false, page);
  assert.ok(isPrivate(forced, "overnight"));
  for (const mode of ["normal", "bedtime", "away", null]) assert.ok(wallTabs.every((tab) => !hiddenLook(forced, mode).tab(tab.page, tab.id)) && !hiddenLook(forced, mode).page("security"), String(mode));
});

test("Home's tabs are hidden from guests with the pages they come from, and its notes always are", () => {
  const guest = hiddenLook(withForcedPrivate([]), "guest");
  assert.deepEqual(homeTabs.map((tab) => [tab.id, guest.homeTab(tab.id)]), [["next", false], ["outside", false], ["train", true], ["server", true], ["print", true]]);
  for (const [name, tab] of [["calendar", "next"], ["weather", "outside"], ["train", "train"], ["server", "server"], ["alerts", "server"], ["health", "server"], ["printer", "print"]]) {
    assert.equal(hiddenLook([name], "guest").homeTab(tab), true, `${name} hides Home's ${tab}`);
    assert.equal(hiddenLook([name], "normal").homeTab(tab), false);
  }
  assert.equal(hiddenLook([], "guest").homeTab("server"), false);
  assert.equal(guest.homeTab("stars"), true, "a tab nobody has named is kept from guests");
  assert.deepEqual([guest.note("server"), hiddenLook([], "guest").note(""), hiddenLook([], "normal").note("server")], [true, true, false]);
  const binned = hiddenLook([], "normal", (id) => id === "weather");
  assert.deepEqual([binned.page("weather"), binned.tab("weather", "tonight"), binned.homeTab("outside"), binned.homeTab("next"), binned.page("sky")], [true, true, true, false, false], "a page binned in page review is off Home too, guests or not");
});

test("the names a screen keeps shut are every old and new one that's hidden, few enough for it to send back", () => {
  assert.deepEqual(privateIdsOf([]), []);
  const ids = privateIdsOf(["devices"]);
  assert.deepEqual([...ids].sort(), ["blocked", "devices", "network"]);
  assert.equal(privateIdsOf(privateNames).length, privateNames.length);
  assert.ok(privateNames.length <= 150 && privateNames.every((id) => /^[a-z]{1,20}$/.test(id)));
  for (const id of cardOnlyPages) assert.ok(wallPages.some((page) => page.id === id));
});
