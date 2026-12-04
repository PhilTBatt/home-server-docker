import assert from "node:assert/strict";
import { test } from "node:test";
import { cardOnlyPages, hiddenNow, isPageBy, isPageId, openOnlyPages, pageIds, pageShownMs, readPrivatePages, takesWordsFrom, wallPages, wordsNow } from "./pages.js";

test("the wall's pages are one list, each with a short name, a title and the words that open it", () => {
  assert.deepEqual(pageIds, ["server", "train", "backup", "alerts", "deals", "reminder", "music", "switches", "security", "health", "code", "how", "brain", "timeline", "pages", "phone", "today", "network", "media", "weather", "github", "memory", "built", "modes", "remember", "wifi", "sky", "devices", "explorer", "playtime", "projects", "calendar", "mail", "sets", "growth", "window", "library", "football", "dealwatch", "connections", "commute", "house", "daymap", "wrapped", "mum", "diagnostics", "mission", "room", "notebook", "goodnight", "party", "canvas", "claudepage", "departures", "map", "trams", "trainrun", "railradar", "reach", "traindiagram", "trainmap"]);
  assert.equal(new Set(pageIds).size, pageIds.length);
  assert.deepEqual([...openOnlyPages], ["brain", "network", "media", "weather", "github", "built", "modes", "remember", "memory", "wifi", "sky", "devices", "explorer", "playtime", "projects", "calendar", "mail", "sets", "growth", "window", "library", "football", "dealwatch", "connections", "commute", "house", "daymap", "wrapped", "mum", "diagnostics", "mission", "room", "notebook", "goodnight", "party", "canvas", "claudepage", "departures", "map", "trams", "trainrun", "railradar", "reach", "traindiagram", "trainmap"], "the brain's, the network's, the media page's, the weather page's, the GitHub page's, the built page's, the modes page's, the remember page's, the memory page's, the Wi-Fi page's, the sky page's, the devices page's, the explorer page's, the play time page's, the projects page's, the calendar page's, the mail page's, the wrapped page's, the page sets', the growth page's, the window page's, the library page's, the football page's, the deal watcher's, the connections page's, the commute page's, the house map's and the day map's and the tour's and mission control's and the room's, the lab notebook's and the card page's and the map's details are only given while their page is open");
  const said = wordsNow(wallPages, () => false).flatMap((page) => page.say);
  assert.equal(new Set(said).size, said.length, "no two pages share words, once a page that takes words has taken them");
  for (const words of said.filter((one) => !wallPages.some((page) => (page.id === "mum" || page.id === "goodnight" || page.id === "party") && page.say.includes(one)))) assert.match(words, /^(?:show me|show my|put|what's on|what's new|what's the|what do i|run) [a-z' ]{2,40}[a-z]$/, words);
  assert.deepEqual(wallPages.find((page) => page.id === "mum"), { id: "mum", title: "Show mum", say: ["show mum", "show mum what you can do", "show my mum what you can do", "show us what you can do", "give us the tour"] }, "the tour's words don't start show me");
  assert.deepEqual(wallPages.find((page) => page.id === "goodnight"), { id: "goodnight", title: "Goodnight", say: ["goodnight", "good night", "night night", "show me goodnight", "show me tomorrow", "show me today and tomorrow"] }, "nor do goodnight's: saying goodnight opens it, as the TideNight board has it");
  assert.deepEqual(wallPages.find((page) => page.id === "party"), { id: "party", title: "Party mode", say: ["party mode", "show me party mode", "show me the party", "it's party time"] }, "nor do party mode's first and last, said as on the board");
  for (const words of said) assert.match(words, /^[a-z][a-z' ]{2,60}[a-z]$/, `${words}: Jarvis takes only these`);
  for (const page of wallPages.filter((one) => !cardOnlyPages.includes(one.id))) assert.ok(page.say.length > 0 && page.title.length > 0, page.id);
  assert.deepEqual(cardOnlyPages, ["canvas", "claudepage"]);
  assert.deepEqual(wallPages.find((page) => page.id === "claudepage"), { id: "claudepage", title: "A page from Claude", say: [] }, "a page from Claude opens only when one is sent or shown again from the app, so no words open it");
  assert.deepEqual(wallPages.find((page) => page.id === "canvas"), { id: "canvas", title: "From Claude", say: [] }, "the card page opens only when a card arrives, so no words open it");
  assert.equal(pageShownMs, 120_000);
  assert.deepEqual(wallPages.find((page) => page.id === "media")?.say, ["what's new to watch", "show me the media", "show me what's new to watch"]);
  assert.deepEqual(wallPages.find((page) => page.id === "weather"), { id: "weather", title: "The weather", say: ["what's the weather doing", "show me the weather", "show me the forecast"] });
  assert.deepEqual(wallPages.find((page) => page.id === "built"), { id: "built", title: "The page Jarvis made", say: ["show me the page you made", "show me that page again"] });
  assert.deepEqual(wallPages.find((page) => page.id === "room"), { id: "room", title: "Your room in 3D", say: ["show me my room", "show me the room twin", "show me the room layout"] });
  assert.deepEqual(wallPages.find((page) => page.id === "map"), { id: "map", title: "The map", say: ["show me the map", "put the map on the wall", "show me the big map"] }, "the map's words never say a place");
  assert.deepEqual(wallPages.find((page) => page.id === "devices"), { id: "devices", title: "Every device", say: ["show me every device", "show me all my devices", "what's on the wifi"] });
  assert.deepEqual(wallPages.find((page) => page.id === "house"), { id: "house", title: "The house map", say: ["show me the house map", "show me the house", "show me the floor plan"] });
  assert.deepEqual(wallPages.find((page) => page.id === "explorer"), { id: "explorer", title: "What's out there?", say: ["show me what's out there", "show me the explorer", "show me what you found"] });
  assert.deepEqual(wallPages.find((page) => page.id === "github"), { id: "github", title: "Your GitHub", say: ["show me my github", "show me github", "show me my repos"] });
  assert.deepEqual(wallPages.find((page) => page.id === "memory"), { id: "memory", title: "What's using the memory", say: ["show me the memory", "show me what's using the memory", "show me the swap"] });
  assert.deepEqual(wallPages.find((page) => page.id === "wifi"), { id: "wifi", title: "Join the Wi-Fi", say: ["show me the wi fi code", "show me the wifi code", "show me the wi fi", "show me the wifi", "show me the wi fi password", "show me the wifi password"] }, "Jarvis hears Wi-Fi as wi fi or wifi, and a page's words have no hyphens");
  assert.deepEqual(wallPages.find((page) => page.id === "projects"), { id: "projects", title: "Your projects", say: ["show me my projects", "show me the projects"] });
  assert.deepEqual(wallPages.find((page) => page.id === "window"), { id: "window", title: "The window over the city", say: ["show me the window", "show me the city at night", "show me the window over the city", "show me the city under the stars"] });
  assert.deepEqual(wallPages.find((page) => page.id === "diagnostics"), { id: "diagnostics", title: "Diagnostics", say: ["run diagnostics", "run the diagnostics", "run a diagnostic", "run a full diagnostic", "run full diagnostics", "show me the diagnostics"] });
  assert.deepEqual(said.filter((words) => words.startsWith("run ")), ["run diagnostics", "run the diagnostics", "run a diagnostic", "run a full diagnostic", "run full diagnostics"], "only the diagnostics page opens with run: it runs nothing but its own reads, and run the suites stays a chore that asks");
  assert.deepEqual(wallPages.find((page) => page.id === "modes"), { id: "modes", title: "The modes", say: ["show me the modes", "show me my modes", "show me the wall's modes"] });
  for (const mode of ["normal", "guest", "bedtime", "gaming", "coding", "away"]) assert.ok(!said.some((words) => words.includes(`${mode} mode`)), `no page's words say "${mode} mode", which switches the mode`);
  for (const generic of ["what's on tonight", "show me what's new"]) assert.ok(!said.includes(generic), `"${generic}" is too general to open the media page`);
  const jarvisClockWords = ["what time is it", "what time's it", "what's the time", "what is the time", "tell me the time", "tell me what time it is", "do you know the time", "do you know what time it is", "what's the date", "what is the date", "what's the date today", "what is the date today", "what's today's date", "what is today's date", "tell me the date", "tell me today's date", "what day is it", "what day is it today", "what day's it", "tell me what day it is", "do you know what day it is"];
  for (const words of said) for (const clock of jarvisClockWords) assert.ok(words !== clock && !words.endsWith(clock), `"${words}" would take Jarvis's clock words "${clock}"`);
});

test("only a listed page and a known way of opening it are taken", () => {
  for (const id of pageIds) assert.ok(isPageId(id));
  for (const id of ["Server", "servers", "", "../server", 3, null, undefined]) assert.equal(isPageId(id), false, String(id));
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

test("the remember page takes show me my reminders from the reminder card while it's on, and gives it back while it's off", () => {
  assert.deepEqual(takesWordsFrom, { remember: "reminder" });
  assert.deepEqual(wallPages.find((page) => page.id === "remember"), { id: "remember", title: "What to remember", say: ["what do i need to remember", "show me my reminders", "show me what i need to remember"] });
  assert.deepEqual(wallPages.find((page) => page.id === "reminder")?.say, ["show me my reminders", "show me the reminders"], "the list itself is unchanged for the card");
  const on = wordsNow(wallPages, () => false);
  assert.deepEqual(on.find((page) => page.id === "reminder")?.say, ["show me the reminders"]);
  assert.deepEqual(on.find((page) => page.id === "remember")?.say, ["what do i need to remember", "show me my reminders", "show me what i need to remember"]);
  const off = wordsNow(wallPages, (id) => id === "remember");
  assert.deepEqual(off.find((page) => page.id === "reminder")?.say, ["show me my reminders", "show me the reminders"]);
  for (const page of wallPages) if (page.id !== "reminder") assert.deepEqual(on.find((one) => one.id === page.id), page, page.id);
  const shared = wallPages.flatMap((page) => page.say).filter((words, i, all) => all.indexOf(words) !== i);
  assert.deepEqual(shared, ["show me my reminders"], "the only words two pages share are the ones the remember page takes");
});
