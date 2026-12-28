import type { Box3 } from "./snap.js";

export type Answer = "fine" | "problem" | "unknown";
export type Group = "made" | "print" | "fit" | "stand" | "snap" | "cost" | "moves";
export type Check = { id: string; group: Group; answer: Answer; say: string; parts: string[]; at: Box3 | null; lookUp?: string };
export type Summary = { problems: number; unknown: number; fine: number; words: string };

export const groupNames: Readonly<Record<Group, string>> = { made: "Can it be made", print: "Will it print", fit: "Will it fit", stand: "Will it stand", snap: "Will it snap", cost: "How long and how much", moves: "Does it move" };
export const groupOrder: readonly Group[] = ["made", "print", "fit", "stand", "snap", "moves", "cost"];

export function madeChecks(problems: readonly { id: string; problem: string }[]): Check[] {
  return problems.map((one) => ({ id: `made-${one.id}`, group: "made", answer: "problem", say: one.problem, parts: [one.id], at: null }));
}

export function summaryOf(checks: readonly Check[]): Summary {
  const judged = checks.filter((one) => one.group !== "cost");
  const problems = judged.filter((one) => one.answer === "problem").length;
  const unknown = judged.filter((one) => one.answer === "unknown").length;
  const fine = judged.filter((one) => one.answer === "fine").length;
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const words = judged.length === 0 ? "Nothing to check yet" : problems > 0 ? `${count(problems, "problem")}${unknown > 0 ? `, ${unknown} can't tell` : ""}` : unknown > 0 ? `${unknown} can't tell${fine > 0 ? ", the rest fine" : ""}` : "Everything checked is fine";
  return { problems, unknown, fine, words };
}
