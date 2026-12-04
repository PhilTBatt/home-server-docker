import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { deliveredKeepMs, deliveriesFile, deliveriesMost, pastDayKeepDays, quietKeepDays, type Deliveries } from "./deliveries.js";

export function deliveriesStore(deliveries: Deliveries, file = deliveriesFile): PersonalStore {
  return {
    id: "deliveries",
    title: "Deliveries",
    holds: "Each delivery picked out of email subjects: shop and item names when given, the order number's last 4 characters, its status and dates, and a fingerprint of each subject read, never the subject itself",
    kept: `Delivered ones for ${deliveredKeepMs / 3_600_000} hours, others until ${pastDayKeepDays} days after their date or ${quietKeepDays} days with no news, at most ${deliveriesMost}`,
    place: "disk",
    async count() {
      const held = await deliveries.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "deliveries", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await deliveries.forget();
      return "forgot";
    },
  };
}
