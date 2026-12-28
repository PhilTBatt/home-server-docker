import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { bareTabIn, codeWordIn, fewStationsSay, mostWallPages, movePage, nextTabWords, noOtherTabSay, notRingingSay, openWallPage, pagePutUp, plainTitle, previousTabWords, readWallPages, tabsToSay, tabTitlesTaken, wallNamed, wallNames, wallPageNow, type WallPageWords } from "./code-words.js";
import { withTabs } from "./live-facts.js";
import { matchers, phrases, type MatcherName } from "./phrases.js";
import { pinWordIn } from "./pin-words.js";
import { hubSource } from "./stand-in-source.js";
import { moreWordIn, openPageFor, pageAsked } from "./voice-more.js";

type Named = { id: string; title: string; say: readonly string[]; listed?: false };
type Tab = Named & { of?: string; bare?: readonly string[] };
type Parts = Record<string, () => Promise<unknown>>;

const { wallPages } = await hubSource<{ wallPages: Named[] }>("modules/wall/pages.ts");
const { listedTabs } = await hubSource<{ listedTabs(page: string, parts: Parts, isShut: (page: string, tab: string, name: string) => boolean): (Tab & { private: boolean })[] }>("modules/wall/places.ts");
const { folderPages } = await hubSource<{ folderPages(): Named[] }>("modules/wall/folders.ts");

const everything = new Proxy({} as Parts, { get: () => async () => null });
const open = (page: Named) => ({ id: page.id, title: page.title, say: page.say, private: false });
const hubPages = [
  ...wallPages.map((page) => ({ ...open(page), listed: page.listed !== false, tabs: listedTabs(page.id, everything, () => false) })),
  { id: "phone", title: "Where's my phone?", say: ["show me the phone"], private: false, listed: false, tabs: [] },
  ...folderPages().map((page) => ({ ...open(page), listed: false })),
];
const sent = JSON.parse(JSON.stringify({ pages: hubPages, seconds: 120 })) as { pages: (Tab & { private: boolean; tabs?: Tab[] })[] };
const pages = readWallPages(sent) as WallPageWords[];
const names = wallNames(pages);
const signal = new AbortController().signal;
const token = "h".repeat(40);
const servers: Server[] = [];
after(() => servers.forEach((server) => server.close()));

