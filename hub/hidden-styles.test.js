// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const css = ["style.css", "workshop-page.css"].map((name) => readFileSync(new URL(name, import.meta.url), "utf8")).join("\n");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim()), body }));
const selectors = new Set(rules.flatMap((rule) => rule.selectors));

const coveredElsewhere = new Map([
  ["nb-check", "#notebook-brain-row[hidden]"],
  ["talk-asking", ".talk-sheet [hidden]"],
  ["talk-choices", ".talk-sheet [hidden]"],
  ["wand-ask", ".wand [hidden]"],
]);

/** @param {string} name */
function shownByItsOwnRule(name) {
  return rules.some((rule) => rule.selectors.includes(`.${name}`) && /display:\s*(?!none)[a-z-]+/.test(rule.body));
}

test("a class that sets its own display doesn't undo the hidden attribute: each one on an element the page starts hidden has a [hidden] rule", () => {
  const names = new Set();
  for (const [tag] of html.matchAll(/<[a-z0-9]+\b[^>]*>/g)) {
    if (!/\shidden(?=[\s>])/.test(tag)) continue;
    for (const name of (/class="([^"]*)"/.exec(tag)?.[1] ?? "").split(/\s+/)) if (name !== "" && shownByItsOwnRule(name)) names.add(name);
  }
  assert.ok(names.has("round"), "the find-my-phone and note buttons are among them");
  for (const name of names) {
    const cover = coveredElsewhere.get(name) ?? `.${name}[hidden]`;
    assert.ok(selectors.has(cover), `.${name} sets display, so a hidden one needs "${cover}" in style.css`);
  }
  for (const cover of new Set(coveredElsewhere.values())) assert.match(rules.find((rule) => rule.selectors.includes(cover))?.body ?? "", /display:\s*none/, cover);
});

test("the two round buttons, which the page hides by script, really go when hidden", () => {
  const rule = rules.find((one) => one.selectors.includes(".round[hidden]"));
  assert.deepEqual(rule?.selectors, [".round[hidden]"]);
  assert.match(rule?.body ?? "", /^\s*display:\s*none;\s*$/);
});

test("a box the page starts hidden really is, since every input, dropdown and text box is given a display of its own", () => {
  for (const name of ["input", "select", "textarea"]) assert.ok(rules.some((rule) => rule.selectors.includes(`${name}[hidden]`) && /display:\s*none/.test(rule.body)), name);
  assert.match(html, /<input id="worklog-photo-file"[^>]*\shidden>/);
});

test("a box beside its button is the button's height, so the two line up, and a sheet's last buttons don't touch", () => {
  const rule = (/** @type {string} */ selector) => rules.find((one) => one.selectors.includes(selector))?.body ?? "";
  for (const box of ["input", "select"]) assert.match(rule(`.lists-add-row > ${box}`), /margin:\s*0;/, box);
  assert.match(rule(".parts-form > button + button"), /margin-top:\s*8px;/);
});
