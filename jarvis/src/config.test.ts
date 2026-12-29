import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { brainDir, builtInLine, builtInSettings, chatModes, defaultKokoroVoice, defaultPiperVoice, defaultVolume, engines, followUpSeconds, liveFactsModes, freshUnread, noHubLine, readConfig, readVolume, speechBundleModes, speechStarts, speechStops, spokenStyleModes, thinkingHistories, voiceModes } from "./config.js";
import { switchesOf } from "./switches.js";

const key = "sk-ant-test-key";
const base = { ANTHROPIC_API_KEY: key, JARVIS_LOG: "off" };

test("the brain is always mounted at /brain", () => {
  assert.equal(brainDir, "/brain");
});

test("reads the API key, and uses the Agent SDK unless told otherwise", () => {
  assert.deepEqual(readConfig(base), { apiKey: key, engine: "sdk", thinkingHistory: "keep", chats: "fresh", lengthHints: "note", lengthWarn: 80000, lengthCap: null, hubToken: null, hubActions: false, musicYes: "changes", sessionNotes: true, voice: "off", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80, speechStart: "sentence", speechStop: "now", persona: null, ears: "off", earsToken: null, followUp: null, trainAlerts: false, brainQuestions: false, digest: false, phone: false, wall: false, projector: false, wallPages: "off", wallBrain: false, guest: true, modes: false, reminders: false, morning: false, voices: false, sessions: false, otherVoices: "answer", web: "off", webBy: "claude", webToken: null, webLog: false, log: false, spend: null, freshChat: 180 });
});

test("there are two engines, the Agent SDK and the plain API", () => {
  assert.deepEqual(engines, ["sdk", "api"]);
});

test("JARVIS_ENGINE picks the engine", () => {
  assert.equal(readConfig({ ...base, JARVIS_ENGINE: "api" }).engine, "api");
  assert.equal(readConfig({ ...base, JARVIS_ENGINE: "sdk" }).engine, "sdk");
});

test("JARVIS_ENGINE ignores spaces around it", () => {
  assert.equal(readConfig({ ...base, JARVIS_ENGINE: " api " }).engine, "api");
});

test("an empty JARVIS_ENGINE means the default", () => {
  assert.equal(readConfig({ ...base, JARVIS_ENGINE: "" }).engine, "sdk");
  assert.equal(readConfig({ ...base, JARVIS_ENGINE: "  " }).engine, "sdk");
});

test("an unknown JARVIS_ENGINE is refused and named, rather than quietly falling back", () => {
  assert.throws(() => readConfig({ ...base, JARVIS_ENGINE: "API" }), { message: 'JARVIS_ENGINE must be sdk or api, not "API"' });
  assert.throws(() => readConfig({ ...base, JARVIS_ENGINE: "plain" }), { message: 'JARVIS_ENGINE must be sdk or api, not "plain"' });
});

test("there are two thinking settings, keep and drop", () => {
  assert.deepEqual(thinkingHistories, ["keep", "drop"]);
});

test("JARVIS_THINKING_HISTORY picks keep or drop, ignoring spaces, and keeps thinking unless told otherwise", () => {
  assert.equal(readConfig({ ...base, JARVIS_THINKING_HISTORY: "drop" }).thinkingHistory, "drop");
  assert.equal(readConfig({ ...base, JARVIS_THINKING_HISTORY: " keep " }).thinkingHistory, "keep");
  assert.equal(readConfig({ ...base, JARVIS_THINKING_HISTORY: "" }).thinkingHistory, "keep");
  assert.equal(readConfig(base).thinkingHistory, "keep");
});

test("an unknown JARVIS_THINKING_HISTORY is refused and named", () => {
  assert.throws(() => readConfig({ ...base, JARVIS_THINKING_HISTORY: "forget" }), { message: 'JARVIS_THINKING_HISTORY must be keep or drop, not "forget"' });
});

test("there are two ways to start a chat: fresh, or resume the last saved one", () => {
  assert.deepEqual(chatModes, ["fresh", "resume"]);
});

test("JARVIS_CHATS picks fresh or resume, ignoring spaces, and starts fresh unless told otherwise", () => {
  assert.equal(readConfig({ ...base, JARVIS_CHATS: "resume" }).chats, "resume");
  assert.equal(readConfig({ ...base, JARVIS_CHATS: " fresh " }).chats, "fresh");
  assert.equal(readConfig({ ...base, JARVIS_CHATS: "" }).chats, "fresh");
  assert.equal(readConfig(base).chats, "fresh");
});

test("an unknown JARVIS_CHATS is refused and named, so a typo can't quietly start saving chats or stop picking them up", () => {
  assert.throws(() => readConfig({ ...base, JARVIS_CHATS: "Resume" }), { message: 'JARVIS_CHATS must be fresh or resume, not "Resume"' });
  assert.throws(() => readConfig({ ...base, JARVIS_CHATS: "on" }), { message: 'JARVIS_CHATS must be fresh or resume, not "on"' });
});

test("JARVIS_LOG turns the answer log on or off", () => {
  assert.equal(readConfig({ ...base, JARVIS_LOG: "on" }).log, true);
  assert.equal(readConfig({ ...base, JARVIS_LOG: "off" }).log, false);
});

test("a missing or empty JARVIS_LOG stops start-up, so a deleted line can't quietly turn logging off", () => {
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key }), { message: "Missing setting: JARVIS_LOG (on or off)" });
  assert.throws(() => readConfig({ ...base, JARVIS_LOG: "" }), { message: "Missing setting: JARVIS_LOG (on or off)" });
});

test("JARVIS_LOG must be exactly on or off, like the API's switches", () => {
  for (const value of ["yes", "On", " on ", "off "]) assert.throws(() => readConfig({ ...base, JARVIS_LOG: value }), { message: `JARVIS_LOG must be on or off, not "${value}"` });
});

test("the API key is checked first, then the engine, the thinking setting and the log switch", () => {
  assert.throws(() => readConfig({ JARVIS_ENGINE: "plain", JARVIS_LOG: "maybe" }), { message: "Missing setting: ANTHROPIC_API_KEY" });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_ENGINE: "plain", JARVIS_THINKING_HISTORY: "forget", JARVIS_LOG: "maybe" }), { message: 'JARVIS_ENGINE must be sdk or api, not "plain"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_THINKING_HISTORY: "forget", JARVIS_LOG: "maybe" }), { message: 'JARVIS_THINKING_HISTORY must be keep or drop, not "forget"' });
});

test("a missing key is reported before a bad engine", () => {
  assert.throws(() => readConfig({ JARVIS_ENGINE: "plain" }), { message: "Missing setting: ANTHROPIC_API_KEY" });
});

test("refuses a missing API key and names the setting", () => {
  assert.throws(() => readConfig({}), { message: "Missing setting: ANTHROPIC_API_KEY" });
});

test("refuses an empty API key", () => {
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: "" }), { message: "Missing setting: ANTHROPIC_API_KEY" });
});

test("ignores other settings", () => {
  assert.deepEqual(readConfig({ ...base, OTHER_SETTING: "x" }), { apiKey: key, engine: "sdk", thinkingHistory: "keep", chats: "fresh", lengthHints: "note", lengthWarn: 80000, lengthCap: null, hubToken: null, hubActions: false, musicYes: "changes", sessionNotes: true, voice: "off", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80, speechStart: "sentence", speechStop: "now", persona: null, ears: "off", earsToken: null, followUp: null, trainAlerts: false, brainQuestions: false, digest: false, phone: false, wall: false, projector: false, wallPages: "off", wallBrain: false, guest: true, modes: false, reminders: false, morning: false, voices: false, sessions: false, otherVoices: "answer", web: "off", webBy: "claude", webToken: null, webLog: false, log: false, spend: null, freshChat: 180 });
});
test("JARVIS_LENGTH_HINTS chooses who says a chat is getting long: the length note by default, or Jarvis himself", () => {
  assert.equal(readConfig(base).lengthHints, "note");
  assert.equal(readConfig({ ...base, JARVIS_LENGTH_HINTS: "" }).lengthHints, "note");
  assert.equal(readConfig({ ...base, JARVIS_LENGTH_HINTS: " jarvis " }).lengthHints, "jarvis");
  assert.equal(readConfig({ ...base, JARVIS_LENGTH_HINTS: "note" }).lengthHints, "note");
  assert.throws(() => readConfig({ ...base, JARVIS_LENGTH_HINTS: "Jarvis" }), { message: 'JARVIS_LENGTH_HINTS must be note or jarvis, not "Jarvis"' });
  assert.throws(() => readConfig({ ...base, JARVIS_LENGTH_HINTS: "both" }), { message: 'JARVIS_LENGTH_HINTS must be note or jarvis, not "both"' });
});

