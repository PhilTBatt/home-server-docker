import assert from "node:assert/strict";
import { test } from "node:test";
import { openHouse, type House, type Turn } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();
const asked = (turn: Turn): string[] => turn.asks.filter((ask) => !/^\/(?:wall\/(?:looking|pages|sets)|mode)$/.test(ask.path) || ask.method === "POST").map((ask) => `${ask.method} ${ask.path}`);

async function inHouse(work: (house: House) => Promise<void>, more: Partial<Parameters<typeof openHouse>[0]> = {}): Promise<void> {
  const house = await openHouse({ pages, ...more });
  try {
    await work(house);
  } finally {
    await house.end();
  }
}

test("the same thing said another way is asked of the hub in the same words as the set phrase", async () => {
  await inHouse(async (house) => {
    const plain = await house.say("Turn the desk lamp on.");
    const other = await house.say("Um, stick that bloody desk lamp on, will you mate?");
    assert.deepEqual(other.asks, plain.asks);
    assert.deepEqual(other.said, plain.said);
    assert.match(other.notes, /took it as "turn the desk lamp on"/);
  });
  await inHouse(async (house) => {
    const without = await house.say("Um, stick that bloody desk lamp on, will you mate?");
    assert.deepEqual(asked(without), []);
    assert.equal(without.claude.length, 1);
  }, { loosely: false });
});

