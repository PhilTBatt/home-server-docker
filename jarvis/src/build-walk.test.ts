import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { lessonFailedSay, lessonOnPhoneSay, createBuildWalk, walkAgainWords, walkApartWords, walkBackWords, walkColours, walkDoes, walkFailedSay, walkGuestSay, walkLaterWords, walkLockedSay, walkMineNoneSay, walkMineWords, walkNextWords, walkResumeNoneSay, walkResumeWords, walkShowWords, walkStartWords, walkStepWords, walkStopWords, walkTogetherWords, walkWatchSay, walkWhereWords, walkWithoutWords, walkWordIn } from "./build-walk.js";
import { codeWordIn } from "./code-words.js";
import { buildWordIn } from "./build-list.js";
import { nextWords, pauseWords, previousWords, showControlIn } from "./show-words.js";

type Asked = { method: string; url: string; body: unknown; auth: string | undefined };

async function hub(answer: (asked: Asked) => { status: number; body: unknown }): Promise<{ url: string; asked: Asked[]; close: () => Promise<void> }> {
  const asked: Asked[] = [];
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (chunk) => (text += String(chunk)));
    request.on("end", () => {
      const one = { method: request.method ?? "", url: request.url ?? "", body: text === "" ? null : (JSON.parse(text) as unknown), auth: request.headers.authorization };
      asked.push(one);
      const reply = answer(one);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return { url: `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`, asked, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

const signal = new AbortController().signal;

test("the words: starting names a board, the strips or the opener; the rest are fixed phrases, and a colour is one of the studio's eight", () => {
  assert.deepEqual(walkWordIn("Jarvis, walk me through the room board."), { kind: "start", name: "room board" });
  assert.deepEqual(walkWordIn("Let's build the door sensor"), { kind: "start", name: "door sensor" });
  assert.deepEqual(walkWordIn("help me build the filament box board please"), { kind: "start", name: "filament box board" });
  assert.deepEqual(walkWordIn("Walk me through the LED strips."), { kind: "start", name: "led strips" });
  assert.deepEqual(walkWordIn("walk me through the door opener"), { kind: "start", name: "door opener" });
  assert.deepEqual(walkWordIn("Walk me through the shortcut pad."), { kind: "start", name: "shortcut pad" });
  assert.deepEqual(walkWordIn("Walk me through the controller."), { kind: "start", name: "controller" });
  assert.deepEqual(walkWordIn("Walk me through the room box."), { kind: "start", name: "room box" });
  for (const [said, name] of [["Walk me through the robot.", "robot"], ["walk me through building my robot", "robot"], ["Let's build the little robot", "little robot"], ["walk me through the robot board", "robot board"], ["Walk me through the rover.", "rover"], ["let's build the printed robot", "printed robot"], ["help me build my printed rover", "printed rover"], ["walk me through the rover board", "rover board"]] as const) assert.deepEqual(walkWordIn(said), { kind: "start", name }, said);
  for (const said of ["let's build a rover", "walk me through how the rover works", "let's build a robot", "help me build a dancing robot", "walk me through how the robot works", "walk me through the robot's last run"]) assert.equal(walkWordIn(said), null, `${said}: that's for Claude`);
  for (const said of ["Walk me through the clip-on.", "walk me through the clip on", "let's build the clip-on screen", "help me wire up my controller's clip-on", "walk me through building the clip-on for my Xbox controller"]) assert.deepEqual(walkWordIn(said), { kind: "start", name: "clip on" }, said);
  for (const said of ["let's build a clip-on tie", "walk me through how the clip-on works"]) assert.equal(walkWordIn(said), null, said);
  assert.deepEqual(walkWordIn("walk me through the room board's case"), { kind: "start", name: "room board's case" });
  assert.deepEqual(walkWordIn("Walk me through building my PC."), { kind: "start", name: "pc" });
  for (const said of ["help me build a pc", "walk me through the case for a new pc", "just in case"]) assert.equal(walkWordIn(said), null, said);
  for (const said of walkStartWords) assert.equal(walkWordIn(said)?.kind, "start", said);
  for (const said of ["walk me through the recipe", "walk me through it", "let's build a snowman", "walk me through the last patch", "build the door sensor", "walk me through what the room board does"]) assert.equal(walkWordIn(said), null, said);
  for (const [said, name] of [["Let's build the One LED.", "one led"], ["let's build the one LED circuit", "one led"], ["Let's build the light-up button, please", "light up button"], ["Let's build two LEDs, one switch", "two leds one switch"], ["help me build the dimmer", "dimmer"], ["walk me through building the night light", "night light"], ["let's build the rainbow strip for real", "rainbow strip"], ["let's build the joystick", "joystick"], ["let's build the LCD screen", "lcd screen"], ["walk me through the distance sensor", "distance sensor"], ["walk me through the room box", "room box"]] as const) assert.deepEqual(walkWordIn(said), { kind: "start", name }, said);
  for (const [said, name] of [["Jarvis, let's build my porch light circuit", "porch light"], ["help me build the example two circuit", "example two"], ["help me build a doorbell circuit", "doorbell"]] as const) assert.deepEqual(walkWordIn(said), { kind: "start", name, his: true }, `${said}: perhaps one of his own, so if there's none it's Claude's to help with`);
  for (const said of walkMineWords) assert.deepEqual(walkWordIn(said), { kind: "mine" }, said);
  for (const said of walkResumeWords) assert.deepEqual(walkWordIn(said), { kind: "resume" }, said);
  for (const said of ["build it", "carry on", "resume", "walk me through my day", "carry on with the show", "help me build a circuit that blinks"]) assert.ok(!["mine", "resume"].includes(walkWordIn(said)?.kind ?? ""), said);
  for (const said of ["let's build a circuit", "let's build that circuit", "let's build the same circuit", "let's build a dog shelf", "let's build up some speed", "let's build one", "let's build the led", "walk me through the dimmer switch in the hall", "walk me through how a night light works", "help me build a night light app", "the dimmer", "let's build on that", "what's a rainbow strip", "help me build my confidence", "walk me through the pico blink code", "let's build it in the circuit", "let's build a new circuit", "let's build some kind of circuit", "let's build up the circuit", "help me build a simple circuit"]) assert.equal(walkWordIn(said), null, said);
  for (const [list, to] of [[walkNextWords, "next"], [walkBackWords, "back"], [walkAgainWords, "again"], [walkWhereWords, "where"], [walkApartWords, "apart"], [walkTogetherWords, "together"], [walkLaterWords, "later"]] as const) for (const said of list) assert.deepEqual(walkWordIn(said), { kind: "move", to }, said);
  for (const said of walkStopWords) assert.deepEqual(walkWordIn(said), { kind: "stop" }, said);
  assert.deepEqual(walkWordIn("Stop the walk-through."), { kind: "stop" });
  assert.deepEqual(walkStepWords.map((said) => walkWordIn(said)), [5, 12, 3, 9, 4].map((step) => ({ kind: "move", to: "step", step })));
  assert.deepEqual(walkWordIn("Go to step twenty-one."), { kind: "move", to: "step", step: 21 });
  for (const said of ["step on it", "step zero", "go to step 41", "step up", "go to step", "show me step by step", "step nine of the recipe"]) assert.equal(walkWordIn(said), null, said);
  for (const colour of walkColours) assert.deepEqual(walkWordIn(`Show me where the ${colour} wire goes.`), { kind: "show", colour });
  for (const said of walkShowWords) assert.equal(walkWordIn(said)?.kind, "show", said);
  assert.deepEqual(walkColours, ["red", "black", "blue", "green", "yellow", "orange", "white", "purple"]);
  for (const said of ["show me where the pink wire goes", "show me the wire", "where does the red bus go", "the yellow wire is loose"]) assert.equal(walkWordIn(said), null, said);
});

test("a part he hasn't got is a part, a value or one of those, and never anything else he might be without", () => {
  for (const said of walkWithoutWords) assert.equal(walkWordIn(said)?.kind, "without", said);
  assert.deepEqual(walkWordIn("I haven't got a 220"), { kind: "without", said: "i haven't got a 220" });
  assert.deepEqual(walkWordIn("Hang on, I haven't got a 220 ohm resistor."), { kind: "without", said: "i haven't got a 220 ohm resistor" });
  for (const said of ["I don't have a 4.7k resistor", "I've run out of red wires", "there's no buzzer", "I haven't got a green LED", "I have no jumper wires", "I haven't got one"]) assert.equal(walkWordIn(said)?.kind, "without", said);
  for (const said of ["I haven't got time", "I don't have a clue", "I haven't got the energy", "I don't have work tomorrow", "there's no rush", "I haven't got any milk", "I'm out of ideas", "I don't have a meeting", "there's no train", "I haven't got a resistor in my life that works like that"]) assert.equal(walkWordIn(said), null, said);
  for (const said of ["That one's fiddly, do another first.", "Right, do another first.", "Skip this one for now"]) assert.deepEqual(walkWordIn(said), { kind: "move", to: "later" }, said);
  for (const said of ["leave that light on", "do another load of washing", "skip this song", "come back to me in ten minutes"]) assert.equal(walkWordIn(said), null, said);
});

test("the slideshow's and the wall's own words stay theirs: next, pause it and stop are never a walk-through's, and the build list keeps its own", () => {
  for (const said of [...nextWords.filter((one) => one !== "skip this one"), ...previousWords, ...pauseWords, "stop", "stop it", "back", "what's next on the build list", "next"]) assert.equal(walkWordIn(said), null, said);
  assert.deepEqual([walkWordIn("skip this one"), showControlIn("skip this one", false)], [{ kind: "move", to: "later" }, { kind: "show control", what: "next" }], "shared, so chat.ts gives it to whichever is in hand");
  assert.deepEqual(showControlIn("next", false), { kind: "show control", what: "next" });
  assert.deepEqual(showControlIn("pause it", false), { kind: "show control", what: "pause" });
  assert.equal(showControlIn("next step", false), null);
  assert.equal(codeWordIn("next step", false, false, false, null, false, true, true), null, "next step was nobody's before, so with no walk-through open it goes on to Claude");
  assert.equal(buildWordIn("next step"), null);
  assert.deepEqual(walkBackWords.filter((said) => previousWords.includes(said)), []);
  const chat = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
  const route = chat.slice(chat.indexOf("async function routeHeard("), chat.indexOf("function phoneWordOf("));
  assert.ok(route.indexOf("deps.buildWalk.wordIn(sent.heard.text)") > 0 && route.indexOf("deps.buildWalk.wordIn(sent.heard.text)") < route.indexOf("const word = codeWordIn(sent.heard.text"), "checked before go back and say that again are taken as the wall's and his own");
  assert.match(route, /const walkReply = [^\n]+\n    if \(walkReply !== null\) \{\n(?:      [^\n]+\n)+      return "go";\n    \}\n  \}\n/, "only a walk-through that answered takes the words");
  assert.match(chat, /async function closeOpen\([^)]*\): Promise<void> \{\n(?:  [^\n]+\n)*  deps\.buildWalk\?\.close\(\);/);
});

test("next step, go back and the rest are taken only while a walk-through is open: the hub's 404 hands the words back", async () => {
  let open = false;
  const fake = await hub((asked) => {
    if (asked.method === "POST" && asked.url === "/guides/open") return ((open = true), { status: 201, body: { open: { step: 1 }, say: "The room board, in 19 steps. Step 1. Seat the Pico." } });
    if (!open) return { status: 404, body: { error: "No walk-through is open" } };
    if (asked.method === "DELETE") return ((open = false), { status: 200, body: { open: null, say: "Walk-through closed at step 2 of 19." } });
    return { status: 200, body: { open: { step: 2 }, say: "Step 2 of 19. Red wire from j5 to bp5." } };
  });
  const walk = createBuildWalk("test-token-0123456789", { url: fake.url });
  for (const said of ["next step", "go back", "say that again", "where am i", "show me where the yellow wire goes", "stop the walk-through"]) {
    const word = walk.wordIn(said);
    assert.ok(word !== null, said);
    assert.equal(await walk.act(word, signal), null, `${said} with nothing open`);
  }
  assert.equal(walk.known(), false);
  assert.deepEqual(await walk.act({ kind: "start", name: "room board" }, signal), { say: "The room board, in 19 steps. Step 1. Seat the Pico." });
  assert.equal(walk.known(), true);
  assert.deepEqual(fake.asked.filter((one) => one.url.includes("/wall/")), [], "the hub opens the wall's page itself, so he asks it for nothing more");
  assert.deepEqual(await walk.act({ kind: "move", to: "next" }, signal), { say: "Step 2 of 19. Red wire from j5 to bp5." });
  assert.deepEqual(fake.asked.at(-1), { method: "POST", url: "/guides/open/move", body: { to: "next" }, auth: "Bearer test-token-0123456789" });
  await walk.act({ kind: "move", to: "step", step: 5 }, signal);
  assert.deepEqual(fake.asked.at(-1)?.body, { to: "step", step: 5 });
  assert.deepEqual(await walk.act({ kind: "stop" }, signal), { say: "Walk-through closed at step 2 of 19." });
  assert.deepEqual([fake.asked.at(-1)?.method, fake.asked.at(-1)?.body, walk.known()], ["DELETE", null, false]);
  assert.equal(await walk.act({ kind: "move", to: "next" }, signal), null);
  await fake.close();
});

test("his own circuit, the one on his phone and the build he stopped each open with the hub's words, putting a step off and a missing part go to the open one, and a name he gave a circuit is never said online", async () => {
  let reply: { status: number; body: unknown } = { status: 201, body: { open: { guide: "circuit-0a1b2c3d", title: "Porch light", step: 1 }, say: "Porch light, in 7 steps. Step 1. Red wire." } };
  const fake = await hub(() => reply);
  const walk = createBuildWalk("test-token-0123456789", { url: fake.url });
  assert.deepEqual(await walk.act({ kind: "start", name: "porch light", his: true }, signal), { say: "Porch light, in 7 steps. Step 1. Red wire.", home: true });
  await walk.act({ kind: "mine" }, signal);
  await walk.act({ kind: "resume" }, signal);
  reply = { status: 201, body: { open: { guide: "circuit-0a1b2c3d", title: "My porch light", step: 2 }, say: "Carrying on with my porch light. Step 2 of 7. Black wire." } };
  assert.equal((await walk.act({ kind: "resume" }, signal))?.home, true, "his name for it, with its first letter made small in the middle of a sentence");
  reply = { status: 200, body: { open: { guide: "circuit-0a1b2c3d", title: "Porch light", step: 2 }, say: "We'll come back to that one. Step 2 of 7. Black wire." } };
  assert.deepEqual(await walk.act({ kind: "move", to: "later" }, signal), { say: "We'll come back to that one. Step 2 of 7. Black wire." }, "a step's own words hold nothing of his");
  reply = { status: 200, body: { say: "Two 470s side by side would do." } };
  assert.deepEqual(await walk.act({ kind: "without", said: "i haven't got a 220" }, signal), { say: "Two 470s side by side would do." });
  assert.deepEqual(fake.asked.map((one) => [one.url, one.body]), [["/guides/open", { guide: "porch light" }], ["/guides/open", { circuit: "open" }], ["/guides/open", { resume: true }], ["/guides/open", { resume: true }], ["/guides/open/move", { to: "later" }], ["/guides/open/without", { said: "i haven't got a 220" }]]);
  reply = { status: 201, body: { open: { guide: "starter-one-led", title: "One LED", step: 1 }, say: "One LED, in 7 steps." } };
  assert.deepEqual(await walk.act({ kind: "start", name: "one led" }, signal), { say: "One LED, in 7 steps." });
  reply = { status: 201, body: { open: { guide: "model-0a1b2c3d", title: "Hinge box", step: 2 }, say: "Hinge box, step 2 of 5. The arm goes on top." } };
  assert.deepEqual(await walk.act({ kind: "resume" }, signal), { say: "Hinge box, step 2 of 5. The arm goes on top.", home: true, outside: true }, "a printed model's words came from outside");
  reply = { status: 200, body: { open: { guide: "model-0a1b2c3d", title: "Hinge box", step: 3 }, say: "Step 3 of 5. The lid clips on." } };
  assert.deepEqual(await walk.act({ kind: "move", to: "next" }, signal), { say: "Step 3 of 5. The lid clips on.", home: true, outside: true }, "every step of it, since Phil can write or change them on his phone");
  reply = { status: 404, body: { error: "No" } };
  assert.deepEqual([await walk.act({ kind: "mine" }, signal), await walk.act({ kind: "resume" }, signal)], [{ say: walkMineNoneSay }, { say: walkResumeNoneSay }]);
  assert.equal(await walk.act({ kind: "start", name: "doorbell", his: true }, signal), null, "a circuit he hasn't drawn yet goes on to Claude, who can help him design it");
  assert.equal(await walk.act({ kind: "without", said: "i haven't got a 220" }, signal), null);
  reply = { status: 409, body: { error: "There's nothing on that circuit's board yet. Add a part in the studio first" } };
  for (const word of [{ kind: "mine" }, { kind: "start", name: "porch light", his: true }] as const) assert.deepEqual(await walk.act(word, signal), { say: "There's nothing on that circuit's board yet. Add a part in the studio first." });
  reply = { status: 409, body: { error: "Your saved circuits can't be read just now, because their file's damaged, so I can't open one of them" } };
  for (const word of [{ kind: "mine" }, { kind: "start", name: "porch light", his: true }, { kind: "start", name: "porch light" }] as const) assert.deepEqual(await walk.act(word, signal), { say: "Your saved circuits can't be read just now, because their file's damaged, so I can't open one of them." }, "nobody's told guests are here when they aren't");
  reply = { status: 409, body: { error: "Guest mode is on, so only the phone starts a walk-through" } };
  for (const word of [{ kind: "mine" }, { kind: "resume" }, { kind: "start", name: "porch light", his: true }, { kind: "start", name: "room board" }] as const) assert.deepEqual(await walk.act(word, signal), { say: walkGuestSay });
  await fake.close();
});

test("next step carries the number of the step he was last told, and what comes back says which step it's about", async () => {
  const replies = [{ open: { key: 7 }, say: "Step 2 of 19. Red wire." }, { open: { key: 7 }, say: "That's it. Red wire.", late: true }, { open: { key: 8 }, say: "The room board, step 2 of 19. Done when: it's in." }, { open: { key: "x" }, say: "Step 1." }];
  const fake = await hub(() => ({ status: 200, body: replies.shift() }));
  const walk = createBuildWalk("test-token-0123456789", { url: fake.url });
  assert.deepEqual(await walk.act({ kind: "move", to: "next" }, signal), { say: "Step 2 of 19. Red wire.", key: 7 });
  assert.deepEqual(await walk.act({ kind: "move", to: "next" }, signal, 3), { say: "That's it. Red wire.", key: 7 });
  assert.deepEqual(await walk.act({ kind: "move", to: "where" }, signal, 7), { say: "The room board, step 2 of 19. Done when: it's in." }, "where am I doesn't tell him the step");
  assert.deepEqual(await walk.act({ kind: "move", to: "back" }, signal, 8), { say: "Step 1." });
  assert.deepEqual(fake.asked.map((one) => one.body), [{ to: "next" }, { to: "next", key: 3 }, { to: "where" }, { to: "back" }]);
  await fake.close();
});

test("starting a build on a breadboard asks the phone if he can watch, and says so when it's been asked; one with no breadboard never does", async () => {
  let [guide, board, there]: [string, string | null, boolean] = ["room", "half", true];
  let asked = 0;
  const fake = await hub(() => ({ status: 201, body: { open: { guide, title: "The build", step: 1, board }, say: "Step 1." } }));
  const walk = createBuildWalk("test-token-0123456789", { url: fake.url, opened: async () => (asked++, there) });
  const start = async () => (await walk.act({ kind: "start", name: "x" }, signal))?.say;
  assert.equal(await start(), `Step 1. ${walkWatchSay}`);
  there = false;
  assert.equal(await start(), "Step 1.", "nobody's there to be asked, or the bench camera's off");
  there = true;
  for (const [next, on] of [["strips", null], ["door-opener", null], ["pc-build", null], ["case-room", null], ["model-0a1b2c3d", null]] as const) {
    [guide, board] = [next, on];
    assert.equal(await start(), "Step 1.", next);
  }
  assert.equal(asked, 2);
  await fake.close();
});

test("he knows when what's open is a PC, a case or something with no breadboard, which the bench camera can't check", async () => {
  let [guide, board]: [string, string | null] = ["pc-build", null];
  const fake = await hub(() => ({ status: 201, body: { open: { guide, title: "The build", step: 1, board }, say: "Step 1." } }));
  const walk = createBuildWalk("test-token-0123456789", { url: fake.url });
  assert.equal(walk.seeable?.(), true, "nothing's known yet, as when the build was opened on the phone");
  for (const [next, on, seeable] of [["pc-build", null, false], ["circuit-0a1b2c3d", "half", true], ["case-room", null, false], ["model-0a1b2c3d", null, true], ["room", "half", true], ["strips", null, false]] as const) {
    [guide, board] = [next, on];
    await walk.act({ kind: "start", name: "x" }, signal);
    assert.equal(walk.seeable?.(), seeable, next);
  }
  await fake.close();
});

test("two wires of one colour: he says which two and asks, the next thing said is the answer once, and anything that doesn't choose goes on as if never asked", async () => {
  const fake = await hub((asked) => {
    const body = asked.body as { colour?: string; pick?: string } | null;
    if (asked.url !== "/guides/open/show") return { status: 200, body: { say: "Step 2." } };
    if (body?.pick === "the one to pin 5") return { status: 200, body: { shown: true, say: "The yellow wire runs from pin 5 to the temperature sensor. It's flashing on the wall." } };
    return { status: 200, body: { shown: false, ask: { colour: "yellow", options: ["a", "b"] }, say: "There are 2 yellow wires. The one from pin 5 to the temperature sensor or the one from the temperature sensor to the light sensor?" } };
  });
  let at = 1_000;
  const walk = createBuildWalk("test-token-0123456789", { url: fake.url, now: () => at });
  assert.equal(walk.wordIn("the one to pin 5"), null, "not an answer until he has asked");
  const asked = await walk.act({ kind: "show", colour: "yellow" }, signal);
  assert.match(asked?.say ?? "", /^There are 2 yellow wires\./);
  assert.equal(walk.asking(), true);
  assert.deepEqual(walk.wordIn("The one to pin 5."), { kind: "pick", colour: "yellow", said: "The one to pin 5." });
  assert.deepEqual(walk.wordIn("The one to pin 5."), { kind: "pick", colour: "yellow", said: "The one to pin 5." }, "looking twice changes nothing");
  assert.equal((await walk.act({ kind: "pick", colour: "yellow", said: "the one to pin 5" }, signal))?.say.startsWith("The yellow wire runs from pin 5"), true);
  assert.deepEqual([walk.asking(), walk.wordIn("the one to pin 5")], [false, null]);
  await walk.act({ kind: "show", colour: "yellow" }, signal);
  assert.equal(await walk.act({ kind: "pick", colour: "yellow", said: "what's the weather" }, signal), null, "not a choice, so the words go on to whoever takes them");
  assert.equal(walk.asking(), false, "and the question is over");
  await walk.act({ kind: "show", colour: "yellow" }, signal);
  walk.close();
  assert.equal(walk.wordIn("the first one"), null, "closed with his other open questions");
  await walk.act({ kind: "show", colour: "yellow" }, signal);
  at += 120_001;
  assert.equal(walk.wordIn("the first one"), null, "two minutes on it is no longer an answer");
  await fake.close();
});

test("a guest's hub, a lockdown, an unknown name and a silent hub each get one plain line", async () => {
  let status = 409;
  const fake = await hub(() => ({ status, body: { error: status === 409 ? "Guest mode is on, so only the phone starts a walk-through" : "no" } }));
  const walk = createBuildWalk("test-token-0123456789", { url: fake.url });
  assert.deepEqual(await walk.act({ kind: "start", name: "room board" }, signal), { say: walkGuestSay });
  status = 423;
  assert.deepEqual(await walk.act({ kind: "start", name: "room board" }, signal), { say: walkLockedSay });
  assert.deepEqual(await walk.act({ kind: "move", to: "next" }, signal), { say: walkLockedSay });
  status = 404;
  assert.match((await walk.act({ kind: "start", name: "kettle board" }, signal))?.say ?? "", /^I've no walk-through by that name\. I have the room, filament box, door, window and doorway boards, the light strips, the door opener, the shortcut pad, the controller and the room box, and a case for each board\.$/);
  assert.equal(await walk.act({ kind: "start", name: "doorbell", his: true }, signal), null, "a circuit he hasn't drawn yet goes on to Claude, who can help him design it");
  status = 500;
  assert.match((await walk.act({ kind: "start", name: "room board" }, signal))?.say ?? "", new RegExp(`^${walkFailedSay.replace(".", "\\.")}`));
  await fake.close();
  const gone = createBuildWalk("test-token-0123456789", { url: fake.url });
  assert.match((await gone.act({ kind: "start", name: "room board" }, signal))?.say ?? "", new RegExp(`^${walkFailedSay.replace(".", "\\.")}`));
  assert.equal(await gone.act({ kind: "move", to: "next" }, signal), null, "with nothing known open, a hub that can't be reached leaves next step to whoever had it");
});

test("a lesson goes up on the wall at its step, and one that isn't there gets the hub's own line", async () => {
  let reply = { status: 201, body: { say: "Lesson 3: Reading a breadboard. Step 4 of 5. Add the LED.", open: { guide: "lesson-3", key: 9, board: null } } as Record<string, unknown> };
  const fake = await hub(() => reply);
  const watched: string[] = [];
  const walk = createBuildWalk("test-token-0123456789", { url: fake.url, opened: async () => (watched.push("asked"), true) });
  assert.deepEqual(await walk.act({ kind: "lesson", lesson: 3, step: 4 }, signal), { say: "Lesson 3: Reading a breadboard. Step 4 of 5. Add the LED.", key: 9 });
  assert.deepEqual([fake.asked[0]?.method, fake.asked[0]?.url, fake.asked[0]?.body, walk.known(), walk.seeable?.(), watched], ["POST", "/guides/open", { lesson: 3, step: 4 }, true, false, []], "next step is his from here, and nobody's asked for a camera");
  reply = { status: 404, body: { error: "Lesson 3 has 5 steps, so there's no step 9" } };
  assert.deepEqual(await walk.act({ kind: "lesson", lesson: 3, step: 9 }, signal), { say: "Lesson 3 has 5 steps, so there's no step 9." });
  reply = { status: 409, body: { error: "Guest mode is on" } };
  assert.deepEqual(await walk.act({ kind: "lesson", lesson: 3, step: 4 }, signal), { say: walkGuestSay });
  await fake.close();
});

test("for the phone a lesson is only looked up, and he's told where it is; nothing goes on the wall", async () => {
  let reply = { status: 200, body: { title: "Lesson 3: Reading a breadboard", steps: [{}, {}, {}, {}, {}] } as Record<string, unknown> };
  const fake = await hub(() => reply);
  const walk = createBuildWalk("test-token-0123456789", { url: fake.url });
  assert.deepEqual(await walk.lesson?.({ kind: "lesson", lesson: 3, step: 4 }, signal), { say: `Lesson 3: Reading a breadboard, step 4 of 5. ${lessonOnPhoneSay}`, opens: { lesson: 3, step: 4 } });
  assert.deepEqual(await walk.lesson?.({ kind: "lesson", lesson: 3, step: 6 }, signal), { say: "Lesson 3 has 5 steps, so there's no step 6." });
  reply = { status: 404, body: { error: "no" } };
  assert.deepEqual(await walk.lesson?.({ kind: "lesson", lesson: 40, step: 1 }, signal), { say: "There's no lesson 40." });
  reply = { status: 423, body: { error: "no" } };
  assert.deepEqual(await walk.lesson?.({ kind: "lesson", lesson: 3, step: 1 }, signal), { say: walkLockedSay });
  reply = { status: 500, body: {} };
  assert.ok((await walk.lesson?.({ kind: "lesson", lesson: 3, step: 1 }, signal))?.say.startsWith(lessonFailedSay));
  assert.deepEqual([fake.asked.every((one) => one.method === "GET" && one.url.startsWith("/guides/lesson-")), walk.known()], [true, false]);
  await fake.close();
  assert.ok((await walk.lesson?.({ kind: "lesson", lesson: 3, step: 1 }, signal))?.say.startsWith(lessonFailedSay));
});

test("what each does, for the phone's question", () => {
  assert.equal(walkDoes({ kind: "lesson", lesson: 3, step: 4 }), "open lesson 3 at step 4 on the wall");
  assert.equal(walkDoes({ kind: "lesson", lesson: 3, step: 4 }, true), "open lesson 3 at step 4 on your phone");
  assert.equal(walkDoes({ kind: "start", name: "room board" }), "start walking you through the room board");
  assert.equal(walkDoes({ kind: "move", to: "next" }), "move the walk-through on a step");
  assert.equal(walkDoes({ kind: "move", to: "step", step: 5 }), "go to step 5 of the walk-through");
  assert.equal(walkDoes({ kind: "mine" }), "start walking you through the circuit on your phone");
  assert.equal(walkDoes({ kind: "resume" }), "pick your last build up where you left it");
  assert.equal(walkDoes({ kind: "move", to: "later" }), "put this step off and do another first");
  assert.equal(walkDoes({ kind: "without", said: "x" }), "say what else would do");
  assert.equal(walkDoes({ kind: "show", colour: "yellow" }), "show where the yellow wire goes");
  assert.equal(walkDoes({ kind: "pick", colour: "yellow", said: "x" }), "show where the yellow wire goes");
  assert.equal(walkDoes({ kind: "stop" }), "close the build walk-through");
});
