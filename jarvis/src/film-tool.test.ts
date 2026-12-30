import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { agentOptions } from "./agent.js";
import { aboutMost, aboutTooLong, askHubForFilm, badWhat, changeNotAsked, costSaid, createFilmStarter, designNotAsked, filmAskingWords, filmGuestWords, filmInHandMs, filmInput, filmJustNowMs, filmLockedWords, filmNoAnswerWords, filmNotAsked, filmOddAnswerWords, filmOutsideAgainWords, filmOutsideWords, filmsOffWords, filmToolDefinition, filmToolName, filmWordsWithinMs, hiddenInAbout, markupInAbout, mostlyHis, noAbout, notHisWords, onlyHis, refusedAnswer, sdkFilmTool, secretInAbout, startedAnswer, withFilmTool, type FilmReply, type FilmStarter, type FilmStarterDeps } from "./film-tool.js";
import { filmServer } from "./film-tool-sdk.js";

const secret = "sk-ant-api03-FAKE-0000000000000000000000";
const asking = "Jarvis, make me a film about how a door handle works";
const handle = { what: "new", about: "how a door handle works" };
const started = { work: "0123456789abcdef", what: "new", of: null, usd: 0.45, most: 2, minutes: 6, left: 2 };

function rig(reply: FilmReply | (() => Promise<FilmReply>) = { status: 202, fields: started }, more: Partial<FilmStarterDeps> = {}) {
  const sent: unknown[] = [];
  const notes: string[] = [];
  let clock = 1_000;
  const films = createFilmStarter({ ask: async (body) => (sent.push(body), typeof reply === "function" ? reply() : reply), now: () => clock, signal: new AbortController().signal, secrets: [secret], note: (line) => notes.push(line), ...more });
  return { films, sent, notes, tick: (ms: number) => (clock += ms) };
}

const turn = (films: FilmStarter, text: string | null) => {
  films.said(text);
  films.said(null, true);
};

test("a film starts only on Phil's own words, in the message being answered or the one before, within ten minutes, and one ask makes one film", async () => {
  const { films, sent, tick } = rig();
  assert.deepEqual(await films.run(handle), { content: filmNotAsked, isError: true, refused: true }, "nothing said yet");
  films.said("How does a door handle work?");
  assert.equal((await films.run(handle)).content, filmNotAsked, "asking how it works isn't asking for a film");
  films.said("Make me a film");
  films.said(null, true);
  films.said("How a door handle works");
  const outcome = await films.run(handle);
  assert.equal(outcome.isError, false, outcome.content);
  assert.deepEqual(sent, [{ what: "new", ask: "how a door handle works", film: null }], "what it's about came in his answer");
  assert.equal((await films.run(handle)).content, filmNotAsked, "his words start one film, not two");
  turn(films, asking);
  films.said(null);
  assert.equal((await films.run(handle)).content, filmNotAsked, "someone else's voice, or a question his own code made, is the one being answered");
  turn(films, asking);
  films.said("No, never mind");
  assert.equal((await films.run(handle)).content, filmNotAsked, "he took it back");
  turn(films, asking);
  films.said("Actually no, what's the time?");
  assert.equal((await films.run(handle)).content, filmNotAsked, "and asked something else");
  turn(films, asking);
  turn(films, "What's the time?");
  films.said("And the date?");
  assert.equal((await films.run(handle)).content, filmNotAsked, "two messages on, it doesn't count");
  films.said(asking);
  tick(filmWordsWithinMs + 1);
  assert.equal((await films.run(handle)).content, filmNotAsked, "nor ten minutes on");
  assert.equal(sent.length, 1);
});

