import type { CodeWordReply } from "./code-words.js";

export const shortestWord = 3;
export const quotedMs = 60_000;
export const commonWords = "about after again all also and any are aren't back because been before being but can can't come could couldn't did didn't does doesn't doing don't done down each every for from get getting give going gone got had has hasn't have haven't hear heard her here hers him his how i'd i'll i'm i've into isn't it'll its just know last let like look made make many may might mine more most much must need never next not nothing now off okay once one only other our out over own please put really right said same say says see she should show since some something soon still such sure take tell than thank thanks that the their them then there these they thing things think this those time today tomorrow tonight too two under until upon use very wait want was wasn't way we'll were weren't what when where which while who whose why will with without won't would yes yesterday yet you you'll you're you've your yours".split(" ");

export function wordsIn(text: string): string[] {
  return (text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+(?:['\u2019]\p{L}+)?/gu) ?? []).map((word) => word.replace(/['\u2019]s$/u, ""));
}

export function houseWordsOf(texts: readonly string[]): ReadonlySet<string> {
  return new Set([...commonWords, ...texts].flatMap(wordsIn));
}

export function quotesHim(say: string, heard: string | null, house: ReadonlySet<string> = new Set(), names = ""): boolean {
  if (heard === null) return false;
  const named = wordsIn(names);
  const his = new Set(wordsIn(heard).filter((word) => [...word].length >= shortestWord && !house.has(word) && !named.includes(word)));
  return wordsIn(say).some((word) => his.has(word));
}

export function atHome(reply: CodeWordReply): CodeWordReply {
  return { ...reply, home: true };
}

export function naming(reply: CodeWordReply, name: string): CodeWordReply {
  return /^I (?:don't know|couldn't)\b/.test(reply.say) ? atHome(reply) : { ...reply, names: name };
}

export function staysHome(reply: CodeWordReply, heard: string | null, house?: ReadonlySet<string>): boolean {
  return reply.home ?? quotesHim(reply.say, heard, house, reply.names);
}
