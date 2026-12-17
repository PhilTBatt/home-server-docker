import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = (file: string): string => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
const jarvis = source("jarvis.ts");

test("what's built in is there in every chat he starts, waiting on no setting", () => {
  for (const always of [
    "    aloud: true,\n",
    "    missed: { hubTools: config.hubToken !== null },\n",
    "    cantDo: cantDoStore(),\n    sayAgain: true,\n    journal: true,\n    why: true,\n    whatsNew: await loadWhatsNew({ switches: switchesOf(config) }),\n",
    "    volumes: {\n      usual: config.volume,\n",
    "    carefulHearing: true,\n",
    "    snooze: createSnoozes({ signal: closing.signal }),\n",
    "const intro = await readIntro();",
    "const facts = liveFacts(wired.input);",
    "closeLoop: !guest, askFirst: !guest,",
    "clock: () => new Date(),",
    "write: createStamper((text) => void process.stdout.write(text), () => new Date()),",
    "skipCode: true, bundle: true, after, filler: fillerFor(speaking)",
    "judge: turnCheck({ apiKey: config.apiKey, model: chatModel }),",
    "notAfterFull: true }",
  ]) assert.ok(jarvis.includes(always), always);
});

test("what's built in but needs the hub, the phone or the wake word follows that one setting", () => {
  for (const needs of [
    "voiceMore: config.hubToken !== null ?",
    "looking: config.hubToken !== null ?",
    "that: config.hubToken !== null ?",
    "config.hubToken !== null ? tellPhrases",
    "...(config.phone ? { phoneWords: true as const } : {}),",
    "config.phone && config.hubToken !== null ? createTapAnswers",
    '...(config.ears === "wake" ? { wakeWhy: wakeDoor(config.ears, config.earsToken) } : {}),',
    'const follow = config.ears === "wake" ? createFollowAsk() : undefined;',
    "const yesListen = follow === undefined || yesCall === null ? undefined : createYesListen(",
  ]) assert.ok(jarvis.includes(needs), needs);
});
