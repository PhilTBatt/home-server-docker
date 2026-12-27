import { walkNextWords } from "./build-walk.js";
import { requestIn } from "./code-words.js";

export const benchLooks = ["step", "board", "part", "where", "why", "see", "piece"] as const;
export type BenchLook = (typeof benchLooks)[number];
export type BenchAsk = "point" | BenchLook;
export const askedUnseen: readonly BenchAsk[] = ["point", "step", "see", "board"];
export type BenchWord = { kind: "wait" } | { kind: "carry on" } | { kind: "ask"; ask: BenchAsk } | { kind: "done" } | { kind: "dropped" };

export const waitWords = ["hang on", "hang on a minute", "hang on a second", "hang on a sec", "hang on a moment", "hold on", "hold on a minute", "hold on a second", "hold on a sec", "hold on a moment", "wait", "wait for me", "wait a minute", "wait a second", "wait a sec", "wait a moment", "wait there", "give me a minute", "give me a second", "give me a sec", "give me a moment", "one second", "one sec", "one moment", "one minute", "just a second", "just a sec", "just a minute", "just a moment", "a second", "a minute", "not so fast", "slow down", "you're going too fast", "don't move on", "don't move on yet", "stop moving on", "stop moving on by yourself", "i'm not ready", "i'm not ready yet", "not yet"];
export const carryOnWords = ["carry on", "go on", "keep going", "i'm ready", "ready", "right i'm ready", "you can carry on", "you can move on", "you can move on by yourself", "move on by yourself", "ready when you are", "let's carry on", "sorted", "it's sorted", "that's sorted", "all sorted", "it's all sorted", "that's all sorted", "i've sorted it", "it's fixed", "that's fixed", "i've fixed it", "fixed it", "i've put it right"];
export const pointWords = ["is it this one", "this one", "is this the one", "is this the right one", "is it this", "is this it", "is this the hole", "is this the right hole", "is it this hole", "this hole", "is it here", "is it in here", "does it go here", "does it go in here", "does this go here", "does this go in here", "in here", "right here", "this one here", "is it this one here", "which hole is this", "what hole is this", "which hole am i on", "which hole am i pointing at", "what am i pointing at"];
export const stepWords = ["is that right", "is this right", "is it right", "have i got that right", "have i got it right", "have i got this right", "did i get that right", "did i do that right", "have i done that right", "have i done it right", "does that look right", "does this look right", "does it look right", "how does that look", "how's that look", "how's that", "is that in the right place", "is that in the right hole", "is that in right", "is that the right way round", "is it the right way round", "is this the right way round", "check that", "check that one", "check this one", "check this step", "check that step", "check it"];
export const seeWords = ["can you see it", "can you see that", "can you see this", "can you see the board", "can you see my board", "can you see what i'm doing", "can you see all right", "can you see okay", "can you see"];
export const boardWords = ["check the whole board", "check the whole thing", "check the board", "check my board", "check the wiring", "check my wiring", "check everything", "check all of it", "check it all", "check the lot", "look at the whole board", "have a look at the whole board", "look at the whole thing", "is the whole board right", "is my wiring right", "is the wiring right", "is it all right so far"];
export const partWords = ["what's this part", "what is this part", "what part is this", "which part is this", "what's this bit", "what is this bit", "what's this", "what is this", "what's this one", "what is this one", "what's this thing", "what am i holding", "what have i got here", "what's this i'm holding"];
export const pieceWords = ["which piece is this", "what piece is this", "what's this piece", "what is this piece", "which one is this", "which bit is this"];
export const whereWords = ["where does this go", "where does this one go", "where does this part go", "where does this bit go", "where does this piece go", "where does this wire go", "where's this go", "where's this one go", "where do i put this", "where do i put this one", "where should this go", "where should i put this", "where would this go", "where do these go"];
export const whyDeadWords = ["why isn't it lighting up", "why is it not lighting up", "why won't it light up", "why won't it light", "why isn't it lit", "why isn't the light on", "why isn't the led lighting up", "why won't the led light up", "why isn't it working", "why is it not working", "why won't it work", "why doesn't it work", "why isn't this working", "why doesn't this work", "why is nothing happening", "why isn't anything happening", "it's not working", "it isn't working", "it doesn't work", "it won't work", "it's not lighting up", "it isn't lighting up", "it won't light up", "it's not lit", "the led isn't lighting up", "the led's not lighting up", "the light isn't on", "the light's not on", "nothing's happening", "nothing is happening", "nothing happens", "nothing happened"];
export const doneWords = ["done", "done that", "done it", "that's done", "that is done", "that one's done", "that's that done", "it's done", "that's in", "it's in", "that one's in", "that's in now", "it's in now", "i've done that", "i've done it", "i've done that one", "i've done this one", "i've put it in", "i've put that in", "i've got it in", "got it in", "finished that one", "finished that", "i've finished that one", "next", "next one", "what's next", "that's gone in", "it's gone in", "that's in there", "it's in there"];
export const droppedWords = ["i've dropped it", "i dropped it", "i've just dropped it", "i've dropped one", "i've dropped that", "i've dropped the wire", "i've dropped the part", "i've lost it", "i lost it", "i've lost the wire", "i've lost the part", "i've lost one", "it's gone on the floor", "it's on the floor", "it's fallen on the floor", "it's fallen out", "it fell out", "it's pinged off", "i can't find it"];

