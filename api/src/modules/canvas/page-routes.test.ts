import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import type { Modes } from "../modes/modes.js";
import { createJarvisDesk, type JarvisDesk } from "../wall/jarvis.js";
import { pageByCardOnly } from "../wall/routes.js";
import { sandboxHeaders } from "./box.js";
import { sandboxPolicy } from "./box-policy.js";
import { createClaudePages, draftKeptMs, keyPattern, type ClaudePages, type Page } from "./claude-pages.js";
import { pageGuard } from "./guard.js";
import { claudePageWallReach, claudePagePrivate, draftReadsJarvis, noDraftToReplace, onlyJarvisReplaces, goneFromBox, guestPagesDesk, claudePagesOff, hubOrigin, noPageShowing, noSuchDraft, noSuchStoredPage, pageAddress, pageBodyBytes, pageForPhoneOnly, pageNotListed, pageNotOnWall, pagePrivateInGuest, jarvisPageLocked, likeForJarvis, likeTakes, noPageLikeThat, pagesFromClaudeCode, pageServeRoute, pageTakesNoMessage, pagesReaders, sandboxOrigin, tooManyPages, tooManyPagesKept, wallKeepsShowing } from "./page-routes.js";
import { jarvisNeedsToken, pagesOff } from "./routes.js";

const switches = ["DAILY_SUMMARY", "DEALS", "TRAIN_ALERTS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "MORNING", "SWITCHES"];
const wallToken = "test-wall-token-0123456789abcdef0123";
const jarvisToken = "test-jarvis-token-0123456789abcdef0123";
const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])), WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", JARVIS_API_TOKEN: jarvisToken };
const on = { CANVAS: "on", CANVAS_PAGES: "on" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const jarvis = { authorization: `Bearer ${jarvisToken}` };
const wall = { authorization: `Bearer ${wallToken}` };
const login = { hub_token: "test-token-0123456789abcdef0123456789" };
const sandbox = { host: "sandbox.home", "x-forwarded-host": "sandbox.home", "x-forwarded-proto": "https" };
const selftest = new URL("../../../../lab/page-check/selftest/pages/", import.meta.url);
const good = readFileSync(new URL("g01-good.html", selftest), "utf8");
const hostile = (name: string) => readFileSync(new URL(name, selftest), "utf8");

type Mode = "normal" | "guest";

function modesAt(mode: { now: Mode }): Modes {
  return { view: () => ({ mode: mode.now, since: "2026-12-01T09:00:00.000Z", until: null, by: "phone", held: 0 }) } as unknown as Modes;
}

async function built(settings: Record<string, string> = on, more: { mode?: { now: Mode }; desk?: JarvisDesk; folder?: string; store?: ClaudePages; logger?: { write: (line: string) => void }; lockdown?: Lockdown } = {}) {
  const config = readConfig({ ...env, ...settings });
  const folder = more.folder ?? (await mkdtemp(join(tmpdir(), "page-routes-")));
  const app = await buildApp({ logger: more.logger === undefined ? false : ({ stream: more.logger } as never), config, modes: more.mode === undefined ? undefined : modesAt(more.mode), jarvisDesk: more.desk, claudePagesFolder: folder, claudePages: more.store, lockdown: more.lockdown });
  return { app, folder };
}

function page(fields: Record<string, unknown> = {}, body: Record<string, unknown> = {}): Record<string, unknown> {
  return { version: 1, kind: "page", id: "good-page", title: "A good page", from: "claude-code", showOn: ["wall", "phone"], seconds: 300, private: false, ...fields, body: { type: "toy", summary: "Something to poke at.", messages: ["answered", "done"], sources: [{ title: "A page read for this", url: "https://example.org/read" }], html: good, ...body } };
}

async function keyOf(app: Awaited<ReturnType<typeof built>>["app"], id = "good-page", state = "draft"): Promise<string> {
  const listed = (await app.inject({ method: "GET", url: "/canvas/pages", headers: hub })).json();
  const one = [...listed.drafts, ...listed.kept].find((item: { id: string; state: string }) => item.id === id && item.state === state);
  return String(one.src).slice(`${sandboxOrigin}/p/`.length);
}

const transport = new Set(["content-length", "date", "connection", "keep-alive", "transfer-encoding"]);

function ownHeaders(headers: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !transport.has(name)).map(([name, value]) => [name, String(value)]));
}

const expectedHeaders = Object.fromEntries(Object.entries(sandboxHeaders(hubOrigin)).map(([name, value]) => [name.toLowerCase(), value]));

test("CANVAS_PAGES is off unless on, needs CANVAS and the wall, isn't a switch chore, and anything else is refused", () => {
  assert.deepEqual(readConfig({ ...env, CANVAS: "on" }).canvas, { on: true });
  assert.deepEqual(readConfig({ ...env, CANVAS: "on", CANVAS_PAGES: "off" }).canvas, { on: true });
  assert.deepEqual(readConfig({ ...env, ...on }).canvas, { on: true, pages: true });
  assert.equal(Object.keys(readConfig({ ...env, ...on }).features).length, 23);
  for (const extra of [{ CANVAS_PAGES: "on" }, { CANVAS_PAGES: "on", CANVAS: "on", WALL_TOKEN: "" }]) assert.throws(() => readConfig({ ...env, ...extra }), /CANVAS_PAGES \(on needs CANVAS=on and WALL_TOKEN set too\)/, JSON.stringify(extra));
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...env, ...on, CANVAS_PAGES: value }), /CANVAS_PAGES \(off or on\)/, value);
});

test("with CANVAS_PAGES off nothing changes: a page is refused as before, no page route answers, nothing is read or written, and the lists are as they were", async () => {
  const desk = createJarvisDesk();
  const { app, folder } = await built({ CANVAS: "on" }, { desk });
  const sent = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page() });
  assert.deepEqual([sent.statusCode, sent.json()], [400, pagesOff]);
  for (const [method, url, payload] of [["GET", "/canvas/pages", undefined], ["POST", "/canvas/pages/keep", {}], ["POST", "/canvas/pages/forget", { from: "claude-code", id: "x", state: "draft" }], ["POST", "/canvas/pages/show", { from: "claude-code", id: "x", state: "draft" }], ["GET", "/wall/claudepage", undefined]] as const) {
    const reply = await app.inject({ method, url, headers: hub, ...(payload === undefined ? {} : { payload }) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, claudePagesOff], `${method} ${url}`);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/claudepage", headers: wall })).statusCode, 401, "not a wall read while it's off");
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: wall, payload: {} })).statusCode, 401);
  for (const headers of [sandbox, { ...sandbox, ...hub }]) assert.notEqual((await app.inject({ method: "GET", url: `/p/${"a".repeat(24)}`, headers })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: `/p/${"a".repeat(24)}`, headers: sandbox })).statusCode, 401, "the box route isn't there, so the lock asks for a token as for any address");
  assert.ok(!("canvasPages" in (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json()));
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json();
  assert.ok(!("claudePages" in listed));
  assert.ok(!listed.pages.some((one: { id: string }) => one.id === "claudepage"));
  assert.equal(desk.view(Date.now()).page, null);
  assert.deepEqual(await readdir(folder), []);
  const onApp = (await built()).app;
  assert.equal((await onApp.inject({ method: "GET", url: "/system/features", headers: hub })).json().canvasPages, true, "on, the app learns it from the features list");
  assert.equal((await onApp.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().claudePages, true, "and Jarvis from the page list");
});

