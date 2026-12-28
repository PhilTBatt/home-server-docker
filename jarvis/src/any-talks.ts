import { readdirSync, readFileSync } from "node:fs";
import { doneIn, same, wordsFolder } from "./any-words.js";
import { strictPhrases } from "./loose.js";
import { idsOf, wayOfId } from "./phrase-ways.js";
import { openHouse, type House, type HouseOptions } from "./stand-in-house.js";

const talksFolder = `${wordsFolder}talks`;

export type TalkTurn = { said: string; like: string[] };
export type Talk = { title: string; turns: TalkTurn[] };
export type TurnResult = { title: string; at: number; said: string; like: string[]; fate: "right" | "claude" | "wrong"; mayLeave: boolean; did: string; wanted: string; words: string; wantedWords: string };

function readTalks(text: string): Talk[] {
  const talks: Talk[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    if (line.startsWith("# ")) {
      talks.push({ title: line.slice(2).trim(), turns: [] });
      continue;
    }
    const found = /^(.+?) => (.+)$/.exec(line);
    const talk = talks.at(-1);
    if (found === null || talk === undefined) throw new Error(`Not a turn: ${line}`);
    talk.turns.push({ said: found[1].trim(), like: found[2].split(" ; ").map((one) => one.trim()) });
  }
  return talks;
}

export function allTalks(folder = talksFolder): Talk[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith(".txt"))
    .sort()
    .flatMap((name) => readTalks(readFileSync(`${folder}/${name}`, "utf8")));
}

const forClaude = "tell me something I don't know about badgers";
const betweenMs = 15_000;
const strict = (phrase: string): boolean => idsOf(phrase).some((id) => strictPhrases.includes(id) || wayOfId(id) === "never");
const plainly = (words: string): string => words.replace(/,? sir\b/g, "").replace(/\b\d{1,2}:\d\d\b/g, "T").replace(/What I heard then was: .*/, "heard").replace(/^Last, at .*/, "Last").replace(/\ball \d+ things\b/, "all of them");
const timeless = (did: string): string => did.replace(/"(?:at|until)":"[^"]*"/g, "at").replace(/HERE when "[^"]*"/g, "HERE when").replace(/\/items\/[0-9a-f-]{8,}/g, "/items/one").replace(/"(?:alarm|reminders|morning)":(?:null|\d+),?/g, "");

async function saidTo(house: House, line: string): Promise<{ claude: boolean; did: string; words: string }> {
  house.later(betweenMs);
  const turn = await house.say(line);
  const done = doneIn(turn);
  return { claude: done.claude, did: done.claude ? "" : done.did, words: done.claude ? "" : turn.said.join(" ") };
}

export async function talkThrough(talk: Talk, options: HouseOptions): Promise<TurnResult[]> {
  const his = await openHouse(options);
  const plain = await openHouse(options);
  const results: TurnResult[] = [];
  let claudes = false;
  try {
    for (const [at, turn] of talk.turns.entries()) {
      const got = await his.alone(() => saidTo(his, turn.said));
      const wanted: { claude: boolean; did: string; words: string }[] = [];
      for (const like of turn.like) if (like !== "nothing") wanted.push(await plain.alone(() => saidTo(plain, like === "claude" ? forClaude : like)));
      if (turn.like[0] === "nothing") plain.later(betweenMs);
      const did = wanted.map((one) => one.did).filter((one) => one !== "" && !/^(?:said|nothing):/.test(one)).join(" | ");
      const words = wanted.map((one) => one.words).filter((one) => one !== "").join(" ");
      const mine = /^(?:said|nothing):/.test(got.did) ? "" : got.did;
      const claude = turn.like[0] === "claude" || wanted.some((one) => one.claude);
      const nothing = turn.like[0] === "nothing";
      const right = nothing ? mine === "" : got.claude === claude && (claude || (same(timeless(mine), timeless(did)) && same(plainly(got.words), plainly(words))));
      const left = got.claude && !claude;
      results.push({ title: talk.title, at: at + 1, said: turn.said, like: turn.like, fate: right ? "right" : left ? "claude" : "wrong", mayLeave: left && (claudes || turn.like.some(strict)), did: got.claude ? "Claude" : got.did, wanted: claude ? "Claude" : did, words: got.words, wantedWords: words });
      claudes = got.claude && !nothing;
    }
  } finally {
    await plain.end();
    await his.end();
  }
  return results;
}
