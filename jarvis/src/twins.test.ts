import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { builtInSettings, readConfig, type Config } from "./config.js";
import { himselfWords } from "./drive-himself-words.js";
import { hubFeatureNames, readHubFeatures, type HubFeature, type HubFeatures } from "./hub-features.js";
import { allowedHubTools, hubServerEnv, hubServerFor, type HubServer } from "./hub-tools.js";
import { factsWiring } from "./live-facts.js";
import { idsOf } from "./phrase-ways.js";
import { phrasesNow } from "./phrases.js";
import { switchesOf } from "./switches.js";
import { canFollow, emailOff, followedLine, followedNames, followedSwitches, hubWith, offeredBy, twins, withHub } from "./twins.js";
import { readNewThings } from "./whats-new.js";

const source = (file: string): string => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
const least = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "on" };
const his = { ...least, API_TOKEN: "a-token", EARS_TOKEN: "w".repeat(64), JARVIS_EARS: "wake", JARVIS_HUB_TOOLS: "on", JARVIS_HUB_ACTIONS: "on" };
const allOff: HubFeatures = { reminders: true, spotify: true, talk: false, wall: true, modes: true, trainAlerts: false, projector: false };
const allOn = readHubFeatures(Object.fromEntries(hubFeatureNames.map((name) => [name, true]))) as HubFeatures;
const only = (key: HubFeature): HubFeatures => ({ ...allOff, [key]: true });
const onAt = (config: Config): string[] => twins.filter((twin) => Boolean(config[twin.field])).map((twin) => twin.hub);

test("each of the 24 follows the hub's own switch, or the part it became, and no other: on there it's his, off there it isn't", () => {
  const config = readConfig(his);
  assert.equal(twins.length, 24);
  assert.deepEqual(onAt(config), [], "none of them is read from his settings");
  assert.deepEqual(onAt(withHub(config, allOff)), []);
  assert.deepEqual(onAt(withHub(config, allOn)), followedNames);
  for (const twin of twins) {
    assert.deepEqual(onAt(withHub(config, only(twin.key))), [twin.hub], twin.hub);
    assert.deepEqual(onAt(withHub(withHub(config, allOn), allOff)), [], "and it goes when the hub's does");
  }
});

test("until he knows, with the hub down and nothing kept, all of them are off but lockdown, which is as if it's on", () => {
  assert.deepEqual(onAt(withHub(readConfig(his), null)), ["LOCKDOWN"]);
});

test("the hub's switch isn't enough where he needs something of his own: the hub's tools for all, his actions, ears or his answer log for some", () => {
  const without = (more: Record<string, string>) => {
    const config = readConfig({ ...his, ...more });
    const left = followedNames.filter((name) => !onAt(withHub(config, allOn)).includes(name));
    assert.deepEqual(twins.filter((twin) => !canFollow(config).includes(twin.key)).map((twin) => twin.hub), left);
    return left;
  };
  assert.deepEqual(without({ JARVIS_HUB_TOOLS: "off", JARVIS_HUB_ACTIONS: "off" }), followedNames);
  assert.deepEqual(without({ JARVIS_HUB_ACTIONS: "off" }), ["REMINDERS_LATER", "PATTERNS"]);
  assert.deepEqual(without({ JARVIS_EARS: "off" }), ["TALK"]);
  assert.deepEqual(without({ JARVIS_LOG: "off" }), ["TIMINGS", "SPEND"]);
  assert.deepEqual(onAt(withHub(readConfig({ ...least, JARVIS_EARS: "off" }), null)), [], "not even lockdown, with no way to ask the hub");
});

