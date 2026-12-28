// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { countText, isMailPage, mailView, readMailPage } from "./wall-mail.js";

const fixture = JSON.parse('{"kind":"mail","source":{"state":"ok","why":null},"at":"2026-11-30T08:00:00.000Z","guest":false,"accounts":[{"id":"a","label":"Home","state":"ok","unread":3},{"id":"b","label":"Work","state":"no-access","unread":null}]}');

test("the API's real mail page is accepted and drawn as one count per account, the one without Gmail saying to sign in again", () => {
  const page = readMailPage(fixture);
  assert.ok(page !== null);
  const view = mailView(page);
  assert.deepEqual(view.tiles, [{ id: "a", name: "Home", count: "3", words: "unread emails", state: "ok" }, { id: "b", name: "Work", count: "", words: "Sign out and in again to add Gmail", state: "no-access" }]);
  assert.deepEqual([view.total, view.problem, view.guest], ["", "", ""]);
  assert.equal(view.note, "Counts only, from the inbox. Read-only, from Gmail at 08:00.");
});

test("two counted accounts get a total; one unread, none and very many read plainly", () => {
  const both = mailView({ ...fixture, accounts: [{ id: "a", label: null, state: "ok", unread: 1 }, { id: "b", label: null, state: "ok", unread: 0 }] });
  assert.deepEqual(both.tiles.map((one) => [one.name, one.count, one.words]), [["First account", "1", "unread email"], ["Second account", "0", "Nothing unread"]]);
  assert.equal(both.total, "1 unread in all");
  assert.equal(countText(12345), "999+");
  const failed = mailView({ ...fixture, source: { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" }, at: null, accounts: [] });
  assert.equal(failed.problem, "No Google account is signed in yet: open google.html on the hub");
  assert.equal(failed.note, "Counts only, from the inbox. Read-only, from Gmail.");
});

test("in guest mode the page is empty and says it's private", () => {
  const guest = { kind: "mail", source: { state: "ok", why: null }, at: null, guest: true, accounts: [] };
  assert.ok(isMailPage(guest));
  assert.deepEqual(mailView(/** @type {any} */ (guest)), { tiles: [], total: "", problem: "", guest: "Private while guests are here", note: "" });
});

test("bad input is refused: any words beyond a label, counts in guest mode, odd states and numbers, hidden characters", () => {
  const bad = [
    null,
    { ...fixture, kind: "calendar" },
    { ...fixture, guest: true },
    { ...fixture, accounts: [...fixture.accounts, fixture.accounts[0]] },
    { ...fixture, accounts: [fixture.accounts[0], fixture.accounts[0]] },
    { ...fixture, accounts: [{ ...fixture.accounts[0], id: "c" }] },
    { ...fixture, accounts: [{ ...fixture.accounts[0], unread: -1 }] },
    { ...fixture, accounts: [{ ...fixture.accounts[0], unread: 1.5 }] },
    { ...fixture, accounts: [{ ...fixture.accounts[0], unread: null }] },
    { ...fixture, accounts: [{ ...fixture.accounts[1], unread: 2 }] },
    { ...fixture, accounts: [{ ...fixture.accounts[0], label: "a\u202eb" }] },
    { ...fixture, accounts: [{ ...fixture.accounts[0], label: "x".repeat(21) }] },
    { ...fixture, accounts: [{ ...fixture.accounts[0], state: "maybe" }] },
    { ...fixture, source: { state: "maybe", why: null } },
    { ...fixture, at: "yesterday" },
  ];
  for (const one of bad) assert.equal(isMailPage(one), false, JSON.stringify(one)?.slice(0, 100));
});

test("the mail page is a full page on the wall, in Your day, wired with its own gm- class names, and still with reduced motion", async () => {
  const { readFileSync } = await import("node:fs");
  const { detailPages } = await import("./wall-cards.js");
  const { pageGroups } = await import("./wall-pages.js");
  assert.ok(detailPages.includes("mail"));
  assert.ok(pageGroups.find((group) => group.name === "Your day")?.ids.includes("mail"));
  const folder = new URL(".", import.meta.url).pathname;
  const js = readFileSync(`${folder}wall.js`, "utf8");
  const css = readFileSync(`${folder}wall.css`, "utf8");
  const html = readFileSync(`${folder}wall.html`, "utf8");
  assert.match(js, /export const fullPages = \[[^\]]*"gm-shown"/);
  assert.match(js, /stage\.classList\.toggle\("gm-shown", shown\)/);
  const section = /<section id="mail"[\s\S]*?<span class="gm-time"[^\n]*\n\s*<\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.length > 0);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^gm-/, one);
  const madeIn = js.slice(js.indexOf("function showMail"), js.indexOf("function showCalendar"));
  for (const name of madeIn.match(/made\("[a-z]+", [`"][^`"$]*/g) ?? []) for (const one of name.replace(/^made\("[a-z]+", [`"]?/, "").split(" ").filter((word) => word !== "")) assert.match(one, /^gm-/, one);
  for (const name of madeIn.match(/line\(`?"?[a-z- ]+/g) ?? []) for (const one of name.replace(/^line\(`?"?/, "").split(" ").filter((word) => word !== "")) assert.match(one, /^gm-/, one);
  assert.doesNotMatch(madeIn, /innerHTML|srcdoc|https?:|setAttribute\("style"/);
  assert.doesNotMatch(css.slice(0, css.indexOf(".gm-page {")), /\.gm-|gm-shown/, "nothing else in wall.css uses the gm- prefix");
  assert.match(css.slice(css.indexOf(".gm-page {")), /@media \(prefers-reduced-motion: reduce\) \{\n\s*\.gm-page \{\n\s*animation: none;/);
});

test("an account that can't be read says so in words as plain as the rest: nothing on the email page is faded or smaller than 14px", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(`${new URL(".", import.meta.url).pathname}wall.css`, "utf8");
  const mine = [...css.slice(css.indexOf(".gm-page {")).matchAll(/^((?:\.gm-[^{]*)) \{\n([^}]*)\}/gm)].map((one) => ({ name: one[1], rules: one[2] }));
  assert.ok(mine.some((one) => one.name === ".gm-off .gm-words"));
  assert.deepEqual(mine.filter((one) => /opacity: 0\.\d/.test(one.rules)).map((one) => one.name), []);
  assert.deepEqual(mine.filter((one) => Number(/font-size: (\d+)px/.exec(one.rules)?.[1] ?? 14) < 14).map((one) => one.name), []);
});
