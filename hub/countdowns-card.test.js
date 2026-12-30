// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { countdownAsk, countdownLine, damagedWords, isCountdownList, leftWords } from "./countdowns-card.js";
import { wiringProblems } from "./card-wiring.js";
import { pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";

const fromTheApi = { today: "2026-12-03", most: 20, countdowns: [{ id: "00000001", name: "Christmas", date: "2026-12-25", createdAt: "2026-12-03T12:00:00.000Z", days: 22 }] };

test("the API's list, as GET /countdowns gives it, is read, and odd replies are refused", () => {
  assert.ok(isCountdownList(fromTheApi));
  assert.ok(isCountdownList({ ...fromTheApi, countdowns: [] }));
  assert.ok(isCountdownList({ ...fromTheApi, countdowns: [], damaged: true }));
  const one = fromTheApi.countdowns[0];
  for (const odd of [{ ...fromTheApi, damaged: "yes" }, null, [], {}, { ...fromTheApi, today: "today" }, { ...fromTheApi, countdowns: [{ ...one, id: "X" }] }, { ...fromTheApi, countdowns: [{ ...one, name: "x".repeat(41) }] }, { ...fromTheApi, countdowns: [{ ...one, days: -1 }] }, { ...fromTheApi, countdowns: [{ ...one, date: "soon" }] }]) {
    assert.equal(isCountdownList(odd), false, JSON.stringify(odd));
  }
});

test("each line gives the name, the days left in words and the date", () => {
  assert.deepEqual(countdownLine(fromTheApi.countdowns[0]), { name: "Christmas", left: "22 days", when: "Fri, 25 Dec 2026" });
  assert.deepEqual([leftWords(0), leftWords(1), leftWords(2)], ["today", "tomorrow", "2 days"]);
});

test("the form needs a name of 1 to 40 characters and a date, before anything is sent", () => {
  assert.deepEqual(countdownAsk("  Japan   trip ", "2027-04-01"), { name: "Japan trip", date: "2027-04-01" });
  assert.equal(countdownAsk("   ", "2027-04-01"), "Give it a name.");
  assert.equal(countdownAsk("x".repeat(41), "2027-04-01"), "Keep the name to 40 characters.");
  assert.equal(countdownAsk("Trip", ""), "Pick a date.");
});

test("names go in only as text, cancelling asks first, and the card is wired into the Lists page", () => {
  const code = readFileSync(new URL("./countdowns-card.js", import.meta.url), "utf8");
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(code));
  assert.match(code, /window\.confirm\(`Cancel the countdown to \$\{item\.name\}\?`\)/);
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["countdowns-card", "countdowns-list", "countdowns-empty", "countdowns-form", "countdowns-name", "countdowns-date", "countdowns-add", "countdowns-status"]) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(html, /id="countdowns-name" maxlength="40"/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /showCountdowns\(features\.countdowns === true, sheets\);/);
  assert.deepEqual(wiringProblems("countdowns-card", "countdowns", "loadCountdowns"), []);
});

test("a damaged file is said to be damaged on the card and Home's tile, never as nothing counting down", async () => {
  const page = await openPage({ features: { countdowns: true }, replies: { ...pageReplies(), "/api/countdowns": { ...fromTheApi, countdowns: [], damaged: true } } });
  assert.match(page.text("page-home"), /Your countdowns can't be read\./);
  assert.equal(page.page.querySelector('#home-tiles [data-tile="countdowns"] .tile-look')?.textContent, "Your countdowns can't be read.", "a warning, which isn't cut after two lines");
  assert.doesNotMatch(page.text("page-home"), /Nothing counting down/);
  await page.open("lists");
  await page.settle();
  assert.deepEqual([page.text("countdowns-status"), page.shown("countdowns-empty")], [damagedWords, false]);
  page.replies["/api/countdowns"] = { ...fromTheApi, countdowns: [] };
  await page.pass(310_000, 10_000);
  assert.deepEqual([page.text("countdowns-status"), page.byId("countdowns-empty").hidden], ["", false]);
});
