import { requestIn } from "./code-words.js";

export type LessonWord = { kind: "lesson"; lesson: number; step: number; wall?: true };

export const lessonWords = ["take me to the workshop and show me lesson 3 of electronics on step 4", "show me lesson 3 step 4", "take me to step four of lesson three", "open electronics lesson 7", "show me the third lesson", "show me step 2 of the breadboard lesson", "put lesson 9 on the wall", "start lesson one"];

const ones = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const teens = ["ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const onesth = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
const teensth = ["tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth"];
const counted = [...ones, ...teens, "twenty", ...ones.map((one) => `twenty ${one}`), "thirty"];
const ordered = [...onesth, ...teensth, "twentieth", ...onesth.map((one) => `twenty ${one}`), "thirtieth"];
const numbers = new Map<string, number>([counted, ordered].flatMap((words) => words.map((word, index) => [word, index + 1] as const)));
const names: readonly (readonly [number, readonly string[]])[] = [
  [1, ["loop", "resistor", "resistors"]],
  [2, ["volts amps and ohms", "volts", "ohms", "ohm's law", "ohms law"]],
  [3, ["breadboard", "breadboards"]],
  [4, ["buttons", "button", "pull up"]],
  [5, ["capacitors", "capacitor"]],
  [6, ["transistor", "transistors"]],
  [7, ["pico"]],
  [8, ["several buttons"]],
  [9, ["addressable lights", "light strip", "led strip"]],
  [10, ["power for a strip", "strip power"]],
  [11, ["button pad"]],
  [12, ["room lights"]],
  [13, ["motion glove", "glove"]],
  [14, ["room board"]],
  [15, ["filament box board", "filament box"]],
  [16, ["door board"]],
  [17, ["window board"]],
  [18, ["doorway board"]],
  [19, ["shortcut pad"]],
  [20, ["controller"]],
  [21, ["room box"]],
];
export const lessonNames: ReadonlyMap<string, number> = new Map(names.flatMap(([lesson, list]) => list.map((name) => [name, lesson] as const)));

const longest = (words: Iterable<string>): string => [...words].sort((one, other) => other.length - one.length).join("|");
const number = `(${longest(counted)}|[0-9]{1,2})`;
const order = `(${longest(ordered)}|[0-9]{1,2}(?:st|nd|rd|th))`;
const name = `(${longest(lessonNames.keys())})`;
const heardAs: Readonly<Record<string, number>> = { for: 4, to: 2, too: 2, won: 1 };
const stepSaid = [new RegExp(`\\b${order} step\\b`), new RegExp(`\\bsteps? (?:number )?${number}(?= |$)`), /\bstep (for|to|too|won)(?= (?:of|in|on|from) |$)/];
const lessonSaid = [new RegExp(`\\blesson (?:number )?${number}(?= |$)`), new RegExp(`\\b${order} lesson\\b`), /\blesson (for|to|too|won)(?= (?:of|in|on|at|step) |$)/];
const lessonNamed = [new RegExp(`\\b${name} lesson\\b`), new RegExp(`(?<!\\ba )\\blesson (?:on|about|called) (?:the |a )?${name}(?= |$)`)];
const wallSaid = /\bon (?:the |my )?(?:wall|tv|telly|projector|(?:big )?screen)\b/;
const doing = new Set(["take", "show", "go", "jump", "open", "start", "bring", "put", "pull", "load", "get", "see", "do", "try", "skip", "switch", "begin", "give", "run", "look", "walk", "guide"]);
const chatting = /^like\b|\bskip\b(?! (?:to|ahead|on|over|straight|back)\b)/;
const about = /\b(?:i|we|you)\b/;
const wanting = /^(?:(?:i|we) (?:want|wanna|would like)|i'd (?:like|love)|(?:can|could) (?:i|we)) /;
const seeing = /\b(?:can|could|do) you see\b/i;
const between = new Set(["me", "us", "to", "the", "a", "my", "into", "in", "on", "at", "of", "from", "for", "with", "and", "then", "over", "up", "back", "straight", "through", "let's", "lets", "let", "can", "could", "you", "i", "we", "want", "wanna", "like", "i'd", "love", "would", "say", "um", "uh", "er", "like", "maybe", "please", "just", "now", "here", "it", "page", "studio", "course", "lessons", "everyone", "everybody", "them", "guys", "right", "so", "okay", "ok", "jarvis", "him", "her", "mate", "mates", "friend", "friends", "mum", "dad", "all", "have", "again", "example"]);
const places = new Set(["workshop", "work", "shop", "workbench", "bench", "circuit", "circuits", "electronics", "electronic"]);
const mostWords = 200;

function numberOf(word: string): number {
  return heardAs[word] ?? numbers.get(word) ?? Number.parseInt(word, 10);
}

function takeOut(words: string, ways: readonly RegExp[], valueOf: (word: string) => number): { value: number; rest: string } | null {
  for (const way of ways) {
    const found = way.exec(words);
    if (found !== null) return { value: valueOf(found[1] as string), rest: `${words.slice(0, found.index)} ${words.slice(found.index + found[0].length)}`.replace(/ {2,}/g, " ").trim() };
  }
  return null;
}

export function lessonWordIn(said: string): LessonWord | null {
  const request = requestIn(said);
  if (request.length > mostWords || !/\blesson\b/.test(request)) return null;
  const plain = request.replace(/\b(?:electronics?|circuits?) (?=lesson\b)/g, "");
  const step = takeOut(plain, stepSaid, numberOf);
  const without = step?.rest ?? plain;
  const lesson = takeOut(without, lessonSaid, numberOf) ?? takeOut(without, lessonNamed, (word) => lessonNames.get(word) as number);
  if (lesson === null || lesson.value < 1 || (step !== null && step.value < 1)) return null;
  if (chatting.test(lesson.rest) || seeing.test(said) || (about.test(lesson.rest) && !wanting.test(lesson.rest))) return null;
  const wall = wallSaid.test(lesson.rest);
  const left = lesson.rest.replace(wallSaid, " ").split(" ").filter((word) => word !== "");
  if (!left.every((word) => doing.has(word) || between.has(word) || places.has(word))) return null;
  if (step === null && !request.split(" ").some((word) => doing.has(word) || places.has(word))) return null;
  return { kind: "lesson", lesson: lesson.value, step: step?.value ?? 1, ...(wall ? { wall: true as const } : {}) };
}

export function lessonDoes({ lesson, step }: LessonWord, phone: boolean): string {
  return `open lesson ${lesson} at step ${step} on ${phone ? "your phone" : "the wall"}`;
}
