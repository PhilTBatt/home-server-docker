import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy } from "./manner.js";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import { pagePutUp, hubOffNote, pagePrivateSay, pageShownSay, type WallPageWords } from "./code-words.js";
import { cantOpenSay, notPointingSay, openPointed, readWandState, wandFailedSay } from "./wand.js";

const token = "h".repeat(40);
const signal = new AbortController().signal;
const stillOpen = new Set<() => Promise<void>>();

afterEach(async () => {
  for (const close of [...stillOpen]) await close();
  stillOpen.clear();
});

const pages: WallPageWords[] = [
  { id: "server", title: "The server", say: ["show me the server"], private: false },
  { id: "deals", title: "Deals", say: ["show me the deals"], private: true },
];

type Asked = { method?: string; url?: string; authorization?: string; body: string };

async function standInHub(answer: (request: IncomingMessage) => { status: number; body: unknown }) {
  const asked: Asked[] = [];
  const server: Server = createServer((request, response) => {
    let body = "";
    request.on("data", (piece) => (body += String(piece)));
    request.on("end", () => {
      asked.push({ method: request.method, url: request.url, authorization: request.headers.authorization, body });
      const reply = answer(request);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  stillOpen.add(() => {
    server.closeAllConnections();
    return new Promise<void>((resolve) => server.close(() => resolve()));
  });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked };
}

function wandHub(pointing: unknown, opened: { status: number; body: unknown } = { status: 200, body: { page: "server" } }) {
  return standInHub((request) => (request.url === "/wand/state" ? { status: 200, body: { pointing, open: null } } : opened));
}

test("open that asks the wand what's pointed at with the hub's token, then opens that page by the wand", async () => {
  const hub = await wandHub({ kind: "item", key: "server", title: "The server" });
  assert.deepEqual(await openPointed(token, pages, false, signal, hub.url), { say: pageShownSay, did: pagePutUp("server") });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization, one.body]), [
    ["GET", "/wand/state", `Bearer ${token}`, ""],
    ["POST", "/wall/page", `Bearer ${token}`, JSON.stringify({ page: "server", by: "wand" })],
  ]);
  const card = await wandHub({ kind: "card", key: "server", title: "The server" });
  assert.deepEqual(await openPointed(token, pages, false, signal, card.url), { say: pageShownSay, did: pagePutUp("server") }, "a card opens its page too");
});

test("open that at a place along the top opens that place's first page, at a picture tile its page, and at the count your inbox", async () => {
  const named = [...pages, { ...pages[0], id: "train", title: "Next train", private: false }, { ...pages[0], id: "inbox", title: "Inbox", private: true }];
  for (const [pointing, page] of [
    [{ kind: "place", key: "travel", title: "Travel" }, "train"],
    [{ kind: "page", key: "server", title: "The server" }, "server"],
    [{ kind: "mail", key: "mail", title: "Your inbox" }, "inbox"],
  ] as const) {
    const hub = await wandHub(pointing, { status: 200, body: { page } });
    await openPointed(token, named, false, signal, hub.url);
    assert.deepEqual(hub.asked.map((one) => one.body), ["", JSON.stringify({ page, by: "wand" })], pointing.kind);
  }
  const home = await wandHub({ kind: "place", key: "home", title: "Home" });
  assert.deepEqual(await openPointed(token, named, false, signal, home.url), { say: cantOpenSay }, "Home isn't a page to open");
  const kept = await wandHub({ kind: "mail", key: "mail", title: "Your inbox" });
  assert.deepEqual(await openPointed(token, named, true, signal, kept.url), { say: pagePrivateSay }, "and a guest is kept out of the inbox");
});

test("with nothing pointed at he says so, and opens nothing", async () => {
  const hub = await wandHub(null);
  assert.deepEqual(await openPointed(token, pages, false, signal, hub.url), { say: notPointingSay });
  assert.deepEqual(hub.asked.map((one) => one.url), ["/wand/state"]);
});

