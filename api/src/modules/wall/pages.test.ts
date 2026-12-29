import assert from "node:assert/strict";
import { test } from "node:test";
import { cardOnlyPages, driveShownMs, hiddenNow, isPageBy, isPageId, mazeShownMs, openOnlyPages, outsideTextPages, pageIds, pageShownMs, readPrivatePages, resolvePage, showOffShownMs, tabsOf, usualShownMs, wallPages } from "./pages.js";
import { playingShownMs } from "../maze/maze.js";
import { retiredPages, wallTabs } from "./tabs.js";

const mainPages = ["daymap", "calendar", "weather", "sky", "train", "departures", "myroom", "inbox", "dealwatch", "music", "library", "games", "maze", "printer", "bench", "robots", "server", "security", "ask", "how", "settings"];
const offTheList = ["football", "mission", "mail", "window", "room", "map", "traindiagram", "trainmap", "showoff", "diagnostics", "explorer", "projects", "roadmap", "shared", "sensors", "built", "canvas", "claudepage", "overnight", "drive"];
const allSaid = [...wallPages.flatMap((page) => page.say.map((words) => [words, page.id])), ...wallTabs.flatMap((tab) => tab.say.map((words) => [words, tab.id])), ...retiredPages.flatMap((one) => (one.say ?? []).map((words) => [words, one.id]))];
const opens = (words: string) => allSaid.filter(([one]) => one === words).map(([, id]) => id);

test("the main pages come first, in Phil's order, then the ones off the list that words still open", () => {
  assert.deepEqual(wallPages.filter((page) => page.listed !== false).map((page) => page.id), mainPages);
  assert.deepEqual(pageIds, [...mainPages, ...offTheList]);
  for (const page of mainPages) assert.ok(tabsOf(page).length > 0, page);
  for (const tab of wallTabs) assert.ok(mainPages.includes(tab.page), tab.id);
  for (const { id, page } of retiredPages) assert.ok(!pageIds.includes(id) && (page === null || mainPages.includes(page)), id);
  for (const id of ["home", "phone"]) assert.ok(!pageIds.includes(id), `${id} isn't a page`);
});

