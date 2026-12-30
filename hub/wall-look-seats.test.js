// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { places } from "./wall-look-fixtures/places.js";
import { boxSizes, colourOf, column, edge, gap, grow, hostOf, isPlaces, lift, onWall, placesView, room, seated, tile, wordsHigh } from "./wall-look-seats.js";

const tabs = [{ id: "sky", name: "Tonight" }, { id: "moon", name: "The moon" }];

test("the words, the tiles and the picture all share one edge, one gap and one bottom line", () => {
  assert.equal(wordsHigh + gap + tile.high * 2 + gap, room.end - room.top);
  assert.equal(tile.wide * 2 + gap, column);
  assert.ok(Math.abs(lift.x + 690 * grow - (edge + column + gap)) < 0.01 && Math.abs(lift.x + 1830 * grow - (1920 - edge)) < 0.01, "the picture starts a gap after the tiles and ends at the edge");
  const box = onWall({ left: (690 * 2) / 3, top: (175 * 2) / 3, width: 30, height: 30 });
  assert.ok(Math.abs(box.left - ((edge + column + gap) * 2) / 3) < 0.01 && Math.abs(box.top - (room.top * 2) / 3) < 0.01, "and what's highlighted in it moves with it");
});

test("the row on top seats every place, in its own colour, with the count and the clock clear of the last", () => {
  const view = /** @type {import("./wall-look-seats.js").PlacesView} */ (placesView(places, { id: "sky", tabs, tab: "moon", steps: false, tone: "" }));
  assert.deepEqual([view.at, view.colour, view.seats.map((seat) => seat.key), view.seats.map((seat) => seat.bad), view.seats.at(-1)?.cog], ["day", "#FFC857", ["place:home", "place:day", "place:play", "place:server", "place:settings"], [false, false, false, true, false], true]);
  view.seats.forEach((seat, i) => assert.ok(i === 0 || seat.left >= view.seats[i - 1].left + view.seats[i - 1].wide - 1, seat.name));
  const end = /** @type {any} */ (view.seats.at(-1));
  assert.ok(140 + end.left + end.wide <= view.mail.left, "the last place ends before the count");
  assert.deepEqual([view.mail.count, view.mail.bad, colourOf(places.places[2])], [12, true, "#FF8FC2"]);
});

test("the bottom row is the page's own tabs, then a page that lives beside it, and a page with one tab has none", () => {
  const view = placesView(places, { id: "sky", tabs, tab: "moon", steps: false, tone: "" });
  assert.deepEqual(view?.low.map((seat) => [seat.key, seat.now]), [["tab:sky", false], ["tab:moon", true], ["page:overnight", false]]);
  const beside = placesView(places, { id: "overnight", tabs, tab: "night", steps: false, tone: "" });
  assert.deepEqual([beside?.at, beside?.low.find((seat) => seat.now)?.key, beside?.tiles.find((one) => one.here)?.key], ["day", "page:overnight", "sky"]);
  assert.deepEqual(placesView(places, { id: "music", tabs: [{ id: "music", name: "Now playing" }], tab: "music", steps: false, tone: "" })?.low, []);
  const steps = placesView(places, { id: "daymap", tabs: ["a", "b", "c"].map((id) => ({ id, name: id })), tab: "b", steps: true, tone: "bad" });
  assert.deepEqual([steps?.low.map((seat) => seat.done), steps?.tint], [[true, true, false], "#FF6A55"]);
  assert.equal(placesView(places, { id: "drive", tabs, tab: "x", steps: false, tone: "" }), null, "a page in no place keeps the frame it had");
  assert.equal(hostOf(places, "drive"), "drive");
});

test("a tile says the first thing that fits and isn't its own name, in its place's colour, and one that leads away says so", () => {
  const home = placesView(places, { id: "home", tabs, tab: "sky", steps: false, tone: "" });
  assert.deepEqual(home?.tiles.map((one) => [one.says, one.out, one.here, one.bad, one.colour]), [["Small Machines", true, false, false, "#FF8FC2"], ["1 not well", true, false, true, "#A48BFF"]]);
  const day = placesView(places, { id: "sky", tabs, tab: "sky", steps: false, tone: "" });
  assert.deepEqual(day?.tiles.map((one) => [one.says, one.out, one.here]), [["Lunch", false, false], ["Orion", false, true], ["", true, false]]);
});

test("the drive's tile waits to be chosen even in its own place, as it takes the whole screen", () => {
  const workshop = { ...places.places[1], tiles: places.places[1].tiles.map((one, i) => (i === 0 ? { ...one, id: "drive" } : one)) };
  const view = placesView({ ...places, places: places.places.map((one, i) => (i === 1 ? workshop : one)) }, { id: "sky", tabs, tab: "sky", steps: false, tone: "" });
  assert.deepEqual(view?.tiles.map((one) => [one.key, one.out]).slice(0, 2), [["drive", true], ["sky", false]]);
});

test("names too many for the row get smaller letters or lose their ends, never run off it", () => {
  const many = Array.from({ length: 14 }, (_, i) => ({ id: `t${i}`, name: `A long tab name ${i}` }));
  const { seats, size } = seated(many, 3, { room: 1800, most: 26, least: 9, size: 36 });
  const last = seats[seats.length - 1];
  assert.ok(last.left + last.wide <= 1801 && size < 36);
  assert.equal(seated(tabs, 0, { room: 1800, most: 26, least: 9, size: 36 }).size, 36);
});

test("the big words shrink until they and what's under them fit the box", () => {
  assert.ok(boxSizes({ kick: "Now", big: "4°", sub: "", rows: [] }, null).big > boxSizes({ kick: "Now", big: "Leave in sixteen minutes from now", sub: "It’s dry till nine and there’s a long wait after that, so take a coat and something to read.", rows: [] }, null).big);
  assert.ok(boxSizes({ kick: "Now", big: "4°", sub: "Dry", rows: [] }, [["One", "two"], ["Three", "four"], ["Five", "six"], ["Seven", "eight"]]).big < boxSizes({ kick: "Now", big: "4°", sub: "Dry", rows: [] }, null).big);
});

test("an answer that isn't the places is turned down", () => {
  assert.equal(isPlaces(places), true);
  for (const odd of [null, {}, { ...places, kind: "look" }, { ...places, places: [] }, { ...places, places: [{ id: "home", name: "Home", pages: [], tiles: [], also: [] }] }, { ...places, mail: undefined }, { ...places, mail: { count: 1 } }]) assert.equal(isPlaces(odd), false);
});
