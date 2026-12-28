import assert from "node:assert/strict";
import { test } from "node:test";
import { ideas, ideasInOrder, ideaLink } from "./ideas.js";
import { electronicsKinds } from "./searches.js";

const said = (text: string, most: number) => assert.ok(text.length > 0 && text.length <= most && /^[\x20-\x7E]+$/.test(text) && text === text.trim(), text);

test("there are 40 to 60 ideas, over half of them robot parts, and robot parts come first", () => {
  assert.ok(ideas.length >= 40 && ideas.length <= 60, String(ideas.length));
  assert.ok(ideas.filter((idea) => idea.kind === "robot parts").length > ideas.length / 2);
  assert.equal(new Set(ideas.map((idea) => idea.id)).size, ideas.length);
  assert.equal(new Set(ideas.map((idea) => idea.name)).size, ideas.length);
  const kinds = ideasInOrder([]).map((idea) => idea.kind);
  assert.deepEqual([...new Set(kinds)], [...electronicsKinds]);
  assert.deepEqual(kinds, [...kinds].sort((a, b) => electronicsKinds.indexOf(a) - electronicsKinds.indexOf(b)));
});

test("each says what it is, what's inside, what it's good for in one line, and about what it should cost", () => {
  for (const idea of ideas) {
    assert.match(idea.id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    said(idea.name, 45);
    said(idea.inside, 130);
    said(idea.goodFor, 100);
    if (idea.mind !== null) said(idea.mind, 190);
    const { low, high, seen } = idea.price;
    assert.ok(low >= 0 && high > low && high <= 60, idea.id);
    if (seen === null) continue;
    assert.ok(seen.pounds > 0 && /^(?:new|used) at [A-Z]/.test(seen.where) && /^\d{4}-\d{2}-\d{2}$/.test(seen.on), idea.id);
    assert.ok(["uk.webuy.com", "thepihut.com"].includes(new URL(seen.url).hostname), idea.id);
  }
});

test("no idea is a Kindle, and none is a thing that can kill him to take apart", () => {
  for (const idea of ideas) assert.doesNotMatch(JSON.stringify(idea), /kindle|microwave|\bcrt\b|hoverboard|defib/i, idea.id);
});

test("anything that would hurt a Pico, or him, says so", () => {
  const minds = Object.fromEntries(ideas.map((idea) => [idea.id, idea.mind ?? ""]));
  for (const id of ["roomba-500-600", "roomba-700-800", "distance-sensors", "sensor-kits", "arduinos", "meccanoid", "small-screens"]) assert.match(minds[id], /5 V/, id);
  for (const id of ["tt-motors", "big-servos", "small-servos", "nema17", "vex", "roomba-wheels"]) assert.match(minds[id], /driver board|A4988|their own 5 V|never a Pico/, id);
  for (const id of ["cheap-robot-vacuums", "dead-laptops", "cracked-phones", "rc-cars"]) assert.match(minds[id], /batter/, id);
  for (const id of ["printers-3d", "old-printers", "bench-supplies", "multimeters"]) assert.match(minds[id], /mains|power section/, id);
  assert.match(minds["dvd-drives"], /Never power the laser/);
});

test("its link opens that search on eBay's UK site and nothing else", () => {
  for (const idea of ideas) {
    const link = new URL(ideaLink(idea));
    assert.equal(`${link.origin}${link.pathname}`, "https://www.ebay.co.uk/sch/i.html");
    assert.deepEqual([...link.searchParams.keys()], ["_nkw", "LH_PrefLoc", "_sop"]);
    assert.equal(link.searchParams.get("_nkw"), idea.words);
    assert.ok(idea.words.length <= 100, idea.id);
    for (const group of idea.words.match(/\([^)]*\)/g) ?? []) assert.match(group, /^\((?:"[a-z0-9+ ]+"|[a-z0-9./+-]+)(?:,(?:"[a-z0-9+ ]+"|[a-z0-9./+-]+))*\)$/, `${idea.id}: ${group}`);
  }
});

test("a saved idea is marked where it is, and a star for one that's gone from the list changes nothing", () => {
  const list = ideasInOrder(["webcams", "an-old-idea"]);
  assert.deepEqual(list.filter((idea) => idea.starred).map((idea) => idea.id), ["webcams"]);
  assert.equal(list.length, ideas.length);
});
