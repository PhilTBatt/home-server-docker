// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { agoWords, groupsShown, groupsTurn, mostGroupsShown, howFlipMs, howView, isGroups, isHowPage, isTimings, listingNow, liveOf, mostGroupName, mostGroupSays, mostHowGroups, reachIds, secsOf, stepIds, timingIds, timingsOf, timingSteps, unaskedOf, wordIds } from "./wall-how.js";

/**
 * @typedef {import("./wall-how.js").Part} Part
 * @typedef {import("./wall-how.js").HowPage} HowPage
 */

/**
 * @param {string[]} ids
 * @param {Record<string, Partial<Part>>} over
 * @param {Part["state"]} state
 * @returns {Part[]}
 */
function parts(ids, over, state) {
  return ids.map((id) => ({ id, state, value: null, blockedBy: [], ...over[id] }));
}

/**
 * @param {Record<string, Partial<Part>>} over
 * @param {Part["state"]} state
 * @returns {HowPage}
 */
function page(over = {}, state = "on") {
  return { kind: "how", told: state !== "untold", ageMs: state === "untold" ? null : 90_000, steps: parts(stepIds, over, state), reach: parts(reachIds, over, state), words: parts(wordIds, {}, state) };
}

const untold = () => {
  const made = page({}, "untold");
  for (const part of [...made.steps, ...made.reach]) if (part.id === "claude" || part.id === "brain") part.state = "on";
  return made;
};

/**
 * @param {import("./wall-how.js").HowView} view
 * @param {string} id
 */
const spot = (view, id) => {
  const found = [...view.steps, ...view.sats].find((one) => one.id === id);
  assert.ok(found, id);
  return found;
};

test("the page is checked before it's drawn: its parts in order, known states and choice words, and plain switch names", () => {
  assert.equal(isHowPage(page()), true);
  assert.equal(isHowPage(untold()), true);
  const good = page();
  for (const bad of [
    null,
    { ...good, kind: "code" },
    { ...good, told: "yes" },
    { ...good, ageMs: -1 },
    { ...good, steps: good.steps.slice(1) },
    { ...good, steps: [good.steps[1], good.steps[0], ...good.steps.slice(2)] },
    { ...good, reach: good.reach.map((part) => (part.id === "phone" ? { ...part, state: "maybe" } : part)) },
    { ...good, reach: good.reach.map((part) => (part.id === "lookups" ? { ...part, value: "always" } : part)) },
    { ...good, reach: good.reach.map((part) => (part.id === "phone" ? { ...part, blockedBy: ["talk"] } : part)) },
    { ...good, reach: good.reach.map((part) => (part.id === "phone" ? { ...part, blockedBy: ["A", "B", "C", "D", "E"] } : part)) },
    { ...good, words: good.words.slice(0, -1) },
  ]) assert.equal(isHowPage(bad), false, JSON.stringify(bad)?.slice(0, 120));
});