test("Claude gets what he really said, never the tidied words", async () => {
  await inHouse(async (house) => {
    const day = await house.say("Er, how's my day looking then, mate?");
    assert.equal(day.claude.length, 1);
    assert.match(day.claude[0], /Er, how's my day looking then, mate\?/);
    const taken = await house.say("Hold on to that page, will you.");
    assert.match(taken.notes, /took it as "stay on this one"/);
    assert.match(taken.claude[0], /^Hold on to that page, will you\./, "a set phrase that turned out to mean nothing just then");
    const chat = await house.say("Um, what's the bloody capital of Peru?");
    assert.match(chat.claude[0], /^Um, what's the bloody capital of Peru\?/);
  });
});

test("questions he's being asked end however he says to stop, and the answer to one is still an answer", async () => {
  for (const said of ["Right, that's enough questions, stop the quiz.", "Can we stop the quiz now please?", "Stop!"]) {
    await inHouse(async (house) => {
      await house.say("quiz me");
      const stopped = await house.say(said);
      assert.match(stopped.said.join(" "), /Quiz stopped/, said);
    });
  }
  await inHouse(async (house) => {
    await house.say("quiz me");
    const answer = await house.say("So you can turn the lights on from one place.");
    assert.doesNotMatch(answer.said.join(" "), /Quiz stopped/);
    assert.deepEqual(asked(answer), []);
  });
});

test("an answer is only an answer while something's being asked", async () => {
  await inHouse(async (house) => {
    const nothing = await house.say("Nah, leave tomorrow's on.");
    assert.doesNotMatch(nothing.notes, /took it as/);
    assert.deepEqual(asked(nothing), []);
    await house.say("Turn off my alarm.");
    const kept = await house.say("Nah, leave tomorrow's on.");
    assert.match(kept.said.join(" "), /I've left Wednesday's alarm on/);
  });
});

test("working from home is only an answer when it's been asked, so home is back", async () => {
  await inHouse(async (house) => {
    await house.say("Gaming mode.");
    assert.match((await house.say("I'm home.")).notes, /took it as "i'm back"/);
  });
});

test("yes and no to turning the alarm off are only ever plain ones", async () => {
  for (const said of ["I work tomorrow.", "Yes I do work tomorrow.", "It's on tomorrow.", "Yes it is on.", "Yes, actually no.", "Yes no."]) {
    await inHouse(async (house) => {
      await house.say("Turn off my alarm.");
      assert.equal(asked(await house.say(said)).includes("POST /morning/off"), false, said);
    });
  }
  await inHouse(async (house) => {
    await house.say("Turn off my alarm.");
    assert.ok(asked(await house.say("Yeah, go on then.")).includes("POST /morning/off"));
  });
});

test("somebody else's voice can't follow on from what Phil had done, and nor can he once Jarvis has said something else", async () => {
  await inHouse(async (house) => {
    await house.say("Add eggs to the shopping list.");
    const stranger = await house.say("No, I meant duck eggs.", { voice: { owner: false, who: null, score: 0.1 } });
    assert.deepEqual(asked(stranger), []);
  }, { changed: { voices: { other: "name" } } });
  await inHouse(async (house) => {
    await house.say("Add eggs to the shopping list.");
    const his = await house.say("No, I meant duck eggs.");
    assert.deepEqual(his.asks.map((ask) => ask.method), ["DELETE", "POST"]);
  }, { changed: { voices: { other: "name" } } });
  await inHouse(async (house) => {
    await house.say("Turn the lamp on.");
    await house.remind();
    assert.equal(asked(await house.say("And the ceiling light.")).includes("POST /lights/set"), false);
  });
});

test("while a page is being made, only the whole line ends it", async () => {
  await inHouse(async (house) => {
    await house.say("Let's make a page about trains.");
    const change = await house.say("That's it, now make it blue.");
    assert.deepEqual(change.asks.map((ask) => ask.path), ["page mode heard"]);
    for (const more of ["That's it, the title's too small.", "That's it, only try it in green."]) assert.deepEqual((await house.say(more)).asks.map((ask) => ask.path), ["page mode heard"], more);
    const done = await house.say("Right, I think that's me done.");
    assert.deepEqual(done.asks.map((ask) => ask.path), ["page mode done"]);
  });
});

test("two things in one breath are both done, in order, with both said", async () => {
  await inHouse(async (house) => {
    const both = await house.say("Knock the lights off and whack the weather up on the wall.");
    assert.deepEqual(asked(both), ["POST /lights/set", "POST /wall/page"]);
    assert.match(both.said.join(" "), /The lights are off\. It's on the wall\./);
    const list = await house.say("Stick bread and butter on the shopping list and knock the lights off.");
    assert.deepEqual(list.asks.filter((ask) => ask.method === "POST").map((ask) => ask.body), [{ text: "bread" }, { text: "butter" }, { target: "lights", on: false }], "an and inside a list isn't where the two part");
  });
});

test("more than he can add at once goes to Claude whole, not without the first few", async () => {
  await inHouse(async (house) => {
    const many = await house.say("We need milk, eggs, bread, cheese, butter, ham, put them on the shopping list.");
    assert.deepEqual([asked(many), many.claude.length], [[], 1]);
    const veg = await house.say("Big potatoes, carrots, peas, corn, leeks, onions, put them on the shopping list.");
    assert.deepEqual([asked(veg), veg.claude.length], [[], 1]);
  });
});

test("a chain of set phrases is done as it always was, and the page before is the page before", async () => {
  await inHouse(async (house) => {
    assert.deepEqual(asked(await house.say("Turn the lights off and go back.")), ["POST /lights/set", "POST /wall/show/control", "POST /wall/page/back"]);
    assert.deepEqual(asked(await house.say("Can you go to the previous page?")), asked(await house.say("Previous page.")));
  });
});

test("a whole new thing after an and is that thing, not the last one with a new name", async () => {
  await inHouse(async (house) => {
    await house.say("Room to gaming.");
    const lights = await house.say("And the lights blue.");
    assert.deepEqual(lights.asks.map((ask) => ask.body), [{ target: "lights", colour: "blue" }]);
  });
});

test("never mind, in any words, stops his phone ringing", async () => {
  await inHouse(async (house) => {
    await house.say("Find my phone.");
    assert.deepEqual(asked(await house.say("It's in my pocket, never mind.")), ["POST /phone/found"]);
    await house.say("Find my phone.");
    assert.deepEqual(asked(await house.say("Never mind, it's here.")), ["POST /phone/found"]);
  });
});

test("done and something else, just after a reminder, isn't half done", async () => {
  await inHouse(async (house) => {
    await house.remind();
    assert.deepEqual(asked(await house.say("Done, turn the lights off.")), []);
    assert.deepEqual(asked(await house.say("I'm done in.")), []);
  });
});

test("a light he turned on or off can be undone", async () => {
  await inHouse(async (house) => {
    await house.say("Desk lamp on.");
    const undone = await house.say("Actually, scrap that.");
    assert.deepEqual(undone.asks.map((ask) => ask.body), [{ target: "desk lamp", on: false }]);
  });
});

test("stop on his phone stops the robot and the door as well, and nothing else is guessed at from there", async () => {
  await inHouse(async (house) => {
    house.hub.driving = true;
    house.hub.doorMoving = true;
    const stopped = await house.phone("Whoa, stop!");
    assert.ok(asked(stopped).includes("POST /drive/stop") && asked(stopped).includes("POST /door/stop"));
    assert.equal(house.hub.driving, false);
    const loose = await house.phone("Stick the bloody lights on, would you?");
    assert.equal(asked(loose).includes("POST /lights/set"), false);
  });
});