test("JARVIS_LENGTH_WARN sets where the chat-length warning starts: 80,000 tokens unless told otherwise", () => {
  assert.equal(readConfig(base).lengthWarn, 80000);
  assert.equal(readConfig({ ...base, JARVIS_LENGTH_WARN: "" }).lengthWarn, 80000);
  assert.equal(readConfig({ ...base, JARVIS_LENGTH_WARN: " 60000 " }).lengthWarn, 60000);
  assert.equal(readConfig({ ...base, JARVIS_LENGTH_WARN: "080000" }).lengthWarn, 80000);
  for (const bad of ["0", "000", "-5", "80,000", "80k", "8e4", "80000.5", "off", "99999999999999999999"]) {
    assert.throws(() => readConfig({ ...base, JARVIS_LENGTH_WARN: bad }), { message: `JARVIS_LENGTH_WARN must be a whole number of tokens above 0, like 80000, not "${bad}"` }, bad);
  }
});

test("JARVIS_LENGTH_CAP is off unless set, and must be above the warning", () => {
  assert.equal(readConfig(base).lengthCap, null);
  assert.equal(readConfig({ ...base, JARVIS_LENGTH_CAP: "off" }).lengthCap, null);
  assert.equal(readConfig({ ...base, JARVIS_LENGTH_CAP: "150000" }).lengthCap, 150000);
  assert.equal(readConfig({ ...base, JARVIS_LENGTH_CAP: "80001" }).lengthCap, 80001);
  for (const bad of ["Off", "0", "150k", "none"]) {
    assert.throws(() => readConfig({ ...base, JARVIS_LENGTH_CAP: bad }), { message: `JARVIS_LENGTH_CAP must be a whole number of tokens above 0, like 150000, or off, not "${bad}"` }, bad);
  }
  assert.equal(readConfig({ ...base, JARVIS_LENGTH_CAP: " 150000 " }).lengthCap, 150000);
  assert.throws(() => readConfig({ ...base, JARVIS_LENGTH_CAP: "80000" }), { message: "JARVIS_LENGTH_CAP (80000) must be above JARVIS_LENGTH_WARN (80000, the default)" });
  assert.throws(() => readConfig({ ...base, JARVIS_LENGTH_WARN: "120000", JARVIS_LENGTH_CAP: "100000" }), { message: "JARVIS_LENGTH_CAP (100000) must be above JARVIS_LENGTH_WARN (120000)" });
});

test("he reads the hub whenever he has a login for it: the token passed in is kept for the hub's MCP server, whatever a leftover JARVIS_HUB_TOOLS line says", () => {
  const whole = readConfig({ ...base, API_TOKEN: "hub-token" });
  assert.deepEqual([whole.hubToken, whole.wall, whole.wallPages, whole.brainQuestions, whole.modes, whole.reminders, whole.bins], ["hub-token", true, "on", true, true, true, true]);
  assert.equal(readConfig({ ...base, API_TOKEN: " hub-token " }).hubToken, "hub-token");
  for (const left of ["", "on", " on ", "off", "On", "yes", "1"]) assert.deepEqual(readConfig({ ...base, JARVIS_HUB_TOOLS: left, API_TOKEN: "hub-token" }), whole, left);
});