test("a firefly, or an item that isn't one of the wall's pages, can't be opened, and nothing is asked of the wall", async () => {
  for (const pointing of [{ kind: "firefly", key: "server", title: "A firefly" }, { kind: "item", key: "weather", title: "Weather" }, { kind: "spot", key: "server", title: "Something on this page" }, { kind: "more", key: "server", title: "The page's own button" }, { kind: "tab", key: "outside", title: "Outside" }]) {
    const hub = await wandHub(pointing);
    assert.deepEqual(await openPointed(token, pages, false, signal, hub.url), { say: cantOpenSay }, pointing.kind);
    assert.deepEqual(hub.asked.map((one) => one.url), ["/wand/state"]);
  }
  const unread = await wandHub({ kind: "item", key: "server", title: "The server" });
  assert.deepEqual(await openPointed(token, null, false, signal, unread.url), { say: cantOpenSay }, "with the page list not read yet, nothing opens");
});

test("in a guest chat a private page stays shut without asking the wall; an open one opens as usual", async () => {
  const hub = await wandHub({ kind: "item", key: "deals", title: "Deals" });
  assert.deepEqual(await openPointed(token, pages, true, signal, hub.url), { say: pagePrivateSay });
  assert.deepEqual(hub.asked.map((one) => one.url), ["/wand/state"]);
  const open = await wandHub({ kind: "item", key: "server", title: "The server" });
  assert.deepEqual(await openPointed(token, pages, true, signal, open.url), { say: pageShownSay, did: pagePutUp("server") });
  const refused = await wandHub({ kind: "item", key: "deals", title: "Deals" }, { status: 403, body: { error: "That page is private" } });
  assert.deepEqual(await openPointed(token, pages, false, signal, refused.url), { say: pagePrivateSay }, "the hub's own refusal is the second guard");
});

test("with the hub's WAND off the words aren't his to answer, so they go on like any question; with no token, a refusal, a bad answer or no hub he says he couldn't ask", async () => {
  const off = await standInHub(() => ({ status: 404, body: { error: "The wand is switched off" } }));
  assert.deepEqual(await openPointed(token, pages, false, signal, off.url), "wand off");
  assert.deepEqual(off.asked.map((one) => one.url), ["/wand/state"]);
  assert.deepEqual(await openPointed(null, pages, false, signal, off.url), { say: failed(wandFailedSay, hubToolsOffWhy), note: hubOffNote });
  const broken = await standInHub(() => ({ status: 500, body: { error: "oops\u0007" } }));
  assert.deepEqual(await openPointed(token, pages, false, signal, broken.url), { say: failed(wandFailedSay, hubErrorWhy), note: "the hub said: oops " });
  const bad = await wandHub({ kind: "item", key: "Server!", title: "The server" });
  assert.deepEqual(await openPointed(token, pages, false, signal, bad.url), { say: failed(wandFailedSay, hubOddWhy), note: "the hub's answer about the wand couldn't be read" });
  assert.deepEqual(bad.asked.map((one) => one.url), ["/wand/state"]);
  assert.deepEqual(await openPointed(token, pages, false, signal, "http://127.0.0.1:1"), { say: failed(wandFailedSay, hubSilentWhy), note: "couldn't reach the hub: fetch failed" });
});

test("the wand's state is read strictly", () => {
  assert.deepEqual(readWandState({ pointing: null, open: null }), { pointing: null });
  assert.deepEqual(readWandState({ pointing: { kind: "item", key: "server", title: " The\u200b server " } }), { pointing: { kind: "item", key: "server", title: "The server" } });
  for (const bad of [{}, { pointing: "server" }, { pointing: { kind: "none", key: null, title: "x" } }, { pointing: { kind: "item", key: "a b", title: "x" } }, { pointing: { kind: "item", key: "a", title: "" } }, { pointing: [] }]) assert.equal(readWandState(bad as Record<string, unknown>), null, JSON.stringify(bad));
});