test("until Jarvis tells the hub his switches, the page draws how he's built, dashed, and says what it's waiting for", () => {
  const view = howView(untold(), "waiting", null);
  assert.deepEqual(view.steps.map((one) => [one.id, one.name, one.note]), [
    ["mic", "Mic", "owned by ears, never by him"],
    ["wake", "Wake word", "“Hey Jarvis”"],
    ["stop", "You stop", "it hears you finish"],
    ["whisper", "Whisper", "speech into words"],
    ["words", "Code words", "notes, find my phone, train times: his own code"],
    ["claude", "Claude", "thinks: Agent SDK or the plain API"],
    ["sentences", "Sentences", "spoken as they arrive, bundled"],
    ["voice", "His voice", "Kokoro, Piper or ElevenLabs"],
    ["speakers", "Speakers", "aplay, through the laptop"],
  ]);
  assert.deepEqual(view.sats.map((one) => [one.id, one.name, one.state]), [
    ["tools", "Hub tools", "untold"],
    ["brain", "The brain", "on"],
    ["notes", "Session notes", "untold"],
    ["lookups", "Look-ups", "untold"],
    ["wall", "The wall", "untold"],
    ["phone", "Your phone", "untold"],
    ["modes", "Modes", "untold"],
    ["unasked", "Unasked", "untold"],
  ]);
  assert.equal(spot(view, "unasked").note, "only reminders, train changes, the morning, a waiting session and opening pages");
  assert.deepEqual(view.pills, [{ text: "Now: Waiting", tone: "plain" }, { text: "Jarvis hasn't told the hub his switches", tone: "warn" }]);
  assert.match(view.note, /^This is how he's built\. Which parts are on shows once Jarvis tells the hub his switches, with JARVIS_HUB_TOOLS on\. He never touches the mic: ears owns it\.$/);
  assert.equal(view.flow, "demo");
});

test("with everything on, each part says what it is and how it's set, and the code words list what his code answers", () => {
  const view = howView(page({ mic: { value: "wake" }, claude: { value: "api" }, voice: { value: "kokoro" }, tools: { value: "off" }, lookups: { value: "auto" } }), "waiting", null);
  assert.deepEqual(
    ["stop", "words", "claude", "sentences", "voice", "tools", "lookups", "notes", "phone"].map((id) => [id, spot(view, id).name, spot(view, id).note]),
    [
      ["stop", "You stop", "ears hears you finish; Claude checks"],
      ["words", "Code words", "his own code: notes, phone, trains, server, the time, look up, projector, pages, modes, guest"],
      ["claude", "Claude", "thinks: the plain API"],
      ["sentences", "Sentences", "spoken as they arrive, bundled"],
      ["voice", "Kokoro", "his voice"],
      ["tools", "Hub tools", "read only, bar opening pages"],
      ["lookups", "Look-ups", "when you ask or he decides: a guarded helper"],
      ["notes", "Session notes", "what the Claude Code chats remember"],
      ["phone", "Your phone", "hold to talk, answers back"],
    ],
  );
  assert.equal(spot(view, "unasked").note, "only reminders, train changes, the morning, a waiting session and opening pages");
  assert.deepEqual(view.pills[1], { text: "His switches, told a minute ago", tone: "plain" });
  assert.match(view.note, /^Drawn from the switches Jarvis last told the hub, and what he's doing now\./);
  assert.equal(howView(page({ voice: { value: "piper" }, claude: { value: "sdk" }, tools: { value: "on" }, lookups: { value: "ask" } }), "waiting", null).steps.find((one) => one.id === "voice")?.name, "Piper");
  const online = howView(page({ voice: { value: "elevenlabs" } }), "waiting", null).steps.find((one) => one.id === "voice");
  assert.deepEqual([online?.name, online?.note], ["ElevenLabs", "his voice, with Kokoro as his spare"]);
  const other = howView(page({ claude: { value: "sdk" }, tools: { value: "on" }, lookups: { value: "ask" } }), "waiting", null);
  assert.deepEqual([spot(other, "claude").note, spot(other, "tools").note, spot(other, "lookups").note], ["thinks: the Agent SDK", "most actions ask your yes", "when you say look up: a guarded helper"]);
  const readOnly = howView(page({ tools: { value: "off" }, opens: { state: "off" } }), "waiting", null);
  assert.equal(spot(readOnly, "tools").note, "read only");
  assert.equal(spot(howView(page({ tools: { value: "off" } }), "waiting", null), "tools").note, "read only, bar opening pages", "opening pages himself is an action that doesn't ask");
});

test("the speakers say where JARVIS_SPEAKS_ON sends his voice, and that the laptop takes over when the wall can't", () => {
  assert.equal(spot(howView(page({ speakers: { value: "wall" } }), "waiting", null), "speakers").note, "the wall, else the laptop");
  assert.equal(spot(howView(page({ speakers: { value: "both" } }), "waiting", null), "speakers").note, "the laptop and the wall");
  assert.equal(spot(howView(page(), "waiting", null), "speakers").note, "aplay, through the laptop");
  assert.equal(isHowPage(page({ speakers: { value: "wall" } })), true);
  assert.equal(isHowPage(page({ speakers: { value: "both" } })), true);
});

test("parts that are off say so plainly, and a wake word that's off says the talk button is used instead when it is", () => {
  const off = page({ mic: { state: "off" }, wake: { state: "off" }, stop: { state: "off" }, whisper: { state: "off" }, words: { state: "off" }, sentences: { state: "off" }, voice: { state: "off" }, speakers: { state: "off" }, tools: { state: "off" }, notes: { state: "off" }, lookups: { state: "off" } });
  const view = howView(off, "waiting", null);
  assert.deepEqual(
    ["mic", "wake", "stop", "whisper", "words", "sentences", "voice", "speakers", "tools", "notes", "lookups"].map((id) => [id, spot(view, id).note]),
    [
      ["mic", "ears is off: he's typed to"],
      ["wake", "off"],
      ["stop", "off"],
      ["whisper", "off"],
      ["words", "only for speech"],
      ["sentences", "his voice is off: text only"],
      ["voice", "off"],
      ["speakers", "quiet"],
      ["tools", "off"],
      ["notes", "off"],
      ["lookups", "off"],
    ],
  );
  assert.equal(spot(view, "voice").name, "His voice");
  const push = howView(page({ mic: { value: "push" }, wake: { state: "off" } }), "waiting", null);
  assert.equal(spot(push, "wake").note, "the talk button instead");
  const quiet = page();
  for (const word of quiet.words) word.state = "off";
  assert.equal(spot(howView(quiet, "waiting", null), "words").note, "never mind, stop listening");
  const someBlocked = page();
  for (const word of someBlocked.words) if (word.id !== "guest") word.state = "blocked";
  assert.equal(spot(howView(someBlocked, "waiting", null), "words").note, "his own code: guest", "a code word that's blocked isn't listed");
});

test("a part Jarvis has on that's waiting on another switch is drawn as blocked and names the switch", () => {
  const view = howView(page({ phone: { state: "blocked", blockedBy: ["JARVIS_EARS", "TALK"] }, wall: { state: "blocked", blockedBy: ["WALL"] }, modes: { state: "blocked", blockedBy: ["MODES"] } }), "waiting", null);
  assert.deepEqual(["phone", "wall", "modes"].map((id) => [spot(view, id).state, spot(view, id).note]), [
    ["blocked", "needs JARVIS_EARS and TALK"],
    ["blocked", "needs WALL"],
    ["blocked", "needs MODES"],
  ]);
});

test("what he says unasked is only what's on, with anything waiting on a switch said after", () => {
  /** @type {(id: string, state: Part["state"], blockedBy?: string[]) => Part} */
  const one = (id, state, blockedBy = []) => ({ id, state, value: null, blockedBy });
  /** @type {(states: Record<string, [Part["state"], string[]?]>) => Part[]} */
  const set = (states) => ["reminders", "trains", "morning", "sessions", "opens"].map((id) => one(id, states[id]?.[0] ?? "off", states[id]?.[1] ?? []));
  assert.deepEqual(unaskedOf(set({ reminders: ["on"], trains: ["on"], morning: ["on"] })), { state: "on", note: "only reminders, train changes and the morning" });
  assert.deepEqual(unaskedOf(set({ reminders: ["on"] })), { state: "on", note: "only reminders" });
  assert.deepEqual(unaskedOf(set({ opens: ["on"] })), { state: "on", note: "only opening pages" }, "opening a page himself is something he does unasked");
  assert.deepEqual(unaskedOf(set({ sessions: ["on"], trains: ["on"] })), { state: "on", note: "only train changes and a waiting session" });
  assert.deepEqual(unaskedOf(set({ trains: ["on"], reminders: ["blocked", ["REMINDERS"]], morning: ["blocked", ["MORNING"]] })), { state: "on", note: "only train changes; reminders and the morning need REMINDERS and MORNING" });
  assert.deepEqual(unaskedOf(set({ reminders: ["blocked", ["JARVIS_HUB_TOOLS", "REMINDERS"]], morning: ["blocked", ["JARVIS_HUB_TOOLS"]] })), { state: "blocked", note: "nothing yet; reminders and the morning need JARVIS_HUB_TOOLS and REMINDERS" });
  assert.deepEqual(unaskedOf(set({ trains: ["on"], reminders: ["blocked", ["REMINDERS"]] })), { state: "on", note: "only train changes; reminders need REMINDERS" });
  assert.deepEqual(unaskedOf(set({ trains: ["on"], morning: ["blocked", ["MORNING"]] })), { state: "on", note: "only train changes; the morning needs MORNING" });
  assert.deepEqual(unaskedOf(set({ trains: ["on"], sessions: ["blocked", ["SESSIONS"]] })), { state: "on", note: "only train changes; a waiting session needs SESSIONS" });
  assert.deepEqual(unaskedOf(set({ trains: ["on"], opens: ["blocked", ["WALL"]] })), { state: "on", note: "only train changes; opening pages needs WALL" });
  assert.deepEqual(unaskedOf(set({})), { state: "off", note: "nothing: he only answers" });
  assert.equal(unaskedOf(set({ reminders: ["untold"], trains: ["untold"], morning: ["untold"], sessions: ["untold"], opens: ["untold"] })).state, "untold");
});

test("a part he hasn't told the hub about still lights when he's using it", () => {
  const view = howView(untold(), "speaking", null);
  assert.deepEqual(view.steps.filter((one) => one.lit).map((one) => [one.id, one.state]), [["sentences", "untold"], ["voice", "untold"], ["speakers", "untold"]]);
});

test("what he's doing now lights his part of the line, and moves the dot the right way", () => {
  assert.deepEqual(liveOf("listening"), { flow: "ask", lit: ["mic", "wake", "stop"] });
  assert.deepEqual(liveOf("heard"), liveOf("listening"));
  assert.deepEqual(liveOf("thinking"), { flow: "think", lit: ["whisper", "words", "claude"] });
  assert.deepEqual(liveOf("looking"), { flow: "think", lit: ["claude", "lookups"] });
  assert.deepEqual(liveOf("needs"), { flow: "think", lit: ["claude", "tools"] });
  assert.deepEqual(liveOf("speaking"), { flow: "reply", lit: ["sentences", "voice", "speakers"] });
  for (const pose of ["off", "lost"]) assert.deepEqual(liveOf(pose), { flow: "still", lit: [] });
  for (const pose of ["waiting", "done", "muted", "guest", "sleepy"]) assert.deepEqual(liveOf(pose), { flow: "demo", lit: [] });
  const looking = howView(page(), "looking", null);
  assert.deepEqual([...looking.steps, ...looking.sats].filter((one) => one.lit).map((one) => one.id), ["claude", "lookups"]);
  assert.deepEqual(looking.pills[0], { text: "Now: Looking it up", tone: "good" });
  assert.deepEqual(howView(page(), "off", null).pills[0], { text: "Now: Jarvis is off", tone: "plain" });
  const muted = howView(page(), "muted", null);
  assert.deepEqual([spot(muted, "mic").muted, spot(muted, "mic").note], [true, "muted: ears isn't listening"]);
  assert.equal(spot(howView(page(), "waiting", null), "mic").muted, false);
  const push = howView(page({ wake: { state: "off" } }), "listening", null);
  assert.deepEqual(push.steps.filter((one) => one.lit).map((one) => one.id), ["mic", "stop"], "a part that's off never lights");
  const textOnly = howView(page({ sentences: { state: "off" }, voice: { state: "off" }, speakers: { state: "off" } }), "speaking", null);
  assert.deepEqual([textOnly.flow, textOnly.steps.some((one) => one.lit)], ["still", false], "with his voice off nothing travels to the speakers");
  const guestNeeds = howView(page(), "needs", "guest");
  assert.equal(spot(guestNeeds, "tools").lit, false, "out of reach in a guest chat, so never lit");
});

test("in guest mode the brain, his notes, the hub's tools and the phone are out of reach, nothing's said unasked, modes can't change and only a guest's code words are listed", () => {
  const view = howView(page(), "waiting", "guest");
  assert.deepEqual(["tools", "brain", "notes", "phone"].map((id) => [spot(view, id).state, spot(view, id).note]), [
    ["off", "not in a guest chat"],
    ["off", "not in a guest chat"],
    ["off", "not in a guest chat"],
    ["off", "not in a guest chat"],
  ]);
  assert.deepEqual([spot(view, "unasked").state, spot(view, "unasked").note], ["off", "nothing while a guest is here"]);
  assert.deepEqual([spot(view, "modes").state, spot(view, "modes").note], ["on", "can't be changed in guest mode"]);
  assert.equal(spot(view, "words").note, "his own code: the time, look up, pages, guest");
  assert.equal(spot(view, "lookups").state, "on", "a guest can still have something looked up");
  const offAnyway = howView(page({ notes: { state: "off" } }), "waiting", "guest");
  assert.equal(spot(offAnyway, "notes").note, "off");
});

test("how long ago he told the hub reads in whole minutes", () => {
  assert.deepEqual([null, 0, 59_000, 60_000, 119_000, 120_000, 14 * 60_000].map(agoWords), ["", "just now", "just now", "a minute ago", "a minute ago", "2 minutes ago", "14 minutes ago"]);
});

test("every part has a place on the board, the line's parts along it left to right and the rest above or below Claude", () => {
  const view = howView(page(), "waiting", null);
  assert.ok(view.steps.every((one, i) => one.y === 384 && (i === 0 || one.x > view.steps[i - 1].x)));
  assert.ok(view.sats.slice(0, 4).every((one) => one.y < 384) && view.sats.slice(4).every((one) => one.y > 384));
  assert.ok([...view.steps, ...view.sats].every((one) => one.x - 70 >= 0 && one.x + 70 <= 1280));
});

const timedFixture = JSON.parse('{"averages":{"answers":2,"stages":[{"id":"wake","ms":120,"count":1},{"id":"recording","ms":2400,"count":1},{"id":"whisper","ms":600,"count":1},{"id":"claude","ms":2000,"count":2},{"id":"sentence","ms":300,"count":1},{"id":"kokoro","ms":400,"count":1},{"id":"playback","ms":50,"count":1}],"wait":{"ms":2850,"count":1}},"ageMs":60000,"stale":false}');

test("the API's real timings are accepted, and a page without them, or with them null, is too", () => {
  assert.equal(isHowPage({ ...page(), timings: timedFixture }), true);
  assert.equal(isHowPage({ ...page(), timings: null }), true);
  assert.equal(isHowPage(page()), true);
  assert.deepEqual(timingIds, ["wake", "recording", "whisper", "claude", "sentence", "kokoro", "playback"]);
  assert.ok(Object.values(timingSteps).every((id) => stepIds.includes(id)), "every stage sits on a step of the line");
});

test("timings are refused when anything is off: a stage missing or out of order, words, fractions, negatives, huge numbers, more than 20 answers or a stale that isn't true or false", () => {
  const stages = timedFixture.averages.stages;
  /** @param {Record<string, unknown>} over */
  const with_ = (over) => ({ ...timedFixture, averages: { ...timedFixture.averages, ...over } });
  for (const bad of [
    "timings",
    [],
    { ...timedFixture, stale: "no" },
    { ...timedFixture, ageMs: -1 },
    with_({ answers: 21 }),
    with_({ answers: 1.5 }),
    with_({ stages: stages.slice(1) }),
    with_({ stages: [stages[1], stages[0], ...stages.slice(2)] }),
    with_({ stages: stages.map((/** @type {{ id: string }} */ one) => (one.id === "claude" ? { ...one, ms: "2 s" } : one)) }),
    with_({ stages: stages.map((/** @type {{ id: string }} */ one) => (one.id === "claude" ? { ...one, ms: 600_001 } : one)) }),
    with_({ stages: stages.map((/** @type {{ id: string }} */ one) => (one.id === "claude" ? { ...one, count: -1 } : one)) }),
    with_({ wait: { ms: -5, count: 1 } }),
    with_({ wait: null }),
  ]) {
    assert.equal(isTimings(bad), false, JSON.stringify(bad));
    assert.equal(isHowPage({ ...page(), timings: bad }), false);
  }
});

test("each stage's average sits on its step as seconds, and a pill says how long from you stopping to him speaking, over how many answers", () => {
  const view = howView({ ...page(), timings: timedFixture }, "waiting", "normal");
  assert.deepEqual(Object.fromEntries(view.steps.filter((one) => one.secs !== undefined).map((one) => [one.id, one.secs])), { wake: "0.1 s", stop: "2.4 s", whisper: "0.6 s", claude: "2.0 s", sentences: "0.3 s", voice: "0.4 s", speakers: "0.1 s" });
  assert.equal(spot(view, "mic").secs, undefined, "the mic and the code words have no stage of their own");
  assert.equal(spot(view, "words").secs, undefined);
  assert.deepEqual(view.pills.at(-1), { text: "You stop, he speaks: 2.9 s, 1 of his last 2 answers", tone: "plain" });
  assert.equal(view.sats.every((one) => one.secs === undefined), true);
});

test("with no full spoken answer the pill says seconds at each step; told long ago it warns; with nothing told it says none yet; and off it adds nothing", () => {
  const typed = { ...timedFixture, averages: { answers: 1, stages: timingIds.map((id) => ({ id, ms: id === "claude" ? 1800 : null, count: id === "claude" ? 1 : 0 })), wait: { ms: null, count: 0 } } };
  assert.deepEqual(timingsOf(typed), { secs: { claude: "1.8 s" }, pill: { text: "Seconds at each step: his last answer", tone: "plain" } });
  assert.deepEqual(timingsOf({ ...timedFixture, stale: true }).pill, { text: "You stop, he speaks: 2.9 s, 1 of his last 2 answers, told a while ago", tone: "warn" });
  assert.deepEqual(timingsOf(null), { secs: {}, pill: { text: "No answers timed yet", tone: "plain" } });
  assert.deepEqual(timingsOf({ ...timedFixture, averages: { answers: 0, stages: timingIds.map((id) => ({ id, ms: null, count: 0 })), wait: { ms: null, count: 0 } } }).pill?.text, "No answers timed yet");
  assert.deepEqual(timingsOf(undefined), { secs: {}, pill: null });
  const spoken = (/** @type {number} */ answers, /** @type {number} */ count) => timingsOf({ ...timedFixture, averages: { ...timedFixture.averages, answers, wait: { ms: 2850, count } } }).pill?.text;
  assert.equal(spoken(20, 12), "You stop, he speaks: 2.9 s, 12 of his last 20 answers", "the wait is over the answers that had it, not all of them");
  assert.equal(spoken(20, 20), "You stop, he speaks: 2.9 s, his last 20 answers");
  assert.equal(spoken(1, 1), "You stop, he speaks: 2.9 s, his last answer");
  const off = howView(page(), "waiting", "normal");
  assert.deepEqual(off.pills.map((pill) => pill.text), howView({ ...page() }, "waiting", "normal").pills.map((pill) => pill.text));
  assert.equal(off.pills.some((pill) => /stop|timed|Seconds/.test(pill.text)), false);
  assert.equal(off.steps.every((one) => !("secs" in one)), true, "off, the steps are exactly as before");
});

test("seconds read with one decimal under ten, whole above", () => {
  assert.deepEqual([secsOf(0), secsOf(49), secsOf(1250), secsOf(9_949), secsOf(12_400)], ["0.0 s", "0.0 s", "1.3 s", "9.9 s", "12 s"]);
});

/**
 * @param {string} css
 * @param {string} selector
 * @returns {number}
 */
function fontSizeOf(css, selector) {
  const at = css.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, selector);
  const rule = css.slice(at, css.indexOf("}", at));
  const size = /font-size:\s*([\d.]+)px/.exec(rule) ?? /font:[^;]*?([\d.]+)px/.exec(rule);
  assert.ok(size !== null, `${selector} sets its size`);
  return Number(size[1]);
}

test("the seconds on each step are at least 14px, to be read from across the room", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  for (const selector of [".hw-secs"]) assert.ok(fontSizeOf(css, selector) >= 14, `${selector} is at least 14px, to be read across a room`);
});

