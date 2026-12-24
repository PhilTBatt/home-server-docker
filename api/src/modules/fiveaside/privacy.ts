import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { mostScores, scoresFile, type FiveASide } from "./scores.js";

export function fiveASideStore(scores: FiveASide, file = scoresFile): PersonalStore {
  return {
    id: "five-a-side",
    title: "Your five-a-side scores",
    holds: "Each game's day, your goals and theirs, and when you told the hub. Never who played or where",
    kept: `Until you forget them, up to ${mostScores} games, the oldest dropped first`,
    place: "disk",
    async count() {
      const held = await scores.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "games", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await scores.forget();
      return "forgot";
    },
  };
}