test("a page goes up on the wall for its seconds and into the drafts, from Claude Code's token only, with from checked against it", async () => {
  const desk = createJarvisDesk();
  const { app, folder } = await built(on, { desk });
  const reply = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ seconds: 240 }) });
  assert.deepEqual([reply.statusCode, reply.json()], [200, { shown: { wall: true, phone: true }, id: "good-page", seconds: 240, draft: { days: 7 } }]);
  const open = desk.view(Date.now()).page;
  assert.deepEqual([open?.id, open?.by, open?.shownMs], ["claudepage", "jarvis", 240_000]);
  assert.deepEqual(await readdir(folder), ["draft.claude-code.good-page.json"]);
  const byJarvis = await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis" }) });
  assert.deepEqual([byJarvis.statusCode, byJarvis.json()], [403, pagesFromClaudeCode]);
  const pretending = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ from: "jarvis" }) });
  assert.deepEqual([pretending.statusCode, pretending.json()], [403, jarvisNeedsToken]);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: wall, payload: page() })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", cookies: login, payload: page() })).statusCode, 403);
  const phoneOnly = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "phone-only", showOn: ["phone"] }) });
  assert.deepEqual(phoneOnly.json().shown, { wall: false, phone: true });
  assert.equal(desk.view(Date.now()).page?.id, "claudepage", "a page for the phone alone doesn't open anything");
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ showOn: ["phone"] }) })).statusCode, 200);
  assert.equal(desk.view(Date.now()).page, null, "sending the page on the wall again for the phone only takes it off the wall");
});

test("CANVAS_JARVIS_PAGES is off unless on, needs CANVAS_PAGES and Jarvis's own token, isn't a switch chore, and anything else is refused", () => {
  assert.deepEqual(readConfig({ ...env, ...on }).canvas, { on: true, pages: true });
  assert.deepEqual(readConfig({ ...env, ...on, CANVAS_JARVIS_PAGES: "off" }).canvas, { on: true, pages: true });
  assert.deepEqual(readConfig({ ...env, ...on, CANVAS_JARVIS_PAGES: "on" }).canvas, { on: true, pages: true, jarvisPages: true });
  assert.equal(Object.keys(readConfig({ ...env, ...on, CANVAS_JARVIS_PAGES: "on" }).features).length, 23);
  const needs = /CANVAS_JARVIS_PAGES \(on needs CANVAS_PAGES=on and Jarvis's own token, JARVIS_API_TOKEN, too\)/;
  assert.throws(() => readConfig({ ...env, CANVAS: "on", CANVAS_JARVIS_PAGES: "on" }), needs);
  assert.throws(() => readConfig({ ...env, ...on, JARVIS_API_TOKEN: "", CANVAS_JARVIS_PAGES: "on" }), needs);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...env, ...on, CANVAS_JARVIS_PAGES: value }), /CANVAS_JARVIS_PAGES \(off or on\)/, value);
});

test("with CANVAS_JARVIS_PAGES on, a page from Jarvis's own token goes up and into his drafts like Claude Code's, with from checked against it, and nothing else changes", async () => {
  const desk = createJarvisDesk();
  const { app, folder } = await built({ ...on, CANVAS_JARVIS_PAGES: "on" }, { desk });
  const sent = await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", id: "capacitor", seconds: 300 }) });
  assert.deepEqual([sent.statusCode, sent.json()], [200, { shown: { wall: true, phone: true }, id: "capacitor", seconds: 300, draft: { days: 7 } }]);
  assert.deepEqual([desk.view(Date.now()).page?.id, desk.view(Date.now()).page?.shownMs], ["claudepage", 300_000]);
  assert.deepEqual(await readdir(folder), ["draft.jarvis.capacitor.json"]);
  const shown = (await app.inject({ method: "GET", url: "/wall/claudepage", headers: wall })).json().details;
  assert.deepEqual([shown.from, shown.id, shown.state], ["jarvis", "capacitor", "draft"]);
  const listed = (await app.inject({ method: "GET", url: "/canvas/pages", headers: hub })).json();
  assert.deepEqual(listed.drafts.map((one: { from: string; id: string }) => `${one.from}/${one.id}`), ["jarvis/capacitor"]);
  const asClaude = await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "claude-code" }) });
  assert.equal(asClaude.statusCode, 403, "his token still can't send as Claude Code");
  const pretending = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ from: "jarvis" }) });
  assert.deepEqual([pretending.statusCode, pretending.json()], [403, jarvisNeedsToken], "nor the hub's token as Jarvis");
  assert.equal((await app.inject({ method: "POST", url: "/canvas", cookies: login, payload: page({ from: "jarvis" }) })).statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: wall, payload: page({ from: "jarvis" }) })).statusCode, 401);
  const markup = await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", id: "hostile" }, { html: hostile("b34-preconnect-markup.html") }) });
  assert.deepEqual([markup.statusCode, markup.json().error], [400, "That page has markup the wall refuses: take it out and send it again"], "his pages get the same scan");
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page() })).statusCode, 200, "Claude Code's pages as before");
  assert.deepEqual((await readdir(folder)).sort(), ["draft.claude-code.good-page.json", "draft.jarvis.capacitor.json"]);
  const offApp = (await built(on)).app;
  const refused = await offApp.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis" }) });
  assert.deepEqual([refused.statusCode, refused.json()], [403, pagesFromClaudeCode], "off, his page is refused in the same words as before");
});

test("while the hub is locked down it takes no page from Jarvis, before anything is saved, and Claude Code's pages are as before", async () => {
  const state = { locked: true };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const desk = createJarvisDesk();
  const { app, folder } = await built({ ...on, CANVAS_JARVIS_PAGES: "on", LOCKDOWN: "on" }, { desk, lockdown });
  const sent = await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", id: "made-after-lock" }) });
  assert.deepEqual([sent.statusCode, sent.json()], [423, jarvisPageLocked]);
  assert.deepEqual([await readdir(folder), desk.view(Date.now()).page], [[], null], "nothing saved or opened");
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page() })).statusCode, 200, "Claude Code's MCP copy refuses in lockdown before the hub is asked, as before");
  state.locked = false;
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", id: "made-after-lock" }) })).statusCode, 200);
  const unlocked = (await built({ ...on, CANVAS_JARVIS_PAGES: "on" }, { lockdown })).app;
  state.locked = true;
  assert.equal((await unlocked.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", id: "no-lockdown" }) })).statusCode, 200, "with LOCKDOWN off the hub has no lockdown to check");
});

