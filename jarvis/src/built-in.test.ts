import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { whatHeCanDo } from "./abilities.js";
import { chatSystem, guestChatSystem, systemFor } from "./chat.js";
import { builtInSettings, readConfig, type Config } from "./config.js";
import { allowedHubTools, hubServerEnv, hubServerFile, hubServerFor } from "./hub-tools.js";
import { factsWiring, liveFacts } from "./live-facts.js";
import { phraseList } from "./phrase-ways.js";
import { phrases, phrasesNow } from "./phrases.js";
import { hubWith, offeredBy, twins, withHub } from "./twins.js";

const source = (file: string): string => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
const jarvis = source("jarvis.ts");

test("what's built in is there in every chat he starts, waiting on no setting", () => {
  for (const always of [
    "    aloud: true,\n",
    "    missed: { hubTools: config.hubToken !== null },\n",
    "    cantDo: cantDoTeller?.store ?? cantDoStore(),\n    sayAgain: true,\n    journal: true,\n    why: true,\n    whatsNew: await loadWhatsNew({ switches: offeredBy(atStart) }),\n",
    "    volumes: {\n      usual: config.volume,\n",
    "    carefulHearing: true,\n",
    "    snooze: createSnoozes({ signal: closing.signal }),\n",
    "const intro = await readIntro();",
    "const facts = liveFacts(wired.input);",
    "closeLoop: !guest, askFirst: !guest, hisThings: !guest,",
    "clock: () => new Date(),",
    "write: createStamper((text) => void process.stdout.write(text), () => new Date()),",
    "skipCode: true, bundle: true, after, filler: fillerFor(speaking)",
    "judge: turnCheck({ apiKey: config.apiKey, model: chatModel }),",
    "notAfterFull: true }",
    "    doneSounds: speaking === null ? undefined : doneSoundsFor(speaking),\n",
  ]) assert.ok(jarvis.includes(always), always);
});

test("what's built in but needs the hub, the phone or the wake word follows that one setting", () => {
  for (const needs of [
    "voiceMore: config.hubToken !== null ?",
    "looking: config.hubToken !== null ?",
    "that: config.hubToken !== null ?",
    "config.hubToken !== null ? tellPhrases",
    "phoneWords: his.phone ? true as const : undefined,",
    'follows.includes("talk") && config.hubToken !== null ? createTapAnswers',
    '...(config.ears === "wake" ? { wakeWhy: wakeDoor(config.ears, config.earsToken) } : {}),',
    'const follow = config.ears === "wake" ? createFollowAsk() : undefined;',
    "const yesListen = follow === undefined || yesCall === null ? undefined : createYesListen(",
  ]) assert.ok(jarvis.includes(needs), needs);
});

const key = "sk-ant-test-key";
const least = { ANTHROPIC_API_KEY: key, JARVIS_LOG: "on" };
const his = { ...least, API_TOKEN: "a-token", EARS_TOKEN: "w".repeat(64), JARVIS_WEB_TOKEN: "fake-plan-token", JARVIS_EARS: "wake", JARVIS_FOLLOW_UP: "5", JARVIS_INTERRUPT: "on", JARVIS_VOICE: "kokoro", JARVIS_ENGINE: "sdk", JARVIS_FRESH_CHAT: "180", JARVIS_PERSONA: "butler", JARVIS_WEB: "auto", JARVIS_WEB_AFTER_OUTSIDE: "ask", JARVIS_RESEARCH: "on", JARVIS_HUB_ACTIONS: "on", JARVIS_MORNING_LISTEN: "15" };
const asHeHadThem = { sessionNotes: true, brainQuestions: true, guest: true, modes: true, reminders: true, bins: true, wall: true, wallPages: "on", pageSets: "on", wallBrain: true, dayOff: true, routines: true, pageReview: true, webLog: true, canvas: true, daySummary: true, officeDays: true, reminderYes: true, volumesShown: true } as const;
const wentByOne = ["routine", "brain-questions", "guest-on", "guest-off", "away", "away-until", "bedtime-at", "mode-for", "mode-until", "bedtime", "gaming", "coding", "normal", "reminder-snooze", "reminder-done", "reminder-cancel", "reminder-stop", "day-off", "work-off", "work-home", "alarm-off", "alarm-yes", "alarm-no", "not-going", "day-off-undo", "slideshow", "show-next", "show-back", "show-pause", "show-stay", "show-go-on", "show-stop", "page", "page-for", "keep-page", "forget-page", "back", "open-that", "review-start", "review-next", "review-finished", "review-needs-work", "review-bin", "review-unbin", "office-in", "office-home", "that-wall", "hows-my-day"];

