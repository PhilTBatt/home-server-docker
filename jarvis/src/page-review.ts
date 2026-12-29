import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

export type ReviewWord = "start" | "next" | "finished" | "needs work" | "bin" | "unbin";
export type PageReviewWords = { wordIn(said: string): ReviewWord | null; act(word: ReviewWord, signal: AbortSignal): Promise<CodeWordReply> };

export const reviewWords: Readonly<Record<ReviewWord, readonly string[]>> = {
  start: ["review the pages", "start the page review", "start reviewing the pages"],
  next: ["next page to review", "next one to review", "the next page to review", "the next one to review"],
  finished: ["this one's finished", "this one is finished", "this page is finished", "this page's finished"],
  "needs work": ["this one needs work", "this page needs work"],
  bin: ["bin this page", "bin this one"],
  unbin: ["bring that page back", "un-bin that page", "unbin that page", "un bin that page"],
};
export const reviewWholeOnly: readonly string[] = ["this one's finished", "this one is finished", "this one needs work", "bin this one"];

export const reviewOffNote = "page review goes on the wall, which is off in the hub until it has WALL_TOKEN in api/.env, so set that and restart the hub";
export const reviewHubOffNote = "the page review is kept on the hub, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh";
export const reviewGuestSay = "The hub's in guest mode, so the page review waits.";
export const reviewPhoneSay = "Sort pages from Page review in the app: it shows which page is up.";
export const reviewNoneLeftSay = "Every page that can be shown is sorted.";
export const reviewNoPageSay = "No page is up, so I don't know which one you mean.";
export const reviewCantSortSay = "That page is one of Claude's cards, so it can't be sorted.";
export const reviewNotBinnedSay = "No binned page is up. Bring one back from Page review on your phone.";
export const reviewNeverBinnedSay = "The map of maps can't be binned. The others would never find their way.";
const hubReviewOff = "Page review is switched off";
const problems: Readonly<Record<ReviewWord, string>> = { start: "I couldn't start the page review.", next: "I couldn't show the next page.", finished: "I couldn't sort that page.", "needs work": "I couldn't sort that page.", bin: "I couldn't bin that page.", unbin: "I couldn't bring that page back." };
const piles: Readonly<Record<"finished" | "needs work" | "bin", string>> = { finished: "finished", "needs work": "needs work", bin: "binned" };

function plain(words: string): string {
  return words.replace(/-/g, " ");
}

function wordAlone(said: string, whole: boolean): ReviewWord | null {
  const request = plain(requestIn(said));
  for (const word of Object.keys(reviewWords) as ReviewWord[]) if (reviewWords[word].some((one) => (whole || !reviewWholeOnly.includes(one)) && plain(one) === request)) return word;
  return null;
}

export function reviewWordIn(said: string): ReviewWord | null {
  if (/\?\s*$/.test(said)) return null;
  const whole = wordAlone(said, true);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null || /\?\s*$/.test(last) ? null : wordAlone(last, false);
}

export const reviewTokenSay = "The hub can't tell me from Claude Code, so it won't let me sort pages yet.";
export const reviewTokenNote = "Jarvis needs his own token for this: set JARVIS_API_TOKEN in api/.env, as \"Jarvis's own token\" in README.md says, then rebuild the hub and restart him";

export function titleIn(fields: Record<string, unknown>): string | null {
  const title = fields.title;
  return typeof title === "string" && /^[A-Za-z0-9 ,.'?&-]{1,60}$/.test(title) ? title : null;
}

export function pageReviewWords(options: { token: string | null; url?: string }): PageReviewWords {
  const url = options.url ?? hubApiUrl;
  const post = (token: string, path: string, body: unknown, signal: AbortSignal) => hubAsk(path, { method: "POST", body: JSON.stringify(body), headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" } }, signal, url);
  return {
    wordIn: reviewWordIn,
    async act(word, signal) {
      if (options.token === null) return { say: failed(problems[word], hubToolsOffWhy), note: reviewHubOffNote };
      try {
        const { status, fields } = word === "start" || word === "next" ? await post(options.token, "/page-review/show", { step: "next unsorted" }, signal) : word === "unbin" ? await post(options.token, "/page-review/unbin", {}, signal) : await post(options.token, "/page-review/pile", { pile: piles[word] }, signal);
        if (status === 404 && typeof fields.error === "string" && fields.error.startsWith(hubReviewOff)) return { say: failed(problems[word], offInHubWhy), note: reviewOffNote };
        if (status === 403 && typeof fields.error === "string" && fields.error.includes("guest mode")) return { say: reviewGuestSay };
        if (status === 403 && typeof fields.error === "string" && fields.error.includes("JARVIS_API_TOKEN")) return { say: reviewTokenSay, note: reviewTokenNote };
        if (status === 409 && fields.why === "none unsorted") return { say: reviewNoneLeftSay };
        if (status === 409 && fields.why === "no page") return { say: reviewNoPageSay };
        if (status === 409 && fields.why === "can't sort") return { say: reviewCantSortSay };
        if (status === 409 && fields.why === "not binned") return { say: reviewNotBinnedSay };
        if (status === 409 && fields.why === "never binned") return { say: reviewNeverBinnedSay };
        const title = titleIn(fields);
        if (status !== 200 || title === null) return { say: failed(problems[word], status === 200 ? hubOddWhy : hubErrorWhy), note: status === 200 ? "the hub's reply had no page title" : `the hub said: ${errorOf(fields, status)}` };
        if (word === "start") return { say: `Page review. First up: ${title}.` };
        if (word === "next") return { say: `Next: ${title}.` };
        if (word === "finished") return { say: `${title}: finished.` };
        if (word === "needs work") return { say: `${title}: needs work. Type the note on your phone.` };
        if (word === "bin") return { say: `Binned: ${title}. Say bring that page back to undo it.` };
        return { say: `${title} is back, as not reviewed.` };
      } catch (error) {
        return { say: failed(problems[word], hubSilentWhy), note: `the hub couldn't be reached: ${reasonOf(error)}` };
      }
    },
  };
}
