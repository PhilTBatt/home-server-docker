// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { cardEveryMs, dayMapAddress, playingWord } from "./daymap-card.js";

test("the phone's day map asks GET /daymap for today or yesterday, at most once a minute, and lights the speed that's playing", () => {
  assert.equal(dayMapAddress("today"), "/api/daymap?day=today");
  assert.equal(dayMapAddress("yesterday"), "/api/daymap?day=yesterday");
  assert.equal(cardEveryMs, 60_000);
  assert.equal(playingWord(null), "");
  assert.equal(playingWord({ t: 0, speed: 8, playing: true, at: 0 }), "8");
  assert.equal(playingWord({ t: 0, speed: 1, playing: false, at: 0 }), "");
});

test("the card's controls are 44px targets, the card starts hidden, and its classes are its own", () => {
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const card = /<section id="daymap-card"[^]*?<\/section>/.exec(index)?.[0] ?? "";
  assert.match(card, /^<section id="daymap-card" class="card" aria-labelledby="daymap-heading" hidden>/);
  for (const play of ["rewind", "1", "8", "60"]) assert.match(card, new RegExp(`data-play="${play}"`));
  assert.doesNotMatch(card, /style=/);
  assert.match(style, /\.daymap-play \{[^}]*min-height: 44px;/);
  assert.match(style, /\.daymap-scrub \{[^}]*min-height: 44px;/);
  const classes = [...card.matchAll(/class="([^"]+)"/g)].flatMap((match) => match[1].split(" ")).filter((name) => name !== "card" && name !== "card-label" && name !== "small" && name !== "pick");
  for (const name of classes) assert.match(name, /^daymap-/, name);
});
