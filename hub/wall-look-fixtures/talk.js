// @ts-check
import { talkPage } from "../wall-look-talk.js";

/** @param {Record<string, any>} more */
const at = (more) => /** @type {any} */ (talkPage({ running: true, muted: false, heard: null, said: null, lookUp: null, sinceMs: 0, ...more }, 0));
const heard = { text: "What’s tomorrow afternoon looking like?", voice: "owner", slot: null, ageMs: 200 };
/** @param {string} id @param {string} name @param {string} state */
const using = (id, name, state) => ({ id, name, state });
const yes = { say: "“yes, go ahead”", counts: "only in your voice", ms: 10_000, ageMs: 1_500, from: "room" };

export const full = at({ activity: "listening", heard });
export const waiting = at({ activity: "heard" });
export const muted = at({ activity: "listening", muted: true });
export const thinking = at({ activity: "thinking", heard, using: [using("calendar", "Calendar", "done"), using("weather", "Weather", "looking")] });
export const four = at({ activity: "thinking", heard, using: [using("calendar", "Calendar", "done"), using("circuit", "Your circuit", "looking"), using("parts", "The parts drawer", "failed"), using("server", "The server", "looking")] });
export const web = at({ activity: "looking", heard, using: [using("web", "The web", "looking")], lookUp: { step: "reading", searches: 2, cards: [{ site: "example.org", state: "read" }, { site: "a-rather-long-name.example.net", state: "reading" }, { site: "example.com", state: "found" }, { site: "router.example", state: "not read" }] } });
export const none = at({ activity: "thinking", heard });
export const phone = at({ activity: "thinking" });
export const talking = at({ activity: "speaking", heard, said: "Dry but cold. About four degrees. I’d take a coat, sir.", using: [using("calendar", "Calendar", "done"), using("weather", "Weather", "done")], rows: [["Wind", "picks up at six"], ["Next", "18:30 Five-a-side"], ["Rain", "none"]] });
export const long = at({ activity: "speaking", heard, said: "You’ve got three things tomorrow afternoon and the first of them is at half past one, which leaves you time for lunch if you’re quick. After that there’s the review at three. The trains look fine for the way home, though the later one has only two carriages, so I’d aim for the earlier." });
export const asking = at({ activity: "needs", heard, said: "Restart Jellyfin, sir?", yes });
export const tapping = at({ activity: "needs", said: "Restart Jellyfin, sir?", yes: { say: "tap yes", counts: "only on your phone", ms: 60_000, ageMs: 10_000, from: "phone" } });
export const typing = at({ activity: "needs", heard, said: "Restart Jellyfin, sir?", yes: { say: "type yes where he runs", counts: "typed, not spoken", ms: null, ageMs: 0, from: "room" } });
export const older = at({ activity: "needs", heard, said: "Restart Jellyfin, sir?" });
