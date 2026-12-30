import assert from "node:assert/strict";
import { test } from "node:test";
import type { Phrase, PhrasesView } from "../../phrases/phrases.js";
import { askLines, filled, lightToSay, linesFor, mostTiles, type AskCan, type HubNeed } from "../asks.js";
import type { LookAsk, LookBody, LookPage } from "../types.js";
import { askLook, quietWords, sayable, soonWords, type AskDraw, type AskParts } from "./ask.js";

const now = new Date("2026-05-12T17:24:00Z");
const ask = (more: Partial<LookAsk> = {}): LookAsk => ({ tab: null, guest: false, now, picked: null, ...more });
const every: HubNeed[] = ["lights", "spotify", "reminders", "printer", "restart", "tvs", "commute", "calendar", "lists", "design", "parts", "backup", "canvas", "pages"];
const his = { JARVIS_HUB_ACTIONS: "on", JARVIS_WEB: "ask", JARVIS_PAGES: "on", JARVIS_MAKE_IDEAS: "on" };
const ids = [...new Set(askLines.flatMap((line) => (line.by === null ? [] : [line.by])))].concat("page", "back", "never-mind", "keep-page", "lights-level", "quiz");
const pages = ["home", "daymap", "calendar", "weather", "train", "server", "how", "ask", "printer", "sky", "library", "music", "settings"].map((id) => ({ id, title: id }));
const forGuests = ["home", "calendar", "weather", "server", "how", "ask", "sky"];

function told(names: readonly string[] = ids, stale = false): PhrasesView {
  return { phrases: names.map((id) => ({ id, hub: id === "find-phone" ? ["FIND_PHONE"] : id === "gaming" ? ["MODES"] : [] as string[] }) as Phrase), toldAt: now.toISOString(), stale };
}

function parts(more: Partial<AskParts> = {}, switches: Record<string, string> | null = his): AskParts {
  return {
    phrases: () => told(),
    switches: () => (switches === null ? null : { switches: Object.entries(switches), ageMs: 0 }),
    pages: (guest) => pages.filter((page) => !guest || forGuests.includes(page.id)),
    hub: async () => new Set(every),
    names: () => ({ light: "desk lamp", tv: "bedroom", app: "Jellyfin" }),
    most: async () => "The server",
    made: async () => ({ waiting: 1, kept: 2 }),
    ...more,
  };
}

const read = async (given: AskParts, more: Partial<LookAsk> = {}): Promise<LookPage> => askLook(given)(ask(more));
const body = (page: LookPage, id: string): LookBody => page.tabs.find((tab) => tab.id === id)?.body as LookBody;
const draw = (page: LookPage, id: string): AskDraw => body(page, id).draw as AskDraw;

test("with everything on there are four tabs of six, with his own names in them, and real counts", async () => {
  const page = await read(parts());
  assert.deepEqual(page.tabs.map((tab) => tab.id), ["ask", "doit", "findout", "makeme"]);
  for (const tab of page.tabs) assert.equal(draw(page, tab.id).tiles.length, mostTiles, tab.id);
  assert.deepEqual(draw(page, "ask").tiles.map((tile) => tile.open), ["weather", "server", "printer", "train", "calendar", "sky"]);
  assert.deepEqual(draw(page, "doit").tiles.map((tile) => tile.say), ["“Film lights, please”", "“Play something quiet”", "“Remind me at nine to lock up”", "“Pause the print”", "“Restart Jellyfin”", "“Put the wall on the bedroom TV”"]);
  assert.equal(draw(page, "doit").example, "Turn the desk lamp down");
  assert.equal(draw(page, "ask").example, "Show me the weather");
  assert.deepEqual(body(page, "ask").rows, [["Pages", "13"], ["You open most", "The server"], ["Guests see", "7 of them"]]);
  assert.deepEqual(body(page, "doit").rows, [["Always asks first", "restarts"], ["Never does", "buying"], ["Stop him", "“never mind”"]]);
  assert.deepEqual(body(page, "makeme").rows, [["Waiting for you", "1"], ["Kept", "2"], ["To keep it", "“keep this page”"]]);
});

test("a line that's his to do carries its own name, a picture that opens a page has none, and so do the words at the top", async () => {
  const page = await read(parts());
  assert.deepEqual(draw(page, "ask").tiles.map((tile) => tile.ask), [null, null, null, null, null, null]);
  assert.deepEqual(draw(page, "doit").tiles.map((tile) => tile.ask), ["film-lights", "quiet-music", "remind-me", "pause-print", "restart-app", "wall-on-tv"]);
  assert.deepEqual((["ask", "doit", "findout", "makeme"] as const).map((tab) => draw(page, tab).top), [null, "light-down", "heat-pump", "garden-page"]);
});