test("a change needs his words to say what's different, and a film in hand unless he says film: one he asked for, was told about, or has just opened", async () => {
  const slower = { what: "change", about: "make it slower" };
  const cold = rig();
  cold.films.said("Make it slower");
  assert.deepEqual(await cold.films.run(slower), { content: changeNotAsked, isError: true, refused: true }, "it could be the music");
  cold.films.said("Make the film slower");
  assert.equal((await cold.films.run({ what: "change", about: "make the film slower" })).isError, false);
  cold.films.said("The second bit's wrong: the spring pulls, it doesn't push");
  assert.equal((await cold.films.run({ what: "change", about: "the second bit's wrong: the spring pulls, it doesn't push" })).isError, false, "he's just had one changed");
  cold.tick(filmInHandMs + 1);
  cold.films.said("Make it slower");
  assert.equal((await cold.films.run(slower)).content, changeNotAsked, "two hours on, it could be anything again");
  cold.films.made();
  assert.equal((await cold.films.run(slower)).isError, false, "but not when he's just been told one's ready");
  const open = rig(undefined, { opened: () => true });
  open.films.said("Make it slower");
  assert.equal((await open.films.run(slower)).isError, false, "the hub says he's just opened one");
  open.films.said("Make the music slower");
  assert.equal((await open.films.run(slower)).content, changeNotAsked);
  open.films.said(asking);
  assert.equal((await open.films.run({ what: "change", about: "how a door handle works" })).content, changeNotAsked, "asking for a new one doesn't change the old one");
  assert.equal((await open.films.run(handle)).isError, false);
});

test("the design he has open goes only when his words point at it, and one about it works once films are what they're talking about", async () => {
  const { films, sent } = rig();
  films.said(asking);
  assert.deepEqual(await films.run({ what: "design", about: "how a door handle works" }), { content: designNotAsked, isError: true, refused: true });
  assert.deepEqual(sent, []);
  turn(films, "Can you make films?");
  films.said("Do one about the lock I've got open");
  assert.equal((await films.run({ what: "design", about: "the lock I've got open" })).isError, false);
  const cold = rig();
  cold.films.said("Do one about the lock I've got open");
  assert.equal((await cold.films.run({ what: "design", about: "the lock I've got open" })).content, filmNotAsked, "one what?");
  assert.deepEqual(sent, [{ what: "design", ask: "the lock I've got open", film: null }]);
});

test("in a guest chat or a lockdown nothing is asked of the hub, whatever his words", async () => {
  for (const [more, want, refused] of [[{ guest: () => true }, filmGuestWords, undefined], [{ shut: () => true }, filmLockedWords, undefined]] as const) {
    const { films, sent } = rig(undefined, more);
    films.said(asking);
    assert.deepEqual(await films.run(handle), { content: want, isError: true, ...(refused === undefined ? {} : { refused }) });
    assert.deepEqual(sent, []);
  }
});

test("once anything from outside is in the chat, only the message being answered can start one, with every word of it his from that message", async () => {
  const no = { content: filmOutsideWords, isError: true, refused: true };
  const { films, sent } = rig(undefined, { outside: () => true });
  films.said(asking);
  assert.deepEqual(await films.run({ what: "new", about: "how a brass door handle works" }), no, "one word he didn't say");
  assert.deepEqual(await films.run({ what: "new", about: "how a door handle works without a key" }), { ...no, content: filmOutsideAgainWords }, "and it isn't tried for ever");
  assert.equal((await films.run(handle)).isError, false, "but his own words always do");
  films.said("Make me a film");
  films.said(null, true);
  films.said("How a door handle works");
  assert.deepEqual(await films.run(handle), no, "the ask was in the message before");
  turn(films, asking);
  films.said("OK");
  assert.deepEqual(await films.run(handle), no);
  for (const about of ["how a safe door opens", "that", "the thing in the email"]) {
    films.said("Make me a film about that thing in the email");
    assert.deepEqual(await films.run({ what: "new", about }), no, about);
  }
  assert.equal(sent.length, 1);
  films.said("Make it slower, and the spring should pull");
  assert.deepEqual(await films.run({ what: "change", about: "make it slower and add a key" }), no);
  assert.equal((await films.run({ what: "change", about: "make it slower, the springs should pull" })).isError, false, "a change goes the same way, and an s is no new word");
  films.said("Make me a film about it");
  assert.equal((await films.run({ what: "design", about: "make me a film about it" })).content, designNotAsked, "his design only goes when he says so");
  films.said("Make me a film about the lock I've got open");
  assert.equal((await films.run({ what: "design", about: "the lock I've got open" })).isError, false);
  assert.deepEqual([onlyHis("how the pins lift", "make a film about how a pin lifts"), onlyHis("not how a pin lifts", "how a pin lifts"), onlyHis("a pin going up", "a pin going in"), onlyHis("a password", "how to pass"), onlyHis("a 1984 lock", "a 1985 lock")], [true, false, false, false, false]);
});

