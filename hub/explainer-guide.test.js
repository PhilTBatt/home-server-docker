// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { check } from "./explainer-check.mjs";
import { bundledText, source } from "./forge-rig.js";

const { readExplanation, most, pushMost } = await bundledText(`
export { readExplanation, most } from "./src/explainer/format.ts";
export { pushMost } from "./src/forge/running.ts";
`);
const text = source("../jarvis/film-example.json");
const film = JSON.parse(text);

test("the film Jarvis's film maker is shown is read by the strict reader, is small, and is what a first go should be", () => {
  const read = readExplanation(film);
  assert.equal(read.problem, undefined);
  assert.ok(text.length < 6 * 1024, `${text.length} characters`);
  assert.deepEqual(Object.keys(film.from), ["design"], "its design is its own");
  assert.equal(film.sources, undefined, "the pages are added by Jarvis's own code");
  assert.ok(film.notes.length > 0);
  assert.deepEqual(film.from.design.links, [], "everything moves by touch");
  assert.equal(film.moments[0].look, "real");
  assert.equal(film.moments.at(-1).look, "real");
});

test("in the film he's shown nothing looks wrong, the pedal lifts the rod and the rod lifts the lid, and with the rod out the lid stays shut", async () => {
  const done = /** @type {any} */ (await check(film));
  assert.equal(done.problem, undefined);
  assert.deepEqual([...done.missing, ...done.found], []);
  const { press, "no-rod": without } = done.kept.runs;
  assert.equal(press.stop, null);
  assert.equal(without.stop, null);
  const furthest = (/** @type {any} */ run, /** @type {string} */ joint) => Math.max(0, ...(run.moves[joint] ?? [0]).map(Math.abs));
  assert.equal(furthest(press, "pedal-turn"), 13);
  assert.ok(furthest(press, "rod-slide") > 10, "the rod goes up");
  assert.ok(furthest(press, "lid-turn") > 45, "the lid opens");
  assert.equal(furthest(without, "pedal-turn"), 13);
  assert.equal(furthest(without, "lid-turn"), 0);
});

test("the numbers the film maker is told are the ones the reader and the machine keep to", () => {
  const guide = source("../jarvis/src/film-guide.ts");
  for (const words of [`"say" is up to ${most.say} characters`, `A label is ${most.label} at most, a title ${most.title}`, `slide ${pushMost.slide} mm or turn ${pushMost.turn} degrees a step`]) assert.ok(guide.includes(words), words);
  const moment = (/** @type {string} */ say) => ({ ...film, moments: [{ ...film.moments[0], say }] });
  assert.equal(readExplanation(moment("Letters, digits 12 . , : ; ' ( ) / % + ! ? & - and spaces")).problem, undefined);
  assert.match(readExplanation(moment("A long dash \u2014 here")).problem, /can't be used/);
});

test("a push goes through as many parts as the film maker is told it does: two that are pushed work, a third jams, and one fixed to another counts as the same", async () => {
  const guide = source("../jarvis/src/film-guide.ts");
  assert.ok(guide.includes("the driven part moves a second, the second moves a third, and a fourth jams"));
  const row = (/** @type {number} */ parts, /** @type {boolean} */ joined) => {
    const ids = ["a", "b", "c", "d"].slice(0, parts);
    const on = (/** @type {string} */ id, /** @type {number} */ k) => (joined && k === 3 ? { on: "c", kind: "fixed" } : { on: null, kind: "slide", min: k === 0 ? null : 0, spring: k === 0 ? "none" : "less" });
    const design = {
      v: 1, sizes: [], gap: 0.3, links: [], back: false, ends: "runs", note: "", sure: "mine",
      parts: ids.map((id, k) => ({ id, name: `Example ${id}`, colour: "blue", at: [k * 12, 0, 0], turn: [0, 0, 0], shape: { kind: "box", size: [11.7, 8, 8] }, does: "" })),
      joints: ids.map((id, k) => ({ id: `${id}-slide`, part: id, at: [0, 0, 0], axis: "x", min: null, max: null, spring: "none", free: false, ...on(id, k) })),
      drive: [{ joint: "a-slide", by: "hand", from: 0, to: 3, rpm: 10 }],
    };
    return { v: 1, name: "Example row", from: { design }, runs: [{ name: "push", fine: 4 }], moments: [{ id: "push", title: "Example", say: "", look: "real", view: { on: ["everything"], from: [-90, 20] }, run: { name: "push", to: 1 } }] };
  };
  const stopOf = async (/** @type {any} */ asked) => /** @type {any} */ (await check(asked)).kept.runs.push.stop;
  assert.equal(await stopOf(row(3, false)), null);
  assert.match((await stopOf(row(4, false))).say, /hits/);
  assert.equal(await stopOf(row(4, true)), null);
});

test("a moment given longer than its line does what the film maker is told: the words keep their pace and what moves is spread over all of it", async () => {
  const long = structuredClone(film);
  long.moments[0].seconds = 20;
  const [before, after] = [/** @type {any} */ (await check(film)), /** @type {any} */ (await check(long))].map((done) => done.film.beats[0]);
  assert.equal(after.seconds, 20);
  assert.equal(after.spoken, before.spoken);
  assert.deepEqual(after.lines, before.lines);
  assert.ok(before.act[1] < 6 && after.act[1] > 15, `the move ends at ${before.act[1]} and ${after.act[1]}`);
});

test("a picture is taken when a moment's run stops, so an arrow or a mark whose words come later isn't in it, as the film maker is told, and the film has both", async () => {
  const late = structuredClone(film);
  late.moments = [{ ...late.moments[0], say: "Your foot goes down on the pedal, the lid opens by itself, and it turns on the hinge.", seconds: 10, run: { name: "press", to: 1, when: [0.1, 0.3] }, marks: ["hinge"], arrows: [{ on: "body", at: [-40, -23, 20], push: [0, 0, -8], say: "by itself" }] }];
  const done = /** @type {any} */ (await check(late));
  const [beat] = done.film.beats;
  const shownAt = (/** @type {number} */ into) => {
    const state = done.film.at(beat.from + into, { aspect: 2 });
    return [state.pointers[0].shown, state.drawings.find((/** @type {any} */ one) => one.mark.id === "hinge")?.shown ?? 0];
  };
  assert.ok(Math.abs(beat.still - 3) < 0.01, `taken at ${beat.still}`);
  assert.deepEqual(shownAt(beat.still), [0, 0]);
  assert.deepEqual(shownAt(8), [1, 1]);
});
