import { matchers, phrases, phrasesNow } from "./phrases.js";

export const phraseWays = {
  does: ["morning-up", "morning-snooze", "morning-stop", "alarm-off", "reminder-snooze", "reminder-done", "found-phone", "bedtime", "gaming", "coding", "normal", "im-back", "awake", "bedtime-at", "mode-for", "mode-until", "office-in", "office-home", "patches-waiting", "patches-went", "build-next", "build-add", "build-off", "favourite-read", "print-add", "print-read", "print-tick", "print-remove", "thing-size", "walk-start", "walk-lesson", "pieces-named", "lights-power", "lights-level", "lights-look", "wake-light", "room-scene", "model-turn", "model-show", "render-picture", "render-film", "render-stop", "printer-status", "printer-what", "printer-when", "printer-light", "part-new", "design-new", "design-change", "printer-needs", "drive-off", "drive-cameras-off", "routine-next", "routines-due", "routine-skip", "day-off-undo", "see-screen", "cant-see-screen", "quieter", "louder", "quiet-mode-on", "quiet-mode-off", "volume-tell", "volume-set", "say-word", "forget-word", "whats-new", "whats-new-more", "what-can-i-say", "say-again", "why", "what-changed", "undo", "undo-some", "cant-do-list", "tv-power", "tv-open", "keep-up", "keep-up-for", "keep-up-until", "keep-trains-up", "let-go", "loop", "faster", "slower", "show-every", "note", "find-phone", "projector-on", "projector-off", "page", "back", "up-a-level", "next-tab", "previous-tab", "open-that", "not-now", "again-in", "that-wall", "that-brain", "list-add", "list-read", "review-start", "review-next", "review-finished", "review-needs-work", "review-unbin", "trains", "server-check", "dogs-fed", "dogs-walked", "dogs-fed-asked", "dogs-walked-asked", "slideshow", "show-next", "show-back", "show-pause", "show-stay", "show-go-on", "show-stop", "page-for", "music-pause", "music-play", "music-next", "music-previous", "music-volume"],
  asks: ["day-off", "away", "away-until"],
  tools: ["list-remove", "reminder-cancel", "reminder-stop", "that-phone"],
  after: ["teach", "quiz", "brain-questions", "server-explain", "research-findings", "email-important", "email-question", "email-reply"],
  never: ["drive-on", "drive-himself", "lockdown", "lockdown-undo", "routine", "routine-run-after-all", "guest-on", "guest-off", "stop-listening", "forget-page", "cant-do-clear", "list-clear", "review-bin", "keep-page", "conversation", "page-mode", "favourite-add", "favourite-remove", "fault-report"],
  bench: ["walk-next", "walk-back", "walk-again", "walk-where", "walk-step", "walk-later", "walk-without", "bench-point", "bench-step", "bench-see", "bench-board", "bench-part", "bench-piece", "bench-where", "bench-why", "bench-wait", "bench-carry-on", "bench-dropped", "bench-done"],
  none: ["tab-name", "say-that-word", "walk-apart", "walk-together", "walk-mine", "walk-resume", "pieces-this", "walk-show", "walk-stop", "quiz-stop", "not-going", "work-off", "work-home", "alarm-yes", "alarm-no", "part-size", "thing-size-ask", "lockdown-yes", "two-at-once", "stop-ring", "misheard", "wake-what", "wake-heard", "not-me", "page-mode-done", "page-mode-cancel", "page-mode-keep", "conversation-end", "stop", "door-stop", "never-mind", "time", "date", "look-up", "what-did-i-miss", "hows-my-day", "looking-at", "no-i-meant", "how-could-you-improve"],
} as const satisfies Record<string, readonly string[]>;
export type PhraseWay = keyof typeof phraseWays;

