import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { designAnswerIn, designBusySay, designChangeAskSay, designChangingSay, designDaySay, designDoes, designGuestSay, designLeftSay, designLockedSay, designSayMs, designSlowSay, designStartedSay, designUnknownSay, designWordIn, guessRestSize, guessSize, neverMindSize, onDesignWord, roundSize, sizeAnswerIn, sizeAnswers, unknownParts, type DesignReply } from "./design-words.js";
import { createKnownParts, exampleTitles, partsKeptMs, partsLookMs, partsRetryMs, partWordIn } from "./known-parts.js";
import { openHouse, type House, type HouseOptions } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";
import { createTapAnswers, plainAnswers } from "./tap-answers.js";

const pages = await hubsPages();
const signal = new AbortController().signal;
const spacer = "Make me a spacer 12 mm tall for an M3 screw.";
const asks: DesignReply = { say: "How thick is your phone in its case?", asks: { kind: "size" } };
type Reply = { status: number; json: unknown } | "silent";

async function hub(work: (at: { url: string; seen: string[]; replies: Reply[] }) => Promise<void>): Promise<void> {
  const seen: string[] = [];
  const replies: Reply[] = [];
  const server = createServer(async (incoming, outgoing) => {
    let text = "";
    for await (const piece of incoming) text += piece;
    seen.push(`${incoming.method} ${incoming.url}${text === "" ? "" : ` ${text}`}`);
    const reply = replies.shift() ?? { status: 500, json: {} };
    if (reply !== "silent") outgoing.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify(reply.json));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await work({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, replies });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

function designer(answer: (word: { kind: string; words?: string }) => DesignReply | null): { words: { kind: string; words?: string }[]; changed: HouseOptions["changed"] } {
  const words: { kind: string; words?: string }[] = [];
  return { words, changed: { design: async (word) => (words.push(word), answer(word)) } };
}

async function inHouse(changed: HouseOptions["changed"], work: (house: House) => Promise<void>): Promise<void> {
  const house = await openHouse({ pages, changed });
  try {
    await work(house);
  } finally {
    await house.end();
  }
}

test("make me, I need, print me and can you make, said of a part he knows, are his; everyday sentences that only look alike go on", () => {
  for (const said of [spacer, "Can you make a stand to hold my phone?", "I need a hook for the hallway", "I need a 12 mm spacer", "Print me a cable clip", "Print me two cable clips.", "Um, make me a, er, box 40 by 60 mm", "My phone keeps falling over. Make me a phone stand.", "I'd like a phone stand", "Oh, print me a hook, mate"]) assert.equal(partWordIn(said, exampleTitles)?.kind, "part", said);
  assert.equal(partWordIn("Make me a spacer 9.5 mm tall for an M2.5 screw", exampleTitles)?.words, "make me a spacer 9.5 mm tall for an m2.5 screw", "a point in a size stays");
  for (const said of ["make me a playlist", "make a cup of tea", "I need a wee", "I need a hook for this song", "make me a box of chocolates", "I need a stand in for Friday", "I need a new phone stand", "Sam, make me a hook", "don't make me a hook", "make me a hook for the hall tomorrow", "make me a sandwich", "I need a hand with this box", "I made a hook", "I need a hook up for tonight", "I need a box file", "make me a box that tells me how warm it is", "build me a box that lights up"]) assert.equal(partWordIn(said, exampleTitles), null, said);
  assert.equal(partWordIn(spacer, []), null, "with no list from the hub, nothing loose is his");
  assert.equal(partWordIn("make me a wedge", exampleTitles), null);
  assert.deepEqual(designWordIn("Design me a spacer 4.5 mm thick"), { kind: "new", words: "a spacer 4.5 mm thick", said: "design me a spacer 4.5 mm thick" });
  assert.deepEqual(designWordIn("Make it 2.5 mm taller"), { kind: "change", words: "make it 2.5 mm taller" });
});

test("the everyday words among the names, box, foot, hook, ring, wheel, tray and bracket, are only his when it's plainly a part to print", () => {
  const titles = ["Knob", "Cable clip", "Screen frame", "Box", "project box", "enclosure", "Foot", "Hook", "wall hook", "coat hook", "Shelf bracket", "Phone stand", "phone holder", "Tray", "desk tray", "Drawer divider", "divider", "Ring holder", "wall ring", "Wheel", "robot wheel", "L bracket", "bracket", "Robot foot", "Spacer"];
  for (const said of [
    "I need a box", "I need a box from the loft", "I need a box for the Christmas decorations", "I need a cardboard box", "I need some boxes to move house", "make me a tray of brownies", "I need a tray for the oven", "I need a baking tray", "I need an ice cube tray", "I need a foot massage", "I need a foot in the door", "I need a square foot", "can you make a wheel turn", "make a wheel spin", "I need a wheel for my bike", "I want a steering wheel for the Xbox", "I want some alloy wheels", "make a python wheel",
    "add a hook to the print list", "I want a hook on the print list", "Make me a hook for the intro", "make me a git hook", "Make me a hook that runs the tests", "I need a left hook", "I need some hooks from B and Q", "I need a tax bracket", "make me a tournament bracket", "Make a bracket for the World Cup", "I need a 55 inch TV bracket", "I need a door knob", "I need a divider for the spreadsheet", "I need a spacer in the CSS", "I want an enclosure for the rabbit", "I'd like a box at the opera",
    "make a text box", "make a box around that", "make a box for me to tick", "make a mystery box", "Draw me a box", "draw a foot", "make a shortcut pad with a screen", "make a robot with a wheel", "make the wheel wider", "I need a ring", "I need a clip board", "I need a hook up for the caravan",
  ]) assert.equal(partWordIn(said, titles), null, said);
  for (const said of [
    "Make me a box", "Make a box for my Pico", "I need a box for the Pico", "I need a box 40 by 60 by 20 mm", "I need a printed box", "Make me a tray", "Make me a pencil tray", "Make me a wheel", "I need a wheel for the robot", "I need a robot wheel", "Make me a foot for the robot", "I need a little hook for the wall", "I need two hooks", "I need a couple of cable clips", "Make me a couple of cable clips", "I need a bracket for a shelf", "I need two shelf brackets", "Print me a door knob", "3D print me a hook", "Draw me up a bracket", "Make a stand for my phone", "Make me a towel hook", "I need a knob for my potentiometer",
  ]) assert.equal(partWordIn(said, titles)?.kind, "part", said);
});

test("a bare size, a guess and never mind are answers; a sentence with a number in it isn't", () => {
  for (const [said, words] of [["12 mm.", "12 mm"], ["Twelve", "twelve"], ["12", "it's 12"], ["It's nine and a half.", "nine and a half"], ["9½ mm", "9 and a half mm"], ["About 9.5, I think", "9.5"], ["an M3 screw", "an m3 screw"], ["Just guess.", guessSize], ["I don't know", guessSize], ["Never mind", neverMindSize], ["No, thanks.", neverMindSize]] as const) assert.equal(sizeAnswerIn(said), words, said);
  for (const said of ["Twelve o'clock", "It's 12 degrees outside", "Two of the lights are on", "What's 12 mm in inches?", "one of them", "guess who", "stop", "yes", "Turn it up to 12"]) assert.equal(sizeAnswerIn(said), null, said);
  for (const [said, words] of [["80 by 50 by 30", "80 by 50 by 30"], ["80 x 50 x 30 mm.", "80 x 50 x 30 mm"], ["80x50x30mm", "80 x 50 x 30mm"], ["80×50×30", "80 x 50 x 30"], ["80mm x 50mm", "80mm x 50mm"], ["Eighty by fifty by thirty.", "eighty by fifty by thirty"], ["It's about 80 by 50 by 30 mm, please.", "80 by 50 by 30 mm"]] as const) assert.equal(sizeAnswerIn(said), words, said);
  for (const [said, words] of [["M3", "it's m3"], ["M3.", "it's m3"], ["M 3", "m 3"], ["M three", "m three"], ["3", "it's 3"], ["Three.", "it's 3"], ["It's three", "it's 3"], ["Two and a half", "it's 2.5"], ["M2.5", "m2.5"], ["A 3 mm screw", "a 3 mm screw"]] as const) assert.equal(sizeAnswerIn(said), words, `${said}, for a screw`);
  for (const [said, words] of [["It's round.", roundSize], ["No, it's round", roundSize], ["None", roundSize], ["Zero", "zero"], ["Five cables", "five cables"], ["6 cables.", "6 cables"]] as const) assert.equal(sizeAnswerIn(said), words, said);
  for (const said of ["Guess the rest.", "Just guess the rest", "You choose the rest", "Guess all the rest, please", "Pick them all"]) assert.equal(sizeAnswerIn(said), guessRestSize, said);
  for (const said of ["Read me the rest", "Skip the song", "Come round at three", "80 by 50 by 30 by 20", "It's 3 miles", "None of the lights are on"]) assert.equal(sizeAnswerIn(said), null, said);
  const claude = { kind: "claude", words: "a gear" } as const;
  for (const said of ["Yes.", "Yeah, go on", "Yes please", "Go for it"]) assert.deepEqual(designAnswerIn(said, claude), claude, said);
  for (const said of ["No.", "No thanks", "Never mind", "Leave it"]) assert.deepEqual(designAnswerIn(said, claude), { kind: "no" }, said);
  for (const said of ["Okay.", "Yes but not now", "How much?", "Maybe", "12 mm"]) assert.equal(designAnswerIn(said, claude), null, said);
});

test("a part goes to say, he speaks what the hub says, and only one that's shown opens the wall's model page", async () => {
  await hub(async ({ url, seen, replies }) => {
    const part = partWordIn(spacer, exampleTitles);
    assert.ok(part !== null);
    replies.push({ status: 200, json: { did: "made", says: "Your spacer's on the wall.", shown: "0000000a" } }, { status: 200, json: {} });
    assert.deepEqual(await onDesignWord("t", part, signal, { url }), { say: "Your spacer's on the wall.", note: "it's on the wall" });
    assert.deepEqual(seen.splice(0), ['POST /design/say {"request":"make me a spacer 12 mm tall for an m3 screw"}', 'POST /wall/page {"page":"model","by":"jarvis"}']);
    replies.push({ status: 200, json: { did: "made", says: "Made.", shown: null } });
    assert.deepEqual(await onDesignWord("t", part, signal, { url }), { say: "Made." });
    replies.push({ status: 200, json: { did: "made", says: "Made.", shown: "0000000a" } });
    assert.deepEqual(await onDesignWord("t", part, signal, { url, shut: () => true }), { say: "Made." });
    replies.push({ status: 200, json: { did: "failed", says: "It goes from 1 to 100." } });
    assert.deepEqual(await onDesignWord("t", part, signal, { url }), { say: "It goes from 1 to 100." });
    assert.equal(seen.splice(0).filter((one) => one.includes("/wall/")).length, 0);
    replies.push({ status: 200, json: { did: "asks", says: asks.say } });
    assert.deepEqual(await onDesignWord("t", { kind: "change", words: "make it thicker" }, signal, { url }), asks);
    assert.deepEqual(seen.splice(0), ['POST /design/say {"request":"make it thicker"}'], "a change asks say first, and nothing else when it's known");
    assert.equal(await onDesignWord(null, part, signal, { url }), null);
    replies.push({ status: 200, json: { did: "failed", says: "It goes from 1 to 100." } });
    assert.deepEqual(await onDesignWord("t", { kind: "size", words: "900 mm" }, signal, { url }), { say: "It goes from 1 to 100.", asks: { kind: "size" } }, "a size that's out of range can be said again");
    replies.push({ status: 200, json: { did: "asks", says: "It goes from 1 to 100." } });
    assert.deepEqual(await onDesignWord("t", part, signal, { url }), { say: "It goes from 1 to 100.", asks: { kind: "size" } }, "so can one in a new part");
  });
  assert.ok(designSayMs > 80_000, "longer than the hub waits for a render");
});

test("a part nobody knows costs nothing until he says yes, and carries on as if he'd never asked when Claude's off or it was only a maybe", async () => {
  assert.equal(unknownParts, "ask");
  await hub(async ({ url, seen, replies }) => {
    const unknown = (claude: boolean, open = true) => replies.push({ status: 200, json: { did: "unknown", claude, open } });
    const gear = designWordIn("Design me a gear.");
    const thicker = { kind: "change", words: "make it thicker" } as const;
    assert.ok(gear !== null);
    unknown(true);
    assert.deepEqual(await onDesignWord("t", gear, signal, { url }), { say: designUnknownSay, asks: { kind: "claude", words: "a gear" } });
    assert.deepEqual(seen.splice(0), ['POST /design/say {"request":"design me a gear"}']);
    unknown(false);
    assert.equal(await onDesignWord("t", gear, signal, { url }), null);
    unknown(true);
    assert.equal(await onDesignWord("t", { kind: "part", words: "make me a hook" }, signal, { url }), null);
    unknown(true);
    assert.equal(await onDesignWord("t", gear, signal, { url, unknown: "never" }), null);
    unknown(false);
    assert.equal(await onDesignWord("t", thicker, signal, { url }), null);
    assert.ok(seen.splice(0).every((one) => one.startsWith("POST /design/say")), "Claude was never asked");
    replies.push({ status: 202, json: { jarvis: true } });
    assert.equal((await onDesignWord("t", { kind: "claude", words: "a gear" }, signal, { url }))?.say, designStartedSay);
    assert.deepEqual(seen.splice(0), ['POST /design/ask {"request":"a gear"}']);
    unknown(true);
    replies.push({ status: 202, json: {} });
    assert.equal((await onDesignWord("t", gear, signal, { url, unknown: "send" }))?.say, designStartedSay);
    unknown(true);
    replies.push({ status: 202, json: {} });
    assert.equal((await onDesignWord("t", thicker, signal, { url, unknown: "send" }))?.say, designChangingSay);
    assert.deepEqual(seen.splice(0).filter((one) => !one.includes("/say")), ['POST /design/ask {"request":"a gear"}', 'POST /design/change {"request":"make it thicker"}']);
    unknown(true, false);
    assert.equal(await onDesignWord("t", thicker, signal, { url }), null, "with no design open it was never about one");
    unknown(true);
    assert.deepEqual(await onDesignWord("t", { kind: "size", words: neverMindSize }, signal, { url }), { say: designLeftSay });
    unknown(true);
    assert.equal(await onDesignWord("t", { kind: "size", words: "12 mm" }, signal, { url }), null);
  });
});

test("a refusal is said for design me, and only for that; a hub that can't be reached is too", async () => {
  await hub(async ({ url, replies }) => {
    const gear = designWordIn("Design me a gear.");
    const part = { kind: "part", words: "make me a hook" } as const;
    assert.ok(gear !== null);
    for (const [status, error, say] of [[423, "locked", designLockedSay], [409, "The hub's in guest mode", designGuestSay], [409, "A design is already being written", designBusySay], [429, "day", designDaySay]] as const) {
      replies.push({ status, json: { error } }, { status, json: { error } });
      assert.equal((await onDesignWord("t", gear, signal, { url }))?.say, say);
      assert.equal(await onDesignWord("t", part, signal, { url }), null, error);
    }
    replies.push({ status: 404, json: { error: "off" } });
    assert.equal(await onDesignWord("t", gear, signal, { url }), null);
    const gone = "http://127.0.0.1:9";
    assert.match((await onDesignWord("t", gear, signal, { url: gone }))?.say ?? "", /^I couldn't ask for the design/);
    assert.equal(await onDesignWord("t", part, signal, { url: gone }), null);
    replies.push({ status: 200, json: { did: "made", says: "Made.", shown: null } });
    assert.equal(await onDesignWord("t", part, signal, { url, parts: { fresh: async () => false } }), null, "a hub that's gone quiet isn't asked to make it");
  });
});

test("the list of parts is kept, looked at again now and then, never waited for, and a silent hub holds a maybe up for a moment at most", async () => {
  await hub(async ({ url, seen, replies }) => {
    let now = 0;
    const settled = async (count: number) => {
      while (seen.length < count) await new Promise((resolve) => setTimeout(resolve, 5));
      await new Promise((resolve) => setTimeout(resolve, 30));
    };
    const parts = createKnownParts("t", url, () => now);
    const list = (...titles: string[]) => replies.push({ status: 200, json: { parts: [...titles.map((title) => ({ id: "x", title })), { id: "bad" }, { id: "box", title: "Box", names: ["project box", 4] }] } });
    list("Spacer");
    assert.deepEqual(parts.titles(), [], "it answers at once with what it has");
    await settled(1);
    assert.deepEqual([parts.titles(), seen], [["Spacer", "Box", "project box"], ["GET /design/ready"]]);
    now += partsKeptMs - 1;
    parts.titles();
    await settled(1);
    assert.equal(seen.length, 1);
    now += 1;
    replies.push({ status: 503, json: {} });
    assert.deepEqual(parts.titles(), ["Spacer", "Box", "project box"]);
    await settled(2);
    assert.deepEqual(parts.titles(), ["Spacer", "Box", "project box"], "one bad answer doesn't lose the list");
    now += partsRetryMs;
    list("Spacer", "Hook");
    parts.titles();
    await settled(3);
    assert.deepEqual(parts.titles(), ["Spacer", "Hook", "Box", "project box"]);
    assert.equal(await parts.fresh(signal), true);
    assert.equal(seen.length, 3, "a list just read isn't read again");
    now += partsRetryMs;
    replies.push("silent");
    const began = performance.now();
    assert.equal(await parts.fresh(signal), false);
    assert.ok(performance.now() - began < partsLookMs + 1_000);
  });
});

test("he asks for the size and listens, and a bare size is his only while his own question's out", async () => {
  const { words, changed } = designer((word) => (word.kind === "part" ? asks : { say: "It's made." }));
  await inHouse(changed, async (house) => {
    const early = await house.say("Twelve.");
    assert.equal(early.claude.length, 1, "a stray twelve goes on");
    const first = await house.say("Make me a phone stand.");
    for (let round = 0; round < 200 && !first.follow; round++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual([first.said.join(" "), first.follow, first.claude], [asks.say, true, []]);
    const sized = await house.say("Um, twelve.", { follow: true });
    assert.match(sized.said.join(" "), /It's made/);
    assert.deepEqual(words.map((one) => [one.kind, one.words]), [["part", "make me a phone stand"], ["size", "twelve"]]);
    assert.equal((await house.say("Twelve.")).claude.length, 1, "it's answered once");
    await house.say("Make me a phone stand.");
    house.later(2 * 60_000 + 1);
    assert.equal((await house.say("Twelve.")).claude.length, 1, "after two minutes it's gone");
    await house.say("Make me a phone stand.");
    await house.say("What's the capital of Peru?");
    assert.equal((await house.say("Twelve.")).claude.length, 1, "asking something else drops it");
    await house.say("Make me a phone stand.");
    await house.say("What time is it?");
    assert.equal((await house.say("Twelve.")).claude.length, 1, "so does another set phrase");
    await house.say("Make me a phone stand.");
    assert.match((await house.say("Never mind.")).said.join(" "), /It's made/);
    assert.deepEqual(words.at(-1), { kind: "size", words: neverMindSize });
  });
});

const three = ["How long should the box be inside?", "How wide should it be inside?", "How deep should it be inside?"];
const boxed = () => {
  let left = [...three];
  return designer((word) => {
    if (word.kind === "part") left = [...three];
    else if (word.words === guessRestSize) left = [];
    else if (word.words !== "900") left.shift();
    return left.length === 0 ? { say: "It's made." } : { say: left[0], asks: { kind: "size" } };
  });
};

test("three questions run in a row, each listened for, and one that's out of range is asked again", async () => {
  const { words, changed } = boxed();
  await inHouse(changed, async (house) => {
    const heard: [string, boolean, number][] = [];
    for (const [at, said] of ["Make me a box.", "Eighty.", "900", "50 mm", "Three."].entries()) {
      const turn = await house.say(said, at === 0 ? {} : { follow: true });
      for (let round = 0; round < 40 && !turn.follow; round++) await new Promise((resolve) => setTimeout(resolve, 5));
      heard.push([turn.said.join(" "), turn.follow, turn.claude.length]);
    }
    assert.deepEqual(heard.slice(0, 4), [[three[0], true, 0], [three[1], true, 0], [three[1], true, 0], [three[2], true, 0]]);
    assert.deepEqual([heard[4][0], heard[4][2]], ["It's made.", 0]);
    assert.deepEqual(words.map((one) => one.words), ["make me a box", "eighty", "900", "50 mm", "it's 3"]);
    assert.equal((await house.say("Three.")).claude.length, 1, "the last answer closes it");
    await house.say("Make me a box.");
    await house.say("80 mm", { follow: true });
    assert.match((await house.say("Guess the rest.", { follow: true })).said.join(" "), /It's made/);
    assert.deepEqual(words.at(-1), { kind: "size", words: guessRestSize });
  });
});

test("the phone gets guess, guess the rest and never mind to tap at every question, and a tap is the answer", async () => {
  assert.deepEqual(plainAnswers(sizeAnswers), [guessSize, guessRestSize, neverMindSize], "all three fit");
  const { words, changed } = boxed();
  const offered: (readonly string[])[] = [];
  const taps = createTapAnswers({ hub: { offer: async (answers) => void offered.push(answers), clear: async () => {} } });
  await inHouse({ ...changed, tapAnswers: taps }, async (house) => {
    await house.phone("Make me a box.", "yes");
    await house.phone("80 x 50 mm", "no");
    assert.deepEqual(offered, [[...sizeAnswers], [...sizeAnswers]]);
    assert.match((await house.phone(guessRestSize, "no")).said.join(" "), /It's made/);
    assert.deepEqual(words.map((one) => one.words), ["make me a box", "80 x 50 mm", guessRestSize]);
  });
  taps.close();
});

test("a no or a guess after he's said something newer isn't an answer to the size, but a size still is", async () => {
  const { words, changed } = designer((word) => (word.kind === "part" ? asks : { say: "It's made." }));
  await inHouse({ ...changed, followUp: undefined }, async (house) => {
    for (const said of ["No.", "I don't know.", "Guess the rest.", "None."]) {
      await house.say("Make me a phone stand.");
      await house.remind();
      await house.say(said);
      assert.equal(words.at(-1)?.kind, "part", said);
    }
    await house.say("Make me a phone stand.");
    await house.remind();
    await house.say("12 mm.");
    assert.deepEqual(words.at(-1), { kind: "size", words: "12 mm" });
  });
});

test("a model that's slow to make gets one moment first, in the room only, and a quick one doesn't", async () => {
  const slow = { design: () => new Promise<DesignReply>((resolve) => setTimeout(resolve, 80, { say: "It's made." })), designSlowMs: 10 };
  const lines = async (asked: Promise<{ said: string[] }>): Promise<string> => {
    const turn = await asked;
    for (let round = 0; round < 200 && !/It's made/.test(turn.said.join(" ")); round++) await new Promise((resolve) => setTimeout(resolve, 5));
    return turn.said.join(" ");
  };
  await inHouse(slow, async (house) => {
    assert.match(await lines(house.say(spacer)), new RegExp(`${designSlowSay}.*It's made`));
    const phoned = await lines(house.phone(spacer, "yes"));
    assert.match(phoned, /It's made/);
    assert.doesNotMatch(phoned, /One moment/);
  });
  await inHouse({ ...slow, designSlowMs: 5_000 }, async (house) => assert.equal(await lines(house.say(spacer)), "It's made."));
});

test("a change he can't work out himself costs nothing until he says yes to it", async () => {
  const thicker = { kind: "change", words: "make it thicker" } as const;
  const asks = { kind: "claude", words: "make it thicker", change: true } as const;
  await hub(async ({ url, seen, replies }) => {
    replies.push({ status: 200, json: { did: "unknown", claude: true, open: true } });
    assert.deepEqual(await onDesignWord("t", thicker, signal, { url }), { say: designChangeAskSay, asks });
    assert.deepEqual(seen.splice(0), ['POST /design/say {"request":"make it thicker"}'], "asking him costs nothing");
    replies.push({ status: 202, json: { jarvis: true } });
    assert.equal((await onDesignWord("t", asks, signal, { url }))?.say, designChangingSay);
    assert.deepEqual(seen.splice(0), ['POST /design/change {"request":"make it thicker"}']);
  });
  const { words, changed } = designer((word) => (word.kind === "change" ? { say: designChangeAskSay, asks } : { say: designChangingSay }));
  const paid = () => words.splice(0).filter((one) => one.kind === "claude");
  await inHouse(changed, async (house) => {
    assert.match((await house.say("Make it thicker.")).said.join(" "), /Shall I\?/);
    assert.match((await house.say("No, thanks.")).said.join(" "), /leave it/);
    await house.say("Yes.");
    assert.deepEqual(paid(), [], "a no ends it");
    await house.say("Make it thicker.");
    assert.match((await house.say("Yes, go on.")).said.join(" "), /Changing the design/);
    assert.deepEqual(paid(), [asks], "one yes is one change");
    assert.match((await house.say("Make it thicker.")).said.join(" "), /Shall I\?/, "and the next one asks again");
    assert.deepEqual(paid(), []);
  });
  assert.deepEqual(designAnswerIn("yes", { kind: "claude", words: "make it thicker", change: true }), { kind: "claude", words: "make it thicker", change: true });
  assert.equal(designDoes({ kind: "claude", words: "make it thicker", change: true }), 'ask Claude to change the open design: "make it thicker"');
});

test("Claude is only asked on a yes to that very question", async () => {
  const { words, changed } = designer((word) => (word.kind === "new" ? { say: designUnknownSay, asks: { kind: "claude", words: "a gear" } } : { say: designStartedSay }));
  const claude = () => words.filter((one) => one.kind === "claude").length;
  await inHouse(changed, async (house) => {
    await house.say("Yes.");
    assert.equal(claude(), 0);
    assert.match((await house.say("Design me a gear.")).said.join(" "), /Shall I\?/);
    assert.match((await house.say("No, thanks.")).said.join(" "), /leave it/);
    await house.say("Yes.");
    assert.equal(claude(), 0, "a no ends it");
    await house.say("Design me a gear.");
    await house.say("Design me a gear.");
    await house.say("Yes.", { voice: { owner: false, who: "Sam", score: 0.9 } as never });
    assert.equal(claude(), 0, "nor is somebody else's");
    await house.say("Design me a gear.");
    assert.match((await house.say("Yes, go on.")).said.join(" "), /asked for the design/);
    assert.equal(claude(), 1);
  });
  await inHouse(changed, async (house) => {
    await house.phone("Design me a gear.");
    await house.phone("Yes.", "no");
    assert.equal(claude(), 2, "his yes is the yes, so the phone doesn't ask for another");
  });
  await inHouse({ ...changed, followUp: undefined }, async (house) => {
    await house.say("Design me a gear.");
    assert.match((await house.remind()).said.join(" "), /bins/);
    await house.say("Yes.");
    assert.equal(claude(), 2, "a yes after he's said something else isn't one to this");
  });
});

test("what the hub doesn't know goes to Claude in his own words, exactly as if he'd never asked", async () => {
  await inHouse({ design: async () => null }, async (house) => {
    const turn = await house.say("Um, I need a hook for the hallway.");
    assert.deepEqual([turn.claude.length, turn.said.length > 0], [1, true]);
    assert.match(turn.claude[0], /^Um, I need a hook for the hallway\./);
  });
  const { words, changed } = designer(() => null);
  await inHouse({ ...changed, partTitles: () => [] }, async (house) => {
    await house.say(spacer);
    await house.say("make me a playlist");
    assert.deepEqual(words, [], "with no list there's nothing to ask the hub");
  });
});

test("with guests there, nothing is made and an open question is gone", async () => {
  const { words, changed } = designer(() => asks);
  await inHouse(changed, async (house) => {
    await house.say("Make me a phone stand.");
    await house.mode("guest");
    await house.say("Twelve.");
    await house.say(spacer);
    await house.say("Design me a gear.");
    assert.equal(words.length, 1);
    await house.mode("normal");
    await house.say("Twelve.");
    assert.equal(words.length, 1);
  });
  for (const [at, guest] of [undefined, { open: async () => ({ session: { ask: async () => ({ text: "Hello.", firstWordsMs: 1, totalMs: 2 }), readyMs: () => null, costUsd: () => 0, stoppedReason: () => null, close: () => {} }, notes: [] }) as never }].entries()) await inHouse({ ...changed, guest, newChat: guest?.open }, async (house) => {
    await house.say("Make me a phone stand.");
    await house.mode("guest");
    await house.mode("normal");
    assert.match((await house.say("Twelve.")).said.join(" "), /Right you are|Hello/);
    assert.equal(words.length, 2 + at, "guests coming ends it, even if nothing was said while they were here");
  });
});

test("on the phone he asks before making one, takes a size straight away, and gives Claude what the hub doesn't know", async () => {
  const { words, changed } = designer((word) => (word.kind === "part" ? asks : { say: "It's made." }));
  await inHouse(changed, async (house) => {
    await house.phone("Make me a phone stand.", "no");
    assert.equal(words.length, 0);
    await house.phone("Make me a phone stand.", "yes");
    await house.phone("12 mm", "no");
    assert.deepEqual(words.map((one) => one.kind), ["part", "size"], "the size is the answer, so no yes is asked for");
    await house.phone("Make me a phone stand.", "yes");
    await house.phone("What's the capital of Peru?");
    assert.equal((await house.phone("12 mm")).claude.length, 1);
    await house.phone("Make me a phone stand.", "yes");
    await house.phone("What time is it?");
    assert.equal((await house.phone("12 mm")).claude.length, 1, "a set phrase on the phone drops it too");
  });
  await inHouse({ design: async () => null }, async (house) => {
    assert.equal((await house.phone("Make me a phone stand.", "yes")).claude.length, 1);
  });
  assert.equal(designDoes({ kind: "part", words: "make me a hook" }), 'make "make me a hook" as a model to print');
});