const atHub = { reminders: true, spotify: true, talk: true, wall: true, modes: true, trainAlerts: true, projector: false, morning: true as const, remindersLater: true as const, lockdown: true as const };

function toldWith(given: Config, guest: boolean): { instructions: string; tools: string[]; env: Record<string, string> } {
  const config = withHub(given, atHub);
  const hub = config.hubToken === null ? undefined : hubWith({ ...hubServerFor(config.hubToken, config.hubActions, hubServerFile, config.musicYes), ...(config.reminderYes === true ? { reminderYes: true } : {}), ...(config.wallPages === "on" ? { wallPages: true, builtPages: true, ...(config.pageSets === "on" ? { pageSets: true } : {}), voiceMore: true } : {}) }, config);
  const tools = hub === undefined || guest ? [] : allowedHubTools(hub);
  const wired = factsWiring(config, { voice: "kokoro", guest, hubOn: hub !== undefined && !guest, atHub, wallPageIds: ["server", "train", "weather", "built", "projecta"], showCards: true, ...(hub === undefined || guest || !config.hubActions ? {} : { setPhrases: phraseList(offeredBy(config), tools) }), abilities: whatHeCanDo(config, new Set(["reminders", "bins", "wall", "modes", "routines", "spotify"])) });
  const notes = guest || !config.sessionNotes ? [] : [{ name: "docker" as const, place: "~/docker", text: "Working on the switches", lines: 1, cut: false }];
  return { instructions: `${systemFor(guest ? guestChatSystem : chatSystem, { persona: "Dry.", intro: "I'm Jarvis.", facts: liveFacts(wired.input), spoken: true, notes, clock: true, closeLoop: !guest, askFirst: !guest })}\n${wired.relevant.join()}`, tools, env: hub === undefined ? {} : hubServerEnv(hub) };
}

test("with his settings, what Jarvis is told and every tool he has are the same with the lines for what's built in on, gone, off or nonsense, and the same as with the parts he had on", () => {
  const now = readConfig(his);
  assert.deepEqual(now, { ...now, ...asHeHadThem });
  const lines = ["SESSION_NOTES", "BRAIN_QUESTIONS", "GUEST", "MODES", "REMINDERS", "BINS", "WALL", "WALL_PAGES", "PAGE_SETS", "WALL_BRAIN", "DAY_OFF", "ROUTINES", "PAGE_REVIEW", "WEB_LOG"].map((name) => `JARVIS_${name}`);
  assert.deepEqual(builtInSettings.slice(-lines.length), lines);
  lines.push("JARVIS_HUB_TOOLS", "JARVIS_CANVAS", "JARVIS_DAY_SUMMARY", "JARVIS_OFFICE_DAYS", "JARVIS_REMINDER_YES", "JARVIS_VOLUMES_SHOWN");
  for (const guest of [false, true]) {
    const before = toldWith({ ...now, ...asHeHadThem }, guest);
    for (const value of ["on", "", "off", "words", "nonsense"]) assert.deepEqual(toldWith(readConfig({ ...his, ...Object.fromEntries(lines.map((name) => [name, value])) }), guest), before, `${guest ? "a guest chat" : "his chat"} with every line ${JSON.stringify(value)}`);
  }
  const { instructions, tools } = toldWith(now, false);
  for (const said of ["Your own code has a guest mode", "In bedtime, gaming and away modes your code keeps you quiet", "When one of the hub's reminders is due, your own code says it aloud", "You can put one of the wall's pages up yourself with open_wall_page", "You can start a slideshow yourself with start_slideshow", "Your own code also gives the hub a summary of his brain", "A screen in the room shows what you're doing", "/questions", "Working on the switches"]) assert.ok(instructions.includes(said), said);
  for (const tool of ["open_wall_page", "start_slideshow", "show_cards", "set_reminder", "get_bins", "get_routines"]) assert.ok(tools.includes(tool), tool);
  const guests = toldWith(now, true);
  assert.deepEqual([guests.tools, guests.instructions.includes("Working on the switches")], [[], false]);
});

test("every phrase that went by one of them is on his list, and with the hub's tools off none is but guest mode's", () => {
  const listed = (config: Config) => phrasesNow(offeredBy(withHub(config, atHub))).map((view) => view.id);
  assert.deepEqual(wentByOne.filter((id) => !listed(readConfig(his)).includes(id)), []);
  assert.deepEqual(wentByOne.filter((id) => listed(readConfig({ ...least, JARVIS_EARS: "wake", EARS_TOKEN: "w".repeat(64) })).includes(id)), ["guest-on", "guest-off"]);
});

