// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { dayWords, isWrappedPage, kmWords, playWords, readWrappedPage, shares, wrappedShown } from "./wall-wrapped.js";

const fixture = JSON.parse('{"kind":"wrapped","guest":false,"at":"2026-11-30T20:00:00.000Z","year":2026,"over":false,"months":["2026-01","2026-02","2026-03","2026-04","2026-05","2026-06","2026-07","2026-08","2026-09","2026-10","2026-11","2026-12"],"play":{"state":"ok","minutes":400,"sessions":3,"days":3,"games":[{"platform":"steam","name":"Test Fortress","minutes":150},{"platform":"steam","name":"Puzzle Portals","minutes":145},{"platform":"xbox","name":"Test Racer","minutes":105}],"longest":{"platform":"steam","name":"Test Fortress","minutes":150,"day":"2026-03-02"},"bestWeek":{"start":"2026-03-02","minutes":150},"months":[0,0,150,0,0,0,105,0,0,0,145,0]},"places":{"state":"ok","days":2,"metres":34700,"distinct":2,"top":[{"name":"Example Office","visits":1,"minutes":480,"days":1},{"name":"Example Pitch","visits":1,"minutes":90,"days":1}],"months":[30500,0,0,0,4200,0,0,0,0,0,0,0]},"commits":{"state":"ok","total":6,"days":3,"longestRun":3,"bestDay":{"day":"2026-11-25","commits":3},"from":"2026-11-22","months":[0,0,0,0,0,0,0,0,0,0,6,0]},"waiting":["trains","songs","chats"]}');

test("the API's real wrapped page is accepted and drawn as four tiles, twelve months, the top games and places, highlights and what isn't kept yet", () => {
  const page = readWrappedPage(fixture);
  assert.ok(page !== null);
  const view = wrappedShown(page);
  assert.equal(view.title, "Your 2026 so far");
  assert.deepEqual(view.tiles, [
    { id: "play", value: "7", unit: "hours played", words: "3 sessions on 3 days", off: false },
    { id: "km", value: "35", unit: "km travelled", words: "on 2 days with the phone", off: false },
    { id: "commits", value: "6", unit: "commits", words: "3 days in a row at most", off: false },
    { id: "places", value: "2", unit: "places visited", words: "of yours, home left out", off: false },
  ]);
  assert.equal(view.months.length, 12);
  assert.deepEqual(view.months[2], { letter: "M", play: 100, km: 0, commits: 0 });
  assert.deepEqual(view.months[10], { letter: "N", play: 97, km: 0, commits: 100 });
  assert.deepEqual(view.months[0], { letter: "J", play: 0, km: 100, commits: 0 });
  assert.deepEqual(view.games, [{ name: "Test Fortress", value: "2 h 30 min", tone: "steam" }, { name: "Puzzle Portals", value: "2 h 25 min", tone: "steam" }, { name: "Test Racer", value: "1 h 45 min", tone: "xbox" }]);
  assert.deepEqual(view.places, [{ name: "Example Office", value: "1 visit", tone: "place" }, { name: "Example Pitch", value: "1 visit", tone: "place" }]);
  assert.deepEqual(view.highlights, ["Longest session: Test Fortress, 2 h 30 min on 2 March", "Best week for games: from 2 March, 2 h 30 min", "Best day for commits: 25 November, 3"]);
  assert.equal(view.waiting, "Not kept yet: trains taken, songs played, chats with Jarvis.");
  assert.equal(view.note, "Commits from 22 November, as far back as GitHub's weekly counts go. Play time and places are kept on the server, a year of each.");
  assert.equal(view.guest, "");
});

test("a year that's over is wrapped; sources that are off, failed or still counting say so in their tiles and lists", () => {
  const view = wrappedShown({ ...fixture, over: true, play: { state: "off" }, places: { state: "failed" }, commits: { state: "not ready" } });
  assert.equal(view.title, "Your 2026, wrapped");
  assert.deepEqual(view.tiles.map((one) => [one.id, one.value, one.words, one.off]), [["play", "", "Switched off", true], ["km", "", "Couldn't be read just now", true], ["commits", "", "GitHub is still counting", true], ["places", "", "Couldn't be read just now", true]]);
  assert.deepEqual([view.games, view.places, view.gamesNote, view.placesNote, view.highlights, view.note], [[], [], "Switched off", "Couldn't be read just now", [], ""]);
  assert.deepEqual(view.series, { play: false, km: false, commits: false });
  assert.ok(view.months.every((one) => one.play === 0 && one.km === 0 && one.commits === 0));
});

test("in guest mode the page is empty and says it's private", () => {
  const guest = { kind: "wrapped", guest: true, year: 2026 };
  assert.ok(isWrappedPage(guest));
  const view = wrappedShown(/** @type {any} */ (guest));
  assert.deepEqual([view.title, view.guest, view.tiles, view.games, view.places, view.highlights, view.waiting], ["Your 2026", "Private while guests are here", [], [], [], [], ""]);
});