test("with no login for the hub he starts with the brain and chat only, whatever a leftover line says, and has one line saying so", () => {
  for (const token of [undefined, "", "   "]) {
    for (const left of [undefined, "on", "off", "nonsense"]) {
      const alone = readConfig({ ...base, API_TOKEN: token, JARVIS_HUB_TOOLS: left });
      assert.deepEqual(alone, readConfig(base), `${token} ${left}`);
      assert.deepEqual([alone.hubToken, alone.hubActions, alone.wall, alone.wallPages, alone.modes, alone.sessionNotes, alone.guest], [null, false, false, "off", false, true, true]);
    }
  }
  const main = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.equal(main.split("${noHubLine}").length, 2, "said once");
  assert.ok(main.includes("if (config.hubToken === null) process.stdout.write(`${noHubLine}\\n`);"));
  assert.match(noHubLine, /^No login for the hub: there's no API_TOKEN, .* brain and chat only$/);
  assert.ok(!noHubLine.includes("JARVIS_HUB_TOOLS"));
});

test("with no login for the hub, only a switch that can't work without it stops him, naming the missing token and never the old switch", () => {
  const ears = { JARVIS_EARS: "wake", EARS_TOKEN: "w".repeat(64), JARVIS_VOICE: "kokoro", JARVIS_WEB_TOKEN: "fake-plan-token", JARVIS_ELEVENLABS_KEY: elevenKey };
  for (const [name, value] of [["HUB_ACTIONS", "on"], ["VOICE", "elevenlabs"], ["PLACES", "on"], ["PAGES", "on"], ["PROJECTOR", "on"], ["MUSIC_BARS", "on"], ["EXPLAIN", "on"], ["TEACH", "on"], ["SPEAKS_ON", "wall"], ["HOUSE_SOUNDS", "say"], ["TVS", "on"], ["RESEARCH", "on"]] as const) {
    const env = { ...base, ...ears, [`JARVIS_${name}`]: value };
    assert.throws(() => readConfig(env), (error: Error) => error.message.startsWith(`JARVIS_${name} is ${value}, but `) && error.message.includes("his login for the hub") && error.message.includes("API_TOKEN") && !error.message.includes("HUB_TOOLS"), name);
    assert.doesNotThrow(() => readConfig({ ...env, API_TOKEN: "hub-token" }), name);
  }
  assert.doesNotThrow(() => readConfig({ ...base, ...ears, JARVIS_FOLLOW_UP: "5", JARVIS_CONVERSATION: "on", JARVIS_INTERRUPT: "on", JARVIS_WEB: "auto", JARVIS_DIGEST: "on", JARVIS_MAKE_IDEAS: "on", JARVIS_MORNING_LISTEN: "15", JARVIS_SPEND_DAY: "5" }));
});

test("JARVIS_DIGEST is off unless set, and must be on or off", () => {
  assert.equal(readConfig(base).digest, false);
  assert.equal(readConfig({ ...base, JARVIS_DIGEST: "" }).digest, false);
  assert.equal(readConfig({ ...base, JARVIS_DIGEST: "off" }).digest, false);
  assert.equal(readConfig({ ...base, JARVIS_DIGEST: " on " }).digest, true);
  for (const bad of ["On", "yes", "true", "1", "weekly"]) {
    assert.throws(() => readConfig({ ...base, JARVIS_DIGEST: bad }), { message: `JARVIS_DIGEST must be on or off, not "${bad}"` }, bad);
  }
});

test("JARVIS_MUSIC_YES is changes unless set, and must be changes or all", () => {
  assert.equal(readConfig(base).musicYes, "changes");
  assert.equal(readConfig({ ...base, JARVIS_MUSIC_YES: "" }).musicYes, "changes");
  assert.equal(readConfig({ ...base, JARVIS_MUSIC_YES: "changes" }).musicYes, "changes");
  assert.equal(readConfig({ ...base, JARVIS_MUSIC_YES: " all " }).musicYes, "all");
  for (const bad of ["All", "none", "on", "off", "yes", "playback"]) {
    assert.throws(() => readConfig({ ...base, JARVIS_MUSIC_YES: bad }), { message: `JARVIS_MUSIC_YES must be changes or all, not "${bad}"` }, bad);
  }
});

test("JARVIS_HUB_ACTIONS is off unless set, must be on or off, and needs his login for the hub", () => {
  const withTools = { ...base, API_TOKEN: "hub-token" };
  assert.equal(readConfig(withTools).hubActions, false);
  assert.equal(readConfig({ ...withTools, JARVIS_HUB_ACTIONS: "" }).hubActions, false);
  assert.equal(readConfig({ ...withTools, JARVIS_HUB_ACTIONS: "off" }).hubActions, false);
  assert.equal(readConfig({ ...withTools, JARVIS_HUB_ACTIONS: "on" }).hubActions, true);
  assert.equal(readConfig({ ...withTools, JARVIS_HUB_ACTIONS: " on " }).hubActions, true);
  assert.equal(readConfig({ ...base, JARVIS_HUB_ACTIONS: "off" }).hubActions, false);
  for (const bad of ["On", "yes", "true", "1"]) {
    assert.throws(() => readConfig({ ...withTools, JARVIS_HUB_ACTIONS: bad }), { message: `JARVIS_HUB_ACTIONS must be on or off, not "${bad}"` }, bad);
  }
  for (const tools of [{}, { JARVIS_HUB_TOOLS: "on", API_TOKEN: " " }]) {
    assert.throws(() => readConfig({ ...base, ...tools, JARVIS_HUB_ACTIONS: "on" }), { message: "JARVIS_HUB_ACTIONS is on, but he does those through the hub, so it needs his login for the hub, and there's no API_TOKEN. Start Jarvis with bash host/jarvis.sh, which passes it in from api/.env, or set JARVIS_HUB_ACTIONS=off" });
  }
});

test("JARVIS_VOLUME is 80 unless set, ignoring spaces", () => {
  assert.equal(defaultVolume, 80);
  assert.equal(readVolume({}), 80);
  assert.equal(readVolume({ JARVIS_VOLUME: "" }), 80);
  assert.equal(readVolume({ JARVIS_VOLUME: "  " }), 80);
  assert.equal(readVolume({ JARVIS_VOLUME: " 35 " }), 35);
});

test("JARVIS_VOLUME takes any whole number from 0 to 100", () => {
  assert.equal(readVolume({ JARVIS_VOLUME: "0" }), 0);
  assert.equal(readVolume({ JARVIS_VOLUME: "1" }), 1);
  assert.equal(readVolume({ JARVIS_VOLUME: "100" }), 100);
  assert.equal(readVolume({ JARVIS_VOLUME: "080" }), 80);
});

test("anything else in JARVIS_VOLUME is refused and named", () => {
  for (const value of ["101", "-1", "50.5", "80%", "loud", "1000", "0x50", "1e2"]) {
    assert.throws(() => readVolume({ JARVIS_VOLUME: value }), { message: `JARVIS_VOLUME must be a whole number from 0 to 100, like 80, not "${value}"` });
  }
});

test("JARVIS_VOLUME doesn't need the API key for the sound test, and the chat's settings read it too", () => {
  assert.equal(readVolume({ JARVIS_VOLUME: "60" }), 60);
  assert.equal(readConfig({ ...base, JARVIS_VOLUME: "60" }).volume, 60);
  assert.equal(readConfig({ ...base, JARVIS_VOLUME: " 0 " }).volume, 0);
  assert.equal(readConfig(base).volume, defaultVolume);
});

test("a wrong JARVIS_VOLUME stops the chat too, voice on or off", () => {
  for (const voice of ["off", "kokoro", "piper"]) {
    assert.throws(() => readConfig({ ...base, JARVIS_VOICE: voice, JARVIS_VOLUME: "loud" }), { message: 'JARVIS_VOLUME must be a whole number from 0 to 100, like 80, not "loud"' });
    assert.throws(() => readConfig({ ...base, JARVIS_VOICE: voice, JARVIS_VOLUME: "101" }), { message: 'JARVIS_VOLUME must be a whole number from 0 to 100, like 80, not "101"' });
  }
});

test("the voice is off unless JARVIS_VOICE names a speech engine, Kokoro, Piper or ElevenLabs", () => {
  assert.deepEqual(voiceModes, ["off", "kokoro", "piper", "elevenlabs"]);
  assert.equal(readConfig(base).voice, "off");
  assert.equal(readConfig({ ...base, JARVIS_VOICE: "" }).voice, "off");
  assert.equal(readConfig({ ...base, JARVIS_VOICE: "  " }).voice, "off");
  assert.equal(readConfig({ ...base, JARVIS_VOICE: "off" }).voice, "off");
  assert.equal(readConfig({ ...base, JARVIS_VOICE: "kokoro" }).voice, "kokoro");
  assert.equal(readConfig({ ...base, JARVIS_VOICE: " kokoro " }).voice, "kokoro");
  assert.equal(readConfig({ ...base, JARVIS_VOICE: "piper" }).voice, "piper");
  assert.equal(readConfig({ ...base, JARVIS_VOICE: " piper " }).voice, "piper");
});

test("anything else in JARVIS_VOICE stops Jarvis and is named", () => {
  for (const value of ["on", "Kokoro", "KOKORO", "Piper", "PIPER", "kokoro,piper", "ElevenLabs", "eleven", "wyoming", "yes", "true", "bm_george", "en_GB-alan-medium"]) {
    assert.throws(() => readConfig({ ...base, JARVIS_VOICE: value }), { message: `JARVIS_VOICE must be off, kokoro, piper or elevenlabs, not "${value}"` });
  }
});

const elevenKey = ["stand", "in", "for", "tests", "0".repeat(20)].join("_");

test("the online voice needs its key, and without that voice the key is never even read", () => {
  const online = { ...base, JARVIS_VOICE: "elevenlabs", API_TOKEN: "hub-token" };
  assert.deepEqual(readConfig({ ...online, JARVIS_ELEVENLABS_KEY: ` ${elevenKey} ` }).elevenlabs, { key: elevenKey, most: 140_000 });
  assert.equal(readConfig({ ...online, JARVIS_ELEVENLABS_KEY: elevenKey }).voice, "elevenlabs");
  for (const missing of [undefined, "", "  "]) assert.throws(() => readConfig({ ...online, JARVIS_ELEVENLABS_KEY: missing }), /^Error: JARVIS_VOICE is elevenlabs, but there's no JARVIS_ELEVENLABS_KEY\. Make a key on their site, as the README says, and put it in jarvis\/\.env, or set JARVIS_VOICE=kokoro$/);
  for (const voice of ["off", "kokoro", "piper"]) assert.equal("elevenlabs" in readConfig({ ...base, JARVIS_VOICE: voice, JARVIS_ELEVENLABS_KEY: "not a key" }), false, voice);
});

test("the online voice needs the hub's tools, since a voice can only be picked through them", () => {
  for (const tools of [{}, { JARVIS_HUB_TOOLS: "on", API_TOKEN: " " }]) assert.throws(() => readConfig({ ...base, ...tools, JARVIS_VOICE: "elevenlabs", JARVIS_ELEVENLABS_KEY: elevenKey }), { message: "JARVIS_VOICE is elevenlabs, but his voice is picked on the phone, through the hub, so it needs his login for the hub, and there's no API_TOKEN. Start Jarvis with bash host/jarvis.sh, which passes it in from api/.env, or set JARVIS_VOICE=kokoro" });
});

test("a key of the wrong shape is refused by the setting's name, and the message never holds it", () => {
  for (const bad of ["short", `${elevenKey} JARVIS_LOG=on`, `"${elevenKey}"`, `${elevenKey}\nx`, "k".repeat(201), `${elevenKey}é`]) {
    assert.throws(
      () => readConfig({ ...base, JARVIS_VOICE: "elevenlabs", API_TOKEN: "hub-token", JARVIS_ELEVENLABS_KEY: bad }),
      (error: Error) => error.message.startsWith("JARVIS_ELEVENLABS_KEY doesn't look like a key. ") && !error.message.includes(bad) && !error.message.includes(elevenKey),
      bad,
    );
  }
});

test("JARVIS_ELEVENLABS_CHARACTERS is the most in a month, 140,000 unless it's set, and a whole number from a thousand to five million, voice or not", () => {
  const most = (value?: string) => readConfig({ ...base, JARVIS_VOICE: "elevenlabs", API_TOKEN: "hub-token", JARVIS_ELEVENLABS_KEY: elevenKey, JARVIS_ELEVENLABS_CHARACTERS: value }).elevenlabs?.most;
  assert.deepEqual([most(), most(""), most(" 1000 "), most("5000000")], [140_000, 140_000, 1_000, 5_000_000]);
  for (const value of ["999", "5000001", "140,000", "1e5", "-5000", "lots", "1500.5"]) assert.throws(() => readConfig({ ...base, JARVIS_ELEVENLABS_CHARACTERS: value }), { message: `JARVIS_ELEVENLABS_CHARACTERS must be a whole number from 1000 to 5000000, like 140000, with no commas, not "${value}"` });
});

test("JARVIS_KOKORO_SPEED is how fast Kokoro speaks, 1 when it's missing or blank, and any plain number from 0.25 to 4", () => {
  assert.equal(readConfig(base).kokoroSpeed, 1);
  assert.equal(readConfig({ ...base, JARVIS_KOKORO_SPEED: "" }).kokoroSpeed, 1);
  assert.equal(readConfig({ ...base, JARVIS_KOKORO_SPEED: "   " }).kokoroSpeed, 1);
  for (const [value, speed] of [["0.9", 0.9], [" 1.25 ", 1.25], ["0.25", 0.25], ["4", 4], ["4.0", 4], ["1", 1]] as const) assert.equal(readConfig({ ...base, JARVIS_KOKORO_SPEED: value }).kokoroSpeed, speed, value);
  for (const value of ["0.24", "4.01", "5", "0", "-1", "fast", "1,5", ".9", "1.", "1e0", "0x1", "1 .5", "Infinity", "NaN"]) {
    assert.throws(() => readConfig({ ...base, JARVIS_KOKORO_SPEED: value }), { message: `JARVIS_KOKORO_SPEED must be a number from 0.25 to 4, like 1 or 0.9, not "${value.trim()}"` }, value);
  }
});

test("JARVIS_KOKORO_VOICE names Kokoro's voice, bm_george unless set", () => {
  assert.equal(defaultKokoroVoice, "bm_george");
  assert.equal(readConfig(base).kokoroVoice, "bm_george");
  assert.equal(readConfig({ ...base, JARVIS_KOKORO_VOICE: "" }).kokoroVoice, "bm_george");
  assert.equal(readConfig({ ...base, JARVIS_KOKORO_VOICE: "   " }).kokoroVoice, "bm_george");
  assert.equal(readConfig({ ...base, JARVIS_KOKORO_VOICE: "bm_fable" }).kokoroVoice, "bm_fable");
  assert.equal(readConfig({ ...base, JARVIS_KOKORO_VOICE: " bm_lewis " }).kokoroVoice, "bm_lewis");
  assert.equal(readConfig({ ...base, JARVIS_VOICE: "kokoro", JARVIS_KOKORO_VOICE: "bm_daniel" }).kokoroVoice, "bm_daniel");
});

test("JARVIS_KOKORO_VOICE also takes Kokoro's blends of voices, with or without weights", () => {
  for (const value of ["bm_george+bm_fable", "bm_george(2)+bm_fable(1)", "bm_george(0.7)+bm_fable(0.3)", "bm_george-bm_fable(0.2)", "af_heart", "bm_v0george", "a+b+c"]) {
    assert.equal(readConfig({ ...base, JARVIS_KOKORO_VOICE: value }).kokoroVoice, value);
  }
});

test("a JARVIS_KOKORO_VOICE that couldn't be a voice name stops Jarvis and is named, voice on or off", () => {
  const shapes = ["bm george", "bm_george,bm_fable", '"bm_george"', "bm_george+", "+bm_george", "bm_george++bm_fable", "bm_george()", "bm_george(two)", "bm_george(2", "(2)", "bm-", "bm_george;", "bm_george\nbm_fable", "bm_géorge", `b${"m".repeat(200)}`];
  for (const value of shapes) {
    for (const voice of ["off", "kokoro", "piper"]) {
      assert.throws(() => readConfig({ ...base, JARVIS_VOICE: voice, JARVIS_KOKORO_VOICE: value }), { message: `JARVIS_KOKORO_VOICE must be one of Kokoro's voice names, like bm_george, or a blend like bm_george(2)+bm_fable(1), not "${value.trim()}"` });
    }
  }
  assert.equal(readConfig({ ...base, JARVIS_KOKORO_VOICE: `b${"m".repeat(199)}` }).kokoroVoice.length, 200);
});

test("JARVIS_PIPER_VOICE names Piper's voice, en_GB-alan-medium unless set", () => {
  assert.equal(defaultPiperVoice, "en_GB-alan-medium");
  assert.equal(readConfig(base).piperVoice, "en_GB-alan-medium");
  assert.equal(readConfig({ ...base, JARVIS_PIPER_VOICE: "" }).piperVoice, "en_GB-alan-medium");
  assert.equal(readConfig({ ...base, JARVIS_PIPER_VOICE: "   " }).piperVoice, "en_GB-alan-medium");
  assert.equal(readConfig({ ...base, JARVIS_PIPER_VOICE: " en_GB-northern_english_male-medium " }).piperVoice, "en_GB-northern_english_male-medium");
  assert.equal(readConfig({ ...base, JARVIS_VOICE: "piper", JARVIS_PIPER_VOICE: "en_US-lessac-high" }).piperVoice, "en_US-lessac-high");
  for (const value of ["en_GB-alan-low", "en_GB-alan-x_low", "fil_PH-someone-medium", "en_US-libritts_r-medium", "de_DE-thorsten_emotional-medium", "en_US-l2arctic-medium"]) {
    assert.equal(readConfig({ ...base, JARVIS_PIPER_VOICE: value }).piperVoice, value);
  }
});

test("a JARVIS_PIPER_VOICE that isn't shaped like a Piper voice name stops Jarvis and is named, voice on or off, since it becomes a file name", () => {
  const shapes = ["alan", "en_GB-alan", "en_GB-alan-medium.onnx", "en_GB-alan-Medium", "en_GB-alan-mid", "en_gb-alan-medium", "EN_GB-alan-medium", "en-GB-alan-medium", "en_GB-Alan-medium", "en_GB--medium", "en_GB-alan medium", "en_GB-al.an-medium", "../en_GB-alan-medium", "en_GB/alan/medium", "en_GB-alan-medium;rm", "e_GB-alan-medium", "engl_GB-alan-medium", "en_GBR-alan-medium", "pt_PT-tugão-medium", "bm_george"];
  for (const value of shapes) {
    for (const voice of ["off", "kokoro", "piper"]) {
      assert.throws(() => readConfig({ ...base, JARVIS_VOICE: voice, JARVIS_PIPER_VOICE: value }), { message: `JARVIS_PIPER_VOICE must be a Piper voice name, its language, speaker and quality, like en_GB-alan-medium, not "${value.trim()}"` }, value);
    }
  }
  assert.throws(() => readConfig({ ...base, JARVIS_PIPER_VOICE: "en_GB-alan-medium\nen_GB-alan-low" }));
});

test("the voice settings are checked after the earlier ones and before JARVIS_LOG", () => {
  assert.throws(() => readConfig({ ...base, JARVIS_MUSIC_YES: "maybe", JARVIS_VOICE: "loud" }), { message: 'JARVIS_MUSIC_YES must be changes or all, not "maybe"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_VOICE: "loud", JARVIS_KOKORO_VOICE: "a b", JARVIS_VOLUME: "loud" }), { message: 'JARVIS_VOICE must be off, kokoro, piper or elevenlabs, not "loud"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_KOKORO_VOICE: "a b", JARVIS_KOKORO_SPEED: "fast", JARVIS_PIPER_VOICE: "alan", JARVIS_VOLUME: "loud" }), { message: `JARVIS_KOKORO_VOICE must be one of Kokoro's voice names, like bm_george, or a blend like bm_george(2)+bm_fable(1), not "a b"` });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_KOKORO_SPEED: "fast", JARVIS_PIPER_VOICE: "alan", JARVIS_VOLUME: "loud" }), { message: 'JARVIS_KOKORO_SPEED must be a number from 0.25 to 4, like 1 or 0.9, not "fast"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_PIPER_VOICE: "alan", JARVIS_VOLUME: "loud" }), { message: 'JARVIS_PIPER_VOICE must be a Piper voice name, its language, speaker and quality, like en_GB-alan-medium, not "alan"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_VOLUME: "loud" }), { message: 'JARVIS_VOLUME must be a whole number from 0 to 100, like 80, not "loud"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_VOICE: "kokoro" }), { message: "Missing setting: JARVIS_LOG (on or off)" });
});

