import assert from "node:assert/strict";
import { test } from "node:test";
import type { HubEvent } from "../events/feed.js";
import { createRecaps, doingSentence, durationWords, houseSentence, placesSentence, weekLastSentence, weekPlacesSentence, within, type DayFacts, type VisitDay, type WeekFacts } from "./recap.js";

const sunday = new Date("2026-11-29T19:05:00.000Z");
const visits: VisitDay[] = [
  { day: "2026-11-29", visits: [{ id: "office", name: "Example Office", from: "2026-11-29T08:40:00.000Z", to: "2026-11-29T17:30:00.000Z" }, { id: "home", name: "Example Home", from: "2026-11-29T18:10:00.000Z", to: null }, { id: "gym", name: "Example Gym", from: "2026-11-29T17:40:00.000Z", to: "2026-11-29T18:00:00.000Z" }] },
  { day: "2026-11-28", visits: [{ id: "gym", name: "Example Gym", from: "2026-11-28T10:00:00.000Z", to: "2026-11-28T11:00:00.000Z" }] },
  { day: "2026-11-24", visits: [{ id: "office", name: "Example Office", from: "2026-11-24T08:40:00.000Z", to: "2026-11-24T17:00:00.000Z" }] },
  { day: "2026-11-23", visits: [{ id: "office", name: "Example Office", from: "2026-11-23T08:40:00.000Z", to: "2026-11-23T17:00:00.000Z" }] },
  { day: "2026-11-22", visits: [{ id: "office", name: "Example Office", from: "2026-11-22T08:40:00.000Z", to: "2026-11-22T17:00:00.000Z" }] },
];

function event(kind: HubEvent["kind"], at: string, seq = 1): HubEvent {
  return { seq, at, kind, audience: "home", title: "t", facts: {} };
}

const today: HubEvent[] = [event("morning.up", "2026-11-29T07:05:00.000Z"), event("reminder.due", "2026-11-29T09:00:00.000Z"), event("reminder.due", "2026-11-29T12:00:00.000Z"), event("dogs.walked", "2026-11-29T13:00:00.000Z"), event("note.arrived", "2026-11-29T14:00:00.000Z"), event("place.arrived", "2026-11-29T08:40:00.000Z")];

test("a day's recap is three sentences of place names, London times and counts, never a coordinate", async () => {
  const recaps = createRecaps({ days: async () => visits, events: (day) => (day === "2026-11-29" ? today : null), played: async () => 80, commits: async () => new Map([["2026-11-29", 4]]) }, { now: () => sunday });
  const recap = await recaps.day("today", true);
  assert.deepEqual(recap.sentences, [
    "You were up at 07:05, then you were at Example Office from 08:40 to 17:30 and Example Gym from 17:40 to 18:00, and home by 18:10.",
    "You played games for 1 hour 20 minutes and made 4 commits.",
    "On the hub, 2 reminders went off, the dogs were walked once and 1 note reached the brain's inbox.",
  ]);
  assert.equal(recap.names, true);
  assert.equal(recap.facts.day, "2026-11-29");
  assert.doesNotMatch(JSON.stringify(recap), /"lat"|"lon"|metres/);
});

test("without names, the day's places are counted and timed, and no place name is anywhere in the answer", async () => {
  const recaps = createRecaps({ days: async () => visits }, { now: () => sunday });
  const recap = await recaps.day("today", false);
  assert.equal(recap.sentences[0], "You went out to your places twice, from 08:40 to 18:00, and home by 18:10.");
  assert.doesNotMatch(JSON.stringify(recap), /Example/);
  assert.equal(recap.names, false);
});