/** @type {import("./wall-how.js").GroupPart[]} */
const groups = [
  { id: "voice", name: "His voice", says: "Kokoro or Piper, and a volume for each sound", state: "on" },
  { id: "trains", name: "Trains", says: "Train changes and the leave planner", state: "off" },
];

test("the groups of everything he has are checked too: at most a page's worth, plain ids, short words, known states, each once, and an older hub page without them still draws", () => {
  assert.equal(isHowPage({ ...page(), groups }), true);
  assert.equal(isHowPage(page()), true);
  assert.equal(isGroups([]), true);
  assert.equal(isGroups(Array.from({ length: mostHowGroups }, (_, i) => ({ ...groups[0], id: `g${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"abcdefghijklmnopqrstuvwxyz"[Math.floor(i / 26)]}` }))), true);
  const one = groups[0];
  for (const bad of [
    "voice",
    [null],
    [one, one],
    [{ ...one, id: "Voice" }],
    [{ ...one, name: "" }],
    [{ ...one, name: "x".repeat(mostGroupName + 1) }],
    [{ ...one, says: "x".repeat(mostGroupSays + 1) }],
    [{ ...one, says: 5 }],
    [{ ...one, state: "blocked" }],
    Array.from({ length: mostHowGroups + 1 }, (_, i) => ({ ...one, id: `g${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"abcdefghijklmnopqrstuvwxyz"[Math.floor(i / 26)]}` })),
  ])
    assert.equal(isHowPage({ ...page(), groups: bad }), false, JSON.stringify(bad).slice(0, 60));
});