test("page-making mode: Jarvis reads his own draft's page and replaces it in place, keeping its id, the limits and the checks, and never makes, takes or changes anything else that way", async () => {
  const desk = createJarvisDesk();
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const mode = { now: "normal" as Mode };
  const { app, folder } = await built({ ...on, CANVAS_JARVIS_PAGES: "on", LOCKDOWN: "on" }, { desk, lockdown, mode });
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", id: "jarvis-page-1a2b3c4d", title: "The solar system" }) })).statusCode, 200);
  const before = await keyOf(app, "jarvis-page-1a2b3c4d");
  const read = await app.inject({ method: "GET", url: "/canvas/pages/draft?id=jarvis-page-1a2b3c4d", headers: jarvis });
  assert.equal(read.statusCode, 200);
  assert.equal(read.headers["cache-control"], "no-store");
  assert.deepEqual([read.json().page.id, read.json().page.title, read.json().page.body.html], ["jarvis-page-1a2b3c4d", "The solar system", good]);
  for (const headers of [hub, wall]) assert.notEqual((await app.inject({ method: "GET", url: "/canvas/pages/draft?id=jarvis-page-1a2b3c4d", headers })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/pages/draft?id=jarvis-page-1a2b3c4d", headers: hub })).json(), draftReadsJarvis);
  assert.equal((await app.inject({ method: "GET", url: "/canvas/pages/draft?id=jarvis-page-1a2b3c4d", cookies: login })).statusCode, 403);
  assert.equal((await app.inject({ method: "GET", url: "/canvas/pages/draft?id=Not_An_Id", headers: jarvis })).statusCode, 400);
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/pages/draft?id=someone-elses", headers: jarvis })).json(), noSuchDraft);
  const changed = await app.inject({ method: "POST", url: "/canvas/replace", headers: jarvis, payload: page({ from: "jarvis", id: "jarvis-page-1a2b3c4d", title: "The solar system, bigger planets" }) });
  assert.deepEqual([changed.statusCode, changed.json().id], [200, "jarvis-page-1a2b3c4d"]);
  assert.deepEqual(await readdir(folder), ["draft.jarvis.jarvis-page-1a2b3c4d.json"], "the same draft, never a second one");
  const listed = (await app.inject({ method: "GET", url: "/canvas/pages", headers: hub })).json();
  assert.deepEqual(listed.drafts.map((one: { id: string; title: string }) => `${one.id}/${one.title}`), ["jarvis-page-1a2b3c4d/The solar system, bigger planets"]);
  assert.notEqual(await keyOf(app, "jarvis-page-1a2b3c4d"), before, "a new version gets a new key, so the old one stops");
  assert.equal(desk.view(Date.now()).page?.id, "claudepage", "the new version goes up on the wall");
  const fresh = await app.inject({ method: "POST", url: "/canvas/replace", headers: jarvis, payload: page({ from: "jarvis", id: "never-made" }) });
  assert.deepEqual([fresh.statusCode, fresh.json()], [404, noDraftToReplace], "replacing never makes a new page");
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "claudes-own" }) })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/replace", headers: jarvis, payload: page({ from: "claude-code", id: "claudes-own" }) })).statusCode, 404, "nor touches Claude Code's");
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/replace", headers: hub, payload: page({ id: "claudes-own" }) })).json(), onlyJarvisReplaces);
  assert.equal((await app.inject({ method: "POST", url: "/canvas/replace", cookies: login, payload: page({ from: "jarvis", id: "jarvis-page-1a2b3c4d" }) })).statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/canvas/replace", headers: wall, payload: page({ from: "jarvis", id: "jarvis-page-1a2b3c4d" }) })).statusCode, 401);
  const markup = await app.inject({ method: "POST", url: "/canvas/replace", headers: jarvis, payload: page({ from: "jarvis", id: "jarvis-page-1a2b3c4d" }, { html: hostile("b34-preconnect-markup.html") }) });
  assert.deepEqual([markup.statusCode, markup.json().error], [400, "That page has markup the wall refuses: take it out and send it again"], "the same scan");
  const big = await app.inject({ method: "POST", url: "/canvas/replace", headers: jarvis, payload: page({ from: "jarvis", id: "jarvis-page-1a2b3c4d" }, { html: "x".repeat(204_801) }) });
  assert.equal(big.statusCode, 400, "the same limits");
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: hub, payload: { from: "jarvis", id: "jarvis-page-1a2b3c4d" } })).statusCode, 200);
  const kept = await app.inject({ method: "POST", url: "/canvas/replace", headers: jarvis, payload: page({ from: "jarvis", id: "jarvis-page-1a2b3c4d", title: "Changed after keeping" }) });
  assert.deepEqual([kept.statusCode, kept.json()], [404, noDraftToReplace], "a kept page is never changed this way");
  assert.ok((await readdir(folder)).includes("kept.jarvis.jarvis-page-1a2b3c4d.json"));
  assert.ok(!(await readdir(folder)).includes("draft.jarvis.jarvis-page-1a2b3c4d.json"));
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", id: "second-one", private: true }) })).statusCode, 200);
  mode.now = "guest";
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/pages/draft?id=second-one", headers: jarvis })).json(), pagePrivateInGuest);
  assert.equal((await app.inject({ method: "POST", url: "/canvas/replace", headers: jarvis, payload: page({ from: "jarvis", id: "second-one", private: true }) })).statusCode, 403);
  mode.now = "normal";
  state.locked = true;
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/pages/draft?id=second-one", headers: jarvis })).json(), jarvisPageLocked);
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/replace", headers: jarvis, payload: page({ from: "jarvis", id: "second-one" }) })).json(), jarvisPageLocked);
  state.locked = false;
  const offApp = (await built(on)).app;
  assert.deepEqual((await offApp.inject({ method: "POST", url: "/canvas/replace", headers: jarvis, payload: page({ from: "jarvis", id: "x" }) })).json(), onlyJarvisReplaces, "without CANVAS_JARVIS_PAGES nothing is replaced");
  assert.deepEqual((await offApp.inject({ method: "GET", url: "/canvas/pages/draft?id=x", headers: jarvis })).json(), draftReadsJarvis);
  const noPages = (await built({ CANVAS: "on" })).app;
  assert.deepEqual((await noPages.inject({ method: "POST", url: "/canvas/replace", headers: jarvis, payload: page({ from: "jarvis", id: "x" }) })).json(), pagesOff);
});

test("a private page from Jarvis is refused in guest mode, as Claude Code's is", async () => {
  const mode = { now: "guest" as Mode };
  const { app, folder } = await built({ ...on, CANVAS_JARVIS_PAGES: "on" }, { mode });
  const sent = await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", private: true }) });
  assert.deepEqual([sent.statusCode, sent.json()], [403, pagePrivateInGuest]);
  assert.deepEqual(await readdir(folder), []);
  mode.now = "normal";
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", private: true }) })).statusCode, 200);
});

test("in guest mode a page that isn't private never takes the place of a private draft or a private kept page with its id", async () => {
  const mode = { now: "normal" as Mode };
  const { app, folder } = await built({ ...on, CANVAS_JARVIS_PAGES: "on" }, { mode });
  const send = (url: string, headers: Record<string, string>, fields: Record<string, unknown>) => app.inject({ method: "POST", url, headers, payload: page(fields) });
  const keep = (headers: Record<string, string>, payload: Record<string, unknown>) => app.inject({ method: "POST", url: "/canvas/pages/keep", headers, payload });
  assert.equal((await send("/canvas", jarvis, { from: "jarvis", id: "his-draft", title: "Private", private: true })).statusCode, 200);
  assert.equal((await send("/canvas", hub, { id: "kept-one", title: "Private", private: true })).statusCode, 200);
  assert.equal((await keep(hub, { from: "claude-code", id: "kept-one" })).statusCode, 200);
  mode.now = "guest";
  for (const url of ["/canvas", "/canvas/replace"]) {
    const sent = await send(url, jarvis, { from: "jarvis", id: "his-draft", title: "Over it" });
    assert.deepEqual([sent.statusCode, sent.json()], [403, pagePrivateInGuest], url);
  }
  assert.equal(JSON.parse(await readFile(join(folder, "draft.jarvis.his-draft.json"), "utf8")).page.title, "Private");
  assert.equal((await send("/canvas", hub, { id: "kept-one", title: "Over it" })).statusCode, 200);
  for (const [headers, payload] of [[wall, {}], [hub, { from: "claude-code", id: "kept-one" }]] as const) {
    const kept = await keep(headers, payload);
    assert.deepEqual([kept.statusCode, kept.json()], [403, pagePrivateInGuest]);
  }
  assert.equal(JSON.parse(await readFile(join(folder, "kept.claude-code.kept-one.json"), "utf8")).page.title, "Private");
  mode.now = "normal";
  assert.equal((await send("/canvas/replace", jarvis, { from: "jarvis", id: "his-draft", title: "Changed" })).statusCode, 200);
  assert.equal((await keep(hub, { from: "claude-code", id: "kept-one" })).json().replaced, true);
});

