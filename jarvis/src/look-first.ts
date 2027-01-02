import type { AgentSession, AnswerListener } from "./agent.js";
import { answersNothing, refusesIn, refusesToDoIn } from "./cant-do.js";
import { toolSearch } from "./hub-tools.js";
import { brainToolNames } from "./look-up-tool.js";
import type { Answer, AnswerStats } from "./timing.js";

export const judgedSentences = 2;
export const lookingFirstNote = "he was about to say he can't without looking, so his code sent him to look first";

const refusals = [
  "i can't",
  "i cannot",
  "i'm not able to",
  "i am not able to",
  "i'm unable to",
  "i am unable to",
  "i don't have a way",
  "i don't have any way",
  "i don't have a tool",
  "i don't have any tool",
  "i don't have access",
  "i don't have any access",
  "there's no way for me",
  "that's not something i can",
];
const leadIns = ["no", "sorry", "i'm sorry", "i'm afraid", "i'm afraid not", "unfortunately", "unfortunately not", "apologies", "my apologies"];
const fillers = ["sir", "phil", "but", "that"];
const leadIn = new RegExp(`^(?:${[...leadIns].sort((one, two) => two.length - one.length).join("|")})(?![\\p{L}'])(?:[,\\s]+(?:${fillers.join("|")})(?![\\p{L}']))*[,.!\\s]*`, "u");
const sentenceEnd = /[.!?]\s+/;
const notHis = /\[\[[\s\S]*?(?:\]\]|$)|"[^"]*(?:"|$)|“[^”]*(?:”|$)/g;

export type DenialHold = { push(delta: string): string; end(): { denied: boolean; held: string }; reset(): void };

function plain(text: string): string {
  return text.toLowerCase().replace(/’/g, "'").replace(/\s/g, " ");
}

function hisWords(text: string): string {
  return text.replace(notHis, (part) => "~".repeat(part.length));
}

function onlyLeadIn(sentence: string): boolean {
  const words = plain(sentence).trim();
  return leadIn.exec(words)?.[0] === words;
}

function heldFrom(sentence: string): number {
  const words = plain(sentence);
  const start = words.length - words.trimStart().length;
  const opening = words.slice(start);
  if (refusals.some((refusal) => words.includes(refusal))) return start;
  if (leadIns.some((lead) => lead.startsWith(opening))) return start;
  const lead = leadIn.exec(opening)?.[0];
  if (lead !== undefined && [...refusals, ...fillers].some((next) => next.startsWith(opening.slice(lead.length)))) return start;
  for (const found of words.matchAll(/(?<![\p{L}\p{N}'])[it]/gu)) {
    const tail = words.slice(found.index);
    if (refusals.some((refusal) => refusal.startsWith(tail))) return found.index;
  }
  return words.length;
}

export function createDenialHold(): DenialHold {
  let text = "";
  let released = 0;
  let start = 0;
  let judged = 0;
  let kept: number | null = null;
  let denied = false;
  let answered = false;

  const release = (to: number): string => {
    const given = text.slice(released, Math.max(released, to));
    released = Math.max(released, to);
    return given;
  };

  const refuses = (sentence: string) => (answered ? refusesToDoIn(sentence) : refusesIn(sentence));

  return {
    push(delta) {
      text += delta;
      if (denied) return "";
      while (judged < judgedSentences) {
        const rest = hisWords(text).slice(start);
        const end = sentenceEnd.exec(rest);
        if (end === null) {
          const from = heldFrom(rest);
          return release(rest.slice(0, from).trim() === "" ? (kept ?? start) : start + from);
        }
        const sentence = rest.slice(0, end.index + end[0].length);
        if (refuses(sentence)) {
          denied = true;
          return release(kept ?? start);
        }
        kept = onlyLeadIn(sentence) ? (kept ?? start) : null;
        answered ||= kept === null && !answersNothing(sentence);
        start += sentence.length;
        judged++;
      }
      return release(text.length);
    },
    end() {
      if (!denied && judged < judgedSentences) denied = refuses(hisWords(text).slice(start));
      return { denied, held: release(text.length) };
    },
    reset() {
      text = "";
      released = start = judged = 0;
      kept = null;
      denied = answered = false;
    },
  };
}

export function looksWith(tool: string): boolean {
  return !brainToolNames.includes(tool);
}

export function lookFirstQuestion(heard: string): string {
  const already = heard.trim() === "" ? "He has heard none of that answer." : `All he has heard of that answer is "${heard.trim().replace(/"/g, "'")}", so carry on from there and never say it again.`;
  return `[From your own code: you were about to tell Phil you can't, without looking at your tools first. ${already} Look for a tool that does what he asked or reads what you said you can't see, with ${toolSearch} if you have it, and if there is one, use it as you always would, asking him wherever it needs his yes. If there isn't one, or one of your rules is why, say so in a sentence, with no reason or place you haven't checked, and the command if one of the few you may give for the server does it. If what he asked has nothing to do with a tool, just answer him, kindly if he's tired or worried. Don't mention this note.]`;
}

function added(one: number | null, two: number | null): number | null {
  return one === null || two === null ? null : one + two;
}

function bothStats(one: AnswerStats, two: AnswerStats): AnswerStats {
  return {
    rounds: one.rounds + two.rounds,
    toolUses: one.toolUses + two.toolUses,
    inputTokens: one.inputTokens + two.inputTokens,
    cacheWriteTokens: one.cacheWriteTokens + two.cacheWriteTokens,
    cacheReadTokens: one.cacheReadTokens + two.cacheReadTokens,
    outputTokens: one.outputTokens + two.outputTokens,
    costUsd: added(one.costUsd, two.costUsd),
    earlierThinkingBlocks: one.earlierThinkingBlocks,
    recovered: one.recovered || two.recovered,
    largestRequestTokens: one.largestRequestTokens === null || two.largestRequestTokens === null ? null : Math.max(one.largestRequestTokens, two.largestRequestTokens),
    lastRequestTokens: two.lastRequestTokens,
    refusedTools: [...one.refusedTools, ...two.refusedTools],
    spokeFirst: one.spokeFirst ?? two.spokeFirst,
    retried: one.retried === null || two.retried === null ? null : one.retried || two.retried,
    lookedFirst: true,
  };
}

export async function askLookingFirst(session: Pick<AgentSession, "ask" | "stoppedReason">, question: string, listener: AnswerListener, again: () => void = () => {}): Promise<Answer> {
  const hold = createDenialHold();
  let looked = false;
  let streamed = false;
  let heard = "";
  let dropped = "";
  const give = (text: string) => {
    if (text === "") return;
    heard += text;
    listener.text?.(text);
  };
  const over = (then: (() => void) | undefined) => () => {
    hold.reset();
    heard = "";
    dropped = "";
    streamed = false;
    then?.();
  };
  const first = await session.ask(question, {
    ...listener,
    text: (delta) => {
      streamed = true;
      give(looked ? delta : hold.push(delta));
    },
    tool: (name, input) => {
      const { denied, held } = hold.end();
      if (denied) dropped = held;
      else give(held);
      hold.reset();
      looked ||= looksWith(name);
      listener.tool?.(name, input);
    },
    restart: over(listener.restart),
    retry: over(listener.retry),
  });
  const last = streamed ? hold.end() : { denied: refusesIn(hisWords(first.text)), held: "" };
  if (looked || !last.denied || listener.readsOnly?.() === true || session.stoppedReason() !== null) {
    give(heard.trim() === "" && last.held.trim() === "" ? dropped : last.held);
    return first;
  }
  again();
  const from = performance.now();
  const before = heard;
  let begun = false;
  let spoke = false;
  let acted = false;
  const say = (text: string) => {
    if (!spoke && text.trim() === "") return;
    const joined = !spoke && heard !== "" && !/\s$/.test(heard) && !/^\s/.test(text) ? ` ${text}` : text;
    begun = spoke = true;
    give(joined);
  };
  const anew = (then: (() => void) | undefined) => () => {
    heard = "";
    spoke = false;
    then?.();
    give(before);
  };
  const unchanged = (tookMs: number): Answer => {
    give(last.held);
    const totalMs = first.totalMs + tookMs;
    return { ...first, totalMs, firstWordsMs: before.trim() === "" ? totalMs : first.firstWordsMs, ...(first.stats === undefined ? {} : { stats: { ...first.stats, lookedFirst: true as const } }) };
  };
  let second: Answer;
  try {
    second = await session.ask(lookFirstQuestion(before), {
      ...listener,
      text: say,
      tool: (name, input) => {
        begun = true;
        acted ||= looksWith(name) && name !== toolSearch;
        listener.tool?.(name, input);
      },
      restart: anew(listener.restart),
      retry: anew(listener.retry),
    });
  } catch (error) {
    if (begun || session.stoppedReason() !== null) throw error;
    return unchanged(performance.now() - from);
  }
  const stats = first.stats === undefined || second.stats === undefined ? second.stats : bothStats(first.stats, second.stats);
  if (!acted && !spoke && second.text.trim() === "") {
    const answer = unchanged(second.totalMs);
    return stats === undefined ? answer : { ...answer, stats };
  }
  if (streamed && !spoke) say(second.text);
  return {
    text: second.text,
    firstWordsMs: before.trim() !== "" ? first.firstWordsMs : second.firstWordsMs === null ? null : first.totalMs + second.firstWordsMs,
    totalMs: first.totalMs + second.totalMs,
    ...(stats === undefined ? {} : { stats }),
  };
}
