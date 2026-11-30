import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { codeWordIn, backWords, keepWords, neverMindWords, trainWords } from "./code-words.js";
import { controlSlideshow, gapSaid, goOnWords, nextWords, nothingToShowSay, pauseWords, previousWords, setsOffNote, slideshowIn, startSlideshow, stayWords, stopWords } from "./show-words.js";

const pages = [{ id: "network", title: "The network", say: ["show me the network"], private: false }, { id: "projects", title: "Your projects", say: ["show me my projects", "show me the projects"], private: false }];
const said = (text: string) => codeWordIn(text, false, false, false, pages, false, true);
const closers: (() => Promise<void>)[] = [];
after(async () => {
  for (const close of closers) await close();
});

test("a set by name starts a slideshow, with a gap in seconds or minutes, two sets at once, and shuffled when asked", () => {
  assert.deepEqual(said("Hey Jarvis, display some of the cool visual pages for me with about 20 seconds between each one."), { kind: "slideshow", sets: ["visual"], gapSeconds: 20, shuffled: false });
  assert.deepEqual(said("Hey Jarvis, display some data/network pages for me."), { kind: "slideshow", sets: ["data", "network"], gapSeconds: null, shuffled: false });
  assert.deepEqual(said("Show me network stuff."), { kind: "slideshow", sets: ["network"], gapSeconds: null, shuffled: false });
  assert.deepEqual(said("Show me cool stuff"), { kind: "slideshow", sets: ["visual"], gapSeconds: null, shuffled: false });
  assert.deepEqual(said("show me the numbers every 30 seconds"), { kind: "slideshow", sets: ["data"], gapSeconds: 30, shuffled: false });
  assert.deepEqual(said("Can you show me project stuff every minute, shuffled?"), { kind: "slideshow", sets: ["projects"], gapSeconds: 60, shuffled: true });
  assert.deepEqual(said("Show me what's on."), { kind: "slideshow", sets: ["plans"], gapSeconds: null, shuffled: false });
  assert.deepEqual(said("put up the people and plans pages with two minutes between them"), { kind: "slideshow", sets: ["plans"], gapSeconds: 120, shuffled: false });
  assert.deepEqual(said("display some network and data pages at about fifteen seconds each in random order"), { kind: "slideshow", sets: ["network", "data"], gapSeconds: 15, shuffled: true });
  assert.deepEqual(slideshowIn("show me some network pages"), { kind: "slideshow", sets: ["network"], gapSeconds: null, shuffled: false });
});

test("the board's words for each set start that set", () => {
  for (const [words, set] of [["show me cool stuff", "visual"], ["show me some cool visual pages", "visual"], ["show me the numbers", "data"], ["show me some data pages", "data"], ["show me network stuff", "network"], ["show me some network pages", "network"], ["show me project stuff", "projects"], ["show me some project pages", "projects"], ["show me what's on", "plans"], ["show me some people and plans pages", "plans"]] as const) {
    assert.deepEqual(slideshowIn(words)?.kind === "slideshow" ? (slideshowIn(words) as { sets: string[] }).sets : null, [set], words);
  }
});

test("a page's own words still open the page, and nothing is a set while page sets are off", () => {
  assert.deepEqual(said("Show me the network."), { kind: "page", id: "network" });
  assert.deepEqual(said("Show me the projects."), { kind: "page", id: "projects" });
  assert.equal(codeWordIn("Show me network stuff.", false, false, false, pages, false, false), null);
  assert.equal(codeWordIn("Next.", false, false, false, pages, false, false), null);
  assert.equal(codeWordIn("Show me network stuff.", false, false, false, null, false, true), null, "page sets come with the wall's pages");
  for (const words of ["play some cool stuff", "show me how the network works", "what's the data say", "show me cool stuff from yesterday"]) assert.equal(slideshowIn(words), null, words);
});