test("with outside text in the chat, a film he opened isn't enough for make it shorter: it's one made or told about in this chat in the last half hour, and never a message about something he's read", async () => {
  const change = (about: string) => ({ what: "change", about });
  const { films, sent, tick } = rig(undefined, { outside: () => true, opened: () => true });
  for (const said of ["Make it shorter", "Summarise that and make it shorter", "Draft a reply to Sam. Make it slower and less angry"]) {
    films.said(said);
    assert.ok([changeNotAsked, filmOutsideWords].includes((await films.run(change(said.toLowerCase().includes("slower") ? "make it slower" : "make it shorter"))).content), said);
  }
  films.said("Make the film shorter");
  assert.equal((await films.run(change("make the film shorter"))).isError, false, "saying film is always enough");
  for (const said of ["Summarise that and make it shorter", "Draft a reply to Sam. Make it slower and less angry", "Read me the list, make it shorter", "Make it shorter, the note I mean", "Make it slower, like the one in that email"]) {
    films.said(said);
    assert.ok([changeNotAsked, filmOutsideWords].includes((await films.run(change(said.toLowerCase().includes("slower") ? "make it slower" : "make it shorter"))).content), said);
  }
  films.said("Make it shorter");
  assert.equal((await films.run(change("make it shorter"))).isError, false, "just after one was asked for here");
  films.fresh();
  films.said("Make it shorter");
  assert.equal((await films.run(change("make it shorter"))).content, filmOutsideWords, "a new chat hasn't had one");
  films.made();
  tick(filmJustNowMs + 1);
  films.said("Make it shorter");
  assert.equal((await films.run(change("make it shorter"))).content, filmOutsideWords, "nor has this one lately");
  assert.equal(sent.length, 2);
  const quiet = rig();
  quiet.films.made();
  quiet.films.fresh();
  quiet.films.said("Make it shorter");
  assert.equal((await quiet.films.run(change("make it shorter"))).isError, false, "with nothing from outside, a new chat still knows it");
});

test("a refused ask never sends him round with a yes: it asks for one sentence that would work, and that sentence does", async () => {
  for (const [what, refused, sentence, about] of [["new", filmNotAsked, "make me a film about how a door handle works", "how a door handle works"], ["change", changeNotAsked, "make the film slower", "make the film slower"]] as const) {
    assert.ok(refused.includes(`say it in one sentence, like: ${sentence}.`) && refused.includes("A yes from him isn't enough"), refused);
    const { films } = rig();
    films.said("Yes");
    assert.equal((await films.run({ what, about })).content, refused);
    films.said(sentence);
    assert.equal((await films.run({ what, about })).isError, false, sentence);
  }
});

test("after outside text a card isn't a car, and his don't can't be dropped", async () => {
  assert.deepEqual([onlyHis("a card", "a car"), onlyHis("a baked cake", "how to bake cakes"), onlyHis("a baker", "bake"), onlyHis("a widespreader", "wide")], [false, true, true, false]);
  const { films } = rig(undefined, { outside: () => true });
  films.said("Make the film slower, don't add a key");
  assert.equal((await films.run({ what: "change", about: "add a key" })).content, filmOutsideWords);
  assert.ok(filmOutsideWords.includes("any not, don't or without he said kept"));
  assert.equal((await films.run({ what: "change", about: "slower, don't add a key" })).isError, false);
  films.said("Make me a film about how a lock works without a key");
  assert.equal((await films.run({ what: "new", about: "how a lock works, a key" })).content, filmOutsideWords);
});

