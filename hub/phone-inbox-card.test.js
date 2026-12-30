// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadInbox, showInbox, emptyWords, inboxLine, isInboxList } from "./phone-inbox-card.js";
import { wiringProblems } from "./card-wiring.js";

const fromTheApi = { most: 20, keptDays: 7, items: [{ id: "0a1b2c3d", from: "jarvis", title: null, text: "The next train is at 08:12.\n\nThen 08:42.", at: "2026-12-05T10:00:00.000Z" }] };

test("the API's list, as GET /inbox gives it, is read, and odd replies are refused", () => {
  assert.ok(isInboxList(fromTheApi));
  assert.ok(isInboxList({ ...fromTheApi, items: [], guest: true }));
  const one = fromTheApi.items[0];
  for (const odd of [null, [], {}, { ...fromTheApi, items: [{ ...one, id: "X" }] }, { ...fromTheApi, items: [{ ...one, from: "web" }] }, { ...fromTheApi, items: [{ ...one, text: "" }] }, { ...fromTheApi, items: [{ ...one, text: "x".repeat(4001) }] }, { ...fromTheApi, items: [{ ...one, title: "" }] }, { ...fromTheApi, items: [{ ...one, at: "soon" }] }]) {
    assert.equal(isInboxList(odd), false, JSON.stringify(odd).slice(0, 80));
  }
});

test("each item says who sent it and when, and keeps its words and line breaks as they are", () => {
  const line = inboxLine(/** @type {any} */ (fromTheApi.items[0]));
  assert.deepEqual([line.heading, line.text], ["From Jarvis", "The next train is at 08:12.\n\nThen 08:42."]);
  assert.match(line.when, /Sat/);
  assert.equal(inboxLine(/** @type {any} */ ({ ...fromTheApi.items[0], from: "claude", title: "Notes" })).heading, "Notes (from Claude Code)");
  assert.match(emptyWords(/** @type {any} */ (fromTheApi)), /send that to my phone/);
  assert.equal(emptyWords(/** @type {any} */ ({ ...fromTheApi, guest: true })), "Hidden while the hub's in guest mode.");
});

test("the words go in only as text, clearing asks first, and the card is wired into the Jarvis page", () => {
  const code = readFileSync(new URL("./phone-inbox-card.js", import.meta.url), "utf8");
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|\.html\(/.test(code));
  assert.match(code, /text\.textContent = line\.text;/);
  assert.match(code, /window\.confirm\("Clear everything in the inbox\?"\)/);
  assert.match(code, /fetch\("\/api\/inbox", \{ method: "DELETE" \}\)/);
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["inbox-card", "inbox-list", "inbox-empty", "inbox-clear", "inbox-status"]) assert.match(html, new RegExp(`id="${id}"`), id);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /showInbox\(features\.phoneInbox === true, sheets, /);
  assert.match(app, /import \{ loadInbox as loadPhoneInbox, showInbox, whenWords \} from "\.\/phone-inbox-card\.js";/);
  assert.deepEqual(wiringProblems("inbox-card", "phoneInbox", "loadPhoneInbox"), []);
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(style, /\.read-words \{[^}]*white-space: pre-wrap;/);
});

test("clearing the inbox says whether it worked, why not, or that the API couldn't be reached, and a read straight after doesn't wipe that", async () => {
  const element = () => ({ hidden: false, textContent: "", press: () => {}, setAttribute() {}, replaceChildren() {}, append() {}, addEventListener(/** @type {string} */ _name, /** @type {() => void} */ run) { this.press = run; } });
  /** @type {Record<string, ReturnType<typeof element>>} */
  const page = {};
  const was = { document: globalThis.document, window: globalThis.window, fetch: globalThis.fetch };
  let sure = true;
  /** @type {(() => Promise<Response>)[]} */
  const clears = [async () => new Response(JSON.stringify({ error: "The phone inbox couldn't be saved" }), { status: 500 }), async () => Promise.reject(new TypeError("Failed to fetch")), async () => new Response("<html>", { status: 502 }), async () => new Response('{"cleared":1}')];
  /** @type {string[]} */
  const calls = [];
  Object.assign(globalThis, {
    document: { getElementById: (/** @type {string} */ id) => (page[id] ??= element()), createElement: element },
    window: { confirm: () => sure },
    fetch: async (/** @type {string} */ path, /** @type {RequestInit | undefined} */ init) => {
      calls.push(`${init?.method ?? "GET"} ${path}`);
      return init?.method === "DELETE" ? /** @type {() => Promise<Response>} */ (clears.shift())() : new Response(JSON.stringify(fromTheApi));
    },
  });
  try {
    showInbox(true, /** @type {never} */ ({}), () => {});
    const press = async () => {
      page["inbox-clear"].press();
      for (let round = 0; round < 10; round++) await new Promise((resolve) => setImmediate(resolve));
      return page["inbox-status"]?.textContent;
    };
    sure = false;
    await press();
    assert.deepEqual(calls, [], "no to the question sends nothing");
    sure = true;
    assert.equal(await press(), "Couldn't clear it: The phone inbox couldn't be saved.");
    assert.deepEqual(calls.splice(0), ["DELETE /api/inbox", "GET /api/inbox"], "and what's really there is read again");
    assert.equal(await press(), "Couldn't reach the API.");
    assert.equal(await press(), "Couldn't clear it: the API replied 502.");
    assert.equal(await press(), "Cleared.");
  } finally {
    Object.assign(globalThis, was);
  }
});

test("the inbox never says nothing's waiting while it couldn't be read, and says it again once it could", async () => {
  const was = { document: globalThis.document, fetch: globalThis.fetch };
  /** @type {Record<string, any>} */
  const page = {};
  const element = () => ({ hidden: false, textContent: "", replaceChildren: () => {}, closest: () => null });
  /** @type {(() => Response)[]} */
  const answers = [];
  Object.assign(globalThis, {
    document: { getElementById: (/** @type {string} */ id) => (page[id] ??= element()) },
    fetch: async () => /** @type {() => Response} */ (answers.shift())(),
  });
  const good = () => new Response(JSON.stringify({ ...fromTheApi, items: [] }));
  try {
    for (const bad of [() => { throw new Error("away"); }, () => new Response("{}", { status: 502 }), () => new Response("{}")]) {
      answers.push(good, bad, good);
      await loadInbox();
      assert.equal(page["inbox-empty"].hidden, false);
      assert.equal(await loadInbox(), false);
      assert.equal(page["inbox-empty"].hidden, true);
      assert.notEqual(page["inbox-status"].textContent, "");
      assert.equal(await loadInbox(), true);
      assert.equal(page["inbox-empty"].hidden, false);
    }
  } finally {
    Object.assign(globalThis, was);
  }
});
