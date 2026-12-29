import type { CodeWord } from "./code-words.js";
import type { ModeWord } from "./modes.js";
import type { ReminderAnswer } from "./reminders.js";
import type { TvWord } from "./tv-words.js";
import type { MoreWord } from "./voice-more.js";
import type { MorningWord } from "./morning.js";
import type { ThatWord } from "./that.js";
import type { PinWord } from "./pin-words.js";

export type PhoneWord = { does: string; asks?: true; orClaude?: true } | { not: string };

export const phoneFindSay = "That's the phone you're holding: find my phone works from the room, or ring it from another device.";
export const phoneQuestionsSay = "Brain questions are a spoken back-and-forth, so start them in the room.";
export const phoneTeachSay = "Lessons are a spoken back-and-forth, so start one in the room.";
export const phoneAwaySay = "Use the app's mode buttons for away, so it can ask when you're back.";
export const phoneGuestSay = "Use the app's mode buttons for guest mode.";
export const phoneStopListeningSay = "Stop listening is for the room's microphone, so say it in the room, or mute it from the app.";
export const phoneWordChangedSay = "Things changed while you were deciding, so I didn't do it. Ask me again.";
export const phoneWordNotDoneSay = "That couldn't run as a code word from here, so nothing was done. Ask me again in other words.";
export const phoneLockdownSay = "Use the lockdown button in the app: it asks first, and only the phone can undo it.";
export const phoneWordNoSay = "Left as it was.";
export const phoneWordUnansweredSay = "No answer, so I didn't.";
export const phoneWordDoneSay = "Done.";
export const phoneWordNoNote = "you said no on the phone, or didn't answer, so the code word wasn't run";

export function phoneWordQuestion(heard: string, does: string): string {
  const shown = heard.replace(/\s+/g, " ").trim().replace(/"/g, "'");
  return `Heard "${shown.length > 120 ? `${shown.slice(0, 119)}…` : shown}": ${does}?`;
}

export function phoneWordNote(does: string): string {
  return `a code word from the phone: asking you there first whether to ${does}`;
}

export function morningDoes(word: MorningWord): string {
  return word === "up" ? "end the morning" : "quieten the morning for five minutes";
}

export function reminderDoes(answer: ReminderAnswer): string {
  if (answer.kind === "done") return "mark the last reminder done";
  if (answer.kind === "cancel") return "cancel the last reminder, just this time if it repeats";
  if (answer.kind === "stop") return "cancel the last reminder for good";
  return `snooze the last reminder for ${answer.minutes} minutes`;
}

export function modeDoes(word: ModeWord): PhoneWord {
  if (word.kind === "set mode") return { does: `switch to ${word.mode} mode` };
  if (word.kind === "guest on" || word.kind === "guest off") return { not: phoneGuestSay };
  if (word.kind === "away") return { not: phoneAwaySay };
  if (word.kind === "bedtime at") return { does: `set bedtime for ${word.at}` };
  if (word.kind === "mode for" || word.kind === "mode until") return { does: `switch to ${word.mode} mode for a while` };
  return { does: "change the mode" };
}

export function tvDoes(word: TvWord): string {
  return word.kind === "power" ? `turn ${word.name} ${word.on ? "on" : "off"}` : `open that on ${word.name}`;
}

export function thatDoes(word: ThatWord): string {
  if (word === "wall") return "put my last answer on the wall";
  if (word === "phone") return "send my last answer to your phone's inbox";
  return "save my last answer to the brain";
}

export function pinDoes(word: PinWord): string {
  const page = "page" in word && word.page !== null ? `the ${word.page} page` : "the page on the wall";
  if (word.kind === "keep") return `keep ${page} up`;
  if (word.kind === "for") return `keep ${page} up for ${word.minutes === 1 ? "a minute" : word.minutes % 60 === 0 ? (word.minutes === 60 ? "an hour" : `${word.minutes / 60} hours`) : `${word.minutes} minutes`}`;
  if (word.kind === "until") return `keep ${page} up until then`;
  if (word.kind === "leave") return "keep the trains up until it's time to leave";
  if (word.kind === "let go") return "stop keeping a page up";
  if (word.kind === "loop") return "loop the slideshow";
  return "change how fast the slideshow goes";
}

export function moreDoes(word: MoreWord): string {
  if (word.kind === "page for") return "show that page on the wall for a while";
  if (word.kind === "music") return "control the music";
  if (word.kind === "volume") return `set the volume to ${word.percent}`;
  return "start that set of pages on the wall";
}

const codeWordDoings: Partial<Record<CodeWord["kind"], string>> = {
  note: "make a note of it",
  page: "open that page on the wall",
  "keep page": "keep this page",
  "forget page": "forget that page",
  back: "go back to the wall's main page",
  "page move": "go up a level on the wall",
  pointed: "open what the wall's pointer is on",
  "never mind": "stop what I'm doing",
  trains: "read your trains",
  server: "check the server",
  explain: "explain what's wrong with the server",
  time: "tell you the time",
  date: "tell you the date",
  "look up": "look that up on the web",
  dogs: "check the dog log",
  slideshow: "start a slideshow on the wall",
  "show control": "control the slideshow",
};

export function codeWordDoes(word: CodeWord): PhoneWord {
  if (word.kind === "phone") return { not: phoneFindSay };
  if (word.kind === "questions") return { not: phoneQuestionsSay };
  if (word.kind === "stop listening") return { not: phoneStopListeningSay };
  if (word.kind === "projector") return { does: `turn the projector ${word.on ? "on" : "off"}` };
  if (word.kind === "page move" && word.move !== "up") return { does: `go to the ${word.move === "nexttab" ? "next" : "previous"} tab on the wall` };
  return { does: codeWordDoings[word.kind] ?? "do what that code word does" };
}