export const freeAfterOutside: readonly string[] = ["drive-off", "drive-cameras-off", "research-findings", "email-important", "morning-up", "morning-snooze", "morning-stop", "reminder-snooze", "found-phone", "see-screen", "cant-see-screen", "volume-tell", "whats-new", "whats-new-more", "what-can-i-say", "say-again", "why", "what-changed", "cant-do-list", "page", "page-for", "back", "up-a-level", "next-tab", "previous-tab", "open-that", "show-every", "not-now", "again-in", "list-add", "list-read", "print-add", "print-read", "trains", "server-check", "patches-waiting", "patches-went", "build-next", "routine-next", "routines-due", "dogs-fed-asked", "dogs-walked-asked", "slideshow", "show-next", "show-back", "show-pause", "show-stay", "show-go-on", "show-stop", "loop", "faster", "slower", "music-pause", "music-play", "music-next", "music-previous", "music-volume"];

export const ownTools: Readonly<Record<string, string>> = { page: "open_wall_page", back: "wall_back", "list-add": "add_to_list", "list-read": "get_lists", "print-add": "add_to_print_list", "print-read": "get_print_list" };
const shortParts: Readonly<Record<string, string>> = { quiz: "quiz me on [my server or a part, like trains or security]", "day-off": "I'm off [today or tomorrow]", "room-scene": "room to [gaming, film, bed or a scene's name]", "list-add": "add [up to five things] to the [shopping] list", "keep-up-for": "keep [a page] up for [a minute to 12 hours]", "part-new": "make me a [part]", "routine-skip": "skip [a routine] [today or tomorrow], or not today", "found-phone": "stop ringing my phone", trains: "train times", "see-screen": "I can see the screen for [any time]", "reminder-snooze": "remind me again in [any time up to a day]", loop: "loop it", "day-off-undo": "cancel my day off [today or tomorrow]", page: "show me [a page's or a tab's name]", "walk-lesson": "show me lesson [a number] step [a number]", "walk-start": "walk me through [a board or the door opener], or let's build [a name] circuit", "pieces-named": "help me put the [model] together", "lights-power": "turn [the lights or one light] on or off", "lights-look": "make [the lights or one light] warm, cool or [a colour]" };

export const emailNone: readonly string[] = ["email-send", "email-gone"];
export const droneNone: readonly string[] = ["drone"];

export function wayOfId(id: string): PhraseWay | null {
  if (emailNone.includes(id) || droneNone.includes(id)) return "none";
  return (Object.keys(phraseWays) as PhraseWay[]).find((way) => (phraseWays[way] as readonly string[]).includes(id)) ?? null;
}

const byMatcher = [...new Set(phrases.map((phrase) => phrase.matcher))].filter((name) => name !== "routineOf").map((name) => ({ run: matchers[name] as { run(said: string): ({ kind: string } & Record<string, unknown>) | null }, phrases: phrases.filter((phrase) => phrase.matcher === name) }));

export function idsOf(said: string, off: readonly string[] = []): string[] {
  return byMatcher.flatMap(({ run, phrases }) => {
    const found = run.run(said);
    if (found === null) return [];
    return phrases.filter((phrase) => found.kind === phrase.kind && !(phrase.hub ?? []).some((name) => off.includes(name)) && Object.entries(phrase.is ?? {}).every(([key, value]) => found[key] === value)).map((phrase) => phrase.id);
  });
}

export function wayOf(said: string, off: readonly string[] = []): PhraseWay | null {
  const ways = new Set(idsOf(said, off).map(wayOfId));
  return (["never", "asks", "tools", "after", "does", "bench", "none"] as const).find((way) => ways.has(way)) ?? null;
}

export function changesThings(said: string, off: readonly string[] = []): boolean {
  const ids = idsOf(said, off).filter((id) => wayOfId(id) !== "none" && wayOfId(id) !== "bench");
  return ids.length === 0 || ids.some((id) => !freeAfterOutside.includes(id));
}

export function phraseList(switches: Readonly<Record<string, string>>, tools: readonly string[] = []): string[] {
  return phrasesNow(switches)
    .filter((view) => ["does", "asks", "after"].includes(wayOfId(view.id) ?? "never"))
    .filter((view) => !Object.hasOwn(ownTools, view.id) || !tools.includes(ownTools[view.id]))
    .map((view) => `${shortParts[view.id] ?? view.parts ?? view.says[0]}: ${view.does}${view.when === null ? "" : `, ${view.when}`}`);
}

export function isSetPhrase(said: string, off: readonly string[] = []): boolean {
  return wayOf(said, off) !== null;
}
