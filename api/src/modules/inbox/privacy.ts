import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { inboxFile, inboxKeptDays, inboxMost, inboxTextMost, type Inbox } from "./inbox.js";

export function inboxStore(inbox: Inbox, file = inboxFile): PersonalStore {
  return {
    id: "phone-inbox",
    title: "The phone inbox",
    holds: `Each thing Jarvis or Claude Code sent to your phone: its words (up to ${inboxTextMost} characters), an optional title, who sent it and when`,
    kept: `${inboxKeptDays} days, the newest ${inboxMost}; cleared from the phone or here`,
    place: "disk",
    async count(now) {
      const held = await inbox.kept(now).catch(() => null);
      return { items: held?.items ?? null, unit: "items", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await inbox.clear();
      return "forgot";
    },
  };
}