test("an answer's speech starts with its whole first sentence unless JARVIS_SPEECH_START says clause", () => {
  assert.deepEqual(speechStarts, ["sentence", "clause"]);
  assert.equal(readConfig(base).speechStart, "sentence");
  assert.equal(readConfig({ ...base, JARVIS_SPEECH_START: "" }).speechStart, "sentence");
  assert.equal(readConfig({ ...base, JARVIS_SPEECH_START: "  " }).speechStart, "sentence");
  assert.equal(readConfig({ ...base, JARVIS_SPEECH_START: "sentence" }).speechStart, "sentence");
  assert.equal(readConfig({ ...base, JARVIS_SPEECH_START: " clause " }).speechStart, "clause");
});

test("with the online voice a clause start is left alone, since each piece has a voice of its own and one sentence must never have two", () => {
  const online = { ...base, API_TOKEN: "t".repeat(40), JARVIS_VOICE: "elevenlabs", JARVIS_ELEVENLABS_KEY: `sk_${"0a".repeat(24)}` };
  assert.equal(readConfig({ ...online, JARVIS_SPEECH_START: "clause" }).speechStart, "sentence");
  assert.equal(readConfig({ ...online, JARVIS_VOICE: "kokoro", JARVIS_SPEECH_START: "clause" }).speechStart, "clause");
  assert.throws(() => readConfig({ ...online, JARVIS_SPEECH_START: "word" }), { message: 'JARVIS_SPEECH_START must be sentence or clause, not "word"' });
});

