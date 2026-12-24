import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { codeWordIn, type CodeWord } from "./code-words.js";
import { modeWordIn } from "./modes.js";
import { codeWordDoes, modeDoes } from "./phone-words.js";
import { examplePages, matchers, phrases, phrasesNow, phrasesSay, phrasesFailedSay, spokenSamples, tellPhrases, type MatcherName, type Phrase, type PhraseView } from "./phrases.js";
import { followedNames } from "./twins.js";

const chat = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
const config = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8");
const hubConfig = ["config", "built-in", "modules/email/settings"].map((name) => readFileSync(new URL(`../../api/src/${name}.ts`, import.meta.url), "utf8")).join("\n");
const hubPhrases = readFileSync(new URL("../../api/src/modules/phrases/phrases.ts", import.meta.url), "utf8");
const tick = () => new Promise((resolve) => setImmediate(resolve));

function body(name: string): string {
  const start = chat.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `chat.ts has no function ${name}`);
  const open = chat.indexOf("{\n", start);
  return chat.slice(open, chat.indexOf("\n}\n", open));
}

const notMatchers = new Set(["spokenOf"]);

function callsIn(source: string): string[] {
  return [...source.matchAll(/\b((?:\w+\.)?(?!on[A-Z])[a-z]\w*(?:In|Of|Or|Word)|answerTo\w+)\(/g)].map((found) => found[1]).filter((name) => !notMatchers.has(name));
}

function lastOrder(names: string[]): string[] {
  return [...new Set(names.filter((name, index) => names.lastIndexOf(name) === index))];
}

const heardCalls = [...callsIn(body("heardOrNot")), ...callsIn(body("routeHeard"))];
const phoneCalls = callsIn(body("phoneWordOf"));

function caughtBy(phrase: Phrase, said: string): string | null {
  const found = (matchers[phrase.matcher] as { run(said: string): ({ kind: string } & Record<string, unknown>) | null }).run(said);
  if (found === null) return `${phrase.matcher} didn't catch it`;
  if (found.kind !== phrase.kind) return `${phrase.matcher} caught it as ${found.kind}, not ${phrase.kind}`;
  const wrong = Object.entries(phrase.is ?? {}).find(([key, value]) => found[key] !== value);
  return wrong === undefined ? null : `${phrase.matcher} caught it with ${wrong[0]} ${String(found[wrong[0]])}, not ${String(wrong[1])}`;
}

test("every way to say each entry really is caught by its matcher, as that entry's kind: the list is run through his own code", () => {
  const missed = phrases.flatMap((phrase) => phrase.says.flatMap((said) => {
    const why = caughtBy(phrase, said);
    return why === null ? [] : [`${phrase.id}: "${said}": ${why}`];
  }));
  assert.deepEqual(missed, []);
  for (const phrase of phrases) assert.ok(phrase.says.length > 0, `${phrase.id} has nothing to say`);
});

test("every matcher routeHeard, heardOrNot and phoneWordOf call has an entry in matchers, and matchers has nothing they don't call", () => {
  const called = new Set([...heardCalls, ...phoneCalls]);
  const known = new Set(Object.keys(matchers));
  assert.deepEqual([...called].filter((name) => !known.has(name)), [], "a new branch in chat.ts: add its matcher to matchers in jarvis/src/phrases.ts, and an entry to phrases");
  assert.deepEqual([...known].filter((name) => !called.has(name)), [], "a matcher chat.ts no longer calls");
});

test("every kind each matcher can catch has an entry, and a kind marked as having none has none", () => {
  for (const [name, matcher] of Object.entries(matchers) as [MatcherName, { kinds: Readonly<Record<string, boolean>> }][]) {
    for (const [kind, listed] of Object.entries(matcher.kinds)) {
      const entries = phrases.filter((phrase) => phrase.matcher === name && phrase.kind === kind);
      assert.equal(entries.length > 0, listed, `${name} catching ${kind}: ${listed ? "add an entry to phrases in jarvis/src/phrases.ts" : "marked as having no entry"}`);
    }
  }
  for (const phrase of phrases) assert.ok(Object.hasOwn((matchers[phrase.matcher] as { kinds: object }).kinds, phrase.kind), `${phrase.id}: ${phrase.matcher} has no kind ${phrase.kind}`);
});

test("phoneWordOf checks its matchers in the same order as the room does", () => {
  const roomOrder = lastOrder(heardCalls);
  const phoneOrder = [...new Set(phoneCalls)];
  const positions = phoneOrder.map((name) => roomOrder.indexOf(name));
  assert.ok(positions.every((at) => at >= 0), `phoneWordOf calls something the room doesn't: ${phoneOrder.filter((name) => !roomOrder.includes(name)).join(", ")}`);
  assert.deepEqual(positions, [...positions].sort((one, other) => one - other), `room: ${roomOrder.join(", ")}\nphone: ${phoneOrder.join(", ")}`);
  assert.ok(phoneOrder.includes("phrasesIn") && roomOrder.includes("phrasesIn"));
});

test("each code word's phone way agrees with what the phone does with it", () => {
  for (const phrase of phrases.filter((one) => one.matcher === "codeWordIn" || one.matcher === "spokenModeWord")) {
    const word = phrase.matcher === "codeWordIn" ? codeWordIn(phrase.says[0], true, true, true, examplePages, true, true, true) : modeWordIn(phrase.says[0], phrase.id === "im-back" || phrase.id === "awake" ? "bedtime" : "normal", true);
    assert.ok(word !== null, phrase.id);
    const done = phrase.matcher === "codeWordIn" ? codeWordDoes(word as CodeWord) : modeDoes(word as Parameters<typeof modeDoes>[0]);
    const way = word.kind === "look up" ? "to Claude" : "not" in done ? "says why" : "asks first";
    assert.equal(phrase.phone, way, phrase.id);
  }
});

test("ids are short and unique, every switch is one Jarvis reads, and every hub setting is one the hub reads", () => {
  const ids = phrases.map((phrase) => phrase.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const phrase of phrases) {
    assert.match(phrase.id, /^[a-z0-9-]{1,40}$/);
    for (const name of phrase.switches) assert.ok(config.includes(`env.${name}`), `${phrase.id}: ${name} isn't read in jarvis/src/config.ts`);
    for (const name of phrase.hub ?? []) assert.ok(hubConfig.includes(`"${name}"`), `${phrase.id}: ${name} isn't read in api/src/config.ts`);
  }
});

test("the hub's own reader takes the whole list, with everything on and with everything it follows off, and every hub name on it is a setting's name as the reader wants", async () => {
  const reader = (await import(new URL("../../api/src/modules/phrases/phrases.ts", import.meta.url).href)) as { readPhrases(body: unknown): unknown[] | null };
  const names = [...[...config.matchAll(/env\.(JARVIS_[A-Z_]+)/g)].map((found) => found[1]), ...followedNames];
  const pattern = new RegExp(/isNames\(hub, \/(.+?)\/\)/.exec(hubPhrases)?.[1] ?? "$^");
  for (const phrase of phrases) for (const name of phrase.hub ?? []) assert.match(name, pattern, phrase.id);
  for (const hubOn of ["on", "off"]) {
    const shown = phrasesNow(Object.fromEntries(names.map((name) => [name, name === "JARVIS_EARS" ? "wake" : followedNames.includes(name) && name !== "TALK" ? hubOn : "on"])));
    assert.ok(shown.length > 100, String(shown.length));
    assert.equal(reader.readPhrases({ phrases: shown })?.length, shown.length, `with what he follows ${hubOn}`);
  }
  const printer = phrases.filter((phrase) => phrase.matcher === "printerWordIn");
  assert.ok(printer.length >= 4 && printer.every((phrase) => phrase.hub?.includes("PRINTER") === true));
  assert.equal(reader.readPhrases({ phrases: phrasesNow({ JARVIS_EARS: "wake", JARVIS_HUB_TOOLS: "on" }, [{ ...printer[0], hub: ["printer"] }]) }), null, "a name in lower case loses the whole list");
});

test("with everything on, the list fits what the hub takes", () => {
  const most = (name: string) => Number(new RegExp(`export const ${name} = (\\d+);`).exec(hubPhrases)?.[1]);
  const all = Object.fromEntries([...[...config.matchAll(/env\.(JARVIS_[A-Z_]+)/g)].map((found) => found[1]), ...followedNames].map((name) => [name, name === "JARVIS_EARS" ? "wake" : "on"]));
  const shown = phrasesNow(all);
  assert.equal(shown.length, phrases.length);
  assert.ok(shown.length <= most("mostPhrases"));
  for (const view of shown) {
    assert.ok(view.says.length <= most("mostSays"), view.id);
    for (const text of [view.does, view.parts, view.when, ...view.says]) assert.ok(text === null || (text.length <= most("mostChars") && !/[<>]/.test(text)), `${view.id}: ${text}`);
    assert.ok(view.switches.length <= most("mostSwitches") && view.hub.length <= most("mostSwitches"), view.id);
  }
  assert.ok(JSON.stringify({ phrases: shown }).length < 128 * 1024);
});

test("only entries whose switches are on are listed, with the room only with ears on and the phone only with the phone on", () => {
  const ids = (switches: Record<string, string>) => phrasesNow(switches).map((view) => view.id);
  const always = ["whats-new", "quieter", "misheard", "say-again", "why", "what-changed", "undo", "cant-do-list", "not-now", "time", "date", "never-mind", "stop-listening"];
  const room = phrasesNow({ JARVIS_EARS: "wake" });
  assert.deepEqual(always.filter((id) => !room.some((view) => view.id === id)), [], "what needs nothing else is always there");
  assert.ok(room.every((view) => view.room && view.phone === null));
  assert.ok(room.every((view) => view.switches.length === 0 || view.switches.join() === "JARVIS_EARS"), "and nothing that needs the hub");
  for (const id of ["wake-what", "wake-heard", "not-me"]) assert.deepEqual([ids({ JARVIS_EARS: "wake" }).includes(id), ids({ JARVIS_EARS: "push" }).includes(id)], [true, false], `${id} is about the wake word`);
  for (const id of ["trains", "that-phone", "two-at-once", "what-can-i-say", "looking-at"]) assert.deepEqual([ids({ JARVIS_EARS: "wake", JARVIS_HUB_TOOLS: "on" }).includes(id), ids({ JARVIS_EARS: "wake" }).includes(id)], [true, false], `${id} needs the hub`);
  const typedOnly = phrasesNow({});
  assert.ok(typedOnly.some((view) => view.id === "what-did-i-miss") && !typedOnly.some((view) => view.id === "time"), "without ears or the phone, only what his code takes typed");
  assert.ok(typedOnly.every((view) => !view.room && view.phone === null && view.typed === "his code"));
  const phone = phrasesNow({ JARVIS_EARS: "push", TALK: "on", JARVIS_HUB_TOOLS: "on", JARVIS_WEB: "ask" });
  assert.equal(phone.find((view) => view.id === "trains")?.phone, "asks first");
  assert.equal(phone.find((view) => view.id === "find-phone")?.phone, "says why");
  assert.equal(phone.find((view) => view.id === "look-up")?.phone, "to Claude");
  assert.equal(phrasesNow({ JARVIS_EARS: "push", JARVIS_HUB_TOOLS: "on" }).find((view) => view.id === "trains")?.phone, null, "code words from the phone need the hub's TALK");
  assert.equal(phrasesNow({ JARVIS_EARS: "wake", JARVIS_WEB: "off" }).some((view) => view.id === "look-up"), false, "a setting of off is off");
});

test("the spoken answer gives three of the shown ones, the samples first, and says where the full list is", () => {
  const all = phrasesNow(Object.fromEntries([...[...config.matchAll(/env\.(JARVIS_[A-Z_]+)/g)].map((found) => found[1]), ...followedNames].map((name) => [name, name === "JARVIS_EARS" ? "wake" : "on"])));
  const said = phrasesSay(all, true);
  const first = (id: string) => phrases.find((phrase) => phrase.id === id)?.says[0];
  assert.equal(said, `You can say things like "${first(spokenSamples[0])}", "${first(spokenSamples[1])}" or "${first(spokenSamples[2])}". The full list of ${all.length} is on your phone.`);
  const few = phrasesNow({ JARVIS_EARS: "wake", JARVIS_HUB_TOOLS: "on" }).filter((view) => ["never-mind", "stop-listening", "what-can-i-say"].includes(view.id));
  assert.equal(phrasesSay(few, false), `You can say things like "never mind" or "stop listening". ${phrasesFailedSay}`, "never itself");
  assert.equal(phrasesSay([], true), "None of my code words are on right now.");
});

test("Jarvis tells the hub the list at start and again later, says once when it can't, and knows whether the hub has it", async () => {
  const sent: (readonly PhraseView[])[] = [];
  const notes: string[] = [];
  let failing = true;
  const shown = phrasesNow({ JARVIS_EARS: "wake" });
  const teller = tellPhrases({ send: async (list) => { if (failing) throw new Error("the hub has PHRASES off"); sent.push(list); }, shown, note: (line) => notes.push(line), everyMs: 5 });
  await tick();
  assert.equal(teller.told(), false);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(notes, ["couldn't tell the hub the list of what you can say: the hub has PHRASES off; trying again every minute"], "said once");
  failing = false;
  await new Promise((resolve) => setTimeout(resolve, 20));
  teller.close();
  assert.equal(teller.told(), true);
  assert.deepEqual(sent[0], shown);
  assert.equal(notes.at(-1), "told the hub the list of what you can say");
});

test("each move the phone's trackpad and the hub can make is tied to a phrase in this list, so swipes and words are one list", () => {
  const hubMoves = readFileSync(new URL("../../api/src/modules/wall/moves.ts", import.meta.url), "utf8");
  const tied = [...(/export const movePhrases[^=]*= \{([^}]*)\}/.exec(hubMoves)?.[1] ?? "").matchAll(/(\w+): "([a-z0-9-]+)"/g)].map(([, move, id]) => [move, id]);
  assert.deepEqual(tied.map(([move]) => move).sort(), ["close", "next", "nexttab", "previous", "previoustab", "up"]);
  for (const [move, id] of tied) {
    const phrase = phrases.find((one) => one.id === id);
    assert.ok(phrase !== undefined, `${move} is tied to ${id}, which isn't a phrase`);
    assert.ok(phrase.hub?.some((name) => name.startsWith("WALL")), `${id} is a phrase about the wall`);
  }
  assert.deepEqual(Object.fromEntries(tied), { next: "show-next", previous: "show-back", up: "up-a-level", close: "back", nexttab: "next-tab", previoustab: "previous-tab" });
  const says = (id: string) => phrases.find((one) => one.id === id)?.says ?? [];
  assert.ok(says("show-next").includes("next page") && says("show-back").includes("previous page") && says("up-a-level").includes("up a level") && says("back").includes("back") && says("next-tab").includes("next tab") && says("previous-tab").includes("the tab before"), "and the words a person would say for each swipe are in it");
});