test("a stay at home that began before midnight counts on the days it lasted through, and leaving it is never called staying in", async () => {
  const home = (from: string, to: string | null) => ({ id: "home", name: "Example Home", from, to });
  const said = async (span: "today" | "yesterday", visits: VisitDay[]) => (await createRecaps({ days: async () => visits }, { now: () => sunday }).day(span, true)).sentences[0];
  const sinceFriday = [{ day: "2026-11-27", visits: [home("2026-11-27T18:00:00.000Z", null)] }];
  assert.equal(await said("today", sinceFriday), "You stayed home today.");
  assert.equal(await said("yesterday", sinceFriday), "You stayed home yesterday.");
  const leftToday = [{ day: "2026-11-27", visits: [home("2026-11-27T18:00:00.000Z", "2026-11-29T10:00:00.000Z")] }];
  assert.equal(await said("yesterday", leftToday), "You stayed home yesterday.");
  assert.equal(await said("today", leftToday), "You were at home until 10:00.");
  assert.equal(await said("today", [{ day: "2026-11-29", visits: [home("2026-11-29T15:00:00.000Z", null)] }, ...leftToday]), "You were at home until 10:00, and home by 15:00.");
  const office = { id: "office", name: "Example Office", from: "2026-11-29T08:40:00.000Z", to: "2026-11-29T17:30:00.000Z" };
  assert.equal(await said("today", [{ day: "2026-11-29", visits: [office] }, { day: "2026-11-28", visits: [home("2026-11-28T18:00:00.000Z", "2026-11-29T08:00:00.000Z")] }]), "You were at Example Office from 08:40 to 17:30.");
  const weekend = { id: "gym", name: "Example Gym", from: "2026-11-27T20:00:00.000Z", to: "2026-11-29T16:00:00.000Z" };
  assert.equal(await said("yesterday", [{ day: "2026-11-27", visits: [weekend] }]), "You were at Example Gym from 00:00.", "he left the day after, so no time that day");
});

test("London times follow summer time", () => {
  const facts: DayFacts = { day: "2026-07-01", up: null, stays: null, played: null, commits: null, house: null };
  assert.equal(placesSentence(facts, "today"), "I can't say where you went today.");
  return createRecaps({ days: async () => [{ day: "2026-07-01", visits: [{ id: "office", name: "Example Office", from: "2026-07-01T07:40:00.000Z", to: "2026-07-01T16:00:00.000Z" }] }] }, { now: () => new Date("2026-07-01T20:00:00.000Z") })
    .day("today", true)
    .then((recap) => assert.equal(recap.sentences[0], "You were at Example Office from 08:40 to 17:00."));
});

test("yesterday's recap reads the day before, and the sources it asks for get that day's span", async () => {
  const spans: Array<[number, number]> = [];
  const recaps = createRecaps({ days: async () => visits, played: async (from, to) => (spans.push([from, to]), 0), events: () => null }, { now: () => sunday });
  const recap = await recaps.day("yesterday", true);
  assert.equal(recap.facts.day, "2026-11-28");
  assert.equal(recap.sentences[0], "You were at Example Gym from 10:00 to 11:00.");
  assert.equal(recap.sentences[1], "No games yesterday.");
  assert.equal(recap.sentences[2], "That's the day.");
  assert.deepEqual(spans, [[Date.parse("2026-11-28T00:00:00.000Z"), Date.parse("2026-11-29T00:00:00.000Z")]]);
});

test("with every source off it's still three sentences, saying it can't tell rather than making anything up", async () => {
  const recap = await createRecaps({}, { now: () => sunday }).day("today", true);
  assert.deepEqual(recap.sentences, ["I can't say where you went today.", "There's nothing from games or code today.", "That's your day so far."]);
  const week = await createRecaps({}, { now: () => sunday }).week(true);
  assert.deepEqual(week.sentences, ["I can't say where you went this week.", "There's nothing from games or code this week.", "That's your week."]);
});

test("a source that fails or is slow is left out, as if it were off", async () => {
  const recaps = createRecaps({ days: async () => Promise.reject(new Error("no")), played: () => new Promise(() => {}), commits: () => { throw new Error("sync"); } }, { now: () => sunday, waitMs: 20 });
  const recap = await recaps.day("today", true);
  assert.deepEqual([recap.facts.stays, recap.facts.played, recap.facts.commits], [null, null, null]);
  assert.equal(await within(async () => 5, 20), 5);
});

