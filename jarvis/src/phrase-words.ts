import { requestIn } from "./code-words.js";

export const phrasesWords = ["what can i say", "what can i say to you", "what can i ask you", "what can i ask you to do", "what words do you know", "what code words do you know", "what are your code words", "what are the code words", "list your code words", "tell me your code words"];

export function phrasesIn(said: string): boolean {
  return phrasesWords.includes(requestIn(said));
}
