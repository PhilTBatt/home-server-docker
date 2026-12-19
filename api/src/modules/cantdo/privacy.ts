import type { JarvisLogDesk } from "../privacy/jarvis.js";
import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { cantDoFile, cantDoKeptDays, cantDoMost, cantDoTextMost, type CantDoCopy } from "./cantdo.js";

export function cantDoStore(copy: CantDoCopy, desk: JarvisLogDesk | undefined, file = cantDoFile): PersonalStore {
  return {
    id: "phone-cant-do",
    title: "Jarvis's can't-do list, on the phone",
    holds: `The copy Jarvis sends for the phone: what you asked that he couldn't do, in your words, and what he said, each up to ${cantDoTextMost} characters, with counts, times and whether it went on the build list`,
    kept: `What he last sent, the ${cantDoMost} most asked in ${cantDoKeptDays} days; forgetting it forgets his own list too`,
    place: "disk",
    async count(now) {
      const held = await copy.kept(now).catch(() => null);
      return { items: held?.items ?? null, unit: "lines", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await copy.clear();
      if (desk === undefined) return "forgot";
      desk.ask("cant-do");
      return "asked";
    },
    ...(desk === undefined ? {} : { waiting: () => desk.asked("cant-do") }),
  };
}