test("the page turns from the drawing to the groups every half minute, starting with the drawing, and only when there are groups", () => {
  assert.equal(howFlipMs, 30_000);
  assert.deepEqual([0, howFlipMs - 1, howFlipMs, howFlipMs * 2 - 1, howFlipMs * 2, howFlipMs * 3].map((ms) => listingNow(2, ms)), [false, false, true, true, false, true]);
  assert.equal(listingNow(0, howFlipMs), false);
  assert.equal(listingNow(2, -5), false);
});

test("more groups than one screen holds are shown a screenful at a time, shared out evenly, a different screenful each time the page turns to them, and every group gets its turn", () => {
  assert.equal(mostGroupsShown, 24);
  assert.match(readFileSync(new URL("../api/src/modules/wall/how.ts", import.meta.url), "utf8"), new RegExp(`export const mostHowGroups = ${mostHowGroups};`), "the wall takes as many groups as the hub may send");
  assert.ok(mostHowGroups >= 28 + 8 && mostHowGroups % mostGroupsShown === 0, "room for eight more groups than today, in whole screens");
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const grid = /\.hw-groups \{([^}]*)\}/.exec(css)?.[1] ?? "";
  const across = Number(/grid-template-columns: repeat\((\d+), 1fr\)/.exec(grid)?.[1]);
  const [top, bottom, gap] = [/top: (\d+)px/, /bottom: (\d+)px/, /gap: (\d+)px/].map((one) => Number(one.exec(grid)?.[1]));
  const tall = Math.ceil(fontSizeOf(css, ".hw-group-name") * 1.3) + 3 + Math.ceil(3 * fontSizeOf(css, ".hw-group-says") * 1.3);
  const rows = Math.ceil(mostGroupsShown / across);
  assert.ok(rows * tall + (rows - 1) * gap <= 720 - top - bottom, `${rows} rows of ${tall}px fit the page`);
  for (const count of [0, 1, 20, 24, 25, 28, 47, mostHowGroups]) {
    const all = Array.from({ length: count }, (_, i) => i);
    const sheets = Math.max(1, Math.ceil(count / mostGroupsShown));
    const seen = Array.from({ length: sheets }, (_, turn) => groupsShown(all, turn));
    assert.deepEqual(seen.flat(), all, `${count} groups are each shown once, in order`);
    for (const sheet of seen) assert.ok(sheet.length <= mostGroupsShown, `${count}: a screen holds at most ${mostGroupsShown}`);
    assert.ok(Math.max(...seen.map((sheet) => sheet.length)) - Math.min(...seen.map((sheet) => sheet.length)) <= 1, `${count} are shared out evenly`);
    assert.deepEqual(groupsShown(all, sheets), groupsShown(all, 0), "past the last screen it starts again");
    for (const bad of [-1, 0.5, Number.NaN]) assert.deepEqual(groupsShown(all, bad), groupsShown(all, 0));
  }
  assert.deepEqual([0, howFlipMs, howFlipMs * 2 - 1, howFlipMs * 2, howFlipMs * 3, howFlipMs * 4, howFlipMs * 5].map((ms) => groupsTurn(28, ms)), [0, 0, 0, 1, 1, 0, 0], "the first listing shows the first screen, the next the second");
  assert.deepEqual([0, howFlipMs, howFlipMs * 3, howFlipMs * 5, -5].map((ms) => groupsTurn(24, ms)), [0, 0, 0, 0, 0], "one screen's worth never turns");
  assert.equal(groupsTurn(0, howFlipMs * 3), 0);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /groupsShown\(view\.groups, turn\)\.map/, "the wall draws only the screenful whose turn it is");
  assert.match(wall, /JSON\.stringify\(\[details, pose, mode, turn\]\)/, "and draws again when the turn changes");
});

test("the view passes the groups' words and states on as they are, and none without them", () => {
  assert.deepEqual(howView({ ...page(), groups }, "waiting", null).groups, groups);
  assert.deepEqual(howView(page(), "waiting", null).groups, []);
});

test("the groups have their box in the page, and their words are at least 14px, to be read from across the room", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<div id="hw-groups" class="hw-groups"><\/div>/);
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  for (const selector of [".hw-group-name", ".hw-group-says"]) assert.ok(fontSizeOf(css, selector) >= 14, `${selector} is at least 14px`);
});