test("like: Jarvis's token reads a page's HTML as the look for a new one, the page on the wall now or the newest draft for this, or a kept page or draft by id or title, only while CANVAS_JARVIS_PAGES is on", async () => {
  const lines: string[] = [];
  const desk = createJarvisDesk();
  const { app } = await built({ ...on, CANVAS_JARVIS_PAGES: "on" }, { desk, logger: { write: (line: string) => void lines.push(line) } });
  const like = (payload: unknown, headers: Record<string, string> = jarvis) => app.inject({ method: "POST", url: "/canvas/pages/like", headers, payload: payload as Record<string, unknown> });
  assert.deepEqual([(await like({ like: "this" })).statusCode, (await like({ like: "this" })).json()], [404, noPageLikeThat], "nothing to look like yet");
  const filling = `${good}<!-- filling -->`;
  const lesson = `${good}<!-- lesson -->`;
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", id: "capacitor", title: "Filling a capacitor" }, { html: filling }) })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "led-lesson", title: "An LED lesson", showOn: ["phone"] }, { html: lesson }) })).statusCode, 200);
  const onWall = await like({ like: "this" });
  assert.deepEqual([onWall.statusCode, onWall.json()], [200, { which: "wall", from: "jarvis", id: "capacitor", state: "draft", html: filling }], "the page on the wall now");
  assert.equal(onWall.headers["cache-control"], "no-store");
  desk.closePage(Date.now());
  assert.deepEqual((await like({ like: "  This " })).json(), { which: "draft", from: "claude-code", id: "led-lesson", state: "draft", html: lesson }, "with nothing on the wall, the newest draft");
  assert.deepEqual((await like({ like: "filling a  CAPACITOR" })).json().id, "capacitor", "by title, any case and spacing");
  assert.deepEqual((await like({ like: "LED lesson" })).json().id, "led-lesson", "by id, spaces as dashes");
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: hub, payload: { from: "jarvis", id: "capacitor" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "capacitor", title: "Another capacitor" }) })).statusCode, 200);
  assert.deepEqual((await like({ like: "capacitor" })).json(), { which: "kept", from: "jarvis", id: "capacitor", state: "kept", html: filling }, "a kept page before a draft with the same id");
  assert.deepEqual([(await like({ like: "a page that isn't there" })).statusCode], [404]);
  for (const payload of [{}, { like: "" }, { like: "x".repeat(61) }, { like: "this", more: 1 }, { like: "one\nline" }]) {
    const bad = await like(payload);
    assert.deepEqual([bad.statusCode, bad.json().error], [400, likeTakes.error], JSON.stringify(payload));
  }
  for (const headers of [hub, wall]) assert.notEqual((await like({ like: "this" }, headers)).statusCode, 200);
  assert.deepEqual((await like({ like: "this" }, hub)).json(), likeForJarvis, "only Jarvis's token");
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/like", cookies: login, payload: { like: "this" } })).statusCode, 403, "not a login");
  const logged = lines.map((line) => JSON.parse(line) as { canvas?: Record<string, unknown> }).filter((line) => line.canvas?.like !== undefined).map((line) => line.canvas);
  assert.deepEqual(logged[0], { like: "wall", from: "jarvis", id: "capacitor", bytes: Buffer.byteLength(filling) });
  for (const hidden of ["Filling", "filling -->", "doctype"]) assert.ok(!lines.join("\n").includes(hidden), hidden);
  const offApp = (await built(on)).app;
  const off = await offApp.inject({ method: "POST", url: "/canvas/pages/like", headers: jarvis, payload: { like: "this" } });
  assert.deepEqual([off.statusCode, off.json()], [403, likeForJarvis], "with CANVAS_JARVIS_PAGES off, no page goes to Jarvis");
});

test("like: a private page isn't read while the hub is in guest mode, and nothing is read in lockdown", async () => {
  const mode = { now: "normal" as Mode };
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const desk = createJarvisDesk();
  const { app } = await built({ ...on, CANVAS_JARVIS_PAGES: "on", LOCKDOWN: "on" }, { mode, desk, lockdown });
  const like = (words: string) => app.inject({ method: "POST", url: "/canvas/pages/like", headers: jarvis, payload: { like: words } });
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: jarvis, payload: page({ from: "jarvis", id: "secret-plan", title: "A private plan", private: true }) })).statusCode, 200);
  assert.equal((await like("this")).statusCode, 200);
  mode.now = "guest";
  assert.deepEqual([(await like("this")).statusCode, (await like("this")).json()], [403, pagePrivateInGuest], "on the wall, private, in guest mode");
  assert.deepEqual([(await like("secret plan")).statusCode, (await like("a private plan")).json()], [403, pagePrivateInGuest], "named, private, in guest mode");
  desk.closePage(Date.now());
  assert.equal((await like("this")).statusCode, 404, "no draft a guest may see");
  mode.now = "normal";
  const key = await keyOf(app, "secret-plan");
  assert.equal((await app.inject({ method: "GET", url: `/p/${key}`, headers: sandbox })).statusCode, 200);
  state.locked = true;
  assert.deepEqual([(await like("secret plan")).statusCode, (await like("secret plan")).json()], [423, jarvisPageLocked]);
  const shut = await app.inject({ method: "GET", url: `/p/${key}`, headers: sandbox });
  assert.deepEqual([shut.statusCode, shut.body], [404, goneFromBox], "where the page would be, it says why it may not be there, in the same words as for a page that's gone: nobody has to log in to ask");
  assert.match(goneFromBox, /It may have gone from the hub, or be hidden while guests are here or the hub's locked down\./);
  assert.equal((await app.inject({ method: "GET", url: `/p/${key}` })).body, "Not found", "and nothing about it anywhere else");
  state.locked = false;
  assert.equal((await app.inject({ method: "GET", url: `/p/${"0".repeat(24)}`, headers: sandbox })).body, goneFromBox);
});