test("a line left for any of them changes nothing, whatever it says, and he says which can go and which switch it follows", () => {
  const plain = readConfig(his);
  const renamed = twins.flatMap((twin) => (twin.was === undefined ? [] : [twin.was]));
  assert.deepEqual(twins.filter((twin) => twin.was === undefined).map((twin) => twin.hub), ["EMAIL_READER", "DRIVE_MODE", "JARVIS_DRIVES", "EXPLAINER_FILMS"], "the four he never had a line for");
  const registry = readFileSync(new URL("../../api/src/modules/settings/registry.ts", import.meta.url), "utf8");
  for (const value of ["on", "off", " ", "maybe later"]) assert.deepEqual(readConfig({ ...his, ...Object.fromEntries(renamed.map((name) => [name, value])) }), plain, JSON.stringify(value));
  assert.equal(followedLine({ ...his, JARVIS_LISTS: "  " }), null);
  assert.equal(followedLine({ ...his, JARVIS_LISTS: "off" }), "This goes by the hub now, so this line in jarvis/.env does nothing. It can go once you're sure you won't undo this: JARVIS_LISTS (built in there)");
  assert.equal(followedLine({ ...his, JARVIS_LISTS: "my secret", JARVIS_PHONE: "on" }), "These go by the hub now, so these lines in jarvis/.env do nothing. They can go once you're sure you won't undo this: JARVIS_PHONE (its TALK), JARVIS_LISTS (built in there)", "never what a line says");
  assert.match(followedLine({ ...his, JARVIS_ACHIEVEMENTS: "on" }) ?? "", /: JARVIS_ACHIEVEMENTS \(built in there\)$/, "it never sends him to a switch the hub hasn't got");
  for (const was of renamed) {
    assert.ok(!source("config.ts").includes(`env.${was}?`), `${was} isn't read any more`);
    assert.ok(!(builtInSettings as readonly string[]).includes(was), "it's on one list, not both");
    assert.ok(!(was in switchesOf(withHub(plain, allOn))), "the hub isn't told a setting that's gone");
    assert.ok(!registry.includes(`  ${was}: "`), `${was} isn't on the hub's list of his settings`);
  }
});

test("what costs money, sends something out or opens a door keeps its own switch on his side, whatever the hub's says", () => {
  const registry = readFileSync(new URL("../../api/src/modules/settings/registry.ts", import.meta.url), "utf8");
  const kept = ["EXPLAIN", "TEACH", "PROJECTOR", "MUSIC_BARS", "HOUSE_SOUNDS"];
  for (const name of kept) {
    assert.ok(!followedNames.includes(name), name);
    assert.ok(registry.includes(`  JARVIS_${name}: "`), `${name} is still one of his`);
  }
  for (const on of [readConfig(his), withHub(readConfig(his), allOn)]) assert.deepEqual([on.explain, on.teach, on.projector], [undefined, undefined, false]);
  const asked = withHub(readConfig({ ...his, JARVIS_EXPLAIN: "on", JARVIS_TEACH: "on", JARVIS_PROJECTOR: "on" }), allOff);
  assert.deepEqual([asked.explain, asked.teach, asked.projector], [true, true, true]);
});

test("the hub's settings page can only switch on the two of them he had on already: the rest can be switched off from a phone, never on", () => {
  const registry = readFileSync(new URL("../../api/src/modules/settings/registry.ts", import.meta.url), "utf8");
  const rule = (name: string) => new RegExp(`\\{ key: "${name}", [^}]*phone: "([a-z-]+)"`).exec(registry)?.[1];
  const builtInHub = /export const builtInHub = \[([^\]]*)\]/.exec(readFileSync(new URL("../../api/src/built-in.ts", import.meta.url), "utf8"))?.[1] ?? "";
  for (const name of followedNames) assert.notEqual(rule(name) !== undefined, builtInHub.includes(`"${name}"`), `${name} is one of the hub's switches or built in to it, never both`);
  assert.deepEqual(twins.filter((twin) => twin.builtIn === true).map((twin) => twin.hub), followedNames.filter((name) => rule(name) === undefined));
  assert.deepEqual(followedNames.filter((name) => rule(name) === "both"), ["MORNING", "TRAIN_ALERTS"]);
});

test("each one's name in the hub's answer is one the hub really sends", () => {
  const shown = ["modules/system/shown.ts", "app.ts"].map((file) => readFileSync(new URL(`../../api/src/${file}`, import.meta.url), "utf8")).join("\n");
  const features = readFileSync(new URL("../../api/src/config.ts", import.meta.url), "utf8");
  const always = /export type Features = \{([^}]*)\}/.exec(features)?.[1] ?? "";
  for (const twin of twins) assert.ok(shown.includes(`  ${twin.key}: (config: Config) =>`) || new RegExp(`\\{ \\.\\.\\.\\w+, ${twin.key}: true \\}`).test(shown) || new RegExp(`\\b${twin.key}: boolean`).test(always), twin.key);
  assert.equal(new Set(twins.map((twin) => twin.key)).size, twins.length);
});