test("without the hub's tools, what goes through the hub is plainly not there, and his notes and guest mode still are", () => {
  const alone = readConfig(least);
  assert.deepEqual([alone.sessionNotes, alone.guest, alone.brainQuestions, alone.modes, alone.reminders, alone.wall, alone.wallPages, alone.wallBrain], [true, true, false, false, false, false, "off", false]);
  for (const part of ["bins", "pageSets", "dayOff", "routines", "pageReview", "canvas", "daySummary", "officeDays", "reminderYes", "volumesShown"]) assert.ok(!(part in alone), part);
  const { instructions, tools } = toldWith(alone, false);
  assert.deepEqual(tools, []);
  for (const said of ["/questions", "open_wall_page", "slideshow", "A screen in the room", "a summary of his brain", "gaming mode", "When one of the hub's reminders is due"]) assert.ok(!instructions.includes(said), said);
  assert.ok(instructions.includes("Your own code has a guest mode"));
  for (const wired of ["brainQuestions && config.hubToken !== null", "reminders && config.hubToken !== null", "modes && config.hubToken !== null", "wall && config.hubToken !== null", "bins === true && config.hubToken !== null", "dayOff === true && config.hubToken !== null", "routines === true && config.hubToken !== null"]) assert.ok(jarvis.includes(`config.${wired}`), wired);
});

test("a switch that needs the hub stops him with no login for it, and names the missing token, never the old switch", () => {
  for (const [name, needs] of [["JARVIS_MUSIC_BARS", "JARVIS_EARS=wake and his login for the hub, API_TOKEN,"], ["JARVIS_PLACES", "his login for the hub, and there's no API_TOKEN"]] as const) {
    assert.throws(() => readConfig({ ...least, JARVIS_EARS: "wake", EARS_TOKEN: "w".repeat(64), [name]: "on" }), new RegExp(`${name} is on, .* so it needs ${needs}`), name);
    assert.doesNotThrow(() => readConfig({ ...his, [name]: "on" }), name);
  }
});

test("no phrase and no line of what's new waits on a setting that's built in or follows the hub, or it would never be listed or said", () => {
  const gone: readonly string[] = [...builtInSettings, ...twins.flatMap((twin) => (twin.was === undefined ? [] : [twin.was]))];
  assert.deepEqual(phrases.filter((phrase) => phrase.switches.some((name) => gone.includes(name))).map((phrase) => phrase.id), []);
  const known = Object.keys(offeredBy(readConfig(his)));
  const waits = readFileSync(new URL("../whats-new.md", import.meta.url), "utf8").split("\n").map((line) => /^- \d\S+ ([A-Z][A-Z0-9_]+):/.exec(line)?.[1]).filter((name) => name !== undefined);
  assert.ok(waits.length > 40);
  assert.deepEqual(waits.filter((name) => !known.includes(name)), [], "each line's switch is one of his, or one of the hub's that he follows");
});

test("he never tells Phil to set one of the hub's switches that's built in: he says what it waits for, or that the hub is older than him", () => {
  const list = /export const builtInHub = \[([^\]]*)\]/.exec(readFileSync(new URL("../../api/src/built-in.ts", import.meta.url), "utf8"))?.[1] ?? "";
  const names = [...list.matchAll(/"([A-Z0-9_]+)"/g)].map((found) => found[1]);
  assert.ok(names.length >= 60 && names.includes("WALL") && names.includes("MEMORY_UPLOAD"));
  const named = new RegExp(`\\b(?:${names.join("|")})\\b`);
  const said = (text: string): string[] => [...text.replace(/ hub: (?:\[[^\]]*\]|"[A-Z_]+"(?=, (?:was|key): ))/g, "").matchAll(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g)].map((found) => found[0]).filter((one) => named.test(one));
  assert.deepEqual(said('note: "set WALL=on", hub: ["WALL"], other: `needs MODES on`, fine: "JARVIS_WALL and WALL_TOKEN", { hub: "WALL", key: "wall" }'), ['"set WALL=on"', "`needs MODES on`"], "the check itself sees one");
  const files = readdirSync(new URL("../src/", import.meta.url)).filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"));
  assert.ok(files.length > 100);
  assert.deepEqual(files.flatMap((file) => said(file === "twins.ts" ? source(file).replace(/\{ hub: "[A-Z0-9_]+",/g, "{") : source(file)).map((one) => `${file}: ${one.slice(0, 160)}`)), []);
});