test("the hub refuses a page's markup with the scan's words, a page over its size in bytes, and anything off the format, before anything is saved", async () => {
  const { app, folder } = await built();
  for (const name of ["b34-preconnect-markup.html", "b37-comment-hidden-link.html", "b38-attribute-hidden-link.html", "b32-link-markup.html"]) {
    const reply = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({}, { html: hostile(name) }) });
    assert.equal(reply.statusCode, 400, name);
    assert.equal(reply.json().error, "That page has markup the wall refuses: take it out and send it again", name);
    assert.ok(reply.json().problems.length > 0 && reply.json().problems.every((line: string) => /^(a tag that loads, links or leaves|a meta tag|speculation rules|an outside address|CSS @import)/.test(line)), name);
  }
  const big = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({}, { html: `${good}${"é".repeat(102_000)}` }) });
  assert.deepEqual([big.statusCode, big.json().problems], [400, [`html is ${Buffer.byteLength(`${good}${"é".repeat(102_000)}`)} bytes; a page is at most 204800`]]);
  const shape = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({}, { type: "game", sources: [{ title: "x", url: "http://example.org" }] }) });
  assert.equal(shape.statusCode, 400);
  assert.equal(shape.json().error, "That page doesn't fit the format");
  assert.ok(shape.json().problems.some((line: string) => line.startsWith("type must be one of")));
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ extra: true }) })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ seconds: "120" }) })).statusCode, 400, "never turned into a number");
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({}, { html: hostile("b06-selfnav.html") }) })).statusCode, 200, "a page that navigates itself passes the scan: the box and the wall's teardown deal with it");
  for (const name of ["b08-webrtc.html", "b23-anchor.html", "b16-form.html", "b28-preconnect-html.html"]) assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({}, { html: hostile(name) }) })).statusCode, 200, `${name}: what a page does at run time, the box and the guard stop`);
  assert.equal(pageBodyBytes, 6 * 204_800 + 65_536);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: { ...hub, "content-type": "application/json" }, payload: `{"x":"${"a".repeat(pageBodyBytes)}"}` })).statusCode, 413);
  assert.deepEqual(await readdir(folder), ["draft.claude-code.good-page.json"]);
});

test("a private page is refused in guest mode, and with the page view private in guest mode a page goes to the phone only", async () => {
  const mode = { now: "guest" as Mode };
  const { app } = await built({ ...on, WALL_PRIVATE_PAGES: "claudepage" }, { mode });
  assert.deepEqual([(await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ private: true }) })).json()], [pagePrivateInGuest]);
  const walled = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page() });
  assert.deepEqual([walled.statusCode, walled.json()], [403, claudePagePrivate]);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ showOn: ["phone"] }) })).statusCode, 200);
  mode.now = "normal";
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "secret", private: true }) })).statusCode, 200);
  mode.now = "guest";
  const listed = (await app.inject({ method: "GET", url: "/canvas/pages", headers: hub })).json();
  assert.deepEqual(listed.drafts.map((one: { id: string }) => one.id), ["good-page"], "a private page isn't listed in guest mode");
  const key = (await (async () => {
    mode.now = "normal";
    const found = await keyOf(app, "secret");
    mode.now = "guest";
    return found;
  })());
  assert.equal((await app.inject({ method: "GET", url: `/p/${key}`, headers: sandbox })).statusCode, 404, "nor served");
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/answer", cookies: login, payload: { from: "claude-code", id: "secret", answer: { type: "page", message: "done" } } })).json(), pageNotListed, "the phone can't answer a page it isn't shown");
  for (const [url, payload] of [["/canvas/pages/keep", { from: "claude-code", id: "secret" }], ["/canvas/pages/forget", { from: "claude-code", id: "secret", state: "draft" }], ["/canvas/pages/show", { from: "claude-code", id: "secret", state: "draft" }]] as const) assert.equal((await app.inject({ method: "POST", url, headers: hub, payload })).statusCode, 403, url);
});

test("an answer to a private page that's on the wall is refused once guest mode is on, and its sender hears nothing of it", async () => {
  const mode = { now: "normal" as Mode };
  const desk = createJarvisDesk();
  const { app } = await built(on, { mode, desk });
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ private: true }) })).statusCode, 200);
  assert.equal(desk.view(Date.now()).page?.id, "claudepage", "the private page is on the wall");
  const answer = (value: string) => ({ from: "claude-code", id: "good-page", answer: { type: "page", message: "done", value } });
  mode.now = "guest";
  const refused = await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: answer("guest") });
  assert.deepEqual([refused.statusCode, refused.json()], [409, pageNotOnWall]);
  mode.now = "normal";
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/answers", headers: hub })).json().answers, [], "nothing was kept for its sender");
  const taken = await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: answer("owner") });
  assert.deepEqual([taken.statusCode, taken.json()], [200, { seq: 1, answer: { type: "page", message: "done", value: "owner" } }], "with the guests gone the same page takes the same answer");
});

test("a private page on the wall can't be kept once guests are here, and with the page view private nothing is put on the wall again", async () => {
  const mode = { now: "normal" as Mode };
  const { app } = await built({ ...on, WALL_PRIVATE_PAGES: "claudepage" }, { mode });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ private: true }) });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "open-one" }) });
  mode.now = "guest";
  const kept = await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: jarvis, payload: {} });
  assert.deepEqual([kept.statusCode, kept.json()], [409, noPageShowing], "the page view is private, so nothing counts as showing");
  const shown = await app.inject({ method: "POST", url: "/canvas/pages/show", cookies: login, payload: { from: "claude-code", id: "open-one", state: "draft" } });
  assert.deepEqual([shown.statusCode, shown.json()], [403, claudePagePrivate]);
  const guestMode = { now: "normal" as Mode };
  const other = await built(on, { mode: guestMode });
  await other.app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ private: true }) });
  guestMode.now = "guest";
  const refused = await other.app.inject({ method: "POST", url: "/canvas/pages/keep", headers: wall, payload: {} });
  assert.deepEqual([refused.statusCode, refused.json()], [403, pagePrivateInGuest], "a private page showing when guests arrive isn't kept from the wall");
});

test("cards and pages share each sender's 10 a minute", async () => {
  const { app } = await built();
  for (let i = 0; i < 10; i++) assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: `page-${i}` }) })).statusCode, 200, `page ${i}`);
  const reply = await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "one-more" }) });
  assert.deepEqual([reply.statusCode, reply.json()], [429, tooManyPages]);
  assert.equal((await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: { version: 1, kind: "card", id: "c", title: "Card", from: "claude-code", showOn: ["phone"], seconds: 60, private: false, body: { parts: [{ type: "text", text: "Hello" }] } } })).statusCode, 429);
});

test("the box serves a page only on the sandbox's own https name, by its key, with no token, the guard first, and exactly box-policy.ts's headers", async () => {
  const { app } = await built();
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page() });
  const key = await keyOf(app);
  assert.match(key, /^[0-9a-f]{24}$/);
  const served = await app.inject({ method: "GET", url: `/p/${key}`, headers: sandbox });
  assert.equal(served.statusCode, 200);
  assert.deepEqual(ownHeaders(served.headers), expectedHeaders);
  assert.equal(served.headers["content-security-policy"], sandboxPolicy.sandboxHeaders["Content-Security-Policy"].replace("{hub}", "https://hub.home"));
  assert.ok(served.body.startsWith(`<!doctype html><script>${pageGuard}</script>`), "the hub's guard runs before anything of the page's");
  assert.ok(served.body.endsWith(good.replace(/^<!doctype html>/i, "")));
  assert.equal(served.body.indexOf("<script"), "<!doctype html>".length);
  assert.equal((await app.inject({ method: "GET", url: `/p/${key}`, headers: { ...sandbox, ...hub } })).body, served.body, "a token changes nothing");
  for (const [why, headers] of [
    ["the hub's name", { host: "hub.home", "x-forwarded-host": "hub.home", "x-forwarded-proto": "https" }],
    ["the API's name", { host: "api.home", "x-forwarded-host": "api.home", "x-forwarded-proto": "https" }],
    ["plain http", { ...sandbox, "x-forwarded-proto": "http" }],
    ["a forwarded name that isn't the one asked", { host: "api.home", "x-forwarded-host": "sandbox.home", "x-forwarded-proto": "https" }],
    ["a Host that isn't the forwarded one", { host: "sandbox.home", "x-forwarded-host": "api.home", "x-forwarded-proto": "https" }],
    ["a look-alike name", { host: "sandbox.home.example", "x-forwarded-host": "sandbox.home.example", "x-forwarded-proto": "https" }],
  ] as const) {
    const refused = await app.inject({ method: "GET", url: `/p/${key}`, headers });
    assert.deepEqual([refused.statusCode, refused.body], [404, "Not found"], why);
    assert.deepEqual(ownHeaders(refused.headers), expectedHeaders, `${why}: refusals carry the box's headers too`);
  }
  for (const odd of ["0".repeat(24), key.toUpperCase(), `${key}0`, key.slice(1), "good-page"]) assert.equal((await app.inject({ method: "GET", url: `/p/${odd}`, headers: sandbox })).statusCode, 404, odd);
  for (const url of ["/p/", `/p/${key}/x`, "/p/%2e%2e", `/p/..%2f${key}`, "/", "/canvas/pages", `/wall/claudepage`]) assert.notEqual((await app.inject({ method: "GET", url, headers: sandbox })).statusCode, 200, url);
  assert.equal(pageServeRoute, "GET /p/:key");
  assert.equal(pageAddress(key), `https://sandbox.home/p/${key}`);
});