test("numbers read plainly: minutes and hours, kilometres, days and shares of the busiest month", () => {
  assert.deepEqual([playWords(0), playWords(45), playWords(60), playWords(61), playWords(600)], ["0 min", "45 min", "1 h", "1 h 1 min", "10 h"]);
  assert.deepEqual([kmWords(0), kmWords(950), kmWords(9_950), kmWords(10_400), kmWords(12_345_678)], ["0", "0.9", "9.9", "10", "12,346"]);
  assert.equal(dayWords("2026-01-05"), "5 January");
  assert.deepEqual(shares([0, 5, 10]), [0, 50, 100]);
  assert.deepEqual(shares([0, 0]), [0, 0]);
  const short = wrappedShown({ ...fixture, play: { ...fixture.play, minutes: 40, days: 1 } });
  assert.deepEqual(short.tiles[0], { id: "play", value: "40", unit: "minutes played", words: "on 1 day", off: false });
});

test("bad input is refused: a guest page with more, coordinates or extra fields in a source, odd states, months and numbers, hidden characters", () => {
  const bad = [
    null,
    { ...fixture, kind: "playtime" },
    { kind: "wrapped", guest: true, year: 2026, places: fixture.places },
    { ...fixture, year: 1999 },
    { ...fixture, months: fixture.months.slice(1) },
    { ...fixture, months: [...fixture.months.slice(1), "2027-01"] },
    { ...fixture, at: "today" },
    { ...fixture, waiting: ["trains", "words"] },
    { ...fixture, play: { state: "off", minutes: 3 } },
    { ...fixture, play: { ...fixture.play, state: "maybe" } },
    { ...fixture, play: { ...fixture.play, minutes: -1 } },
    { ...fixture, play: { ...fixture.play, months: [1, 2, 3] } },
    { ...fixture, play: { ...fixture.play, games: [...fixture.play.games, ...fixture.play.games] } },
    { ...fixture, play: { ...fixture.play, games: [{ ...fixture.play.games[0], name: "a\u202eb" }] } },
    { ...fixture, play: { ...fixture.play, games: [{ ...fixture.play.games[0], platform: "switch" }] } },
    { ...fixture, play: { ...fixture.play, longest: { ...fixture.play.longest, day: "March" } } },
    { ...fixture, places: { state: "not shared", top: fixture.places.top } },
    { ...fixture, places: { ...fixture.places, metres: 1.5 } },
    { ...fixture, places: { ...fixture.places, top: [{ ...fixture.places.top[0], name: "x".repeat(41) }] } },
    { ...fixture, places: { ...fixture.places, top: [{ ...fixture.places.top[0], name: "" }] } },
    { ...fixture, commits: { state: "off", total: 2 } },
    { ...fixture, commits: { ...fixture.commits, from: "soon" } },
    { ...fixture, commits: { ...fixture.commits, bestDay: { day: "2026-11-25", commits: -3 } } },
  ];
  for (const one of bad) assert.equal(isWrappedPage(one), false, JSON.stringify(one)?.slice(0, 120));
});

test("the wrapped page is a full page on the wall, in Your day, wired with its own yw- class names, and still with reduced motion", async () => {
  const { readFileSync } = await import("node:fs");
  const { detailPages } = await import("./wall-cards.js");
  const { pageGroups } = await import("./wall-pages.js");
  assert.ok(detailPages.includes("wrapped"));
  assert.ok(pageGroups.find((group) => group.name === "Your day")?.ids.includes("wrapped"));
  const folder = new URL(".", import.meta.url).pathname;
  const js = readFileSync(`${folder}wall.js`, "utf8");
  const css = readFileSync(`${folder}wall.css`, "utf8");
  const html = readFileSync(`${folder}wall.html`, "utf8");
  assert.match(js, /export const fullPages = \[[^\]]*"yw-shown"/);
  assert.match(js, /stage\.classList\.toggle\("yw-shown", shown\)/);
  const section = /<section id="wrapped"[\s\S]*?<span class="yw-time"[^\n]*\n\s*<\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.length > 0);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^yw-/, one);
  const madeIn = js.slice(js.indexOf("function showWrapped"), js.indexOf("\nfunction ", js.indexOf("function showWrapped")));
  assert.ok(madeIn.length > 100);
  for (const name of madeIn.match(/made\("[a-z]+", [`"][^`"$]*/g) ?? []) for (const one of name.replace(/^made\("[a-z]+", [`"]?/, "").split(" ").filter((word) => word !== "")) assert.match(one, /^yw-/, one);
  for (const name of madeIn.match(/line\(`?"?[a-z- ]+/g) ?? []) for (const one of name.replace(/^line\(`?"?/, "").split(" ").filter((word) => word !== "")) assert.match(one, /^yw-/, one);
  assert.doesNotMatch(madeIn, /innerHTML|srcdoc|https?:|setAttribute\("style"/);
  assert.doesNotMatch(css.slice(0, css.indexOf(".yw-page {")), /\.yw-|yw-shown/, "nothing else in wall.css uses the yw- prefix");
  assert.match(css.slice(css.indexOf(".yw-page {")), /@media \(prefers-reduced-motion: reduce\) \{\n\s*\.yw-page \{\n\s*animation: none;/);
  const fonts = [...css.slice(css.indexOf(".yw-page {")).matchAll(/font-size: (\d+)px/g)].map((one) => Number(one[1]));
  assert.ok(fonts.length > 0 && fonts.every((size) => size >= 14), "no text under 14px");
});
