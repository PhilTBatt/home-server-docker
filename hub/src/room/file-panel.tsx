import { useState } from "preact/hooks";
import { bigRoomFile, brokenRoomFile, mostRoomFileBytes, readRoomFile, type ChosenFile, type RoomFile } from "../../room-file.js";
import type { RoomTwinPage } from "../../room-twin.js";

export function FilePanel({ page, onPut }: { page: RoomTwinPage; onPut: (file: RoomFile, says: string) => Promise<boolean> }) {
  const [text, setText] = useState<string | null>(null);
  const [trouble, setTrouble] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen: ChosenFile | null = text === null ? null : readRoomFile(text, page);

  const pick = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    setText(null);
    setTrouble("");
    if (file === undefined) return;
    if (file.size > mostRoomFileBytes) return setTrouble(bigRoomFile);
    const read = await file.text().catch(() => null);
    if (read === null) return setTrouble(brokenRoomFile);
    setText(read);
  };

  return (
    <>
      <p class="small">A room file holds a room's size, its colours and its layouts. Claude can make one for you.</p>
      <input type="file" accept=".json,application/json" aria-label="Room file" disabled={busy} onChange={(event) => void pick(event.target as HTMLInputElement)} />
      {trouble === "" ? null : (
        <p class="rp-wrong" role="status">
          {trouble}
        </p>
      )}
      {chosen === null ? null : !chosen.ok ? (
        <p class="rp-wrong" role="status">
          {chosen.why}
        </p>
      ) : (
        <div class="rp-found" role="status">
          <p class="rp-found-size">{chosen.says}</p>
          <p class="small">{chosen.names}</p>
          {chosen.changes.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <button
            type="button"
            class="primary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onPut(chosen.file, chosen.says).then((went) => {
                setBusy(false);
                if (went) setText(null);
              });
            }}
          >
            {busy ? "Putting it in..." : "Put it in"}
          </button>
        </div>
      )}
    </>
  );
}