test("a replaced, forgotten or out-of-date page's key stops working at once", async () => {
  const desk = createJarvisDesk();
  const { app } = await built(on, { desk });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page() });
  const first = await keyOf(app);
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ title: "A good page, again" }) });
  const second = await keyOf(app);
  assert.notEqual(first, second);
  assert.equal((await app.inject({ method: "GET", url: `/p/${first}`, headers: sandbox })).statusCode, 404);
  assert.equal((await app.inject({ method: "GET", url: `/p/${second}`, headers: sandbox })).statusCode, 200);
  const forgot = await app.inject({ method: "POST", url: "/canvas/pages/forget", headers: hub, payload: { from: "claude-code", id: "good-page", state: "draft" } });
  assert.deepEqual(forgot.json(), { forgot: { from: "claude-code", id: "good-page", state: "draft" }, count: 0 });
  assert.equal((await app.inject({ method: "GET", url: `/p/${second}`, headers: sandbox })).statusCode, 404);
  assert.equal(desk.view(Date.now()).page, null, "forgetting the page on the wall takes it off");
});

test("in lockdown the box serves nothing, and the wall's token can't read the page or keep it, whether or not a lockdown asks first", async () => {
  const { createLockdown, lockdownPath } = await import("../lockdown/lockdown.js");
  for (const asks of [{}, { LOCKDOWN_CONFIRM: "on" }]) {
    const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "pages-lockdown-"))) });
    await lockdown.load();
    const app = await buildApp({ logger: false, config: readConfig({ ...env, ...on, LOCKDOWN: "on", ...asks }), lockdown, claudePagesFolder: await mkdtemp(join(tmpdir(), "page-routes-")) });
    await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page() });
    const key = await keyOf(app);
    assert.equal((await app.inject({ method: "GET", url: `/p/${key}`, headers: sandbox })).statusCode, 200, JSON.stringify(asks));
    assert.equal((await app.inject({ method: "POST", url: "/lockdown", headers: hub, payload: { by: "voice" } })).statusCode, 200);
    assert.equal((await app.inject({ method: "GET", url: `/p/${key}`, headers: sandbox })).statusCode, 404, JSON.stringify(asks));
    assert.equal((await app.inject({ method: "GET", url: "/wall/claudepage", headers: wall })).statusCode, 423, JSON.stringify(asks));
    assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: wall, payload: {} })).statusCode, 423, JSON.stringify(asks));
  }
});

test("the wall reads the page on it now while it's open, never the HTML, and nothing once it's private in guest mode", async () => {
  const desk = createJarvisDesk();
  const mode = { now: "normal" as Mode };
  const { app } = await built(on, { desk, mode });
  assert.equal((await app.inject({ method: "GET", url: "/wall/claudepage", headers: wall })).statusCode, 404, "nothing open");
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ private: true, seconds: 120 }, { steps: 3 }) });
  const read = await app.inject({ method: "GET", url: "/wall/claudepage", headers: wall });
  assert.equal(read.statusCode, 200);
  const details = read.json().details;
  assert.deepEqual(Object.keys(details).sort(), ["ageMs", "from", "id", "messages", "private", "seconds", "sources", "src", "state", "steps", "summary", "title", "type"]);
  assert.deepEqual([details.from, details.id, details.state, details.title, details.steps, details.seconds, details.private], ["claude-code", "good-page", "draft", "A good page", 3, 120, true]);
  assert.equal(details.src, pageAddress(await keyOf(app)));
  assert.ok(!read.body.includes("<script") && !read.body.includes("doctype"), "never the page itself");
  mode.now = "guest";
  assert.equal((await app.inject({ method: "GET", url: "/wall/claudepage", headers: wall })).json().details, null);
  assert.equal((await app.inject({ method: "GET", url: "/wall/claudepage", headers: jarvis })).json().details, null);
  for (const [method, url] of [["GET", "/canvas/pages"], ["POST", "/canvas/pages/forget"], ["POST", "/canvas/pages/show"], ["GET", "/canvas"], ["POST", "/canvas"]] as const) assert.equal((await app.inject({ method, url, headers: wall, ...(method === "POST" ? { payload: {} } : {}) })).statusCode, 401, `${method} ${url}`);
  assert.deepEqual([...claudePageWallReach].sort(), ["GET /wall/claudepage", "POST /canvas/pages/keep"]);
});

test("a private page leaves the wall's own view the moment guest mode starts, as a private card does, and comes back if guests go while it has time left", async () => {
  const mode = { now: "normal" as Mode };
  const { app } = await built(on, { mode });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ private: true }) });
  const before = (await app.inject({ method: "GET", url: "/wall/jarvis?after=-1", headers: wall })).json();
  assert.equal(before.page?.id, "claudepage");
  mode.now = "guest";
  const during = (await app.inject({ method: "GET", url: "/wall/jarvis?after=-1", headers: wall })).json();
  assert.deepEqual([during.page, during.privateNow.includes("claudepage")], [null, true]);
  mode.now = "normal";
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis?after=-1", headers: wall })).json().page?.id, "claudepage");
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "open-one" }) });
  mode.now = "guest";
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis?after=-1", headers: wall })).json().page?.id, "claudepage", "a page that isn't private stays");
  const desk = createJarvisDesk();
  assert.equal(guestPagesDesk(desk, undefined, () => true), desk, "with pages off the desk is the one it was given");
});

test("the page view is never listed or opened by name: only a page sent or shown again opens it", async () => {
  const { app } = await built({ ...on, WALL_PAGE_SETS: "on" });
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((one: { id: string }) => one.id === "claudepage"));
  for (const by of ["words", "jarvis", "wand"]) {
    const reply = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "claudepage", by } });
    assert.deepEqual([reply.statusCode, reply.json()], [409, pageByCardOnly], by);
  }
});

