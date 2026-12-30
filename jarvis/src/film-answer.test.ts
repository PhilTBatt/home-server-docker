import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEdits, mostFilmAnswer, mostFilmEdits, readFilmAnswer, type Edit } from "./film-answer.js";

const film = { v: 1, name: "Example film", from: { design: { parts: [{ id: "a", at: [0, 0, 0] }, { id: "b", at: [1, 2, 3] }] } }, moments: [{ id: "one", say: "Example one." }, { id: "two", say: "Example two." }], sources: [{ title: "Example page", url: "https://example.com/" }] };
const copy = () => structuredClone(film) as Record<string, unknown>;
const problemOf = (text: string): string => {
  const read = readFilmAnswer(text);
  assert.ok("problem" in read, `${text.slice(0, 60)} was read`);
  return read.problem;
};
const edited = (...edits: Edit[]): typeof film => {
  const done = applyEdits(copy(), edits);
  assert.ok("film" in done, "problem" in done ? done.problem : "");
  return done.film as typeof film;
};
const refused = (...edits: Edit[]): string => {
  const before = copy();
  const done = applyEdits(before, edits);
  assert.ok("problem" in done, "the edits were made");
  assert.deepEqual(before, film, "the film it was given was changed");
  return done.problem;
};

test("each of the four answers is read, on its own, in a code fence or with words round it", () => {
  const said = JSON.stringify({ film });
  for (const text of [said, `\n${said}\n`, `\`\`\`json\n${said}\n\`\`\``, `Here's the film:\n${said}\nThat's "it.`]) assert.deepEqual(readFilmAnswer(text), { kind: "film", film });
  assert.deepEqual(readFilmAnswer('{"good":true}'), { kind: "good" });
  assert.deepEqual(readFilmAnswer('{"cannot":"not-good"}'), { kind: "cannot", why: "not-good" });
  assert.deepEqual(readFilmAnswer('{"cannot":"not-safe"}'), { kind: "cannot", why: "not-safe" });
  const edits = [{ op: "replace", path: "/moments/0/say", value: "Example } with a \" in {it" }, { op: "remove", path: "/moments/1" }, { op: "add", path: "/moments/-", value: null }];
  assert.deepEqual(readFilmAnswer(JSON.stringify({ edits })), { kind: "edits", edits });
});