test("anything else in JARVIS_SPEECH_START stops Jarvis and is named, voice on or off", () => {
  for (const voice of ["off", "kokoro", "piper"]) {
    for (const value of ["word", "Clause", "on", "sentence,clause"]) {
      assert.throws(() => readConfig({ ...base, JARVIS_VOICE: voice, JARVIS_SPEECH_START: value }), { message: `JARVIS_SPEECH_START must be sentence or clause, not "${value}"` });
    }
  }
});

test("JARVIS_SPEECH_START is checked after the volume and before JARVIS_LOG", () => {
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_VOLUME: "loud", JARVIS_SPEECH_START: "word" }), { message: 'JARVIS_VOLUME must be a whole number from 0 to 100, like 80, not "loud"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_SPEECH_START: "word" }), { message: 'JARVIS_SPEECH_START must be sentence or clause, not "word"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_SPEECH_START: "clause" }), { message: "Missing setting: JARVIS_LOG (on or off)" });
});

test("he stops talking at once when interrupted unless JARVIS_SPEECH_STOP says sentence", () => {
  assert.deepEqual(speechStops, ["now", "sentence"]);
  assert.equal(readConfig(base).speechStop, "now");
  assert.equal(readConfig({ ...base, JARVIS_SPEECH_STOP: "" }).speechStop, "now");
  assert.equal(readConfig({ ...base, JARVIS_SPEECH_STOP: "  " }).speechStop, "now");
  assert.equal(readConfig({ ...base, JARVIS_SPEECH_STOP: "now" }).speechStop, "now");
  assert.equal(readConfig({ ...base, JARVIS_SPEECH_STOP: " sentence " }).speechStop, "sentence");
  assert.equal(readConfig({ ...base, JARVIS_SPEECH_START: "clause", JARVIS_SPEECH_STOP: "sentence" }).speechStart, "clause");
});

test("anything else in JARVIS_SPEECH_STOP stops Jarvis and is named, voice on or off", () => {
  for (const voice of ["off", "kokoro", "piper"]) {
    for (const value of ["word", "Now", "off", "clause", "now,sentence"]) {
      assert.throws(() => readConfig({ ...base, JARVIS_VOICE: voice, JARVIS_SPEECH_STOP: value }), { message: `JARVIS_SPEECH_STOP must be now or sentence, not "${value}"` });
    }
  }
});

test("JARVIS_SPEECH_STOP is checked after JARVIS_SPEECH_START and before JARVIS_LOG", () => {
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_SPEECH_START: "word", JARVIS_SPEECH_STOP: "word" }), { message: 'JARVIS_SPEECH_START must be sentence or clause, not "word"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_SPEECH_STOP: "word" }), { message: 'JARVIS_SPEECH_STOP must be now or sentence, not "word"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_SPEECH_STOP: "sentence" }), { message: "Missing setting: JARVIS_LOG (on or off)" });
});

test("JARVIS_PERSONA is off unless it names a file in jarvis/persona/, without the .md", () => {
  assert.equal(readConfig(base).persona, null);
  for (const value of ["", "  ", "off", " off "]) assert.equal(readConfig({ ...base, JARVIS_PERSONA: value }).persona, null, JSON.stringify(value));
  assert.equal(readConfig({ ...base, JARVIS_PERSONA: " butler " }).persona, "butler");
  assert.equal(readConfig({ ...base, JARVIS_PERSONA: "quiet-butler-2" }).persona, "quiet-butler-2");
  assert.equal(readConfig({ ...base, JARVIS_PERSONA: "9" }).persona, "9");
  assert.equal(readConfig({ ...base, JARVIS_PERSONA: "a".repeat(40) }).persona, "a".repeat(40));
});

test("anything else in JARVIS_PERSONA stops Jarvis and is named, so it can never point outside jarvis/persona/", () => {
  for (const value of ["Butler", "butler.md", "../butler", "persona/butler", "-butler", "butler bot", "butler_bot", "OFF", "a".repeat(41), "/etc/passwd"]) {
    assert.throws(() => readConfig({ ...base, JARVIS_PERSONA: value }), { message: `JARVIS_PERSONA must be off or the name of a file in jarvis/persona/ without the .md, in lowercase letters, numbers and dashes, like butler, not "${value}"` });
  }
});

test("JARVIS_PERSONA is checked after JARVIS_SPEECH_STOP and before JARVIS_LOG", () => {
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_SPEECH_STOP: "word", JARVIS_PERSONA: "Word" }), /^Error: JARVIS_SPEECH_STOP must be now or sentence/);
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_PERSONA: "Word" }), { message: 'JARVIS_PERSONA must be off or the name of a file in jarvis/persona/ without the .md, in lowercase letters, numbers and dashes, like butler, not "Word"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_PERSONA: "butler" }), { message: "Missing setting: JARVIS_LOG (on or off)" });
});

test("JARVIS_EARS is off unless it's set to push or wake, and both keep ears's token, which host/jarvis.sh passes in", () => {
  assert.equal(readConfig(base).ears, "off");
  assert.equal(readConfig({ ...base, JARVIS_EARS: "" }).ears, "off");
  assert.equal(readConfig({ ...base, JARVIS_EARS: "  " }).ears, "off");
  assert.deepEqual([readConfig({ ...base, JARVIS_EARS: "off", EARS_TOKEN: "e".repeat(64) }).ears, readConfig({ ...base, JARVIS_EARS: "off", EARS_TOKEN: "e".repeat(64) }).earsToken], ["off", null]);
  assert.deepEqual([readConfig({ ...base, JARVIS_EARS: " push ", EARS_TOKEN: ` ${"e".repeat(64)} ` }).ears, readConfig({ ...base, JARVIS_EARS: "push", EARS_TOKEN: "e".repeat(64) }).earsToken], ["push", "e".repeat(64)]);
  assert.deepEqual([readConfig({ ...base, JARVIS_EARS: " wake ", EARS_TOKEN: ` ${"w".repeat(64)} ` }).ears, readConfig({ ...base, JARVIS_EARS: "wake", EARS_TOKEN: ` ${"w".repeat(64)} ` }).earsToken], ["wake", "w".repeat(64)]);
});