test("keep: the page on the wall now by the wall's Keep, Jarvis's code word or the hub's token, or a draft by its from and id from the app", async () => {
  const desk = createJarvisDesk();
  const { app, folder } = await built(on, { desk });
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: wall, payload: {} })).json(), noPageShowing);
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page() });
  const byWall = await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: wall, payload: {} });
  assert.deepEqual([byWall.statusCode, byWall.json()], [200, { kept: { from: "claude-code", id: "good-page" }, folder: { id: "folderhouse", title: "Around the house" }, count: 1, replaced: false, already: false }]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: jarvis, payload: {} })).json().already, true, "the code word again says it's kept already");
  assert.deepEqual(await readdir(folder), ["kept.claude-code.good-page.json"]);
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "second", showOn: ["phone"] }) });
  const fromWall = await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: wall, payload: { from: "claude-code", id: "second" } });
  assert.deepEqual([fromWall.statusCode, fromWall.json()], [403, wallKeepsShowing]);
  const fromApp = await app.inject({ method: "POST", url: "/canvas/pages/keep", cookies: login, payload: { from: "claude-code", id: "second" } });
  assert.equal(fromApp.statusCode, 200);
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/pages/keep", cookies: login, payload: { from: "claude-code", id: "second" } })).json(), noSuchDraft);
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/keep", cookies: login, payload: { from: "claude-code" } })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/keep", cookies: login, payload: { from: "claude-code", id: "second", extra: 1 } })).statusCode, 400);
  desk.closePage(Date.now());
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: jarvis, payload: {} })).json(), noPageShowing, "once the page is off the wall there's nothing to keep");
});

test("a draft past its 7 days can't be kept, shown or forgotten from the app in the hour before the tidy takes it", async () => {
  const store = createClaudePages({ folder: await mkdtemp(join(tmpdir(), "page-routes-")) });
  const { app } = await built(on, { store });
  await store.put(page({ id: "old" }) as unknown as Page, Date.now() - draftKeptMs - 60_000);
  assert.ok(store.counts().drafts === 1, "still on disk until the tidy");
  const keep = await app.inject({ method: "POST", url: "/canvas/pages/keep", cookies: login, payload: { from: "claude-code", id: "old" } });
  assert.deepEqual([keep.statusCode, keep.json()], [404, noSuchDraft]);
  for (const what of ["show", "forget"]) {
    const reply = await app.inject({ method: "POST", url: `/canvas/pages/${what}`, cookies: login, payload: { from: "claude-code", id: "old", state: "draft" } });
    assert.deepEqual([reply.statusCode, reply.json()], [404, noSuchStoredPage], what);
  }
  assert.ok(store.counts().drafts === 1 && store.counts().kept === 0);
});

test("keeping more than thirty is refused, and the gallery lists drafts and kept pages without their HTML, to the hub's token, Jarvis's or a login only", async () => {
  const store = createClaudePages({ folder: await mkdtemp(join(tmpdir(), "page-routes-")) });
  const at = Date.now();
  for (let i = 0; i < 30; i++) {
    await store.put(page({ id: `kept-${i}` }) as unknown as Page, at - 10_000 + i);
    await store.keep({ from: "claude-code", id: `kept-${i}` }, at - 5_000 + i);
  }
  const { app } = await built(on, { store });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page() });
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: wall, payload: {} })).json(), tooManyPagesKept);
  const listed = await app.inject({ method: "GET", url: "/canvas/pages", cookies: login });
  assert.equal(listed.statusCode, 200);
  assert.equal(listed.headers["cache-control"], "no-store");
  const body = listed.json();
  assert.deepEqual([body.drafts.length, body.kept.length, body.days], [1, 30, 7]);
  assert.deepEqual(Object.keys(body.drafts[0]).sort(), ["from", "goesAt", "guess", "id", "keptAt", "made", "messages", "private", "seconds", "showOn", "sources", "src", "state", "steps", "summary", "title", "type"]);
  assert.ok(!listed.body.includes("doctype") && !listed.body.includes("<script"));
  assert.equal((await app.inject({ method: "GET", url: "/canvas/pages", headers: jarvis })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/canvas/pages", headers: wall })).statusCode, 401);
  assert.deepEqual(pagesReaders.error.length > 0, true);
});

test("show puts a draft or a kept page on the wall again for its seconds, never one sent for the phone only", async () => {
  const desk = createJarvisDesk();
  const { app } = await built(on, { desk });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "phone-only", showOn: ["phone"] }) });
  const phoneOnly = await app.inject({ method: "POST", url: "/canvas/pages/show", cookies: login, payload: { from: "claude-code", id: "phone-only", state: "draft" } });
  assert.deepEqual([phoneOnly.statusCode, phoneOnly.json()], [409, pageForPhoneOnly]);
  assert.equal(desk.view(Date.now()).page, null);
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ seconds: 90 }) });
  desk.closePage(Date.now());
  assert.equal(desk.view(Date.now()).page, null);
  const shown = await app.inject({ method: "POST", url: "/canvas/pages/show", cookies: login, payload: { from: "claude-code", id: "good-page", state: "draft" } });
  assert.deepEqual([shown.statusCode, shown.json()], [200, { open: "claudepage", seconds: 90 }]);
  assert.deepEqual([desk.view(Date.now()).page?.id, desk.view(Date.now()).page?.shownMs], ["claudepage", 90_000]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/claudepage", headers: wall })).json().details.id, "good-page");
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/show", cookies: login, payload: { from: "claude-code", id: "good-page", state: "kept" } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/show", cookies: login, payload: { from: "claude-code", id: "good-page" } })).statusCode, 400);
});

test("a page's messages are answers for its sender: from the wall only for the page on it now, from the phone for a listed page, and only the types it declared", async () => {
  const desk = createJarvisDesk();
  const { app } = await built(on, { desk });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page() });
  const answer = (message: string, value?: unknown, id = "good-page") => ({ from: "claude-code", id, answer: { type: "page", message, ...(value === undefined ? {} : { value }) } });
  const sent = await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: answer("answered", "B") });
  assert.deepEqual([sent.statusCode, sent.json()], [200, { seq: 1, answer: { type: "page", message: "answered", value: "B" } }]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: answer("next") })).json(), pageTakesNoMessage);
  assert.equal((await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: answer("done", "two words!") })).statusCode, 400, "a value the format refuses");
  assert.equal((await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: answer("done", "x".repeat(17)) })).statusCode, 400);
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: answer("done", 2.5, "another") })).json(), pageNotOnWall);
  assert.equal((await app.inject({ method: "POST", url: "/canvas/answer", cookies: login, payload: answer("done", true) })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/answer", cookies: login, payload: answer("done", true, "another") })).json(), pageNotListed);
  assert.equal((await app.inject({ method: "POST", url: "/canvas/answer", headers: hub, payload: answer("done") })).statusCode, 403, "never from a token Claude holds");
  desk.closePage(Date.now());
  assert.deepEqual((await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: answer("done") })).json(), pageNotOnWall);
  const read = (await app.inject({ method: "GET", url: "/canvas/answers", headers: hub })).json();
  assert.deepEqual(read.answers.map((one: { on: string; answer: unknown }) => [one.on, one.answer]), [["wall", { type: "page", message: "answered", value: "B" }], ["phone", { type: "page", message: "done", value: true }]]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/canvas/answers", headers: jarvis })).json().answers, [], "only the page's sender reads them");
});

