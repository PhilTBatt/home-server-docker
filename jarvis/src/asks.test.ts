import assert from "node:assert/strict";
import { test } from "node:test";
import { codeWordIn, neverMindWords, type WallPageList } from "./code-words.js";
import { allowedHubTools } from "./hub-tools.js";
import { matchers, phrases } from "./phrases.js";
import { pageToolName } from "./wall-page.js";

type Line = { id: string; tab: string; head: string; says: string; by: string | null; claude: string | null; tools: string[]; his: string[]; hub: string[]; guests?: string };
type Asks = { askLines: Line[]; askTops: Line[]; showTiles: { id: string; says: string; page: string; tab?: string }[]; filled(words: string, names: Record<string, string | null>): string | null; said(words: string): string; lightToSay(names: string[]): string };
type Pages = { wallPages: { id: string; title: string; say: string[] }[] };

const { askLines, askTops, showTiles, filled, said, lightToSay } = (await import(new URL("../../api/src/modules/look/asks.ts", import.meta.url).href)) as Asks;
const { wallPages } = (await import(new URL("../../api/src/modules/wall/pages.ts", import.meta.url).href)) as Pages;
const names = { light: "desk lamp", tv: "bedroom", app: "Jellyfin" };
const lines = [...askLines, ...askTops];

function caughtBy(words: string): string[] {
  return phrases
    .filter((phrase) => phrase.matcher !== "routineOf")
    .filter((phrase) => {
      const found = (matchers[phrase.matcher] as { run(said: string): ({ kind: string } & Record<string, unknown>) | null }).run(words);
      return found !== null && found.kind === phrase.kind && Object.entries(phrase.is ?? {}).every(([key, value]) => found[key] === value);
    })
    .map((phrase) => phrase.id);
}

test("everything Ask Jarvis says you can say is caught by his own code as the thing it says, or is on the list of what goes to Claude, with why", () => {
  assert.ok(lines.length > 20);
  for (const line of lines) {
    const words = filled(line.says, names) as string;
    const caught = caughtBy(words);
    if (line.by !== null) {
      assert.equal(line.claude, null, line.id);
      assert.ok(caught.includes(line.by), `${line.id}: “${words}” is caught as ${caught.join(", ") || "nothing"}, not ${line.by}`);
    } else {
      assert.ok((line.claude ?? "").length > 10, `${line.id}: say why it goes to Claude`);
      assert.deepEqual(caught, [], `${line.id}: “${words}” would never reach Claude`);
    }
  }
});

test("a light, a telly and an app of his own still make words his code takes", () => {
  const level = askTops[0];
  for (const light of [["desk", "big light"], ["shelf", "led strip"], ["desk", "printer light"], []]) assert.ok(caughtBy(filled(level.says, { ...names, light: lightToSay(light) }) as string).includes("lights-level"), light.join());
  for (const tv of ["bedroom", "spare room", "big"]) assert.ok(caughtBy(filled("Put the wall on the {tv} TV", { ...names, tv }) as string).includes("tv-open"), tv);
});

test("each tool a line needs is one he has, and what changes something is marked as needing his yes to actions", () => {
  const read = [...allowedHubTools({ command: "", args: [], token: "", wallPages: true, builtPages: true, canvas: true, places: true, morning: true }), pageToolName];
  const all = [...allowedHubTools({ command: "", args: [], token: "", actions: true, wallPages: true, builtPages: true, canvas: true, places: true, morning: true }), pageToolName];
  for (const line of lines) {
    for (const tool of line.tools) assert.ok(all.includes(tool), `${line.id}: he has no ${tool}`);
    if (line.tools.some((tool) => !read.includes(tool))) assert.ok(line.his.includes("actions"), `${line.id} needs actions on`);
    if (line.tools.length > 0) assert.ok(line.his.includes("tools"), line.id);
    if (line.tools.includes("show_on_wall")) assert.ok(line.his.includes("canvas"), line.id);
  }
});

test("each picture on Show me says a phrase that opens the page it shows", () => {
  const listed = wallPages.map((page) => ({ ...page, private: false })) as unknown as WallPageList;
  for (const tile of showTiles) {
    const word = codeWordIn(tile.says, true, true, true, listed, true, true, true) as { kind: string; page?: { id: string } | string } | null;
    assert.equal(word?.kind, "page", tile.id);
    assert.ok(JSON.stringify(word).includes(`"${tile.page}"`), `${tile.id}: ${JSON.stringify(word)}`);
    assert.equal(said(tile.says).charAt(1), "S");
  }
});

test("the other words the page quotes are his too", () => {
  assert.ok(neverMindWords.includes("never mind"));
  assert.deepEqual(caughtBy("quiz me on trains"), ["quiz"]);
  assert.ok(caughtBy("keep this page").includes("keep-page"));
  assert.ok(caughtBy("What’s the time?").includes("time"));
});
