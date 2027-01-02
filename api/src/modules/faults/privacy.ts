import { join } from "node:path";
import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { faultsFileName, faultsFolder, faultsKeptDays, faultsMost, type Faults } from "./faults.js";

export function faultsStore(faults: Faults, folder = faultsFolder): PersonalStore {
  return {
    id: "fault-reports",
    title: "Fault reports",
    holds: "What was going on when you said something was wrong: your words, the last things you asked Jarvis and his answers, the pages up, what failed, and maybe a picture of the wall. Claude's page shows them. The last half hour waits in memory",
    kept: `${faultsKeptDays} days, the newest ${faultsMost}; nothing from guest mode`,
    place: "disk",
    async count(now) {
      const held = await faults.list(now).catch(() => null);
      const pictures = (held ?? []).filter((one) => one.picture === "yes").map((one) => join(folder, `${one.id}.jpg`));
      return { items: held?.length ?? null, unit: "reports", bytes: await bytesOn([join(folder, faultsFileName), ...pictures]), oldest: held?.at(-1)?.at ?? null };
    },
    async forget() {
      await faults.clear();
      return "forgot";
    },
  };
}
