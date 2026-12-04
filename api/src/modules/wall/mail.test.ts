import assert from "node:assert/strict";
import { test } from "node:test";
import type { MailRead } from "../google/gmail.js";
import { mailPage } from "./mail.js";

export const sampleMail: MailRead = {
  source: { state: "ok", why: null },
  at: "2026-11-30T08:00:00.000Z",
  accounts: [
    { id: "a", label: "Home", state: "ok", why: null, unread: 3, more: 1, messages: [{ from: "Corner Shop", subject: "Your order", at: "2026-11-30T07:59:00.000Z" }, { from: "hub@example.org", subject: "Hello there", at: "2026-11-30T07:00:00.000Z" }] },
    { id: "b", label: "Work", state: "no-access", why: "the second Google account was signed in without Gmail: sign out, then sign in again and tick the Gmail box", unread: null, more: 0, messages: [] },
  ],
};

test("the mail page carries unread counts only: no sender, subject, address or time of a message reaches the wall", () => {
  const page = mailPage(sampleMail, false);
  assert.deepEqual(Object.keys(page), ["kind", "source", "at", "guest", "accounts"]);
  assert.deepEqual(page, { kind: "mail", source: { state: "ok", why: null }, at: "2026-11-30T08:00:00.000Z", guest: false, accounts: [{ id: "a", label: "Home", state: "ok", unread: 3 }, { id: "b", label: "Work", state: "no-access", unread: null }] });
  for (const account of page.accounts) assert.deepEqual(Object.keys(account), ["id", "label", "state", "unread"]);
  for (const words of ["Corner", "Your order", "example.org", "Hello", "07:59", "sign in again"]) assert.ok(!JSON.stringify(page).includes(words), words);
});

test("in guest mode the mail page has nothing at all: no counts and no account names", () => {
  const page = mailPage(sampleMail, true);
  assert.deepEqual(page, { kind: "mail", source: { state: "ok", why: null }, at: null, guest: true, accounts: [] });
});

test("the pasted fixture in hub/wall-mail.test.js is this output", () => {
  assert.equal(JSON.stringify(mailPage(sampleMail, false)), '{"kind":"mail","source":{"state":"ok","why":null},"at":"2026-11-30T08:00:00.000Z","guest":false,"accounts":[{"id":"a","label":"Home","state":"ok","unread":3},{"id":"b","label":"Work","state":"no-access","unread":null}]}');
});