test("the controls are fixed phrasings, never questions, and take nothing from the other code words", () => {
  assert.deepEqual(said("Next."), { kind: "show control", what: "next" });
  assert.deepEqual(said("Previous one, please."), { kind: "show control", what: "back" });
  assert.deepEqual(said("Pause the slideshow."), { kind: "show control", what: "pause" });
  assert.deepEqual(said("Stay on this one."), { kind: "show control", what: "stay" });
  assert.deepEqual(said("Carry on."), { kind: "show control", what: "go on" });
  assert.deepEqual(said("Stop."), { kind: "show control", what: "stop" });
  assert.deepEqual(said("Back."), { kind: "back" }, "back stays back: the chat asks the show first");
  assert.equal(said("Next?"), null);
  assert.equal(said("Stop?"), null);
  assert.deepEqual(said("Stop listening."), { kind: "stop listening" });
  const controls = [...nextWords, ...previousWords, ...pauseWords, ...stayWords, ...goOnWords, ...stopWords];
  assert.equal(new Set(controls).size, controls.length);
  for (const words of controls) assert.ok(![...backWords, ...keepWords, ...neverMindWords, ...trainWords].includes(words), words);
});

test("gaps are said in seconds or minutes", () => {
  assert.equal(gapSaid(20), "20 seconds");
  assert.equal(gapSaid(60), "a minute");
  assert.equal(gapSaid(120), "2 minutes");
  assert.equal(gapSaid(90), "90 seconds");
});

