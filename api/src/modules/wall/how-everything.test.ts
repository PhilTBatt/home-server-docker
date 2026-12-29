import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import type { Features } from "../../config.js";
import { howGroups, howPage, mostGroupName, mostGroupSays, mostHowGroups } from "./how.js";

const repo = new URL("../../../../", import.meta.url);
const jarvisFolder = "jarvis/src/";
const read: string[] = [];

function source(file: string): string {
  if (!read.includes(file)) read.push(file);
  return readFileSync(new URL(`${jarvisFolder}${file}`, repo), "utf8");
}

function listIn(file: string, name: string): string[] {
  const text = source(file);
  const found = new RegExp(`export const ${name} = \\[([^\\]]*)\\]`).exec(text);
  assert.ok(found !== null, `${jarvisFolder}${file} has the list ${name}`);
  const names = [...found[1].matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
  for (const [, spread] of found[1].matchAll(/\.\.\.(\w+)/g)) {
    if (new RegExp(`export const ${spread} = \\[`).test(text)) {
      names.push(...listIn(file, spread));
      continue;
    }
    const from = new RegExp(`import \\{[^}]*\\b${spread}\\b[^}]*\\} from "\\./([\\w-]+)\\.js"`).exec(text);
    assert.ok(from !== null, `${jarvisFolder}${file} imports ${spread}`);
    names.push(...listIn(`${from[1]}.ts`, spread));
  }
  return names;
}

function jarvisSwitches(): string[] {
  const text = source("switches.ts");
  const body = /export function switchesOf\([^)]*\): Switches \{([\s\S]*?)\n\}/.exec(text);
  assert.ok(body !== null, "switches.ts has switchesOf");
  return [...new Set([...body[1].matchAll(/\b(JARVIS_[A-Z_]+):/g)].map((match) => match[1]))];
}