test("anything else in JARVIS_EARS stops Jarvis and is named, and push or wake without ears's token says how to start him", () => {
  for (const value of ["on", "PUSH", "Wake", "talk", "yes", "hey jarvis"]) {
    assert.throws(() => readConfig({ ...base, JARVIS_EARS: value, EARS_TOKEN: "e".repeat(64) }), { message: `JARVIS_EARS must be off, push or wake, not "${value}"` });
  }
  for (const mode of ["push", "wake"]) {
    for (const token of [undefined, "", "   "]) {
      assert.throws(() => readConfig({ ...base, JARVIS_EARS: mode, EARS_TOKEN: token }), { message: `JARVIS_EARS is ${mode}, but there's no EARS_TOKEN. Start Jarvis with bash host/jarvis.sh, which passes it in from ears/.env` });
    }
  }
});

test("JARVIS_FOLLOW_UP is off unless it's a whole number of seconds from 2 to 15, which needs JARVIS_EARS=wake", () => {
  const wake = { ...base, JARVIS_EARS: "wake", EARS_TOKEN: "w".repeat(64) };
  assert.deepEqual(followUpSeconds, { least: 2, most: 15 });
  for (const value of [undefined, "", "  ", "off", " off "]) assert.equal(readConfig({ ...wake, JARVIS_FOLLOW_UP: value }).followUp, null, String(value));
  assert.deepEqual([readConfig({ ...wake, JARVIS_FOLLOW_UP: "2" }).followUp, readConfig({ ...wake, JARVIS_FOLLOW_UP: " 5 " }).followUp, readConfig({ ...wake, JARVIS_FOLLOW_UP: "15" }).followUp], [2, 5, 15]);
  for (const value of ["1", "16", "0", "5.5", "-5", "5s", "on", "OFF", "1e1", "05x"]) {
    assert.throws(() => readConfig({ ...wake, JARVIS_FOLLOW_UP: value }), { message: `JARVIS_FOLLOW_UP must be off or a whole number of seconds from 2 to 15, like 5, not "${value}"` });
  }
  for (const ears of [{}, { JARVIS_EARS: "off" }, { JARVIS_EARS: "push", EARS_TOKEN: "e".repeat(64) }]) {
    assert.throws(() => readConfig({ ...base, ...ears, JARVIS_FOLLOW_UP: "5" }), { message: "JARVIS_FOLLOW_UP is 5, but follow-ups come after questions asked with the wake word, so they need JARVIS_EARS=wake. Set that, or set JARVIS_FOLLOW_UP=off" });
    assert.equal(readConfig({ ...base, ...ears, JARVIS_FOLLOW_UP: "off" }).followUp, null);
  }
});

test("JARVIS_FOLLOW_UP is checked after JARVIS_EARS and before JARVIS_LOG", () => {
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_EARS: "word", JARVIS_FOLLOW_UP: "word" }), { message: 'JARVIS_EARS must be off, push or wake, not "word"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_EARS: "wake", JARVIS_FOLLOW_UP: "word" }), { message: "JARVIS_EARS is wake, but there's no EARS_TOKEN. Start Jarvis with bash host/jarvis.sh, which passes it in from ears/.env" });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_EARS: "wake", EARS_TOKEN: "e", JARVIS_FOLLOW_UP: "word" }), { message: 'JARVIS_FOLLOW_UP must be off or a whole number of seconds from 2 to 15, like 5, not "word"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_EARS: "wake", EARS_TOKEN: "e", JARVIS_FOLLOW_UP: "5" }), { message: "Missing setting: JARVIS_LOG (on or off)" });
});

test("JARVIS_EARS is checked after JARVIS_PERSONA and before JARVIS_LOG", () => {
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_PERSONA: "Word", JARVIS_EARS: "word" }), /^Error: JARVIS_PERSONA must be off or the name of a file/);
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_EARS: "word" }), { message: 'JARVIS_EARS must be off, push or wake, not "word"' });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_EARS: "push", EARS_TOKEN: "e" }), { message: "Missing setting: JARVIS_LOG (on or off)" });
  assert.throws(() => readConfig({ ANTHROPIC_API_KEY: key, JARVIS_EARS: "wake", EARS_TOKEN: "e" }), { message: "Missing setting: JARVIS_LOG (on or off)" });
});

test("JARVIS_VOICES needs ears, JARVIS_OTHER_VOICES is answer, name or guest, and the last two need voices on", () => {
  const ears = { ...base, JARVIS_EARS: "wake", EARS_TOKEN: "an-ears-token" };
  assert.equal(readConfig({ ...ears, JARVIS_VOICES: "on" }).voices, true);
  assert.equal(readConfig(ears).otherVoices, "answer");
  assert.equal(readConfig({ ...ears, JARVIS_VOICES: "on", JARVIS_OTHER_VOICES: " name " }).otherVoices, "name");
  assert.equal(readConfig({ ...ears, JARVIS_VOICES: "on", JARVIS_OTHER_VOICES: "guest" }).otherVoices, "guest");
  assert.throws(() => readConfig({ ...base, JARVIS_VOICES: "on" }), { message: "JARVIS_VOICES is on, but voices come from ears, so it needs JARVIS_EARS=push or wake too. Set that, or set JARVIS_VOICES=off" });
  assert.throws(() => readConfig({ ...ears, JARVIS_VOICES: "yes" }), { message: 'JARVIS_VOICES must be on or off, not "yes"' });
  assert.throws(() => readConfig({ ...ears, JARVIS_VOICES: "on", JARVIS_OTHER_VOICES: "ignore" }), { message: 'JARVIS_OTHER_VOICES must be answer, name or guest, not "ignore"' });
  assert.throws(() => readConfig({ ...ears, JARVIS_OTHER_VOICES: "name" }), { message: "JARVIS_OTHER_VOICES is name, but that needs JARVIS_VOICES=on. Set that, or set JARVIS_OTHER_VOICES=answer" });
});

test("JARVIS_WEB is off unless it's set to ask or auto, and anything else stops Jarvis saying what it must be", () => {
  for (const value of [undefined, "", "  ", "off", " off "]) assert.deepEqual([readConfig({ ...base, JARVIS_WEB: value }).web, readConfig({ ...base, JARVIS_WEB: value }).webToken], ["off", null], JSON.stringify(value));
  assert.equal(readConfig({ ...base, JARVIS_WEB: " ask ", JARVIS_WEB_TOKEN: "plan-token" }).web, "ask");
  assert.equal(readConfig({ ...base, JARVIS_WEB: "auto", JARVIS_WEB_TOKEN: "plan-token" }).web, "auto");
  assert.throws(() => readConfig({ ...base, JARVIS_WEB: "auto" }), { message: "Missing setting: JARVIS_WEB_TOKEN (the token claude setup-token prints), which look-ups by Claude Code need" });
  assert.equal(readConfig({ ...base, JARVIS_WEB: "auto", JARVIS_WEB_BY: "api" }).web, "auto");
  for (const value of ["on", "Ask", "yes", "always", "Auto", "both"]) assert.throws(() => readConfig({ ...base, JARVIS_WEB: value, JARVIS_WEB_TOKEN: "plan-token" }), { message: `JARVIS_WEB must be off, ask or auto, not "${value}"` });
});

test("look-ups need the plan token, alone on its line, and an error about it never repeats it", () => {
  for (const token of [undefined, "", "   "]) assert.throws(() => readConfig({ ...base, JARVIS_WEB: "ask", JARVIS_WEB_TOKEN: token }), { message: "Missing setting: JARVIS_WEB_TOKEN (the token claude setup-token prints), which look-ups by Claude Code need" });
  assert.equal(readConfig({ ...base, JARVIS_WEB: "ask", JARVIS_WEB_TOKEN: "  plan-token\n" }).webToken, "plan-token");
  for (const token of ["plan token", "plan\ttoken", "export TOKEN=plan-token extra"]) {
    assert.throws(
      () => readConfig({ ...base, JARVIS_WEB: "ask", JARVIS_WEB_TOKEN: token }),
      (error: Error) => error.message === "JARVIS_WEB_TOKEN must be the token alone on one line, with no spaces in it" && !error.message.includes("plan"),
    );
  }
});

test("with look-ups off the token isn't needed, isn't checked and isn't kept", () => {
  assert.equal(readConfig({ ...base }).webToken, null);
  assert.equal(readConfig({ ...base, JARVIS_WEB_TOKEN: "plan-token" }).webToken, null);
  assert.equal(readConfig({ ...base, JARVIS_WEB: "off", JARVIS_WEB_TOKEN: "has spaces in it" }).webToken, null);
});

