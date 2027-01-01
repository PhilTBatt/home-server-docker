import { useMemo } from "preact/hooks";
import { costLine } from "../costs.js";
import { createDealsClient, type DealsClient } from "../deals-client.js";
import type { Part } from "../model.js";
import { useReading, waitingWords } from "./costs-view.js";

export function PartPrice({ part, client: given }: { part: Part; client?: DealsClient }) {
  const client = useMemo(() => given ?? createDealsClient(), [given]);
  const { reading } = useReading(client);
  return (
    <div class="pc-fact pc-price">
      <dt>price</dt>
      <dd>{reading === null ? waitingWords : costLine(part, reading.prices).words}</dd>
    </div>
  );
}
