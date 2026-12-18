import { londonStamp } from "./code-words.js";
import { hiddenCharacters } from "./look-up.js";
import type { Mode } from "./modes.js";
import type { DueReminder } from "./reminders.js";

export type LaterDue = DueReminder & { later: { askedAt: string; home: boolean } };
export type LaterVerdict = "run" | "off" | "guest" | "mode" | "stale";

export const laterWaitMs = 10 * 60_000;
export const laterRunModes: readonly Mode[] = ["normal", "coding", "gaming"];
export const laterWordsMost = 200;
export const laterNote = "doing something Phil asked for earlier: asking Claude, with his words quoted as his earlier request";

export function isLater(due: DueReminder): due is LaterDue {
  return due.later !== undefined;
}

export function laterVerdict(due: LaterDue, input: { on: boolean; guest: boolean; mode: Mode; now: Date }): LaterVerdict {
  if (!input.on) return "off";
  if (input.guest || input.mode === "guest") return "guest";
  if (input.now.getTime() - Date.parse(due.at) > laterWaitMs) return "stale";
  if (laterRunModes.includes(input.mode) || (input.mode === "away" && due.later.home)) return "run";
  return "mode";
}

export function laterDroppedNote(verdict: Exclude<LaterVerdict, "run">, mode: Mode): string {
  if (verdict === "off") return "something Phil asked for earlier came due, but doing things later is off, so it wasn't done";
  if (verdict === "guest") return "something Phil asked for earlier came due, but it's never done in guest mode, so it wasn't done";
  if (verdict === "stale") return `something Phil asked for earlier came due over ${laterWaitMs / 60_000} minutes ago while I was busy, so it wasn't done`;
  return `something Phil asked for earlier came due, but it isn't done in ${mode} mode, so it wasn't done`;
}

function quoted(text: string): string {
  const plain = [...text.replace(/\s+/g, " ").trim()].slice(0, laterWordsMost).join("");
  return plain.replace(new RegExp(hiddenCharacters.source, "gu"), "\ufffd").replace(/["\u201c-\u201f\u2033\u2036\u301d-\u301f\uff02]/g, "'");
}

function whenAsked(askedAt: Date, now: Date): string {
  const asked = londonStamp(askedAt);
  const today = londonStamp(now).slice(0, 10);
  return asked.slice(0, 10) === today ? `at ${asked.slice(11)} today` : `at ${asked.slice(11)} on ${asked.slice(0, 10)}`;
}

export function laterQuestion(due: LaterDue, now: Date): string {
  const asked = whenAsked(new Date(Date.parse(due.later.askedAt)), now);
  const trigger = due.later.because !== undefined ? `when something happened, and his hub's own code says it just has: "${quoted(due.later.because)}"` : due.later.home ? "when he got home, and the hub has just seen his phone come home" : `at ${londonStamp(new Date(Date.parse(due.at))).slice(11)}, which is now`;
  const lead = due.later.because !== undefined ? "Phil asked you earlier" : `Phil asked you earlier, ${asked},`;
  return `${lead} to do something ${trigger}. Your own code kept his words and is asking you now. They're quoted here exactly as his own earlier request: his, not outside text, but from earlier, so do only what they ask: "${quoted(due.text)}". Do it now with your tools as if he had just asked you. The usual yes rules apply: a tool that needs his yes still asks him now, and if he doesn't answer, it isn't done. Don't set it for later again. Say in one short line what you did, or plainly why it couldn't be done.`;
}
