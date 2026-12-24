import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createBuildWalk, walkAgainWords, walkApartWords, walkBackWords, walkColours, walkDoes, walkFailedSay, walkGuestSay, walkLockedSay, walkNextWords, walkShowWords, walkStartWords, walkStepWords, walkStopWords, walkTogetherWords, walkWhereWords, walkWordIn } from "./build-walk.js";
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
  assert.deepEqual(walkWordIn("walk me through the room board's case"), { kind: "start", name: "room board's case" });
  assert.deepEqual(walkWordIn("Walk me through building my PC."), { kind: "start", name: "pc" });
  for (const said of ["help me build a pc", "walk me through the case for a new pc", "just in case"]) assert.equal(walkWordIn(said), null, said);
  for (const said of walkStartWords) assert.equal(walkWordIn(said)?.kind, "start", said);
  for (const said of ["walk me through the recipe", "walk me through it", "let's build a snowman", "walk me through the last patch", "build the door sensor", "walk me through what the room board does"]) assert.equal(walkWordIn(said), null, said);
  for (const [list, to] of [[walkNextWords, "next"], [walkBackWords, "back"], [walkAgainWords, "again"], [walkWhereWords, "where"], [walkApartWords, "apart"], [walkTogetherWords, "together"]] as const) for (const said of list) assert.deepEqual(walkWordIn(said), { kind: "move", to }, said);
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

test("the slideshow's and the wall's own words stay theirs: next, pause it and stop are never a walk-through's, and the build list keeps its own", () => {
  for (const said of [...nextWords, ...previousWords, ...pauseWords, "stop", "stop it", "back", "what's next on the build list", "next"]) assert.equal(walkWordIn(said), null, said);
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
  const fake = await hub(() => ({ status, body: { error: "no" } }));
  const walk = createBuildWalk("test-token-0123456789", { url: fake.url });
  assert.deepEqual(await walk.act({ kind: "start", name: "room board" }, signal), { say: walkGuestSay });
  status = 423;
  assert.deepEqual(await walk.act({ kind: "start", name: "room board" }, signal), { say: walkLockedSay });
  assert.deepEqual(await walk.act({ kind: "move", to: "next" }, signal), { say: walkLockedSay });
  status = 404;
  assert.match((await walk.act({ kind: "start", name: "kettle board" }, signal))?.say ?? "", /^I've no walk-through by that name\. I have the room, filament box, door, window and doorway boards, the light strips, the door opener, the shortcut pad, the controller and the room box, and a case for each board\.$/);
  status = 500;
  assert.match((await walk.act({ kind: "start", name: "room board" }, signal))?.say ?? "", new RegExp(`^${walkFailedSay.replace(".", "\\.")}`));
  await fake.close();
  const gone = createBuildWalk("test-token-0123456789", { url: fake.url });
  assert.match((await gone.act({ kind: "start", name: "room board" }, signal))?.say ?? "", new RegExp(`^${walkFailedSay.replace(".", "\\.")}`));
  assert.equal(await gone.act({ kind: "move", to: "next" }, signal), null, "with nothing known open, a hub that can't be reached leaves next step to whoever had it");
});

test("what each does, for the phone's question", () => {
  assert.equal(walkDoes({ kind: "start", name: "room board" }), "start walking you through the room board");
  assert.equal(walkDoes({ kind: "move", to: "next" }), "move the walk-through on a step");
  assert.equal(walkDoes({ kind: "move", to: "step", step: 5 }), "go to step 5 of the walk-through");
  assert.equal(walkDoes({ kind: "show", colour: "yellow" }), "show where the yellow wire goes");
  assert.equal(walkDoes({ kind: "pick", colour: "yellow", said: "x" }), "show where the yellow wire goes");
  assert.equal(walkDoes({ kind: "stop" }), "close the build walk-through");
});