test("look-ups are logged whenever JARVIS_LOG is on, and never while it's off", () => {
  for (const log of ["on", "off"]) assert.equal(readConfig({ ...base, JARVIS_LOG: log }).webLog, log === "on", log);
});

test("JARVIS_WEB_BY is claude unless it's set to api, and anything else stops Jarvis saying what it must be", () => {
  for (const value of [undefined, "", "  ", "claude", " claude "]) assert.equal(readConfig({ ...base, JARVIS_WEB_BY: value }).webBy, "claude", JSON.stringify(value));
  assert.equal(readConfig({ ...base, JARVIS_WEB_BY: " api " }).webBy, "api");
  for (const value of ["API", "sdk", "plan", "both", "on"]) assert.throws(() => readConfig({ ...base, JARVIS_WEB_BY: value }), { message: `JARVIS_WEB_BY must be claude or api, not "${value}"` });
});

test("look-ups by the API need no plan token and keep none, and look-ups by Claude Code still need one", () => {
  const byApi = readConfig({ ...base, JARVIS_WEB: "ask", JARVIS_WEB_BY: "api" });
  assert.deepEqual([byApi.web, byApi.webBy, byApi.webToken], ["ask", "api", null]);
  assert.equal(readConfig({ ...base, JARVIS_WEB: "ask", JARVIS_WEB_BY: "api", JARVIS_WEB_TOKEN: "plan-token" }).webToken, null);
  assert.equal(readConfig({ ...base, JARVIS_WEB: "ask", JARVIS_WEB_BY: "api", JARVIS_WEB_TOKEN: "has spaces" }).webToken, null);
  assert.throws(() => readConfig({ ...base, JARVIS_WEB: "ask", JARVIS_WEB_BY: "claude" }), { message: "Missing setting: JARVIS_WEB_TOKEN (the token claude setup-token prints), which look-ups by Claude Code need" });
});

test("JARVIS_PROJECTOR is off by default, and needs the hub's tools, since the projector is switched through the hub", () => {
  assert.equal(readConfig(base).projector, false);
  assert.equal(readConfig({ ...base, API_TOKEN: "a-token", JARVIS_PROJECTOR: "on" }).projector, true);
  assert.throws(() => readConfig({ ...base, JARVIS_PROJECTOR: "on" }), /JARVIS_PROJECTOR is on, but the projector is switched through the hub/);
  assert.throws(() => readConfig({ ...base, JARVIS_PROJECTOR: "yes" }), /JARVIS_PROJECTOR must be on or off, not "yes"/);
});

test("JARVIS_MUSIC_BARS is off unless set to on, left out while off, and needs the hub's tools and the wake word", () => {
  const ready = { ...base, API_TOKEN: "a-token", JARVIS_EARS: "wake", EARS_TOKEN: "w".repeat(64) };
  for (const value of [undefined, "", "off", " off "]) assert.equal("musicBars" in readConfig({ ...ready, JARVIS_MUSIC_BARS: value }), false, JSON.stringify(value));
  assert.equal(readConfig({ ...ready, JARVIS_MUSIC_BARS: " on " }).musicBars, true);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...ready, JARVIS_MUSIC_BARS: value }), { message: `JARVIS_MUSIC_BARS must be on or off, not "${value}"` });
  for (const missing of [{ API_TOKEN: "" }, { JARVIS_EARS: "push" }]) assert.throws(() => readConfig({ ...ready, ...missing, JARVIS_MUSIC_BARS: "on" }), /needs JARVIS_EARS=wake and his login for the hub, API_TOKEN/);
});

test("JARVIS_PLACES is left out unless on, needs the hub's tools, and anything else stops start-up", () => {
  const withTools = { ...base, API_TOKEN: "hub-token" };
  assert.equal(readConfig(base).places, undefined);
  assert.equal(readConfig({ ...withTools, JARVIS_PLACES: "off" }).places, undefined);
  assert.equal(readConfig({ ...withTools, JARVIS_PLACES: "on" }).places, true);
  assert.throws(() => readConfig({ ...base, JARVIS_PLACES: "on" }), { message: "JARVIS_PLACES is on, but your places come from the hub, so it needs his login for the hub, and there's no API_TOKEN. Start Jarvis with bash host/jarvis.sh, which passes it in from api/.env, or set JARVIS_PLACES=off" });
  assert.throws(() => readConfig({ ...withTools, JARVIS_PLACES: "yes" }), { message: 'JARVIS_PLACES must be on or off, not "yes"' });
});

test("JARVIS_WEB_AFTER_OUTSIDE is left out unless it's ask or block, which need JARVIS_WEB=auto or JARVIS_PAGES_WEB=on, and anything else stops Jarvis saying what it must be", () => {
  const auto = { ...base, JARVIS_WEB: "auto", JARVIS_WEB_TOKEN: "fake-plan-token" };
  for (const value of [undefined, "", "  ", "off", " off "]) assert.equal("webAfterOutside" in readConfig({ ...auto, JARVIS_WEB_AFTER_OUTSIDE: value }), false);
  assert.equal(readConfig({ ...auto, JARVIS_WEB_AFTER_OUTSIDE: " ask " }).webAfterOutside, "ask");
  assert.equal(readConfig({ ...auto, JARVIS_WEB_AFTER_OUTSIDE: "block" }).webAfterOutside, "block");
  for (const value of ["yes", "Ask", "on", "true"]) assert.throws(() => readConfig({ ...auto, JARVIS_WEB_AFTER_OUTSIDE: value }), { message: `JARVIS_WEB_AFTER_OUTSIDE must be off, ask or block, not "${value}"` });
  const pagesWeb = { ...base, API_TOKEN: "t0k", JARVIS_PAGES: "on", JARVIS_PAGES_WEB: "on", JARVIS_WEB_TOKEN: "fake-plan-token" };
  for (const web of [undefined, "off", "ask"]) {
    for (const mode of ["ask", "block"]) {
      assert.throws(() => readConfig({ ...base, JARVIS_WEB: web, JARVIS_WEB_TOKEN: "fake-plan-token", JARVIS_WEB_AFTER_OUTSIDE: mode }), { message: `JARVIS_WEB_AFTER_OUTSIDE is ${mode}, but it's about the look-ups he makes himself and the pages Claude Code makes with the web, so it needs JARVIS_WEB=auto or JARVIS_PAGES_WEB=on too. Set one of those, or set JARVIS_WEB_AFTER_OUTSIDE=off` });
      assert.throws(() => readConfig({ ...pagesWeb, JARVIS_PAGES_WEB: "off", JARVIS_WEB: web, JARVIS_WEB_AFTER_OUTSIDE: mode }), /needs JARVIS_WEB=auto or JARVIS_PAGES_WEB=on too/, "pages without the web aren't enough");
      assert.equal(readConfig({ ...pagesWeb, JARVIS_WEB: web, JARVIS_WEB_AFTER_OUTSIDE: mode }).webAfterOutside, mode, "pages with the web on their own are");
    }
  }
  assert.equal(readConfig({ ...pagesWeb, JARVIS_WEB: "auto", JARVIS_WEB_AFTER_OUTSIDE: "block" }).webAfterOutside, "block");
});

test("JARVIS_EFFORT is left out unless it's low, medium or high, and anything else stops Jarvis saying what it must be", () => {
  for (const value of [undefined, "", "off", " off "]) assert.equal("effort" in readConfig({ ...base, JARVIS_EFFORT: value }), false);
  for (const value of ["low", "medium", " high "]) assert.equal(readConfig({ ...base, JARVIS_EFFORT: value }).effort, value.trim());
  for (const value of ["max", "xhigh", "Low", "on", "adaptive"]) assert.throws(() => readConfig({ ...base, JARVIS_EFFORT: value }), { message: `JARVIS_EFFORT must be off, low, medium or high, not "${value}"` });
});