test("what he's asked is worked out from the line's name when it's picked: his own names in it, plain apostrophes, and nothing for one that isn't offered now", async () => {
  const says = (id: string, given = parts(), guest = false) => sayable(given, id, now, guest);
  assert.deepEqual(await Promise.all(["restart-app", "light-down", "hows-the-print", "my-train"].map((id) => says(id))), ["Restart Jellyfin", "Turn the desk lamp down", "How's the print?", "When's my train?"]);
  for (const id of ["no-such-line", "constructor", "weather"]) assert.equal(await says(id), null, id);
  assert.equal(await says("film-lights", parts({ hub: async () => new Set() })), null, "the lights went");
  assert.deepEqual(await Promise.all(["restart-app", "remind-me", "last-backup", "film-lights", "light-down", "the-time"].map((id) => says(id, parts(), true))), [null, null, null, "Film lights, please", "Turn the lights down", "What's the time?"], "a guest's list is only what works for a guest");
  assert.equal(await says("the-time"), null, "and theirs isn't his");
  for (const given of [parts({}, null), parts({ phrases: () => told(ids, true) }), parts({ phrases: undefined }), parts({ running: () => false })]) assert.equal(await says("film-lights", given), null, "he isn't there to ask");
});

test("a phrase of his own that needs something the hub has off isn't offered, however sure he is of it", async () => {
  const says = async (off: string[]) => draw(await read(parts({ off: () => off, hub: async () => new Set() })), "doit").tiles.map((tile) => tile.say);
  assert.ok((await says([])).includes("“Find my phone”"));
  const without = await says(["FIND_PHONE", "MODES"]);
  assert.ok(!without.includes("“Find my phone”") && !without.includes("“Gaming mode”") && without.includes("“How’s the server?”"), without.join());
});

test("each line goes when the one thing it needs isn't on, and nothing it needs is forgotten", () => {
  const can = (more: Partial<AskCan> = {}): AskCan => ({ told: new Set(ids), his: new Set(["tools", "actions", "web", "canvas", "pages", "ideas"]), hub: new Set(every), names: { light: "desk lamp", tv: "bedroom", app: "Jellyfin" }, guest: false, ...more });
  const shown = (given: AskCan) => (["ask", "doit", "findout", "makeme"] as const).flatMap((tab) => linesFor(tab, given).map((line) => line.id));
  const alone = (line: (typeof askLines)[number], given: AskCan) => shown({ ...given, told: line.by === null ? new Set() : new Set([line.by, ...ids.filter((id) => !askLines.some((one) => one.head === line.head && one.by === id))]) });
  for (const line of askLines.filter((one) => one.guests !== "only")) {
    for (const need of line.hub) assert.ok(!shown(can({ hub: new Set(every.filter((one) => one !== need)) })).includes(line.id), `${line.id} without ${need}`);
    for (const need of line.his) assert.ok(!alone(line, can({ his: new Set((["tools", "actions", "web", "canvas", "pages", "ideas"] as const).filter((one) => one !== need)) })).includes(line.id), `${line.id} without ${need}`);
    if (line.by !== null) assert.ok(!shown(can({ told: new Set(ids.filter((id) => id !== line.by)) })).includes(line.id), `${line.id} without ${line.by}`);
  }
  assert.ok(shown(can({ hub: new Set(every.filter((one) => one !== "restart")) })).includes("server-check"), "something else about the server takes its place");
  assert.ok(!shown(can({ names: { light: null, tv: null, app: null } })).includes("wall-on-tv"));
});

test("a page that isn't there has no picture, and with none of them there's no Show me", async () => {
  const page = await read(parts({ pages: () => pages.filter((one) => ["home", "weather", "music"].includes(one.id)) }));
  assert.deepEqual(draw(page, "ask").tiles.map((tile) => tile.open), ["weather", "music"]);
  const none = await read(parts({ pages: () => [pages[0]] }));
  assert.deepEqual(none.tabs.map((tab) => tab.id), ["doit", "findout", "makeme"]);
  assert.equal(none.opens, "doit");
});

test("the hub says he isn't running only when he isn't: just after it starts it says he hasn't told it yet", async () => {
  for (const running of [true, null]) {
    const page = await read(parts({ running: () => running }, null));
    for (const tab of page.tabs) assert.deepEqual([body(page, tab.id).state, body(page, tab.id).big, body(page, tab.id).sub, draw(page, tab.id).grey], ["waiting", "Give him a minute", soonWords, true], tab.id);
    assert.equal(body(await read(parts({ running: () => running })), "ask").state, "ok");
  }
  const stopped = await read(parts({ running: () => false }));
  assert.deepEqual([body(stopped, "ask").state, body(stopped, "ask").sub, draw(stopped, "ask").grey], ["off", quietWords, true]);
});

