// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/** @param {string} path */
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const skill = read("../.claude/skills/explainer/SKILL.md");

test("the explainer skill has a name and a description short enough for Claude Code to load", () => {
  const [, name, description] = /^---\nname: (.*)\ndescription: (.*)\n---\n/.exec(skill) ?? [];
  assert.equal(name, "explainer");
  assert.ok(description.length > 100 && description.length <= 1024, `${description.length} characters`);
});

test("the buttons the skill tells Phil to tap are the ones on the page", () => {
  const screens = ["shelf", "sheets", "door"].map((name) => read(`./src/explainer/ui/${name}.tsx`)).join("\n");
  const tapped = [...skill.slice(skill.indexOf("how to watch it")).matchAll(/\*\*(.+?)\*\*/g)].map((one) => one[1]);
  assert.deepEqual(tapped, ["Make one", "Paste one that's already written", "Open it"]);
  for (const words of tapped) assert.ok(new RegExp(`^\\s*${words}$|name: "${words}"`, "m").test(screens), words);
});

test("the film it writes is somewhere git ignores, so one of his own designs never reaches the public repo", () => {
  assert.ok(skill.includes("`films/<short-name>.json`"));
  assert.ok(read("../.gitignore").split("\n").includes("/films/"));
});

test("the ways it runs the checker are ways the checker knows", () => {
  const checker = read("./explainer-check.mjs");
  const asked = new Set([...skill.matchAll(/(?:explainer-check\.mjs|add `)[^\n]*/g)].flatMap((one) => one[0].match(/--[a-z]+/g) ?? []));
  assert.deepEqual([...asked].sort(), ["--keep", "--parts", "--still", "--stills"]);
  for (const flag of asked) assert.ok(checker.includes(`"${flag}"`), flag);
});