test("the week runs Monday to today: days out, the places most often visited, play time, commits and the busiest day", async () => {
  const recaps = createRecaps({ days: async () => visits, week: async () => ({ minutes: 370, lastWeek: 330 }), commits: async (days) => (assert.equal(days, 7), new Map([["2026-11-24", 9], ["2026-11-29", 4], ["2026-11-22", 50]])) }, { now: () => sunday });
  const week = await recaps.week(true);
  assert.deepEqual([week.facts.from, week.facts.to, week.facts.days, week.facts.daysOut], ["2026-11-23", "2026-11-29", 7, 4]);
  assert.deepEqual(week.sentences, ["This week you were out on 4 of 7 days, most often at Example Office (3 days) and Example Gym (2).", "You played games for 6 hours 10 minutes and made 13 commits.", "Your busiest coding day was Tuesday, with 9 commits."]);
  const hidden = await recaps.week(false);
  assert.equal(hidden.sentences[0], "This week you were out on 4 of 7 days, at 2 of your places.");
  assert.doesNotMatch(JSON.stringify(hidden), /Example/);
});

test("the week's last sentence compares gaming with last week when there were no commits", () => {
  const base: WeekFacts = { from: "2026-11-23", to: "2026-11-29", days: 7, daysOut: 0, places: [], played: 100, lastWeek: 60, commits: 0, busiest: null };
  assert.equal(weekLastSentence(base), "That's 40 minutes more gaming than last week.");
  assert.equal(weekLastSentence({ ...base, played: 60, lastWeek: 185 }), "That's 2 hours 5 minutes less gaming than last week.");
  assert.equal(weekLastSentence({ ...base, played: 60, lastWeek: 60 }), "That's the same gaming as last week.");
  assert.equal(weekLastSentence({ ...base, played: 0, lastWeek: 0 }), "That's your week.");
  assert.equal(weekPlacesSentence(base), "The hub didn't see you out at your places this week.");
});

test("the words for durations, nothing done and a quiet hub", () => {
  assert.deepEqual([durationWords(1), durationWords(60), durationWords(61), durationWords(125)], ["1 minute", "1 hour", "1 hour 1 minute", "2 hours 5 minutes"]);
  assert.equal(doingSentence(0, 0, "today"), "No games or commits today.");
  assert.equal(doingSentence(null, 1, "today"), "You made 1 commit.");
  assert.equal(houseSentence({ reminders: 0, walks: 0, feeds: 0, notes: 0, deals: 0, achievements: 0 }, "today"), "It was a quiet day on the hub.");
  assert.equal(houseSentence({ reminders: 1, walks: 2, feeds: 3, notes: 4, deals: 5, achievements: 6 }, "today"), "On the hub, 1 reminder went off, the dogs were walked twice and the dogs were fed 3 times.");
  const home: DayFacts = { day: "2026-11-29", up: null, stays: [{ name: "Example Home", home: true, from: "09:00", to: null }], played: null, commits: null, house: null };
  assert.equal(placesSentence(home, "today"), "You stayed home today.");
  assert.equal(placesSentence({ ...home, stays: [] }, "today"), "The hub didn't see you at any of your places today.");
  assert.equal(placesSentence({ ...home, stays: [], up: "07:00" }, "today"), "You were up at 07:00.");
});

test("only the first three away visits are named; the rest are counted", () => {
  const stays = ["A", "B", "C", "D", "E"].map((name, index) => ({ name: `Example ${name}`, home: false, from: `1${index}:00`, to: `1${index}:30` }));
  assert.equal(placesSentence({ day: "2026-11-29", up: null, stays, played: null, commits: null, house: null }, "today"), "You were at Example A from 10:00 to 10:30, Example B from 11:00 to 11:30, Example C from 12:00 to 12:30 and 2 more places.");
});
