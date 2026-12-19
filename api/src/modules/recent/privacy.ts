import type { PersonalStore } from "../privacy/stores.js";
import { recentMost, type Recent } from "./recent.js";

export function recentStore(recent: Recent): PersonalStore {
  return {
    id: "jarvis-recent",
    title: "Recent, on the phone",
    holds: `What Jarvis heard you say in your own chats, in the room, typed or on the phone, and the words of his answer, the newest ${recentMost}. Never a guest's, never sound, and never an answer made from mail, web pages or other outside words`,
    kept: "A day, in memory only: a restart of the hub or a lockdown empties it",
    place: "memory",
    async count(now) {
      const held = recent.kept(now.getTime());
      return { items: held.items, unit: "things said", bytes: null, oldest: held.oldest };
    },
    async forget() {
      recent.clear();
      return "forgot";
    },
  };
}