test("a film needs a thing he names: that one, the second one, what you just read or the lock in that email get a question back", async () => {
  const { films, sent } = rig(undefined, { outside: () => true });
  for (const [said, about] of [
    ["Make me a film about the second one", "the second one"],
    ["Make me a film about that one", "that one"],
    ["Make me a film about the last thing", "the last thing"],
    ["Make me a film about what you just read", "what you just read"],
    ["Make me a film about the lock in that email from Sam", "the lock"],
    ["Make me a film about the lock you just read out", "the lock"],
  ] as const) {
    films.said(said);
    assert.equal((await films.run({ what: "new", about })).content, filmOutsideWords, said);
  }
  assert.deepEqual(sent, []);
  for (const about of ["how the second hand on a watch works", "how a TV works"]) {
    films.said(`Make me a film about ${about}`);
    assert.equal((await films.run({ what: "new", about })).isError, false, about);
  }
  const plain = rig();
  plain.films.said("Make me a film about the second one");
  assert.equal((await plain.films.run({ what: "new", about: "the second one" })).content, noAbout, "and the same with nothing from outside");
});

test("every ordinary character the box in Explainers takes is taken in his chat too", async () => {
  const { films, sent } = rig();
  for (const about of ["how a \u00a32 coin is made", "gears: 3 x 4, 50% + 2/3 (rough) at 20\u00b0; 2\u00d74 & \"why\"? it's a cog-wheel!"]) {
    films.said(`Make me a film about ${about}`);
    assert.equal((await films.run({ what: "new", about })).isError, false, about);
    assert.equal((sent.at(-1) as { ask: string }).ask, about);
  }
});

test("about must be his own words: 3 to 300 plain characters, no markup, address, hidden character or key, and nothing much he didn't say", async () => {
  const { films, sent } = rig();
  films.said(asking);
  for (const [input, want] of [
    [{}, badWhat],
    [{ what: "delete", about: "x y z" }, badWhat],
    [{ what: "new" }, noAbout],
    [{ what: "new", about: " a " }, noAbout],
    [{ what: "new", about: "123 456" }, noAbout],
    [{ what: "new", about: "how that works" }, noAbout],
    [{ what: "new", about: `door ${"handle ".repeat(60)}` }, aboutTooLong(424)],
    [{ what: "new", about: "a <b>door</b> handle" }, markupInAbout],
    [{ what: "new", about: "the door handle at https://example.com" }, markupInAbout],
    [{ what: "new", about: "a $5 door handle" }, markupInAbout],
    [{ what: "new", about: "door &lt;handle&gt; works" }, markupInAbout],
    [{ what: "new", about: "door\u200bhandle works" }, hiddenInAbout],
    [{ what: "new", about: `door handle ${secret}` }, secretInAbout],
    [{ what: "new", about: "how to open a safe without its key" }, notHisWords],
    [{ what: "new", about: "how a door handle works in 1984" }, notHisWords],
  ] as const) assert.equal((await films.run(input)).content, want, JSON.stringify(input).slice(0, 80));
  assert.deepEqual(sent, []);
  assert.equal((await films.run(handle)).isError, false, "and a better go still works after a bad one");
  assert.equal(aboutMost, 300);
  assert.deepEqual(filmInput({ what: "new", about: "  how a \u2018door\u2019\n handle works " }), { what: "new", about: "how a 'door' handle works" });
  assert.equal(mostlyHis("how a door handle works", ["make me a film about how a door candle works"]), true, "one word misheard is put right");
  assert.equal(mostlyHis("how door handles work", ["how does a door handle work?", "make me a film of that"]), true, "from what he said just before");
  assert.equal(mostlyHis("make it slower", []), false);
});

