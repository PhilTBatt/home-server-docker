import { useEffect, useRef, useState } from "preact/hooks";
import { hasSource, liveEveryMs, liveOf, liveOldMs, liveUnread, liveWords, readRoomLive, roomDoors, sceneSky, type LiveKind, type RoomLive } from "../../room-live.js";
import { itemLabel, type Item, type SceneSky } from "../../room-twin.js";
import type { Ask } from "./gadget-panel.js";

export function useLive(ask: Ask): { live: RoomLive | null; sky: SceneSky | null; says: string } {
  const [sky, setSky] = useState<SceneSky | null>(null);
  const [live, setLive] = useState<RoomLive | null>(null);
  const [says, setSays] = useState("");
  const asking = useRef(false);
  const readAt = useRef(0);
  const read = useRef<() => Promise<void>>(async () => undefined);

  read.current = async () => {
    if (Date.now() - readAt.current > liveOldMs) setLive(null);
    if (asking.current) return;
    asking.current = true;
    const reply = await ask("GET", "/live").catch(() => null);
    asking.current = false;
    const found = reply?.ok === true ? readRoomLive(reply.json) : null;
    if (found !== null) {
      readAt.current = Date.now();
      setSky(sceneSky(found));
    }
    setLive(found);
    setSays(found === null && reply?.status !== 404 ? liveUnread : "");
  };

  useEffect(() => {
    const look = () => {
      if (!document.hidden) void read.current();
    };
    look();
    const timer = window.setInterval(look, liveEveryMs);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);

  return { live, sky, says };
}

export function LiveChips({ items, live, picked, onPick }: { items: Item[]; live: RoomLive | null; picked: string | null; onPick: (key: string | null) => void }) {
  const there = items.flatMap((item) => {
    const kind = liveOf(item, items);
    return kind === null ? [] : [{ item, ...liveWords(kind, live) }];
  });
  if (there.length === 0) return null;
  return (
    <div class="rp-chips" role="group" aria-label="What's on in this room">
      {there.map(({ item, short, tone }) => {
        const key = `item-${item.id}`;
        return (
          <button key={key} type="button" class={`rp-chip rp-is-${tone}`} aria-pressed={picked === key} onClick={() => onPick(picked === key ? null : key)}>
            <span class="rp-bead" aria-hidden="true"></span>
            {itemLabel(item)}
            <span class="rp-chip-state">{short}</span>
          </button>
        );
      })}
    </div>
  );
}

export function LiveNow({ kind, live }: { kind: LiveKind; live: RoomLive | null }) {
  const { now, more, tone } = liveWords(kind, live);
  const door = roomDoors[kind];
  const percent = kind === "printer" && live?.printer?.state === "printing" ? live.printer.percent : null;
  return (
    <>
      <p class={`rp-now rp-lead rp-is-${tone}`}>
        <span class="rp-bead" aria-hidden="true"></span>
        {now}
      </p>
      {percent === null ? null : <progress class="rp-done" max={100} value={percent} aria-label="How much is printed"></progress>}
      {more === "" ? null : <p class="small">{more}</p>}
      {hasSource(kind, live) ? (
        <a class="rp-door rp-main-door" href={door.href}>
          {door.words}
        </a>
      ) : null}
    </>
  );
}