test("with the hub's WALL_TRACKPAD on the list stops saying next and previous only work during a slideshow, and with it off the list is as it was", () => {
  const all = Object.fromEntries([...[...config.matchAll(/env\.(JARVIS_[A-Z_]+)/g)].map((found) => found[1]), ...followedNames].map((name) => [name, name === "JARVIS_EARS" ? "wake" : "on"]));
  const when = (switches: Record<string, string>, id: string) => phrasesNow(switches).find((one) => one.id === id)?.when;
  assert.deepEqual([when(all, "show-next"), when(all, "show-back"), when(all, "show-pause")], [null, null, "while a slideshow is on the wall"]);
  const off = { ...all, WALL_TRACKPAD: "off" };
  assert.deepEqual([when(off, "show-next"), when(off, "show-back")], ["while a slideshow is on the wall", "while a slideshow is on the wall"]);
  const says = (switches: Record<string, string>, id: string) => phrasesNow(switches).find((one) => one.id === id)?.says ?? [];
  for (const id of ["show-next", "show-back"]) {
    assert.deepEqual(says(all, id).filter((words) => codeWordIn(words, true, true, true, [], false, true, true)?.kind !== "show control" || !/page/.test(words)), [], `${id}: with no slideshow on, only the words with page in them move the wall, so only those are listed as working any time`);
    assert.ok(says(off, id).length > says(all, id).length);
  }
  assert.deepEqual([says(all, "show-next")[0], says(all, "show-back")[0], says(off, "show-next")[0]], ["next page", "previous page", "next"]);
  assert.equal(phrasesNow(off).some((one) => one.id === "up-a-level"), false);
  assert.deepEqual(["next-tab", "previous-tab"].filter((id) => phrasesNow(off).some((one) => one.id === id)), ["next-tab", "previous-tab"], "a tab moves with the trackpad off too");
  assert.equal(phrasesNow(all).some((one) => one.id === "up-a-level"), true);
});

