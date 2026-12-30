import assert from "node:assert/strict";
import { test } from "node:test";
import { draftOf, knownPart, knownParts, partGroups } from "./known.js";
import { mostDesignTitle, mostLabel, mostParams, readDesign, refusedStatement, withValues } from "./scad.js";

const onStep = (value: number, step: number) => Math.abs(value / step - Math.round(value / step)) < 1e-6;
const twice = (words: readonly string[]) => words.filter((word, at) => words.indexOf(word) !== at);

test("every known part is a design the designer takes, exactly as written", () => {
  for (const part of knownParts) {
    const draft = draftOf(part);
    assert.deepEqual(readDesign(draft), { design: draft }, part.id);
    assert.equal(refusedStatement(part.scad), null, part.id);
    assert.doesNotMatch(part.scad, /\b(include|use|import|surface|minkowski)\b|\/\/|\/\*/, part.id);
    assert.ok(part.sizes.length > 0 && part.sizes.length <= mostParams, part.id);
    assert.ok(withValues(draft, Object.fromEntries(part.sizes.map((size) => [size.name, size.max]))) !== null, part.id);
  }
});

test("every group has parts, and an id finds its own part and nothing else", () => {
  assert.deepEqual(twice(knownParts.map((part) => part.id)), []);
  for (const group of partGroups) assert.ok(knownParts.some((part) => part.group === group), group);
  for (const part of knownParts) {
    assert.match(part.id, /^[a-z][a-z-]{1,31}$/);
    assert.equal(knownPart(part.id), part);
  }
  assert.equal(knownPart("nothing"), null);
});

test("no two parts answer to the same name, and a part answers to its own title", () => {
  assert.deepEqual(twice(knownParts.flatMap((part) => part.names)), []);
  for (const part of knownParts) {
    for (const name of part.names) assert.match(name, /^[a-z]+( [a-z]+)*$/, `${part.id}: ${name}`);
    assert.ok(part.names.includes(part.title.toLowerCase()) || part.names.some((name) => part.title.toLowerCase().replace(/-/g, " ") === name), part.id);
  }
});

test("a size's usual value sits on its step and inside its range, and the file starts with the same number", () => {
  for (const part of knownParts) {
    for (const size of part.sizes) {
      const which = `${part.id}: ${size.name}`;
      assert.ok(size.min < size.max && size.value >= size.min && size.value <= size.max, which);
      for (const value of [size.value, size.min, size.max]) assert.ok(onStep(value, size.step), `${which} ${value}`);
      assert.ok(part.scad.startsWith(`${size.name} = ${size.value};\n`) || part.scad.includes(`\n${size.name} = ${size.value};\n`), which);
      assert.ok((part.scad.match(new RegExp(`\\b${size.name}\\b`, "g")) ?? []).length > 1, `${which} does nothing`);
      assert.equal(size.unit, size.way === "count" ? "" : size.way === "angle" ? "deg" : "mm", which);
      if (size.way === "count") assert.equal(size.step, 1, which);
    }
  }
});

test("a word means one size in a part, so a heard size never lands on two", () => {
  for (const part of knownParts) {
    assert.deepEqual(twice(part.sizes.flatMap((size) => size.words)), [], part.id);
    for (const size of part.sizes) {
      assert.ok(size.words.length > 0, `${part.id}: ${size.name}`);
      for (const word of size.words) assert.match(word, /^[a-z]+( [a-z]+)*$/, `${part.id}: ${word}`);
    }
    const heard = part.sizes.flatMap((size) => size.words);
    for (const pair of [["wide", "width"], ["long", "length"], ["tall", "height"], ["high", "height"], ["deep", "depth"]]) assert.equal(heard.includes(pair[0]), heard.includes(pair[1]), `${part.id}: ${pair.join(" and ")}`);
  }
});

test("a question is one short question, every size that must fit a real thing has one, and a screw's asks for a screw", () => {
  for (const part of knownParts) {
    for (const size of part.sizes) {
      const which = `${part.id}: ${size.name}`;
      if (size.ask !== null) {
        assert.match(size.ask, /^[A-Z][^?]*\?$/, which);
        assert.ok(size.ask.length <= 100, which);
        assert.ok(size.unit === "mm" || size.way === "count", which);
      }
      if (size.fits === true) assert.ok(size.ask !== null, `${which} must fit and is never asked`);
      if (size.screw === true) {
        assert.deepEqual([size.way, size.unit, size.fits], ["hole", "mm", undefined], which);
        if (size.ask !== null) assert.match(size.ask, /^What screw .*, like M3\?$/, which);
      }
    }
    assert.ok(part.sizes.filter((size) => size.ask !== null).length <= 3, part.id);
    assert.ok(part.sizes.some((size) => size.ask !== null), `${part.id} asks nothing`);
    assert.ok(part.sizes.filter((size) => size.screw === true).length <= 1, part.id);
  }
});

test("a part's words fit where they are shown, one plain sentence each", () => {
  for (const part of knownParts) {
    assert.ok(part.title.length <= mostDesignTitle, part.id);
    for (const size of part.sizes) assert.ok(size.label.length <= mostLabel, `${part.id}: ${size.label}`);
    for (const line of [part.about, part.print]) {
      assert.match(line, /^[A-Z][^.]*\.$/, `${part.id}: ${line}`);
      assert.ok(line.length <= 140, `${part.id}: ${line}`);
    }
  }
});

test("sizes said before it was made go in the draft and the rest stay usual", () => {
  const spacer = knownPart("spacer");
  assert.ok(spacer !== null);
  assert.deepEqual(draftOf(spacer, { height: 24 }).params.map((size) => [size.name, size.value]), [["height", 24], ["hole", 3.4], ["width", 8]]);
  assert.equal(spacer.sizes[0].value, 10);
});