test("when he isn't running or his list is old, everything is greyed and nothing says it works", async () => {
  for (const given of [parts({}, null), parts({ phrases: () => told(ids, true) }), parts({ phrases: () => told([]) }), parts({ phrases: undefined })]) {
    const page = await read(given);
    for (const tab of page.tabs) {
      assert.deepEqual([body(page, tab.id).state, body(page, tab.id).big, draw(page, tab.id).grey, body(page, tab.id).rows], ["off", "He’s not listening just now", true, []], tab.id);
    }
  }
});

test("without his actions, the web or pages, the words say so", async () => {
  const page = await read(parts({ made: undefined }, { JARVIS_VOICE: "kokoro" }));
  assert.match(body(page, "doit").sub, /JARVIS_HUB_ACTIONS/);
  assert.ok(!body(page, "doit").rows.some(([name]) => name === "Always asks first"));
  assert.deepEqual(body(page, "findout").rows, [["Looks in", "your notes"], ["Quiz", "“quiz me on trains”"]]);
  assert.match(body(page, "findout").sub, /can’t look at the web/);
  assert.equal(body(page, "makeme").big, "Something new");
  assert.ok(!draw(page, "makeme").tiles.some((tile) => tile.head === "A page"));
  assert.ok(!body(page, "makeme").rows.some(([name]) => name === "Kept"));
});

test("guests get only what works for a guest: no names of his, no counts of his, nothing he made", async () => {
  let counted = 0;
  const page = await read(parts({ most: async () => { counted += 1; return "The server"; }, made: async () => { counted += 1; return { waiting: 1, kept: 2 }; } }), { guest: true });
  assert.deepEqual(page.tabs.map((tab) => tab.id), ["ask", "doit", "findout"]);
  assert.deepEqual(draw(page, "ask").tiles.map((tile) => tile.open), ["weather", "server", "calendar", "sky"]);
  assert.deepEqual(draw(page, "doit").tiles.map((tile) => tile.say), ["“Film lights, please”", "“What’s the time?”", "“What’s the date?”"]);
  assert.equal(draw(page, "doit").example, "Turn the lights down");
  assert.equal(counted, 0);
  const words = JSON.stringify(page);
  for (const never of ["desk lamp", "bedroom", "Jellyfin", "You open most", "Guests see", "your notes", "print"]) assert.ok(!words.includes(never), never);
});

test("a part that fails costs its own words and nothing else", async () => {
  const no = async () => { throw new Error("no"); };
  const page = await read(parts({ most: no, made: no, names: no, hub: no }));
  assert.deepEqual(body(page, "ask").rows, [["Pages", "13"], ["Guests see", "7 of them"]]);
  assert.ok(draw(page, "doit").tiles.every((tile) => !tile.say.includes("{")));
});

test("only a light whose name his code takes is said, and words never run past their room", () => {
  assert.equal(lightToSay(["desk", "big light"]), "big light");
  assert.equal(lightToSay(["party lamp", "printer light", "shelf"]), "lights");
  assert.equal(filled("Put the wall on the {tv} TV", { light: null, tv: "x".repeat(40), app: null }), null);
});

test("what he'd put on the wall is only offered while the hub takes cards, and a page only while it takes his pages", async () => {
  const makes = async (without: HubNeed[]) => { const page = await read(parts({ hub: async () => new Set(every.filter((need) => !without.includes(need))) })); return [body(page, "makeme").big, ...draw(page, "makeme").tiles.map((tile) => tile.head)]; };
  assert.deepEqual(await makes([]), ["A new page", "A page", "A chart", "A picture", "A list", "A plan", "A part"]);
  assert.deepEqual(await makes(["pages"]), ["Something new", "A chart", "A picture", "A list", "A plan", "A part"]);
  assert.deepEqual(await makes(["canvas", "pages"]), ["Something new", "A list", "A part"]);
  const without = await read(parts({ hub: async () => new Set(every.filter((need) => need !== "canvas" && need !== "pages")) }));
  assert.deepEqual([body(without, "findout").sub, body(without, "makeme").sub], ["He’ll look it up if he needs to.", "Ask, and he’ll make it."], "nothing's said to go on the wall when it can't");
});

test("waiting to hear what he can do never says the hub has only just started, since it may not have", () => {
  assert.doesNotMatch(soonWords, /just started/);
});