test("his spend limits are kept ready and used only while the hub counts his spend", () => {
  const config = readConfig({ ...his, JARVIS_SPEND_DAY: "5" });
  assert.equal(withHub(config, allOff).spend, null);
  assert.deepEqual(withHub(config, allOn).spend, { day: 5, month: null });
  assert.deepEqual(withHub(readConfig(his), allOn).spend, { day: null, month: null });
});

test("his tools follow too: later, the morning and the deckbuilder only with the hub's, the hub's own off tools hidden, and the lockdown check always there", () => {
  const server: HubServer = hubServerFor("t", true);
  const tools = (hub: HubFeatures | null) => allowedHubTools(hubWith(server, withHub(readConfig(his), hub)));
  for (const [key, tool] of [["remindersLater", "set_later"], ["morning", "end_morning"], ["deckbuilder", "get_deckbuilder"]] as const) {
    assert.ok(tools(only(key)).includes(tool), tool);
    for (const without of [allOff, null]) assert.ok(!tools(without).includes(tool), tool);
  }
  for (const hub of [allOff, allOn, null]) {
    const env = hubServerEnv(hubWith(server, withHub(readConfig(his), hub)));
    assert.deepEqual([env.MCP_HIDE_OFF, env.MCP_LOCKDOWN], ["on", "on"]);
  }
});

test("his words follow too: each phrase is listed only while every one of the hub's switches it goes by is on, and none waits on one the hub doesn't join", () => {
  const listed = (hub: HubFeatures) => phrasesNow(offeredBy(withHub(readConfig(his), hub))).map((view) => view.id);
  const everyOne = listed(allOn);
  const none = listed(allOff);
  for (const [key, ids] of [["driveMode", ["drive-on", "drive-off", "drive-cameras-off"]], ["printer", ["printer-status", "printer-what", "printer-when", "printer-light", "printer-needs"]], ["lights", ["lights-power", "room-scene"]], ["lists", ["list-add", "list-read", "list-remove", "list-clear"]], ["wallPins", ["keep-up", "let-go"]], ["trackpad", ["up-a-level"]], ["lockdown", ["lockdown", "lockdown-yes"]], ["morning", ["morning-up"]], ["dogLog", ["dogs-fed"]], ["emailReader", ["email-important", "email-question", "email-reply", "email-send", "email-gone"]]] as const) {
    for (const id of ids) {
      assert.ok(everyOne.includes(id), id);
      assert.ok(!none.includes(id), id);
      assert.ok(listed(only(key)).includes(id), `${id} with only ${key}`);
    }
  }
  assert.ok(everyOne.includes("drive-himself") && ![none, listed(only("driveMode")), listed(only("jarvisDrives"))].some((ids) => ids.includes("drive-himself")), "driving himself needs both");
  assert.ok(none.includes("pause") || none.some((id) => id.startsWith("music-")), "SPOTIFY isn't one of them, so his music words stay as they were");
  assert.ok(phrasesNow(offeredBy(withHub(readConfig(his), only("talk")))).some((view) => view.phone !== null) && phrasesNow(offeredBy(withHub(readConfig(his), allOff))).every((view) => view.phone === null));
});

test("the words for driving himself are nobody's but Claude's while its switch is off", () => {
  assert.ok(source("jarvis.ts").includes("himselfWords: his.driveMode === true && his.jarvisDrives === true,"));
  for (const hub of [allOff, only("driveMode"), null]) for (const said of himselfWords) assert.deepEqual(idsOf(said, emailOff(withHub(readConfig(his), hub))), [], said);
  assert.deepEqual(idsOf(himselfWords[0], emailOff(withHub(readConfig(his), allOn))), ["drive-himself"]);
});

