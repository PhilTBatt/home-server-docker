import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { codeWordIn } from "./code-words.js";
import { idsOf } from "./phrase-ways.js";
import { hubsPages } from "./stand-in-pages.js";

const kit = fileURLToPath(new URL("../../lab/kits/any-words/", import.meta.url));
const cases = readdirSync(`${kit}cases`).sort();
type Want = { said: string; want: string[] };
type Marked = { said: string; got: string; right: boolean; acted: boolean };
const wantsOf = (id: string): Want[] => JSON.parse(readFileSync(`${kit}cases/${id}/want.json`, "utf8")) as Want[];

test("every line in the kit for trying Claude's own choices has an answer, and every answer is still a set phrase", async () => {
  const pages = await hubsPages();
  assert.equal(readFileSync(`${kit}kit.conf`, "utf8").includes("KIT_RUNS=1"), true);
  assert.equal(cases.length, 5, "README.md in the kit says how many messages it uses");
  for (const id of cases) {
    const ask = readFileSync(`${kit}cases/${id}/ask.md`, "utf8");
    const wants = wantsOf(id);
    assert.deepEqual([...ask.matchAll(/^\d+\. "(.+)"$/gm)].map((found) => found[1]), wants.map((one) => one.said), id);
    for (const { said, want } of wants) assert.ok(want[0] === "none" || idsOf(want[0]).length > 0 || /^keep the [a-z]+ up (?:for|until) /.test(want[0]) || codeWordIn(want[0], true, true, true, pages) !== null, `${id}, ${said}: ${want[0]} isn't a set phrase any more`);
  }
  assert.ok(existsSync(`${kit}skill/SKILL.md`));
});

test("the kit's check passes the right phrases however they're spelt, and fails anything done that wasn't asked for", async () => {
  const { marked } = (await import(`${kit}check.mjs`)) as { marked(wants: Want[], answer: string): Marked[] };
  for (const id of cases) {
    const wants = wantsOf(id);
    const all = Object.fromEntries(wants.map((one, at) => [String(at + 1), one.want[0].toUpperCase()]));
    assert.ok(marked(wants, `Here you are: ${JSON.stringify(all)}`).every((one) => one.right), id);
    const none = marked(wants, JSON.stringify(Object.fromEntries(wants.map((_, at) => [String(at + 1), "find my phone"]))));
    assert.ok(none.filter((one) => !one.right).length >= wants.length - 1, id);
    assert.equal(none.every((one) => one.acted), wants.every((one) => one.want[0] === "none"), id);
  }
});