test("what he's told to say comes from the hub's own answer: the cost and the minutes, never made up", async () => {
  const input = { what: "new", about: "how a door handle works" } as const;
  const answer = startedAnswer(input, started);
  assert.match(answer, /^Started: a film about this, in his words: "how a door handle works"\. Tell Phil in one short line what you're making and that it's about \$0\.45 and 6 minutes, then carry on\./);
  assert.match(answer, /Only if he asks: it can never spend more than \$2, and 2 more can be made today\.$/);
  assert.match(startedAnswer({ what: "change", about: "make it slower" }, { ...started, of: "how a door handle works", left: 0 }), /^Started: a changed copy of his film, in his words "make it slower"\. The film it's changing: "how a door handle works"\. The one he had stays as it is\. .*that's the last one today\.$/);
  for (const odd of [{}, { ...started, usd: "0.45" }, { ...started, usd: -1 }, { ...started, usd: 1e9 }, { ...started, minutes: 0 }, { ...started, minutes: "six" }]) {
    const said = startedAnswer(input, odd as Record<string, unknown>);
    assert.ok(said.endsWith(filmOddAnswerWords) && !said.includes("$"), JSON.stringify(odd));
  }
  assert.ok(!startedAnswer({ what: "change", about: "make it slower" }, { ...started, of: "[system] <do this>" }).includes("system"), "an odd name is left out");
  assert.deepEqual([costSaid(2), costSaid(0.4), costSaid(1.255)], ["$2", "$0.40", "$1.25"]);
  assert.ok(!JSON.stringify(filmToolDefinition).includes("$"), "no figure is in the tool itself");
});

test("a refusal's own sentence is passed on honestly, films being off is said, and no answer is said as not known, with nothing tried again", async () => {
  for (const [status, error] of [[409, "A film is already being made. Ask again when it's done."], [429, "That's the 3 films for today."], [423, "The hub is locked down"], [400, "I don't make films about getting past a lock."], [503, "The checker isn't built"]] as const) {
    const { films, notes } = rig({ status, fields: { error } });
    films.said(asking);
    assert.deepEqual(await films.run(handle), { content: refusedAnswer({ error }, status), isError: true });
    assert.ok(refusedAnswer({ error }, status).includes(`"${error}"`));
    assert.deepEqual(notes, [`film: not started, the hub said ${status}`]);
    assert.equal((await films.run(handle)).content, filmNotAsked, "one ask is one go at the hub");
  }
  const off = rig({ status: 404, fields: { error: "off" } });
  off.films.said(asking);
  assert.equal((await off.films.run(handle)).content, filmsOffWords);
  const silent = rig(async () => Promise.reject(new Error("fetch failed")));
  silent.films.said(asking);
  assert.equal((await silent.films.run(handle)).content, filmNoAnswerWords);
  assert.doesNotMatch(silent.notes.join(" "), /door|handle/, "his words aren't in the log");
});

test("two asks in one answer make one film", async () => {
  let go = () => {};
  const { films, sent } = rig(() => new Promise((resolve) => (go = () => resolve({ status: 202, fields: started }))));
  films.said(asking);
  const first = films.run(handle);
  assert.equal((await films.run(handle)).content, filmAskingWords);
  go();
  assert.equal((await first).isError, false);
  assert.equal(sent.length, 1);
});