test("an answer that isn't exactly one of the four is refused, with a sentence to send back", () => {
  assert.match(problemOf(""), /no JSON object/);
  assert.match(problemOf("I can't do that."), /no JSON object/);
  assert.match(problemOf('[{"good":true}] {"good":true}'), /2 JSON objects/);
  assert.match(problemOf('{"good":true}\n{"good":true}'), /2 JSON objects/);
  assert.match(problemOf(JSON.stringify({ film }).slice(0, -5)), /isn't whole/);
  assert.match(problemOf('{"film":{"name":"Example}}'), /isn't whole/);
  assert.match(problemOf('{"film":{"v":1,}}'), /isn't JSON/);
  assert.match(problemOf("{film:{}}"), /isn't JSON/);
  assert.match(problemOf("{}"), /It has none/);
  assert.match(problemOf('{"good":true,"film":{}}'), /It has 'good', 'film'/);
  assert.match(problemOf('{"film":[]}'), /whole film/);
  assert.match(problemOf('{"good":false}'), /can only be true/);
  assert.match(problemOf('{"good":"true"}'), /can only be true/);
  assert.match(problemOf('{"cannot":"too-hard"}'), /"not-good" or "not-safe"/);
  assert.match(problemOf('{"html":"<b>"}'), /has the key 'html'/);
});

test("an answer that's too big, too deep, or has a key that could reach into the program is refused", () => {
  assert.match(problemOf(JSON.stringify({ film: { name: "x".repeat(mostFilmAnswer) } })), /too big/);
  assert.match(problemOf(JSON.stringify({ film: { name: "é".repeat(mostFilmAnswer / 2) } })), /too big/);
  assert.match(problemOf(`{"film":{"a":${"[".repeat(80)}${"]".repeat(80)}}}`), /deep/);
  for (const key of ["__proto__", "constructor", "prototype"]) assert.match(problemOf(`{"film":{"moments":[{"${key}":{"say":"x"}}]}}`), new RegExp(`called '${key}'`));
});

test("an edit has exactly its own keys, one of three ops and a path, and there are at most sixty", () => {
  const one = (edit: unknown): string => problemOf(JSON.stringify({ edits: [{ op: "remove", path: "/moments/0" }, edit] }));
  assert.match(one({ op: "move", from: "/a", path: "/b" }), /Edit 2 has the op 'move'/);
  assert.match(one({ op: "replace", path: "/name" }), /Edit 2, a "replace", has to have exactly these keys: op, path, value/);
  assert.match(one({ op: "remove", path: "/name", value: 1 }), /exactly these keys: op, path\./);
  assert.match(one({ op: "add", path: "/name", value: 1, note: "" }), /exactly these keys/);
  for (const path of ["name", "", "/", 3, "/a~2", `/${"a".repeat(300)}`]) assert.match(one({ op: "add", path, value: 1 }), /Edit 2 needs a path/);
  assert.match(one("remove it"), /Edit 2 has to be like/);
  assert.match(problemOf('{"edits":[]}'), /1 to 60 edits, and it has 0/);
  assert.match(problemOf('{"edits":{}}'), /1 to 60 edits\./);
  const many = Array.from({ length: mostFilmEdits + 1 }, () => ({ op: "remove", path: "/moments/0" }));
  assert.match(problemOf(JSON.stringify({ edits: many })), /and it has 61/);
  assert.equal((readFilmAnswer(JSON.stringify({ edits: many.slice(1) })) as { kind: string }).kind, "edits");
});

test("edits are made in order on a copy: one sees what the last one did", () => {
  const done = edited({ op: "replace", path: "/moments/1/say", value: "Example new." }, { op: "add", path: "/moments/0", value: { id: "first", say: "" } }, { op: "replace", path: "/moments/2/id", value: "last" }, { op: "add", path: "/moments/-", value: { id: "end", say: "" } }, { op: "remove", path: "/moments/1" });
  assert.deepEqual(done.moments, [{ id: "first", say: "" }, { id: "last", say: "Example new." }, { id: "end", say: "" }]);
  assert.deepEqual(edited({ op: "replace", path: "/from/design/parts/1/at/2", value: 9 }).from.design.parts[1]?.at, [1, 2, 9]);
  assert.equal((edited({ op: "add", path: "/moments/0/seconds", value: 9 }).moments[0] as unknown as { seconds: number }).seconds, 9);
  assert.deepEqual(Object.keys(edited({ op: "remove", path: "/name" })), ["v", "from", "moments", "sources"]);
  assert.equal((edited({ op: "add", path: "/a~1b~0c", value: 1 }) as unknown as Record<string, unknown>)["a/b~c"], 1);
});

test("what an edit puts in is a copy, so one value used twice isn't tied together", () => {
  const value = { id: "same", say: "Example." };
  const done = edited({ op: "add", path: "/moments/-", value }, { op: "add", path: "/moments/-", value }, { op: "replace", path: "/moments/2/say", value: "Example changed." });
  assert.equal(done.moments[3]?.say, "Example.");
  assert.equal(value.say, "Example.");
});

test("one edit that can't be done means none are, and the sentence says which it was", () => {
  const good: Edit = { op: "replace", path: "/name", value: "Example other" };
  assert.match(refused(good, { op: "replace", path: "/moments/2/say", value: "" }), /^Edit 2 \(replace '\/moments\/2\/say'\) can't be done: there's nothing at '\/moments\/2': that list has 2, counted from 0\. None/);
  assert.match(refused(good, { op: "remove", path: "/moments/2" }), /no place '2' in that list to remove/);
  assert.match(refused({ op: "add", path: "/moments/3", value: {} }), /no place '3' in that list to add/);
  for (const place of ["-", "-1", "01", "1.5", "1e0", "length", ""]) assert.match(refused({ op: "replace", path: `/moments/${place}`, value: {} }), /in that list to replace/);
  assert.match(refused({ op: "replace", path: "/about", value: "x" }), /there's no 'about' there to replace: "add" puts in a new one/);
  assert.match(refused({ op: "remove", path: "/about" }), /there's no 'about' there to remove/);
  assert.match(refused({ op: "add", path: "/moments/0/say/0", value: "x" }), /nothing inside '\/moments\/0\/say'/);
  assert.match(refused({ op: "add", path: "/runs/0", value: {} }), /nothing at '\/runs'/);
  assert.match(refused({ op: "replace", path: "/name", value: "x".repeat(mostFilmAnswer) }), /over 200 KB/);
  assert.match(refused(), /1 to 60 edits/);
});

test("an edit can't touch the sources, or reach into the program through a path or a value", () => {
  for (const edit of [{ op: "remove", path: "/sources" }, { op: "add", path: "/sources/-", value: {} }, { op: "replace", path: "/sources/0/url", value: "https://example.com/other" }] as Edit[]) assert.match(refused(edit), /"sources" isn't yours to change/);
  for (const key of ["__proto__", "constructor", "prototype"]) {
    assert.match(refused({ op: "add", path: `/${key}/polluted`, value: 1 }), new RegExp(`'${key}' in it`));
    assert.match(refused({ op: "add", path: `/moments/0/${key}`, value: 1 }), new RegExp(`'${key}' in it`));
    assert.match(refused({ op: "add", path: "/moments/-", value: JSON.parse(`{"a":[{"${key}":{}}]}`) }), new RegExp(`called '${key}'`));
  }
  assert.match(refused({ op: "replace", path: "/toString", value: 1 }), /there's no 'toString'/);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});