async function hub(answer: (url: string, body: string) => { status: number; body: unknown }) {
  const asked: { url: string; body: string }[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (piece) => (body += String(piece)));
    request.on("end", () => {
      asked.push({ url: request.url ?? "", body });
      const reply = answer(request.url ?? "", body);
      response.writeHead(reply.status, { "content-type": "application/json", connection: "close" });
      response.end(JSON.stringify(reply.body));
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked };
}

const chat = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
function callsOf(name: string): string[] {
  const start = chat.indexOf(`function ${name}(`);
  const body = chat.slice(start, chat.indexOf("\n}\n", start));
  return [...body.matchAll(/\b((?:\w+\.)?(?!on[A-Z])[a-z]\w*(?:In|Of|Or|Word)|answerTo\w+)\(/g)].map((found) => found[1]);
}
const inTurn = [...callsOf("heardOrNot"), ...callsOf("routeHeard")];
const before = [...new Set(inTurn.slice(0, inTurn.indexOf("codeWordIn")))].filter((name): name is MatcherName => Object.hasOwn(matchers, name));
const caught = (name: MatcherName, said: string) => (matchers[name] as { run(said: string): { kind: string } | null }).run(said);

test("the hub's real page list passes every one of his limits, whole: no page, tab or word of it is dropped, with room left for the pages Phil keeps and his projects", () => {
  assert.ok(pages !== null, "one bad page and he throws the whole list away");
  assert.ok(pages.length + 12 + 12 <= mostWallPages, String(pages.length));
  assert.equal(pages.length, sent.pages.length);
  for (const [at, page] of sent.pages.entries()) {
    const { id, title, say, private: hidden } = page;
    assert.deepEqual({ id, title, say, private: hidden }, { id: pages[at].id, title: pages[at].title, say: pages[at].say, private: pages[at].private });
    assert.deepEqual(pages[at].tabs ?? [], page.tabs ?? [], `${page.id}: a tab breaks one of his limits`);
  }
  assert.ok(pages.some((page) => page.listed === false) && pages.some((page) => page.listed === undefined));
  assert.equal(new Set(names.map((one) => one.id)).size, names.length, "every name is one thing");
});

test("every line the hub gives a page or a tab opens exactly that one, said on its own, with his name, or with on the wall after it", () => {
  const wrong = names.flatMap((one) => one.say.flatMap((said) => [said, `Jarvis, ${said}.`, `Can you ${said} on the wall, please?`].flatMap((words) => {
    const word = codeWordIn(words, true, true, true, pages, true, true, true);
    return word?.kind === "page" && word.id === one.id ? [] : [`${one.id}: ${words}: ${JSON.stringify(word)}`];
  })));
  assert.deepEqual(wrong, []);
  assert.ok(names.flatMap((one) => one.say).length > 200);
});

test("nothing he listens for before the pages takes any of those lines first", () => {
  assert.ok(before.length > 30 && before.includes("designWordIn") && before.includes("modelWordIn"), before.join());
  const taken = names.flatMap((one) => one.say.flatMap((said) => before.filter((name) => caught(name, said) !== null).map((name) => `${one.id}: ${said}: ${name}`)));
  assert.deepEqual(taken, []);
});

test("the names he has now go where the hub says: mum, the phone, the month, a day and what's blocked", () => {
  for (const [said, id] of [["Show mum.", "ask"], ["Show me the phone.", "phone"], ["Show me the month", "month"], ["What's on Wednesday?", "wednesday"], ["What's blocked?", "blocked"], ["Show me the memory", "memory"], ["Goodnight.", "goodnight"], ["Show me my circuit", "circuit"], ["Tomorrow's weather", "tomorrow"], ["Show me tomorrow", "goodnight"]]) {
    assert.deepEqual(codeWordIn(said, true, true, true, pages, true, true, true), { kind: "page", id }, said);
  }
  for (const said of ["Find my phone", "Where's my phone?"]) assert.deepEqual(codeWordIn(said, true, true, true, pages, true, true, true), { kind: "phone" }, said);
  for (const [said, what] of [["next one", "next"], ["next", "next"], ["the one before", "back"], ["carry on", "go on"], ["stop", "stop"]]) {
    const word = codeWordIn(said, true, true, true, pages, true, true, true);
    assert.deepEqual([word?.kind, word?.kind === "show control" ? word.what : null], ["show control", what], said);
  }
  assert.deepEqual(moreWordIn("next song", { pages, music: true }), { kind: "music", what: "next" });
});

test("a hub from before tabs is read as it was, and a tab he can't read is left out without losing the rest", () => {
  const old = { id: "memory", title: "Memory", say: ["show me the memory"], private: true };
  assert.deepEqual(readWallPages({ pages: [old] }), [old]);
  const tab = { id: "month", title: "Month", say: ["show me the month"], private: false };
  const read = (tabs: unknown) => readWallPages({ pages: [{ ...old, tabs }] })?.[0].tabs;
  assert.deepEqual(read([tab, null, { ...tab, id: "Bad" }, { ...tab, say: "x" }, { ...tab, title: "" }, "x"]), [tab]);
  assert.deepEqual(read([{ ...tab, bare: ["the next one", "<b>", 4], of: "calendar" }, { ...tab, bare: "x", of: "NO" }]), [{ ...tab, of: "calendar", bare: ["the next one"] }, tab]);
  assert.equal(read("x"), undefined);
  assert.equal(read([]), undefined);
  assert.deepEqual(codeWordIn("show me the memory", true, true, true, [old]), { kind: "page", id: "memory" });
});

test("a page or a tab can be asked for by its name for a while or kept up, and an old phrase still means what it did", () => {
  const more = (said: string) => moreWordIn(said, { pages, music: true });
  assert.deepEqual(more("show me the memory for ten minutes"), { kind: "page for", id: "memory", seconds: 600 });
  assert.deepEqual(more("open the moon for a minute then go back"), { kind: "page for", id: "moon", seconds: 60 });
  assert.deepEqual(more("show me my reminders for 30 seconds"), { kind: "page for", id: "reminder", seconds: 30 });
  assert.deepEqual(more("show me the weather for a minute"), { kind: "page for", id: "weather", seconds: 60 });
  assert.equal(more("the memory for ten minutes"), null, "without show me it may be a question");
  assert.deepEqual(pinWordIn("keep the memory up", pages, true), { kind: "keep", page: "memory" });
  assert.deepEqual(pinWordIn("keep the space station up for an hour", pages, true), { kind: "for", page: "spacestation", minutes: 60 });
  for (const [said, id] of [["show me the week", "calendar"], ["show me tomorrow", "goodnight"], ["show me the city", "server"], ["show me the diagram", "traindiagram"]]) assert.equal(pageAsked(said, pages), id, said);
  assert.equal(pageAsked("show me your train", pages), null);
  const wrong = names.flatMap((one) => one.say.filter((said) => pageAsked(said, pages) !== one.id).map((said) => `${one.id}: ${said}`));
  assert.deepEqual(wrong, []);
  const twice = pages.slice(0, 1).concat({ id: "one", title: "One", say: [], private: false, tabs: [{ id: "onea", title: "Everything else", say: [], private: false }] }, { id: "two", title: "Two", say: [], private: false, tabs: [{ id: "twoa", title: "Everything else", say: [], private: false }] });
  assert.equal(pageAsked("show me everything else", twice), null, "a name two pages use on their tabs opens neither");
});

test("a tab's name on its own goes only to the open page's own tab, as the whole of what's said, never as a question", () => {
  for (const page of pages) for (const tab of page.tabs ?? []) for (const said of [tab.title, `${tab.title}, please.`, ...(tab.bare ?? [])]) {
    if (/\?$/.test(tab.title)) continue;
    const got = bareTabIn(said, pages, page.id);
    if (tabTitlesTaken.includes(plainTitle(tab.title))) assert.equal(got, null, said);
    else assert.equal(got, tab.id, `${page.id}: ${said}`);
  }
  assert.equal(bareTabIn("Tonight", pages, "weather"), "tonight");
  assert.equal(bareTabIn("Tonight", pages, "sky"), "sky");
  assert.equal(bareTabIn("the next one", pages, "train"), "nexttrains");
  assert.equal(bareTabIn("the moon", pages, "sky"), "moon");
  for (const [said, page] of [["the moon", "weather"], ["the next one", "weather"], ["the moon", "home"], ["Tonight?", "weather"], ["what's on tonight", "weather"], ["I'm out tonight", "weather"], ["We saw the film. Tonight.", "weather"]]) assert.equal(bareTabIn(said, pages, page), null, `${said} with ${page} open`);
  assert.equal(bareTabIn("tonight", null, "weather"), null);
});

test("where a tab's name already means something to him, the old meaning is what he takes: only these do", () => {
  const all = [...new Set(names.map((one) => one.title).concat(names.flatMap((one) => (one as { bare?: string[] }).bare ?? [])))];
  const tabs = pages.flatMap((page) => (page.tabs ?? []).filter((tab) => !tabTitlesTaken.includes(plainTitle(tab.title))).flatMap((tab) => [tab.title, ...(tab.bare ?? [])]));
  assert.ok(all.length > 60);
  const others = [...new Set(inTurn)].filter((name): name is MatcherName => Object.hasOwn(matchers, name) && name !== "openTabOf" && name !== "codeWordIn");
  const taken = [...new Set(tabs.flatMap((said) => others.filter((name) => caught(name, said) !== null).map((name) => `${said}: ${name}`)))].sort();
  assert.deepEqual(taken, ["Carry on: bench.wordIn", "Carry on: moreNewsIn", "Tomorrow: dayAnswerOf", "What's new: whatsNewIn"]);
  const words = tabs.flatMap((said) => { const word = codeWordIn(said, true, true, true, pages, true, true, true); return word === null || word.kind === "page" ? [] : [`${said}: ${word.kind}`]; });
  assert.deepEqual(words, ["Carry on: show control"]);
});

test("the tiny AI opens however its letters are written, for a while, kept up or by its name with How Jarvis works open, and a question about it is still a question", () => {
  for (const said of ["Show me the tiny AI.", "Show me the tiny A.I.", "Jarvis, show me the tiny AI on the wall please", "Put the tiny AI on the TV", "Show me how the tiny AI thinks"]) assert.deepEqual(codeWordIn(said, true, true, true, pages, true, true, true), { kind: "page", id: "tiny" }, said);
  assert.deepEqual(moreWordIn("show me the tiny AI for ten minutes", { pages, music: true }), { kind: "page for", id: "tiny", seconds: 600 });
  for (const said of ["keep the tiny AI up", "leave the tiny AI up"]) assert.deepEqual(pinWordIn(said, pages, true), { kind: "keep", page: "tiny" }, said);
  assert.deepEqual(pinWordIn("keep the tiny AI up for an hour", pages, true), { kind: "for", page: "tiny", minutes: 60 });
  assert.equal(bareTabIn("The tiny AI", pages, "how"), "tiny");
  assert.deepEqual([bareTabIn("The tiny AI", pages, "server"), codeWordIn("How does the tiny AI work?", true, true, true, pages, true, true, true)], [null, null]);
});

test("next tab and previous tab move the wall's tab with or without the trackpad's switch, and are never a question", async () => {
  for (const [words, move] of [[nextTabWords, "nexttab"], [previousTabWords, "previoustab"]] as const) {
    for (const said of words) for (const moves of [true, false]) assert.deepEqual(codeWordIn(`${said}, please.`, true, true, true, pages, true, true, moves), { kind: "page move", move }, said);
    assert.equal(codeWordIn(`${words[0]}?`, true, true, true, pages, true, true, true), null);
    assert.equal(codeWordIn(words[0], true, true, true, null, true, true, true), null, "nothing without the wall");
    for (const said of words) for (const name of before) assert.equal(caught(name, said), null, `${said}: ${name}`);
  }
  const moved = await hub(() => ({ status: 200, body: { move: "nexttab", phrase: "next-tab", open: "server", tab: "memory", seconds: 120, title: "Memory" } }));
  assert.deepEqual(await movePage(token, "nexttab", signal, moved.url), { say: "Memory." });
  assert.deepEqual(moved.asked, [{ url: "/wall/page/move", body: JSON.stringify({ move: "nexttab", by: "words" }) }]);
  const alone = await hub(() => ({ status: 409, body: { error: "There's no other tab here to move to" } }));
  assert.deepEqual(await movePage(token, "previoustab", signal, alone.url), { say: noOtherTabSay });
  for (const status of [400, 404]) {
    const old = await hub(() => ({ status, body: { error: "The trackpad is switched off: set WALL_TRACKPAD to on in api/.env" } }));
    assert.match((await movePage(token, "nexttab", signal, old.url)).say, /The hub needs updating first/);
  }
});

test("a tab opens by its id and is put back by it, and the phone's page says what to say when nothing is ringing", async () => {
  const opened = await hub(() => ({ status: 200, body: { open: "memory", seconds: 120 } }));
  assert.deepEqual((await openWallPage(token, "memory", signal, opened.url)).did, pagePutUp("memory"));
  assert.deepEqual(pagePutUp("memory").undo.kind === "hub" ? pagePutUp("memory").undo : null, { kind: "hub", steps: [{ method: "POST", path: "/wall/page/back", body: { by: "words", only: "memory" } }], say: "Back to the main page.", lastsMs: pagePutUp("memory").undo.lastsMs });
  const silent = await hub(() => ({ status: 409, body: { error: "It isn't ringing. Say find my phone" } }));
  assert.deepEqual(await openWallPage(token, "phone", signal, silent.url), { say: notRingingSay });
  assert.deepEqual(await openPageFor(token, "phone", 60, signal, silent.url), { say: notRingingSay });
  const few = await hub(() => ({ status: 404, body: { error: "You haven't picked that many stations: press the star under a station's board on your phone" } }));
  assert.deepEqual(await openWallPage(token, "stationfour", signal, few.url), { say: fewStationsSay });
  assert.deepEqual(await openPageFor(token, "stationfour", 60, signal, few.url), { say: fewStationsSay });
  const ringing = await hub(() => ({ status: 200, body: { open: "phone", seconds: 10 } }));
  assert.deepEqual(await openWallPage(token, "phone", signal, ringing.url), { say: "It's on the wall." }, "nothing to undo: it goes by itself");
  const binned = await hub(() => ({ status: 409, body: { error: "That page is in the bin" } }));
  assert.match((await openWallPage(token, "server", signal, binned.url)).say, /couldn't put that on the wall/);
});

test("which page is open is read from the hub with his token, and anything odd is nothing open", async () => {
  const showing = await hub(() => ({ status: 200, body: { page: { id: "weather", title: "Weather", folder: null, about: null, private: false, tab: { id: "tonight", title: "Tonight" } }, guest: false } }));
  assert.equal(await wallPageNow(token, signal, showing.url), "weather");
  assert.deepEqual(showing.asked.map((one) => one.url), ["/wall/looking"]);
  assert.equal(await wallPageNow(null, signal, showing.url), null);
  for (const reply of [{ status: 200, body: { page: null } }, { status: 200, body: { page: { id: "Not One" } } }, { status: 200, body: {} }, { status: 404, body: { page: { id: "weather" } } }]) assert.equal(await wallPageNow(token, signal, (await hub(() => reply)).url), null);
  assert.equal(await wallPageNow(token, signal, "http://127.0.0.1:9"), null);
});

test("Claude is told each page with its tabs in a short list, by the names the hub opens them by", () => {
  const tabs = tabsToSay(pages);
  assert.deepEqual(tabs.server, ["health", "memory", "network", "growth", "code", "blocked"]);
  assert.equal(withTabs("server", tabs.server), "server (health, memory, network, growth, code, blocked)");
  assert.equal(withTabs("calendar", tabs.calendar), "calendar (month, reminder, monday to sunday)");
  assert.equal(withTabs("mail", tabs.mail ?? []), "mail");
  for (const [page, ids] of Object.entries(tabs)) for (const id of ids) assert.ok(wallNamed(pages, id) !== undefined && page !== id);
  assert.ok(pages.map((page) => withTabs(page.id, tabs[page.id] ?? [])).join(", ").length < 1_000);
  assert.deepEqual(tabsToSay(null), {});
  assert.ok(phrases.some((phrase) => phrase.id === "next-tab") && phrases.some((phrase) => phrase.id === "tab-name"));
});

test("a page's first tab can be asked for by its own words, and puts the page itself up", () => {
  for (const page of pages) {
    const own = page.tabs?.find((tab) => tab.id === page.id);
    for (const say of own?.say ?? []) assert.deepEqual(codeWordIn(say, true, true, true, pages), { kind: "page", id: page.id }, say);
  }
  assert.deepEqual(codeWordIn("Show me the robots learning to walk.", true, true, true, pages), { kind: "page", id: "robots" });
  assert.equal(names.filter((one) => one.id === "robots").length, 1);
});
