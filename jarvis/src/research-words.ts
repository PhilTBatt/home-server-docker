import { requestIn } from "./code-words.js";

export type ResearchWord = { kind: "findings" };

export const findingsWords = ["what did you find", "what did you find out", "what have you found", "what have you found out", "what did the research find", "what did the research say", "how's the research going", "how is the research going", "how's the research", "is the research done", "is the research finished", "has the research finished", "is the research ready"];

export function researchWordIn(said: string): ResearchWord | null {
  const request = requestIn(said).replace(/ (?:so far|then|yet)$/, "");
  return findingsWords.includes(request) ? { kind: "findings" } : null;
}