test("what's new waits on the hub's switch by its name, and one for a switch that's off isn't said", () => {
  const text = "- 2026-12-18 LISTS: Lists by voice.\n- 2026-12-18: Always.\n- 2026-12-18 JARVIS_TVS: TVs.\n- 2026-12-18 SOMETHING_ELSE: Not his.";
  const said = (hub: HubFeatures) => readNewThings(text, offeredBy(withHub(readConfig(his), hub))).map((thing) => thing.text);
  assert.deepEqual(said(allOff), ["Always."]);
  assert.deepEqual(said(allOn), ["Lists by voice.", "Always."]);
  assert.deepEqual(Object.keys(followedSwitches(readConfig(his))), [...followedNames]);
});

test("a change at the hub is told to Claude for what could follow it, on or off as the chat started, and never to a guest's", () => {
  const follows = canFollow(readConfig(his));
  const relevant = (guest: boolean) => factsWiring(withHub(readConfig(his), allOff), { voice: "off", guest, hubOn: !guest, atHub: allOff, follows }).relevant;
  for (const key of ["lists", "talk", "trainAlerts", "spend", "emailReader"] as const) assert.ok(relevant(false).includes(key), key);
  assert.deepEqual(relevant(true), ["wall"]);
});

test("every chat is built from the hub's answer as it is then, the things he says by himself always watch, and look-ups wait on the lockdown whatever the hub's switches say", () => {
  const jarvis = source("jarvis.ts");
  const open = jarvis.slice(jarvis.indexOf("  const open = ("), jarvis.indexOf("  const chats = await setUpChats("));
  for (const email of ["email: his.emailReader === true ? (word, signal) => onEmailWord(", "const noEmail = emailOff(his);", "setPhrase: (said) => isSetPhrase(said, noEmail),", "createPhraseTool(phraseToolDescription, (said) => wayOf(said, noEmail), (said) => changesThings(said, noEmail));"]) assert.ok(open.includes(email), email);
  assert.ok(jarvis.includes("dayWiring(config.hubToken, emailMorning(config.hubToken), closing.signal, () => followed().emailReader === true)"));
  assert.ok(open.includes("const his = followed();") && open.includes("const parts: HubParts = {") && open.includes("      ...parts,\n"));
  for (const wired of ["lists: his.lists === true ? listWords : undefined,", "pins: his.wallPins === true ? pinned : undefined,", "later: his.later === true,", "tapAnswers: his.phone ? tapAnswers : undefined,", "thinking: his.phone ? thinking : undefined,", "photos: his.phone ? photos : undefined,", "dogWords: his.dogLog === true,", "lights: his.lights === true ? (word, signal) => lightAction(", "scenes: his.lights === true ? (word, signal) => sceneAction(", "wakeLight: his.lights === true && !guest ?", "printer: his.printer === true ? (word, signal) => onPrinterWord(", "codeWords: guest ? undefined : { note:", "lockdown: his.lockdown !== true ||", "hub: guest ? undefined : hubNow,"]) assert.ok(open.includes(wired), wired);
  for (const watched of ["trains: config.hubToken !== null ? watchTrainChanges(", "sessions: config.hubToken !== null ? watchSessions(", "achievements: config.hubToken !== null ? watchAchievements(", "recap: config.hubToken !== null ? watchSundayRecap(", "disruptions: config.hubToken !== null ? watchDisruptions(", "morning: config.hubToken !== null ? officeMorning(", 'phone: follows.includes("talk") && config.hubToken !== null ? { news: watchPhone(', "lockdownWatch = config.hubToken !== null ? watchLockdown(", "config.hubToken !== null ? lockedHelper(helper, () => lockdownWatch?.shut() ?? true) : helper", "hubSwitches?.again(closing.signal)", "if (researcher !== undefined && atStart.lockdown !== true) warn(", "off: () => lockdownWatch?.off() ?? false, shut: () => lockdownWatch?.shut() ?? true, guest: () => guestNow, outside:"]) assert.ok(jarvis.includes(watched), watched);
  assert.equal(jarvis.match(/shut: \(\) => lockdownWatch\?\.shut\(\) \?\? true/g)?.length, 5, "his online voice, his pages, page-making mode, research and films");
  for (const twin of twins) assert.ok(!new RegExp(`\\bconfig\\.${twin.field}\\b`).test(jarvis), `${twin.field} is only ever read with the hub's answer in it`);
});