test("each page has a short name, a title and the words that open it, and no two pages, tabs or old names share any", () => {
  for (const id of pageIds) assert.match(id, /^[a-z]{2,20}$/, "a short name in lower-case letters");
  assert.equal(new Set(pageIds).size, pageIds.length);
  assert.equal(new Set(openOnlyPages).size, openOnlyPages.length);
  for (const id of [...openOnlyPages, ...outsideTextPages]) assert.ok(resolvePage(id) !== null || retiredPages.some((one) => one.id === id), `${id} is a page, a tab or an old name`);
  for (const id of cardOnlyPages) assert.ok(openOnlyPages.includes(id) && pageIds.includes(id), id);
  for (const id of ["brain", "network", "media", "map"]) assert.ok(openOnlyPages.includes(id), `${id}: its details are only given while its page is open`);
  const said = allSaid.map(([words]) => words);
  assert.deepEqual(said.filter((words, i) => said.indexOf(words) !== i), []);
  for (const words of said) assert.match(words, /^[a-z][a-z' ]{2,60}[a-z]$/, `${words}: Jarvis takes only these`);
  for (const one of [...wallPages, ...wallTabs]) assert.ok(one.say.length <= 10 && one.title.length > 0 && one.title.length <= 60, one.id);
  for (const page of wallPages) assert.equal(page.say.length === 0, cardOnlyPages.includes(page.id), `${page.id}: only a page that a card opens has no words`);
  assert.deepEqual(cardOnlyPages, ["canvas", "claudepage"]);
  assert.deepEqual([usualShownMs("showoff"), usualShownMs("ask"), pageShownMs], [showOffShownMs, pageShownMs, 120_000]);
  assert.deepEqual([usualShownMs("drive"), driveShownMs], [600_000, 600_000]);
  assert.deepEqual([usualShownMs("maze"), mazeShownMs], [playingShownMs, 180_000], "a maze nobody plays goes after three minutes, and one that's played is kept as long again");
  const plain = /^(?:show me|show my|put|what's on|what's new|what's the|what do i|run) [a-z' ]{2,40}[a-z]$/;
  const special = ["ask", "showoff", "goodnight", "overnight", "maze"];
  assert.deepEqual(allSaid.filter(([words, id]) => !plain.test(words) && !special.includes(id)).map(([words]) => words), ["take me to the workshop", "tonight's weather", "tomorrow's weather", "the week's weather", "what's blocked", "show the tiny ai", "open the tiny ai", "what's downloading"]);
  assert.deepEqual(said.filter((words) => words.startsWith("run ")), ["run diagnostics", "run the diagnostics", "run a diagnostic", "run a full diagnostic", "run full diagnostics"], "only the diagnostics page opens with run: it runs nothing but its own reads, and run the suites stays a chore that asks");
  for (const mode of ["normal", "guest", "bedtime", "gaming", "coding", "away"]) assert.ok(!said.some((words) => words.includes(`${mode} mode`)), `no page's words say "${mode} mode", which switches the mode`);
  for (const generic of ["what's on tonight", "show me what's new", "show me what's on"]) assert.ok(!said.includes(generic), `"${generic}" is too general to open one page`);
  const jarvisClockWords = ["what time is it", "what time's it", "what's the time", "what is the time", "tell me the time", "tell me what time it is", "do you know the time", "do you know what time it is", "what's the date", "what is the date", "what's the date today", "what is the date today", "what's today's date", "what is today's date", "tell me the date", "tell me today's date", "what day is it", "what day is it today", "what day's it", "tell me what day it is", "do you know what day it is"];
  for (const words of said) for (const clock of jarvisClockWords) assert.ok(words !== clock && !words.endsWith(clock), `"${words}" would take Jarvis's clock words "${clock}"`);
});

test("words a page had before it moved still open what it became, where that's still true", () => {
  const kept: Readonly<Record<string, string>> = {
    "show me the server": "server", "show me the backup": "backup", "show me the alerts": "health", "show me the deals": "dealwatch", "show me my reminders": "reminder", "what do i need to remember": "reminder", "show me the switches": "switches", "show me what's protected": "security",
    "show me the server's health": "health", "show me the code": "code", "show me my github": "code", "show me the timeline": "growth", "show me how the city was built": "growth", "show me the brain": "brain", "show me the pages": "pages", "show me what happened today": "today", "show me the network": "network", "what's on the wifi": "network",
    "what's new to watch": "media", "show me my films": "everything", "show me the memory": "memory", "show me the wifi": "wifi", "show me my play time": "games", "show me my commute": "commute", "goodnight": "goodnight", "show me tomorrow": "goodnight", "show mum": "ask", "give us the tour": "ask", "show me my circuit": "circuit", "show me the model": "model",
    "show me the models": "models", "show me the timelapse": "frame", "show me that train again": "trainrun", "show me my connections": "settings", "show me while i slept": "overnight", "show me mission control": "mission", "show me the football": "football",
  };
  for (const [words, id] of Object.entries(kept)) assert.deepEqual(opens(words), [id], words);
  const fresh: Readonly<Record<string, string>> = { "what's blocked": "blocked", "show me the month": "month", "what's on wednesday": "wednesday", "tomorrow's weather": "tomorrow", "show me the moon": "moon", "show me the workbench": "bench", "show me the settings": "settings", "while i slept": "overnight" };
  for (const [words, id] of Object.entries(fresh)) assert.deepEqual(opens(words), [id], words);
  for (const words of ["show me the house map", "show me my lab notebook", "party mode", "show me my pc", "show me the rail radar", "show me the hour map", "show me the page sets", "show me the trams", "show me my year", "show me the modes", "show me finding my phone"]) assert.deepEqual(opens(words), [], `${words}: that page has gone`);
  assert.deepEqual(wallTabs.filter((tab) => tab.bare !== undefined).map((tab) => [tab.id, tab.bare]), [["nexttrains", ["the next one", "the one after", "the one after that"]]], "words that mean a tab only while its page is up");
  for (const tab of wallTabs) for (const words of tab.bare ?? []) assert.deepEqual(opens(words), [], words);
});

test("only a listed page and a known way of opening it are taken", () => {
  for (const id of pageIds) assert.ok(isPageId(id));
  for (const id of ["memory", "circuit", "Server", "servers", "", "../server", 3, null, undefined]) assert.equal(isPageId(id), false, String(id));
  for (const by of ["words", "jarvis", "wand"]) assert.ok(isPageBy(by));
  for (const by of ["claude", "phone", "", null, "Words"]) assert.equal(isPageBy(by), false, String(by));
});

test("the private list is page names with commas between, each once, empty when left out, and refused when it names anything else", () => {
  assert.deepEqual(readPrivatePages(""), []);
  assert.deepEqual(readPrivatePages(" deals , reminder,deals "), ["deals", "reminder"]);
  assert.deepEqual(readPrivatePages("deals,,"), ["deals"]);
  assert.equal(readPrivatePages("deals,stars"), null);
  assert.equal(readPrivatePages("Deals"), null);
});

test("a private page is hidden only while the hub says it's in guest mode", () => {
  const hidden = (mode: string | null) => hiddenNow(["deals"], mode);
  assert.equal(hidden("guest")("deals"), true);
  assert.equal(hidden("guest")("server"), false);
  for (const mode of ["normal", "bedtime", "gaming", null]) assert.equal(hidden(mode)("deals"), false, String(mode));
});
