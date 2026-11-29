import assert from "node:assert/strict";
import { test } from "node:test";
import { hiddenNow, isPageBy, isPageId, openOnlyPages, pageIds, pageShownMs, readPrivatePages, wallPages } from "./pages.js";

test("the wall's pages are one list, each with a short name, a title and the words that open it", () => {
  assert.deepEqual(pageIds, ["server", "train", "backup", "alerts", "deals", "reminder", "music", "switches", "security", "health", "code", "how", "brain", "timeline", "pages", "phone", "today", "network", "media", "weather", "github", "built", "modes"]);
  assert.equal(new Set(pageIds).size, pageIds.length);
  assert.deepEqual([...openOnlyPages], ["brain", "network", "media", "weather", "github", "built", "modes"], "the brain's, the network's, the media page's, the weather page's, the GitHub page's the built page's and the modes page's details are only given while their page is open");
  const said = wallPages.flatMap((page) => page.say);
  assert.equal(new Set(said).size, said.length, "no two pages share words");
  for (const words of said) assert.match(words, /^(?:show me|put|what's on|what's new|what's the) [a-z' ]{2,40}[a-z]$/, words);
  for (const page of wallPages) assert.ok(page.say.length > 0 && page.title.length > 0, page.id);
  assert.equal(pageShownMs, 120_000);
  assert.deepEqual(wallPages.find((page) => page.id === "media")?.say, ["what's new to watch", "show me the media", "show me what's new to watch"]);
  assert.deepEqual(wallPages.find((page) => page.id === "weather"), { id: "weather", title: "The weather", say: ["what's the weather doing", "show me the weather", "show me the forecast"] });
  assert.deepEqual(wallPages.find((page) => page.id === "built"), { id: "built", title: "The page Jarvis made", say: ["show me the page you made", "show me that page again"] });
  assert.deepEqual(wallPages.find((page) => page.id === "github"), { id: "github", title: "Your GitHub", say: ["show me my github", "show me github", "show me my repos"] });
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
