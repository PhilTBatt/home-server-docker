import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { emailFolder, mostJudged } from "./store.js";
import type { Email } from "./setup.js";

export const emailTitle = "Your email";

export function emailStore(email: Pick<Email, "forget" | "kept">, folder = emailFolder): PersonalStore {
  return {
    id: "email",
    title: emailTitle,
    holds: "What each email was judged, its date and one line about the ones that matter, a fingerprint of each sender, what can be undone, and the name and address of senders you pressed Stop on. Never the email itself",
    kept: `At most ${mostJudged} emails and two years; what can be undone for 30 days. Emails you open are held in memory for 10 minutes at most`,
    place: "disk",
    async count() {
      const held = await email.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "emails", bytes: await bytesOn([folder]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await email.forget();
      return "forgot";
    },
  };
}