function jarvisTools(): string[] {
  const text = source("hub-tools.ts");
  const lists = [...text.matchAll(/export const (hub\w*(?:Tools|Controls|Changes)) = \[/g)].map((match) => match[1]).filter((name) => name !== "hubNeverTools");
  assert.ok(lists.includes("hubReadTools") && lists.includes("hubActionTools"), "hub-tools.ts's lists were found");
  return [...new Set(lists.flatMap((name) => listIn("hub-tools.ts", name)))];
}

const missing = (kind: string, names: string[]) =>
  `Jarvis's ${kind} ${names.join(", ")} isn't on the How Jarvis works page: describe it in api/src/modules/wall/how.ts, adding it to the ${kind === "switch" ? "switches" : "tools"} of the howGroups entry it belongs with (or a new entry { id, name, says, switches: [...], tools: [...] }) and saying what it does in that entry's says`;

test("every switch Jarvis tells the hub (every key switchesOf can give) is described on the How Jarvis works page, once", () => {
  const switches = jarvisSwitches();
  assert.ok(switches.includes("JARVIS_HUB_TOOLS") && switches.includes("JARVIS_CACHE"), "switchesOf's keys were found, the ones it only sometimes gives too");
  const described = howGroups.flatMap((group) => group.switches);
  assert.deepEqual(switches.filter((key) => !described.includes(key)), [], missing("switch", switches.filter((key) => !described.includes(key))));
  assert.deepEqual(described.filter((key) => !switches.includes(key)), [], "how.ts describes a switch switchesOf doesn't give: take it out or fix its name");
  assert.deepEqual(described.filter((key, i) => described.indexOf(key) !== i), [], "a switch is in two of how.ts's groups: keep it in one");
});

test("every hub tool Jarvis can be given (every list in jarvis/src/hub-tools.ts) is described on the How Jarvis works page, once", () => {
  const tools = jarvisTools();
  assert.ok(tools.includes("get_status") && tools.includes("set_later") && tools.includes("get_train_run"), "the lists and the lists they take from other files were read");
  const described = howGroups.flatMap((group) => group.tools);
  assert.deepEqual(tools.filter((name) => !described.includes(name)), [], missing("tool", tools.filter((name) => !described.includes(name))));
  assert.deepEqual(described.filter((name) => !tools.includes(name)), [], "how.ts describes a tool Jarvis isn't given: take it out or fix its name");
  assert.deepEqual(described.filter((name, i) => described.indexOf(name) !== i), [], "a tool is in two of how.ts's groups: keep it in one");
});

test("the groups fit the page: at most its number of groups, short names, a says that fits three lines, and each says something", () => {
  assert.ok(howGroups.length <= mostHowGroups, `at most ${mostHowGroups} groups fit the page: add to an existing group instead`);
  assert.equal(new Set(howGroups.map((group) => group.id)).size, howGroups.length);
  for (const group of howGroups) {
    assert.match(group.id, /^[a-z]{1,16}$/, group.id);
    assert.ok(group.name.length >= 1 && group.name.length <= mostGroupName, `${group.id}'s name is at most ${mostGroupName} characters`);
    assert.ok(group.says.length >= 20 && group.says.length <= mostGroupSays, `${group.id}'s says is 20 to ${mostGroupSays} characters, not ${group.says.length}`);
    assert.ok(group.always === true || group.switches.length + group.tools.length > 0, `${group.id} names the switches or tools it describes`);
    assert.doesNotMatch(`${group.name} ${group.says}`, /[\u200B-\u200F\u2028\u2029\uFEFF\u00A0]/, group.id);
  }
});

test("README's API test line sends every Jarvis file this test reads, so it passes on the server", () => {
  jarvisSwitches();
  jarvisTools();
  const readme = readFileSync(new URL("README.md", repo), "utf8");
  const line = readme.split("\n").find((one) => one.startsWith("git ls-files -z api "));
  assert.ok(line !== undefined, "README has the API suite's git ls-files line");
  const sent = line.slice(0, line.indexOf("|")).split(" ").slice(3);
  const unsent = read.map((file) => `${jarvisFolder}${file}`).filter((path) => !sent.includes(path));
  assert.deepEqual(unsent, [], `add ${unsent.join(" ")} to the API suite's git ls-files line in README's "Running the tests on the server"`);
});

test("README's command that rebuilds the MCP server by hand lends its tests every file they read outside mcp/", () => {
  const command = /`(docker run --rm -u node -v "\$PWD\/mcp:\/repo\/mcp" [^`]*npm test)`/.exec(readFileSync(new URL("README.md", repo), "utf8"))?.[1] ?? "";
  const lent = [...command.matchAll(/-v "\$PWD\/([^":]+):\/repo\/([^":]+):ro"/g)].map((mount) => (assert.equal(mount[1], mount[2]), mount[1]));
  const folder = new URL("mcp/src/", repo);
  const reads = readdirSync(folder).filter((file) => file.endsWith(".test.ts")).flatMap((file) => [...readFileSync(new URL(file, folder), "utf8").matchAll(/"\.\.\/\.\.\/((?:api|\.claude)\/[^"]+)"/g)].map((found) => found[1]));
  assert.ok(reads.length > 5 && lent.length > 5);
  assert.deepEqual([...new Set(reads)].filter((path) => !lent.some((one) => path === one || path.startsWith(`${one}/`))), []);
});

const allOn = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true } satisfies Features;

test("each group is on when any of its switches is, or for the ones with something built in that goes through the hub when its tools are, off when none is, untold until Jarvis tells the hub, and the ones with something built in that needs nothing are always on", () => {
  const untold = howPage(allOn, null).groups;
  assert.deepEqual(untold.map((group) => group.id), howGroups.map((group) => group.id));
  const always = howGroups.filter((group) => group.always === true).map((group) => group.id);
  assert.deepEqual(always, ["knows", "answers", "brain", "house"]);
  for (const group of untold) assert.equal(group.state, always.includes(group.id) ? "on" : "untold", group.id);
  const nothing = howPage(allOn, { switches: [["JARVIS_ENGINE", "off"]], ageMs: 0 }).groups;
  for (const group of nothing) assert.equal(group.state, always.includes(group.id) ? "on" : "off", group.id);
  const some = Object.fromEntries(howPage(allOn, { switches: [["JARVIS_HUB_TOOLS", "on"], ["JARVIS_DONE_SOUNDS", "on"], ["JARVIS_CACHE", "5m"], ["JARVIS_EARS", "off"]], ageMs: 0 }).groups.map((group) => [group.id, group.state]));
  assert.deepEqual([some.voice, some.thinking, some.server, some.music, some.talking, some.games], ["on", "on", "on", "on", "off", "on"]);
  assert.deepEqual(howGroups.filter((group) => group.hubTools === true).map((group) => [group.id, some[group.id]]), [["time", "on"], ["day", "on"], ["trains", "on"], ["wall", "on"], ["making", "on"], ["models", "on"], ["design", "on"], ["build", "on"]]);
  const alone = Object.fromEntries(howPage(allOn, { switches: [["JARVIS_HUB_TOOLS", "off"], ["JARVIS_EARS", "wake"]], ageMs: 0 }).groups.map((group) => [group.id, group.state]));
  assert.deepEqual([alone.time, alone.day, alone.trains, alone.wall, alone.house], ["off", "off", "off", "off", "on"], "nothing that goes through the hub without its tools");
  const first = howPage(allOn, null).groups[0];
  assert.deepEqual(Object.keys(first), ["id", "name", "says", "state"], "only the words and the state go to the wall, never the lists of names");
});