test("every line the phone's Settings page tells Phil to say is one Jarvis takes, so the page never teaches words that do nothing", () => {
  const page = readFileSync(new URL("../../api/src/modules/settings/general.ts", import.meta.url), "utf8").replace(/\\'/g, "'");
  const taught: [string, MatcherName, string][] = [
    ["set your volume to 60", "volumeWordIn", "set"],
    ["alarm volume 40", "volumeWordIn", "set"],
    ["set the reminders volume to 30", "volumeWordIn", "set"],
    ["what's your volume", "volumeWordIn", "tell"],
    ["I'm going in tomorrow", "officeWordIn", "office"],
    ["I'm working from home today", "officeWordIn", "home"],
  ];
  for (const [say, matcher, kind] of taught) {
    assert.ok(page.includes(say), `the Settings page no longer says "${say}": take it off this list`);
    assert.equal(matchers[matcher].run(say)?.kind, kind, say);
  }
  const quoted = [...page.matchAll(/(?:Say|ask|tell Jarvis|or) \\?"([^"\\]+)\\?"/g)].map(([, words]) => words);
  assert.deepEqual(quoted.filter((words) => !taught.some(([say]) => say === words) && words !== "${say}").sort(), [], "a new line to say on the Settings page needs adding here, with the matcher that takes it");
});