async function hub(answer: (path: string, body: string) => { status: number; body: unknown }) {
  const asked: { path?: string; body: string; authorization?: string }[] = [];
  const server: Server = createServer((request, response) => {
    let body = "";
    request.on("data", (piece) => (body += String(piece)));
    request.on("end", () => {
      asked.push({ path: request.url, body, authorization: request.headers.authorization });
      const reply = answer(request.url ?? "", body);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  closers.push(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(() => resolve()));
  });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked };
}

const token = "h".repeat(40);
const signal = new AbortController().signal;

test("starting a show posts the sets, the gap and the order as words, and says the hub's own count and gap", async () => {
  const on = await hub(() => ({ status: 200, body: { show: { name: "Network", count: 4, gapSeconds: 5, page: { title: "The network" } } } }));
  assert.deepEqual(await startSlideshow(token, { kind: "slideshow", sets: ["network"], gapSeconds: 2, shuffled: true }, signal, on.url), { say: "Here's the Network set, 4 pages, 5 seconds apart." });
  assert.deepEqual(on.asked.map((one) => [one.path, JSON.parse(one.body), one.authorization]), [["/wall/show", { sets: ["network"], gapSeconds: 2, order: "shuffled", by: "words" }, `Bearer ${token}`]]);
  await startSlideshow(token, { kind: "slideshow", sets: ["data"], gapSeconds: null, shuffled: false }, signal, on.url);
  assert.deepEqual(JSON.parse(on.asked[1].body), { sets: ["data"], by: "words" });
  const none = await hub(() => ({ status: 409, body: { error: "nothing" } }));
  assert.deepEqual(await startSlideshow(token, { kind: "slideshow", sets: ["data"], gapSeconds: null, shuffled: false }, signal, none.url), { say: nothingToShowSay });
  const off = await hub(() => ({ status: 404, body: { error: "off" } }));
  assert.deepEqual(await startSlideshow(token, { kind: "slideshow", sets: ["data"], gapSeconds: null, shuffled: false }, signal, off.url), { say: "I couldn't start the slideshow.", note: setsOffNote });
});

test("a control posts what to do, says the new page's title, and gives no show back when none runs so the chat can pass it on", async () => {
  const on = await hub((_path, body) => ({ status: 200, body: JSON.parse(body).do === "stop" ? { ended: true } : { show: { page: { title: "What's out there?" } } } }));
  assert.deepEqual(await controlSlideshow(token, "next", signal, on.url), { say: "What's out there?" });
  assert.deepEqual(await controlSlideshow(token, "pause", signal, on.url), { say: "Paused." });
  assert.deepEqual(await controlSlideshow(token, "stay", signal, on.url), { say: "I'll stay on this one." });
  assert.deepEqual(await controlSlideshow(token, "go on", signal, on.url), { say: "Carrying on." });
  assert.deepEqual(await controlSlideshow(token, "stop", signal, on.url), { say: "Show over, back to the main page." });
  assert.deepEqual(JSON.parse(on.asked[0].body), { do: "next", by: "words" });
  const none = await hub(() => ({ status: 409, body: { error: "No slideshow is running" } }));
  assert.equal(await controlSlideshow(token, "next", signal, none.url), "no show");
  assert.equal(await controlSlideshow(null, "next", signal, none.url), "no show");
});

test("a control that fails, from the hub or the network, gives no show back so the words go on to Claude, unless it was stop, which says it couldn't", async () => {
  const broken = await hub(() => ({ status: 500, body: { error: "broken" } }));
  for (const what of ["next", "back", "pause", "stay", "go on"] as const) assert.equal(await controlSlideshow(token, what, signal, broken.url), "no show", what);
  const stopped = await controlSlideshow(token, "stop", signal, broken.url);
  assert.equal(stopped === "no show" ? stopped : stopped.say, "I couldn't reach the slideshow.", "stop says it failed");
  assert.equal(await controlSlideshow(token, "next", signal, "http://127.0.0.1:9"), "no show");
  const unreached = await controlSlideshow(token, "stop", signal, "http://127.0.0.1:9");
  assert.equal(unreached === "no show" ? unreached : unreached.say, "I couldn't reach the slideshow.");
});

test("JARVIS_PAGE_SETS is off by default, words needs the wall's page words, on needs JARVIS_WALL_PAGES=on, and it's told to the hub with his other switches", async () => {
  const { readConfig } = await import("./config.js");
  const { switchesOf } = await import("./switches.js");
  const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off", JARVIS_HUB_TOOLS: "on", API_TOKEN: "a-token" };
  assert.equal("pageSets" in readConfig(base), false);
  assert.equal("pageSets" in readConfig({ ...base, JARVIS_PAGE_SETS: "off" }), false);
  assert.equal(readConfig({ ...base, JARVIS_WALL_PAGES: "words", JARVIS_PAGE_SETS: "words" }).pageSets, "words");
  assert.equal(readConfig({ ...base, JARVIS_WALL_PAGES: "on", JARVIS_PAGE_SETS: "on" }).pageSets, "on");
  assert.throws(() => readConfig({ ...base, JARVIS_PAGE_SETS: "words" }), /JARVIS_PAGE_SETS is words, but slideshows are pages on the wall/);
  assert.throws(() => readConfig({ ...base, JARVIS_WALL_PAGES: "words", JARVIS_PAGE_SETS: "on" }), /JARVIS_PAGE_SETS is on, but his slideshow tools come with his wall page tool/);
  assert.throws(() => readConfig({ ...base, JARVIS_WALL_PAGES: "on", JARVIS_PAGE_SETS: "yes" }), /JARVIS_PAGE_SETS must be off, words or on/);
  assert.equal(switchesOf(readConfig(base)).JARVIS_PAGE_SETS, "off");
  assert.equal(switchesOf(readConfig({ ...base, JARVIS_WALL_PAGES: "on", JARVIS_PAGE_SETS: "on" })).JARVIS_PAGE_SETS, "on");
});

test("the slideshow tools are his only with page sets on, never ask for a yes, and the sets read is one of his reads", async () => {
  const { actionsEnv, allowedHubTools, hubReadTools, hubServerFor, isHubAction } = await import("./hub-tools.js");
  const base = { ...hubServerFor("t"), wallPages: true };
  assert.ok(!allowedHubTools(base).includes("start_slideshow"));
  assert.deepEqual(actionsEnv(base), { MCP_ACTIONS: "off", MCP_WALL_PAGES: "on" });
  const on = { ...base, pageSets: true };
  assert.ok(allowedHubTools(on).includes("start_slideshow") && allowedHubTools(on).includes("control_slideshow"));
  assert.deepEqual(actionsEnv(on), { MCP_ACTIONS: "off", MCP_WALL_PAGES: "on", MCP_PAGE_SETS: "on" });
  assert.ok(!allowedHubTools({ ...hubServerFor("t"), pageSets: true }).includes("start_slideshow"), "only with his wall pages");
  assert.ok(!isHubAction("start_slideshow") && !isHubAction("control_slideshow"));
  assert.ok(hubReadTools.includes("get_page_sets"));
});

test("live facts tell him about the set words with his voice on, and the tools only with them on", async () => {
  const { liveFacts } = await import("./live-facts.js");
  const input = { voice: "kokoro" as const, ears: "wake" as const, followUp: null, hubTools: true, hubActions: false, codeWordsReachHub: true, trainAlerts: false, brainQuestions: false, clock: false, web: "off" as const, wallPages: "on" as const };
  assert.ok(!liveFacts(input).includes("slideshow"));
  const words = liveFacts({ ...input, pageSets: "words" });
  assert.ok(words.includes("runs a slideshow of the wall's pages") && !words.includes("start_slideshow"));
  const on = liveFacts({ ...input, pageSets: "on" });
  assert.ok(on.includes("start_slideshow") && on.includes("control_slideshow") && on.includes("get_page_sets"));
});
