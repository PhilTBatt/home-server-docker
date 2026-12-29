import assert from "node:assert/strict";
import { test } from "node:test";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();

async function opened(...said: string[]): Promise<string[]> {
  const house = await openHouse({ pages });
  try {
    let found: string[] = [];
    for (const words of said) {
      const turn = await house.say(words);
      found = turn.asks.filter((ask) => ask.method === "POST" && /^\/wall\/(?:page|pin)$/.test(ask.path)).map((ask) => { const { page, how, seconds } = ask.body as { page?: string; how?: string; seconds?: number }; return [page, how, seconds].filter((one) => one !== undefined).join(" "); });
    }
    return found;
  } finally {
    await house.end();
  }
}

const each = async (lines: Readonly<Record<string, string[]>>): Promise<void> => {
  for (const [said, want] of Object.entries(lines)) assert.deepEqual(await opened(...said.split(" | ")), want, said);
};

test("the tab he means opens, not the page next door", async () => {
  await each({
    "I want to see every deal there is.": ["everydeal"],
    "What's the weather like this week, stick it on the wall.": ["week"],
    "Show me tonight's weather, no, tomorrow's.": ["tomorrow"],
    "Show me the weather. | Actually the whole week, show me the week's weather.": ["week"],
    "Show me the weather. | The tonight one.": ["tonight"],
    "When's the next train? | And that one on the map.": ["trainmap"],
  });
});

test("a page for a while opens however he says show", async () => {
  await each({ "Show us the weather for a minute.": ["weather 60"], "Show us the printer for 2 minutes.": ["printer 120"] });
});

test("a page asked for in other words, or with the question first, opens", async () => {
  await each({
    "How do you think, show me.": ["thinks"],
    "What can you make? Show me.": ["makeme"],
    "Show me the stuff I shared.": ["shared"],
    "Bring the road map up.": ["roadmap"],
    "Put up the page about how you work.": ["how"],
    "Bring up the blocked stuff.": ["blocked"],
    "Show me the city being built.": ["growth"],
  });
});

test("words that only sound like a page open nothing", async () => {
  await each({
    "What's blocked my nose?": [],
    "Is the road blocked?": [],
    "Run a diagnostic on the car.": [],
    "Don't run diagnostics.": [],
    "I'm playing up.": [],
    "How do you make a pancake, show me.": [],
    "What do I have to remember to buy?": [],
    "Show me where the train station is.": [],
    "Take me to the airport.": [],
    "Leave the heating up half an hour.": [],
    "Put my shows on.": [],
  });
});