test("JARVIS_SKIP_THINKING is left out unless it's on, with either engine", () => {
  for (const engine of [undefined, "sdk", "api"]) {
    for (const value of [undefined, "", "off"]) assert.equal("skipThinking" in readConfig({ ...base, JARVIS_ENGINE: engine, JARVIS_SKIP_THINKING: value }), false);
    assert.equal(readConfig({ ...base, JARVIS_ENGINE: engine, JARVIS_SKIP_THINKING: " on " }).skipThinking, true);
  }
  for (const value of ["yes", "On", "true"]) assert.throws(() => readConfig({ ...base, JARVIS_ENGINE: "api", JARVIS_SKIP_THINKING: value }), { message: `JARVIS_SKIP_THINKING must be on or off, not "${value}"` });
});

test("a reminder that looks like a lure always asks first while he can set reminders, whatever a leftover line says, and he starts without the hub's actions", () => {
  const actions = { ...base, JARVIS_HUB_ACTIONS: "on", API_TOKEN: "t" };
  for (const value of [undefined, "", "off", "lures", "nonsense"]) {
    assert.equal(readConfig({ ...actions, JARVIS_REMINDER_YES: value }).reminderYes, true, String(value));
    assert.equal("reminderYes" in readConfig({ ...base, JARVIS_REMINDER_YES: value }), false, String(value));
  }
});

test("JARVIS_WEB_FOUND_ONLY is off unless on, which needs the Claude Code helper for look-ups or the web for pages", () => {
  const claude = { ...base, JARVIS_WEB: "ask", JARVIS_WEB_TOKEN: "sk-ant-oat01-not-real" };
  for (const value of [undefined, "", "off"]) assert.equal("foundOnly" in readConfig({ ...claude, JARVIS_WEB_FOUND_ONLY: value }), false);
  assert.equal(readConfig({ ...claude, JARVIS_WEB_FOUND_ONLY: " on " }).foundOnly, true);
  for (const value of ["yes", "results", "On"]) assert.throws(() => readConfig({ ...claude, JARVIS_WEB_FOUND_ONLY: value }), { message: `JARVIS_WEB_FOUND_ONLY must be on or off, not "${value}"` });
  const pages = { ...base, API_TOKEN: "t0k", JARVIS_PAGES: "on", JARVIS_WEB_TOKEN: "fake-plan-token" };
  for (const env of [{ ...base, JARVIS_WEB_FOUND_ONLY: "on" }, { ...claude, JARVIS_WEB_BY: "api", JARVIS_WEB_FOUND_ONLY: "on" }, { ...pages, JARVIS_WEB_FOUND_ONLY: "on" }]) assert.throws(() => readConfig(env), { message: "JARVIS_WEB_FOUND_ONLY is on, but it's about the sites Claude Code opens for his look-ups and his pages, so it needs JARVIS_WEB on with JARVIS_WEB_BY=claude, or JARVIS_PAGES_WEB=on. Set one of those, or set JARVIS_WEB_FOUND_ONLY=off" });
  for (const [web, more] of [["off", {}], ["ask", { JARVIS_WEB: "ask", JARVIS_WEB_BY: "api" }]] as const) {
    const config = readConfig({ ...pages, ...more, JARVIS_PAGES_WEB: "on", JARVIS_WEB_FOUND_ONLY: "on" });
    assert.deepEqual([config.web, config.pagesWeb, config.foundOnly], [web, true, true], "with the web for pages, it holds for page runs whatever the look-up setting");
  }
});

test("JARVIS_MORNING_LISTEN is off unless it's 2 to 20 whole seconds, and needs follow-ups", () => {
  const ready = { ...base, API_TOKEN: "a-token", JARVIS_EARS: "wake", EARS_TOKEN: "an-ears-token", JARVIS_FOLLOW_UP: "6" };
  for (const value of [undefined, "", "off"]) assert.equal(readConfig({ ...ready, JARVIS_MORNING_LISTEN: value }).morningListen, undefined, JSON.stringify(value));
  assert.equal(readConfig({ ...ready, JARVIS_MORNING_LISTEN: " 15 " }).morningListen, 15);
  assert.equal(readConfig({ ...ready, JARVIS_MORNING_LISTEN: "20" }).morningListen, 20);
  for (const value of ["1", "21", "7.5", "ten"]) assert.throws(() => readConfig({ ...ready, JARVIS_MORNING_LISTEN: value }), /JARVIS_MORNING_LISTEN must be off or a whole number of seconds from 2 to 20/, value);
  assert.throws(() => readConfig({ ...ready, JARVIS_FOLLOW_UP: "off", JARVIS_MORNING_LISTEN: "15" }), /needs JARVIS_FOLLOW_UP set/);
});

test("how's my day, office days by voice and cards on the wall come with the hub's tools, whatever a leftover line says, and are plainly off without them", () => {
  const parts = (env: Record<string, string>) => { const config = readConfig(env); return [config.daySummary, config.officeDays, config.canvas]; };
  for (const value of ["", "on", "off", "nonsense"]) {
    const lines = { JARVIS_DAY_SUMMARY: value, JARVIS_OFFICE_DAYS: value, JARVIS_CANVAS: value };
    assert.deepEqual(parts({ ...base, ...lines, API_TOKEN: "hub-token" }), [true, true, true], value);
    assert.deepEqual(parts({ ...base, ...lines }), [undefined, undefined, undefined], value);
  }
});

test("JARVIS_FRESH_CHAT is a length in minutes and never a switch: unset, off or nonsense is the usual 180, with one line saying so for a value he can't use", () => {
  for (const value of [undefined, "", "  "]) assert.deepEqual([readConfig({ ...base, JARVIS_FRESH_CHAT: value }).freshChat, freshUnread({ JARVIS_FRESH_CHAT: value })], [180, null]);
  for (const value of ["10", " 45 ", "1440"]) assert.deepEqual([readConfig({ ...base, JARVIS_FRESH_CHAT: value }).freshChat, freshUnread({ JARVIS_FRESH_CHAT: value })], [Number(value), null]);
  for (const value of ["off", "on", "9", "1441", "-20", "60.5", "a secret"]) {
    assert.equal(readConfig({ ...base, JARVIS_FRESH_CHAT: value }).freshChat, 180, value);
    assert.equal(freshUnread({ JARVIS_FRESH_CHAT: value }), "JARVIS_FRESH_CHAT isn't a whole number of minutes from 10 to 1440, so a fresh chat starts after the usual 180");
  }
  assert.ok(!Object.hasOwn(switchesOf(readConfig({ ...base, JARVIS_FRESH_CHAT: "60" })), "JARVIS_FRESH_CHAT"));
});

test("a setting that's built in now is gone: a line for it left in .env changes nothing, whatever it says, and he says which can go", () => {
  const whole = { ...base, API_TOKEN: "t", JARVIS_EARS: "wake", EARS_TOKEN: "w".repeat(64), JARVIS_FOLLOW_UP: "6", JARVIS_VOICE: "kokoro" };
  assert.equal(builtInSettings.length, 52);
  const source = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8");
  const told = switchesOf(readConfig(whole));
  for (const name of builtInSettings) {
    for (const value of ["on", "off", "nonsense"]) assert.deepEqual(readConfig({ ...whole, [name]: value }), readConfig(whole), `${name}=${value}`);
    assert.ok(!source.includes(`env.${name}?`), `${name} is still read`);
    assert.ok(!Object.hasOwn(told, name), `${name} is still told to the hub`);
  }
  for (const env of [whole, base]) assert.deepEqual(readConfig({ ...env, ...Object.fromEntries(builtInSettings.map((name) => [name, "nonsense"])) }), readConfig(env), "nor do all of them together, with the hub's tools or without");
  assert.equal(builtInLine(whole), null);
  assert.equal(builtInLine({ ...whole, JARVIS_GUEST: "maybe later" }), "Built in now, so this line in jarvis/.env does nothing. It can go once you're sure you won't undo this: JARVIS_GUEST", "it's named, and what it says is never repeated");
  assert.equal(builtInLine({ ...whole, JARVIS_FILLER: "" }), null, "an empty line says nothing");
  assert.equal(builtInLine({ ...whole, JARVIS_WHY: "on", JARVIS_FILLER: "off" }), "Built in now, so these lines in jarvis/.env do nothing. They can go once you're sure you won't undo this: JARVIS_FILLER, JARVIS_WHY");
});
