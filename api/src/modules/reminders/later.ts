import type { PersonalStore } from "../privacy/stores.js";
import { firedKeptMs, mostLater, type Reminders } from "./reminders.js";

export const laterStoreId = "do-it-later";

export function laterStore(reminders: Pick<Reminders, "list" | "cancel">): PersonalStore {
  const asks = () => reminders.list().filter((one) => one.kind === "ask");
  return {
    id: laterStoreId,
    title: "Things to do later",
    holds: "What you asked Jarvis or Claude to do later, in your own words, with when you asked and when it runs (a time, or when you get home), in reminders.json",
    kept: `Until it runs, then a day (${Math.round(firedKeptMs / 3_600_000)} hours) on the Reminders card; at most ${mostLater} at once`,
    place: "disk",
    async count() {
      const held = asks();
      const oldest = held.map((one) => one.createdAt).sort()[0] ?? null;
      return { items: held.length, unit: "requests", bytes: null, oldest };
    },
    async forget(now) {
      for (const one of asks()) await reminders.cancel(one.id, now);
      return "forgot";
    },
  };
}
