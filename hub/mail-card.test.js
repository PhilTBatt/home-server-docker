// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isMailReply, mailCard, mailWhen } from "./mail-card.js";

const reply = JSON.parse('{"source":{"state":"ok","why":null},"at":"2026-11-30T08:00:00.000Z","accounts":[{"id":"a","label":"Home","state":"ok","why":null,"unread":3,"more":1,"messages":[{"from":"Corner Shop","subject":"Your order","at":"2026-11-30T07:59:00.000Z"},{"from":"hub@example.org","subject":"Hello there","at":"2026-11-29T07:00:00.000Z"}]},{"id":"b","label":"Work","state":"no-access","why":"the second Google account was signed in without Gmail: sign out, then sign in again and tick every box","unread":null,"more":0,"messages":[]}]}');
const now = Date.parse("2026-11-30T08:00:30Z");

test("the API's reply is accepted; the card shows the first account unless the other is chosen, with a tab and a count for each", () => {
  assert.ok(isMailReply(reply));
  const first = mailCard(reply, null, now);
  assert.deepEqual(first.tabs, [{ id: "a", name: "Home", badge: "3", chosen: true }, { id: "b", name: "Work", badge: "!", chosen: false }]);
  assert.deepEqual(first.lines, [{ from: "Corner Shop", subject: "Your order", when: "1 min" }, { from: "hub@example.org", subject: "Hello there", when: "29 Nov" }]);
  assert.deepEqual([first.more, first.problem, first.empty, first.addGmail], ["+ 1 more unread", "", "", false]);
  const second = mailCard(reply, "b", now);
  assert.deepEqual([second.chosen, second.lines, second.addGmail], ["b", [], true]);
  assert.match(second.problem, /sign out, then sign in again and tick every box$/);
});

test("an empty inbox, no accounts and a missing chosen account read plainly", () => {
  const empty = mailCard({ ...reply, accounts: [{ ...reply.accounts[0], unread: 0, more: 0, messages: [] }] }, "b", now);
  assert.deepEqual([empty.chosen, empty.empty], ["a", "Nothing unread in the inbox."]);
  const none = mailCard({ source: { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" }, at: null, accounts: [] }, "a", now);
  assert.deepEqual([none.chosen, none.problem, none.tabs], [null, "No Google account is signed in yet: open google.html on the hub", []]);
  assert.equal(mailWhen("2026-11-30T07:30:00Z", now), "30 min");
  assert.equal(mailWhen("2026-11-30T06:05:00Z", now), "06:05");
  assert.equal(mailWhen(null, now), "");
});

test("bad replies are refused", () => {
  const bad = [
    null,
    { ...reply, accounts: [...reply.accounts, reply.accounts[0]] },
    { ...reply, accounts: [reply.accounts[0], reply.accounts[0]] },
    { ...reply, accounts: [{ ...reply.accounts[0], id: "c" }] },
    { ...reply, accounts: [{ ...reply.accounts[0], messages: [{ from: "a\u202eb", subject: null, at: null }] }] },
    { ...reply, accounts: [{ ...reply.accounts[0], messages: [{ from: null, subject: "x".repeat(101), at: null }] }] },
    { ...reply, accounts: [{ ...reply.accounts[0], messages: Array(16).fill({ from: null, subject: null, at: null }) }] },
    { ...reply, accounts: [{ ...reply.accounts[0], unread: -2 }] },
    { ...reply, at: "soon" },
  ];
  for (const one of bad) assert.equal(isMailReply(one), false, JSON.stringify(one)?.slice(0, 100));
});

test("an account signed in with the older, wider Gmail permission shows the hub's own words, to sign out, then sign in again and tick every box", () => {
  const wide = { ...reply, accounts: [{ ...reply.accounts[1], why: "the second Google account was signed in with the older, wider Gmail permission: sign out, then sign in again and tick every box" }] };
  assert.ok(isMailReply(wide));
  const view = mailCard(wide, "b", Date.parse("2026-11-30T08:00:00Z"));
  assert.deepEqual([view.addGmail, view.problem], [false, "the second Google account was signed in with the older, wider Gmail permission: sign out, then sign in again and tick every box"]);
});

test("a subject or sender carrying hidden tag letters, an isolate or a variation selector is refused, as the API should have cleaned it", () => {
  const message = reply.accounts[0].messages[0];
  for (const hidden of ["\u{e0041}", "\u{e0001}", "\u2066", "\u2069", "\ufe0f", "\u{e0100}", "\u3164", "\u2800", "\u034f"]) {
    const subject = { ...reply, accounts: [{ ...reply.accounts[0], messages: [{ ...message, subject: `Hi${hidden}` }] }, reply.accounts[1]] };
    const from = { ...reply, accounts: [{ ...reply.accounts[0], messages: [{ ...message, from: `Shop${hidden}` }] }, reply.accounts[1]] };
    assert.equal(isMailReply(subject), false, JSON.stringify(hidden));
    assert.equal(isMailReply(from), false, JSON.stringify(hidden));
  }
  assert.ok(isMailReply({ ...reply, accounts: [{ ...reply.accounts[0], messages: [{ ...message, subject: "Café 😀 order" }] }, reply.accounts[1]] }));
});

test("the card refuses the same characters the API takes out (api/src/unseen.ts), so the two lists can't drift apart", () => {
  const classOf = (source, pattern) => {
    const found = source.match(pattern);
    assert.ok(found !== null);
    return found[1];
  };
  const api = classOf(readFileSync(new URL("../api/src/unseen.ts", import.meta.url), "utf8"), /export const unseenCharacters = \/(\[[^\]]+\])\+\/gu;/);
  const card = classOf(readFileSync(new URL("./mail-card.js", import.meta.url), "utf8"), /const hidden = \/(\[[^\]]+\])\/u;/);
  assert.equal(card, api);
});

test("the Google page never tells a signed-in account just to sign in again, since the API refuses that until it's signed out", () => {
  const source = readFileSync(new URL("./google.js", import.meta.url), "utf8");
  const line = source.split("\n").find((one) => one.includes("const missing = "));
  assert.ok(line !== undefined);
  const said = [...line.matchAll(/"([^"]*)"|`([^`]*)`/g)].map((found) => found[1] ?? found[2]).filter((words) => words.includes("sign in again"));
  assert.equal(said.length, 4);
  for (const words of said) assert.match(words, /sign out, then sign in again and tick every box$/, words);
});