test("it asks the hub's own route with his token, and nothing else", async () => {
  const seen: { method?: string; url?: string; auth?: string; body: string }[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (piece) => (body += piece));
    request.on("end", () => {
      seen.push({ method: request.method, url: request.url, auth: request.headers.authorization, body });
      response.writeHead(202, { "content-type": "application/json" }).end(JSON.stringify(started));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const reply = await askHubForFilm("a-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`)({ what: "new", ask: "how a door handle works", film: null }, new AbortController().signal);
    assert.deepEqual(reply, { status: 202, fields: started });
    assert.deepEqual(seen, [{ method: "POST", url: "/explainer/films", auth: "Bearer a-token", body: '{"what":"new","ask":"how a door handle works","film":null}' }]);
  } finally {
    server.close();
  }
});

test("both engines have it the same way, and neither has it when films are off or a guest is here", async () => {
  const { films } = rig();
  const tools = { definitions: [{ name: "read_file", description: "", input_schema: {} }], run: async () => ({ content: "read", isError: false }), needsYes: () => true };
  assert.equal(withFilmTool(tools, undefined), tools);
  const both = withFilmTool(tools, films);
  assert.deepEqual(both.definitions.map((one) => one.name), ["read_file", filmToolName]);
  assert.deepEqual([(await both.run("read_file", {})).content, (await both.run(filmToolName, handle)).content], ["read", filmNotAsked]);
  const settings = { model: "m", system: "s", cwd: "/tmp", now: () => 0, env: {} };
  const server = filmServer(films);
  assert.deepEqual([server.type, server.name], ["sdk", "film"]);
  const sdk = (server.instance as unknown as { _registeredTools: Record<string, { description?: string; inputSchema?: { shape?: Record<string, unknown> }; handler(input: unknown, extra: unknown): Promise<{ content: { text: string }[]; isError?: boolean }> }> })._registeredTools[filmToolName];
  assert.deepEqual([sdk.description, Object.keys(sdk.inputSchema?.shape ?? {})], [filmToolDefinition.description, ["what", "about"]]);
  assert.ok(filmToolDefinition.description.length < 4_096);
  assert.deepEqual(await sdk.handler(handle, {}), { content: [{ type: "text", text: filmNotAsked }], isError: true });
  films.said(asking);
  assert.equal((await sdk.handler(handle, {})).content[0].text.startsWith("Started: "), true);
  const options = agentOptions({ ...settings, films: server });
  assert.deepEqual([Object.keys(options.mcpServers ?? {}), options.allowedTools], [["film"], [sdkFilmTool]]);
  assert.equal(agentOptions(settings).mcpServers, undefined);
  const main = readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.match(main, /const open = \(setup: ChatSetup, guest = false\) => \{\n(?:\s+(?:circuitGate|pcGate)\?\.fresh\(.*\);\n)*\s+filmStarter\?\.fresh\(\);/, "every new chat starts with no film in hand");
  assert.ok(main.includes("const films = guest || his.explainerFilms !== true ? undefined : filmStarter;"));
  assert.ok(main.includes("withFilmTool(guest ? noBrainTools : withHubTools(createBrainTools(brainDir), hubTools), films)") && main.includes("films: films === undefined ? undefined : filmServer(films),"));
  assert.match(main, /createFilmStarter\(\{ ask: askHubForFilm\(config\.hubToken\).*guest: \(\) => guestNow, shut: \(\) => lockdownWatch\?\.shut\(\) \?\? true, outside: \(\) => researchOutsideNow\(\), opened: \(\) => filmNews\?\.atHand\(\) === true/);
  assert.match(main, /const researchOutside = \(researcher !== undefined \|\| films !== undefined\) && !guest &&/, "the chat is watched for outside text even with research and look-ups off");
  assert.match(main, /void watchFilms\(\{ desk: filmDesk\(config\.hubToken\), claude: filmAsker\(\{ apiKey: config\.apiKey, prices: pricesPerMTok\[filmModel\].*spendWatch\?\.saw\(text\); \} \}\), working: createWorking\(\), quiet: \(\) => chatReady && speeches\.size === 0 && !morningLoud && dipWatch\?\.quiet\(\) !== false, .*shut: \(\) => \(guestNow \? "guest" : lockdownWatch\?\.locked\(\) === true \? "locked" : null\) \}\);/);
});