const lists: readonly (readonly [readonly string[], BenchWord])[] = [
  [waitWords, { kind: "wait" }],
  [carryOnWords, { kind: "carry on" }],
  [pointWords, { kind: "ask", ask: "point" }],
  [stepWords, { kind: "ask", ask: "step" }],
  [seeWords, { kind: "ask", ask: "see" }],
  [boardWords, { kind: "ask", ask: "board" }],
  [partWords, { kind: "ask", ask: "part" }],
  [pieceWords, { kind: "ask", ask: "piece" }],
  [whereWords, { kind: "ask", ask: "where" }],
  [whyDeadWords, { kind: "ask", ask: "why" }],
  [doneWords, { kind: "done" }],
  [droppedWords, { kind: "dropped" }],
];
const byWords: ReadonlyMap<string, BenchWord> = new Map(lists.flatMap(([words, word]) => words.map((one) => [requestIn(one), word] as const)));

const leading = /^(?:right|yep|yeah|yup|yes|there|so|oops|whoa|got it|found it|hang on|hold on|wait) /;
const isNext = (words: string): boolean => byWords.get(words)?.kind === "done" || walkNextWords.includes(words);

export function benchWordIn(said: string): BenchWord | null {
  const request = requestIn(said);
  for (let left = request; ; ) {
    const known = byWords.get(left);
    if (known !== undefined) return known;
    if (left !== request && isNext(left)) return { kind: "done" };
    if (doneWords.some((words) => left.startsWith(`${words} `) && isNext(left.slice(words.length + 1)))) return { kind: "done" };
    const rest = left.replace(leading, "");
    if (rest === left) return null;
    left = rest;
  }
}

const askDoes: Readonly<Record<BenchAsk, string>> = {
  point: "say which hole your finger's on",
  step: "look at the step you've just done",
  board: "look over the whole board",
  part: "look at what you're holding and say what it is",
  piece: "look at the piece you're holding and say which one it is",
  where: "look at what you're holding and say where it goes",
  why: "look at the board and say why it isn't working",
  see: "say whether I can see the board",
};

export function benchDoes(word: BenchWord): string {
  if (word.kind === "ask") return askDoes[word.ask];
  if (word.kind === "wait") return "wait for you before moving on";
  if (word.kind === "carry on") return "move on by myself again";
  if (word.kind === "done") return "go to the next step";
  return "wait while you find it";
}
