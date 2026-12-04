import type { Mode } from "../modes/modes.js";
import type { Deliveries, DeliveriesCard } from "./deliveries.js";

export function withDeliveriesCard<Picture extends { mode: Mode | null }>(make: () => Promise<Picture>, deliveries: () => Deliveries | undefined, guestNow: () => boolean = () => false): () => Promise<Picture & { deliveries?: DeliveriesCard }> {
  return async () => {
    const picture = await make();
    const reader = deliveries();
    if (reader === undefined) return picture;
    const card = reader.card(picture.mode === "guest" || guestNow());
    return card === null ? picture : { ...picture, deliveries: card };
  };
}
