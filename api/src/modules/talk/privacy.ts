import type { PersonalStore } from "../privacy/stores.js";
import type { Thinking } from "./thinking.js";

export function thinkingStore(thinking: Thinking): PersonalStore {
  return {
    id: "thinking-out-loud",
    title: "What you said thinking out loud",
    holds: "The words of the last time you thought out loud on the phone, and how Jarvis sorted them, until you send it to the brain or throw it away. In memory only: never a file, and the sound goes as soon as it's words",
    kept: "An hour after the last of it",
    place: "memory",
    async count(now) {
      const held = thinking.now(now.getTime());
      return { items: held === null ? 0 : held.pieces.length, unit: "pieces", bytes: null, oldest: held?.startedAt ?? null };
    },
    async forget(now) {
      const held = thinking.now(now.getTime());
      if (held !== null) thinking.forget(held.id);
      return "forgot";
    },
  };
}
