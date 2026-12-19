import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import { forgetBuiltPage, forgotSay, keepBuiltPage, keptAgainSay, keptNoWordsSay, keptPrivateSay, keptSay, keptTakenSay, keptUnreadableSay, nothingToKeepSay, tooManyKeptSay } from "./built-words.js";
import { builtListed, codeWordIn, keepPageWords, keepWords, type WallPageWords } from "./code-words.js";

const stillOpen = new Set<() => unknown>();

afterEach(async () => {
  const closing = [...stillOpen];
  stillOpen.clear();
  for (const close of closing) await Promise.resolve().then(close).catch(() => {});
});

const token = "h".repeat(40);
const signal = new AbortController().signal;

async function standInHub(answer: (request: IncomingMessage, body: string) => { status: number; body: unknown }) {
  const asked: { method?: string; url?: string; authorization?: string; body: string }[] = [];
  const server: Server = createServer((request, response) => {
    let body = "";
    request.on("data", (piece) => (body += String(piece)));
    request.on("end", () => {
      asked.push({ method: request.method, url: request.url, authorization: request.headers.authorization, body });
      const reply = answer(request, body);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  stillOpen.add(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked };
}

const pages: WallPageWords[] = [
  { id: "server", title: "The server", say: ["show me the server"], private: false },
  { id: "built", title: "The page Jarvis made", say: ["show me the page you made"], private: false },
  { id: "kepta", title: "Tomorrow", say: ["show me the tomorrow page"], private: false },
  { id: "keptb", title: "The weekend", say: ["show me the weekend page"], private: false },
];

test("keep this page is a code word only while the hub lists its built page, and never as a question", () => {
  for (const said of keepWords) assert.deepEqual(codeWordIn(said, false, false, false, pages), { kind: "keep page" }, said);
  for (const said of ["Keep this page, Jarvis.", "Hey Jarvis, keep this page please", "Lovely. Keep this page."]) assert.deepEqual(codeWordIn(said, false, false, false, pages), { kind: "keep page" }, said);
  assert.equal(codeWordIn("Keep this page?", false, false, false, pages), null);
  assert.equal(codeWordIn("keep this page", false, false, false, pages.filter((page) => page.id !== "built")), null);
  assert.equal(codeWordIn("keep this page"), null);
  assert.equal(codeWordIn("keep this page for tomorrow and add the trains", false, false, false, pages), null, "anything more goes to Claude");
});

test("forget the <title> page forgets only a kept page, found by its title's words", () => {
  assert.deepEqual(codeWordIn("Forget the tomorrow page.", false, false, false, pages), { kind: "forget page", id: "kepta" });
  assert.deepEqual(codeWordIn("forget tomorrow page", false, false, false, pages), { kind: "forget page", id: "kepta" });
  assert.deepEqual(codeWordIn("Forget the weekend page", false, false, false, pages), { kind: "forget page", id: "keptb" });
  assert.equal(codeWordIn("forget the server page", false, false, false, pages), null, "a page of the hub's own can't be forgotten");
  assert.equal(codeWordIn("forget the page you made page", false, false, false, pages), null);
  assert.equal(codeWordIn("forget the holiday page", false, false, false, pages), null);
  assert.equal(codeWordIn("forget the tomorrow page?", false, false, false, pages), null);
  assert.deepEqual(codeWordIn("Show me the tomorrow page", false, false, false, pages), { kind: "page", id: "kepta" }, "a kept page opens by its words like any page");
});

test("keeping and forgetting post to the hub with its token and say plainly what happened, never the title", async () => {
  const answers: { status: number; body: unknown }[] = [
    { status: 200, body: { kept: "kepta", title: "Tomorrow", count: 1, replaced: false } },
    { status: 200, body: { kept: "kepta", title: "Tomorrow", count: 1, replaced: true } },
    { status: 409, body: { error: "No page Jarvis made is on the wall just now, so there's nothing to keep" } },
    { status: 409, body: { error: "Twelve pages are kept already: forget one first" } },
    { status: 403, body: { error: "private" } },
    { status: 404, body: { error: "Pages Jarvis builds are switched off: they need WALL_TOKEN in api/.env" } },
    { status: 200, body: { forgot: "kepta", title: "Tomorrow", count: 0 } },
    { status: 404, body: { error: "No kept page has that name" } },
  ];
  const hub = await standInHub(() => answers.shift() ?? { status: 500, body: {} });
  assert.deepEqual(await keepBuiltPage(token, signal, hub.url), { say: keptSay });
  assert.deepEqual(await keepBuiltPage(token, signal, hub.url), { say: keptAgainSay });
  assert.deepEqual(await keepBuiltPage(token, signal, hub.url), { say: nothingToKeepSay });
  assert.deepEqual(await keepBuiltPage(token, signal, hub.url), { say: tooManyKeptSay });
  assert.deepEqual(await keepBuiltPage(token, signal, hub.url), { say: keptPrivateSay });
  assert.deepEqual(await keepBuiltPage(token, signal, hub.url), { say: "I couldn't keep that page. That's switched off in the hub.", note: "the pages Jarvis builds go on the wall, which is off in the hub until it has WALL_TOKEN in api/.env, so set that and restart the hub" });
  assert.deepEqual(await forgetBuiltPage(token, "kepta", signal, hub.url), { say: forgotSay });
  assert.deepEqual(await forgetBuiltPage(token, "kepta", signal, hub.url), { say: "I couldn't forget that page. The hub gave an error.", note: "the hub said: No kept page has that name" });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization, one.body]).slice(0, 1), [["POST", "/wall/built/keep", `Bearer ${token}`, '{"by":"words"}']]);
  assert.deepEqual(hub.asked.at(-1)?.body, '{"id":"kepta"}');
  assert.equal((await keepBuiltPage(null, signal, hub.url)).say, "I couldn't keep that page. My hub tools are off.");
});

test("while the kept pages can't be read Jarvis says so and nothing is kept or forgotten; a title with no words or another kept page's words isn't kept", async () => {
  const unreadable = { status: 503, body: { error: "The kept pages in api/data/wall/built-pages.json couldn't be read, so none was kept or forgotten: put the file right or move it away" } };
  const answers: { status: number; body: unknown }[] = [
    unreadable,
    unreadable,
    { status: 409, body: { error: "That page's title has no words to open it by, so it can't be kept: show it again under a title in words" } },
    { status: 409, body: { error: "Another kept page opens with the same words: forget that one first, or show this one under another title" } },
  ];
  const hub = await standInHub(() => answers.shift() ?? { status: 500, body: {} });
  const note = `the hub said: ${unreadable.body.error}`;
  assert.deepEqual(await keepBuiltPage(token, signal, hub.url), { say: keptUnreadableSay, note });
  assert.deepEqual(await forgetBuiltPage(token, "kepta", signal, hub.url), { say: keptUnreadableSay, note });
  assert.match(keptUnreadableSay, /kept pages couldn't be read/);
  assert.deepEqual(await keepBuiltPage(token, signal, hub.url), { say: keptNoWordsSay });
  assert.deepEqual(await keepBuiltPage(token, signal, hub.url), { say: keptTakenSay });
});

test("the built page being listed is what turns show_cards and the keep words on", () => {
  assert.equal(builtListed(pages), true);
  assert.equal(builtListed(pages.filter((page) => page.id !== "built")), false);
  assert.equal(builtListed(null), false);
  assert.equal(builtListed(undefined), false);
});

test("the page words can be read again straight away after a page is kept or forgotten", async () => {
  let reads = 0;
  const timers: { fn: () => void }[] = [];
  const holder = keepPageWords(async () => (reads++, pages), () => assert.fail("no warning"), { set: ((fn: () => void) => (timers.push({ fn }), { unref() {} })) as unknown as typeof setTimeout, clear: (() => {}) as unknown as typeof clearTimeout });
  await holder.first(signal);
  assert.equal(reads, 1);
  holder.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reads, 2);
  holder.stop();
  holder.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reads, 2, "not once it's stopped");
});