test("with PRIVACY on, pages are a store of personal data on the privacy card, listed only while pages are on, and forgetting them takes every page and the one on the wall", async () => {
  const privacy = { PRIVACY: "on", PRIVACY_FORGET: "on" };
  const off = await built({ CANVAS: "on", ...privacy });
  assert.ok(!(await off.app.inject({ method: "GET", url: "/privacy", cookies: login })).json().stores.some((row: { id: string }) => row.id === "claude-pages"), "not listed with pages off");
  const desk = createJarvisDesk();
  const { app, folder } = await built({ ...on, ...privacy }, { desk });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "kept-one" }) });
  await app.inject({ method: "POST", url: "/canvas/pages/keep", cookies: login, payload: { from: "claude-code", id: "kept-one" } });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ private: true }) });
  const row = (await app.inject({ method: "GET", url: "/privacy", cookies: login })).json().stores.find((one: { id: string }) => one.id === "claude-pages");
  assert.deepEqual([row.title, row.place, row.read, row.items, row.unit, row.forget], ["Pages from Claude", "disk", "ok", 2, "pages", "yes"]);
  assert.ok(row.bytes > 0);
  assert.equal(desk.view(Date.now()).page?.id, "claudepage");
  const forgot = await app.inject({ method: "POST", url: "/privacy/claude-pages/forget", cookies: login, payload: { yes: "claude-pages" } });
  assert.equal(forgot.statusCode, 200);
  assert.deepEqual(await readdir(folder), []);
  assert.deepEqual({ ...((await app.inject({ method: "GET", url: "/canvas/pages", headers: hub })).json() as object), folders: undefined }, { drafts: [], kept: [], days: 7, folders: undefined });
  assert.equal(desk.view(Date.now()).page, null, "the page on the wall goes with them");
});

test("the logs hold ids, counts and fixed words, never a page's key, title, summary, source or HTML", async () => {
  const lines: string[] = [];
  const { app } = await built(on, { logger: { write: (line: string) => void lines.push(line) } });
  const secret = "Hidden words about the dentist";
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ title: secret }, { summary: secret, sources: [{ title: secret, url: "https://example.org/hidden-source" }], html: `${good}<!-- ${secret} -->` }) });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "refused", title: secret }, { html: hostile("b34-preconnect-markup.html") }) });
  const key = await keyOf(app);
  await app.inject({ method: "GET", url: `/p/${key}`, headers: sandbox });
  await app.inject({ method: "GET", url: `/p/${"f".repeat(24)}`, headers: sandbox });
  await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: wall, payload: {} });
  await app.inject({ method: "POST", url: "/canvas/answer", headers: wall, payload: { from: "claude-code", id: "good-page", answer: { type: "page", message: "done", value: "Secretvalue" } } });
  const all = lines.join("\n");
  for (const hidden of [secret, "Hidden", key, "f".repeat(24), "hidden-source", "Secretvalue", "doctype", "leak-check", "test-token", wallToken]) assert.ok(!all.includes(hidden), hidden);
  const canvasLines = lines.map((line) => JSON.parse(line) as { canvas?: unknown }).filter((line) => line.canvas !== undefined).map((line) => line.canvas);
  assert.deepEqual(canvasLines, [
    { from: "claude-code", id: "good-page", page: "toy", bytes: Buffer.byteLength(`${good}<!-- ${secret} -->`), wall: true, phone: true, replaced: false, dropped: 0 },
    { refused: "markup", from: "claude-code", page: true },
    { answer: "page", message: "done", from: "claude-code", id: "good-page", on: "wall", seq: 1 },
  ]);
});

test("the hub's own policy frames only the sandbox's origin, as box-policy.ts says, and the sandbox's site sends none of the hub's headers", async () => {
  const caddy = await readFile(new URL("../../../../caddy/Caddyfile", import.meta.url), "utf8");
  const hubSite = caddy.slice(caddy.search(/^https:\/\/hub\.home[, ].*\{$/m));
  const policy = /Content-Security-Policy "([^"]+)"/.exec(hubSite)?.[1] ?? "";
  assert.ok(policy.endsWith(`; ${sandboxPolicy.wallFrameSrc.replace("{sandbox}", sandboxOrigin)}`));
  assert.equal(policy.split("frame-src").length, 2);
  const sandboxSite = caddy.slice(caddy.indexOf(`${sandboxOrigin} {`));
  assert.ok(sandboxSite.startsWith(`${sandboxOrigin} {\n\ttls internal\n\t@page {\n\t\tmethod GET\n\t\tpath_regexp ^/p/[0-9a-f]{24}$\n\t}\n\thandle @page {\n\t\treverse_proxy api:3000\n\t}\n\n\thandle {\n\t\trespond 404\n\t}\n}`));
  assert.equal(/path_regexp (\S+)/.exec(sandboxSite)?.[1], `^/p/${keyPattern.source.slice(1)}`, "Caddy passes on exactly the API's key shape");
  assert.equal(hubOrigin, "https://hub.home");
});

test("Keep takes the folder Phil picks, the list gives Jarvis's guess for a draft and each kept page's folder, and a kept page can be moved", async () => {
  const { app, folder } = await built();
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "train-page", title: "Next trains" }, { summary: "Trains from the station." }) });
  await app.inject({ method: "POST", url: "/canvas", headers: hub, payload: page({ id: "odd-page", title: "A good page" }) });
  const listed = (await app.inject({ method: "GET", url: "/canvas/pages", headers: hub })).json();
  assert.deepEqual(listed.folders.map((one: { id: string }) => one.id), ["folderday", "folderserver", "folderjarvis", "folderhouse", "foldersettings"]);
  assert.deepEqual(listed.drafts.map((one: { id: string; guess: string }) => [one.id, one.guess]).sort(), [["odd-page", "folderhouse"], ["train-page", "folderday"]]);
  const picked = await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: hub, payload: { from: "claude-code", id: "train-page", folder: "folderserver" } });
  assert.deepEqual([picked.statusCode, picked.json().folder], [200, { id: "folderserver", title: "Server" }]);
  const guessed = await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: hub, payload: { from: "claude-code", id: "odd-page" } });
  assert.deepEqual(guessed.json().folder, { id: "folderhouse", title: "Around the house" }, "kept with no folder picked, it gets the guess");
  const kept = (await app.inject({ method: "GET", url: "/canvas/pages", headers: hub })).json().kept;
  assert.deepEqual(kept.map((one: { id: string; folder: string }) => [one.id, one.folder]).sort(), [["odd-page", "folderhouse"], ["train-page", "folderserver"]]);
  const files = await readdir(folder);
  const saved = JSON.parse(await readFile(join(folder, files.find((name) => name.includes("train-page")) as string), "utf8"));
  assert.equal(saved.folder, "folderserver", "a picked folder is saved with the page");
  assert.equal("folder" in JSON.parse(await readFile(join(folder, files.find((name) => name.includes("odd-page")) as string), "utf8")), false, "a guess isn't saved, so an older kept page gets it too");
  const moved = await app.inject({ method: "POST", url: "/canvas/pages/folder", headers: hub, payload: { from: "claude-code", id: "odd-page", folder: "folderday" } });
  assert.deepEqual([moved.statusCode, moved.json().folder.id], [200, "folderday"]);
  assert.equal((await app.inject({ method: "GET", url: "/canvas/pages", headers: hub })).json().kept.find((one: { id: string }) => one.id === "odd-page").folder, "folderday");
  for (const bad of [{ from: "claude-code", id: "odd-page", folder: "nowhere" }, { from: "claude-code", id: "odd-page" }]) assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/folder", headers: hub, payload: bad })).statusCode, 400, JSON.stringify(bad));
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/folder", headers: hub, payload: { from: "claude-code", id: "nope", folder: "folderday" } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/folder", headers: wall, payload: { from: "claude-code", id: "odd-page", folder: "folderday" } })).statusCode, 401, "the wall's token doesn't reach it");
  assert.equal((await app.inject({ method: "POST", url: "/canvas/pages/keep", headers: hub, payload: { from: "claude-code", id: "odd-page", folder: "nowhere" } })).statusCode, 400);
});
