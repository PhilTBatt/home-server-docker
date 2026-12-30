import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { gadgetDoors, gadgetLines, gadgetsPageLink } from "../../room-gadget-panel.js";
import { firstPlace, gadgetState, gadgetWords, gadgetsEveryMs, readRoomGadgets, type Place, type RoomGadget } from "../../room-gadgets.js";
import type { Item, RoomSize } from "../../room-twin.js";

type Answer = { ok: boolean; status: number; json: unknown };
export type Ask = (method: string, path: string, body?: unknown) => Promise<Answer>;
export type GadgetsNow = {
  gadgets: RoomGadget[];
  known: boolean;
  says: string;
  bad: boolean;
  drag: (id: string, place: Place) => void;
  drop: () => void;
  put: (id: string, place: Place) => void;
  take: (id: string) => void;
};
type Says = { text: string; bad: boolean; from: string };

const unread = "Your gadgets couldn't be read just now. Trying again...";
const quiet: Says = { text: "", bad: false, from: "" };
const stateWords = { on: "on", off: "off", unknown: "not heard from" };

const errorIn = (reply: Answer | null): string => {
  const error = typeof reply?.json === "object" && reply.json !== null ? (reply.json as { error?: unknown }).error : undefined;
  return typeof error === "string" ? `${error.replace(/[.]$/, "")}.` : "";
};

export function useGadgets(ask: Ask): GadgetsNow {
  const [gadgets, setGadgets] = useState<RoomGadget[]>([]);
  const [known, setKnown] = useState(false);
  const [says, setSays] = useState<Says>(quiet);
  const carried = useRef<{ id: string; place: Place } | null>(null);
  const saving = useRef(0);
  const asked = useRef(0);
  const saved = useRef(new Map<string, Place | null>());
  const line = useRef<Promise<void>>(Promise.resolve());
  const read = useRef<() => Promise<void>>(async () => undefined);

  read.current = async () => {
    if (carried.current !== null || saving.current > 0) return;
    const turn = ++asked.current;
    const reply = await ask("GET", "/gadgets").catch(() => null);
    if (turn !== asked.current || carried.current !== null || saving.current > 0) return;
    if (reply?.status === 404) return setGadgets([]);
    const found = reply?.ok === true ? readRoomGadgets(reply.json) : null;
    if (found === null) {
      setKnown(false);
      setGadgets((now) => now.map((one) => ({ ...one, on: null, readings: null })));
      return setSays((now) => (now.bad && now.from !== "read" ? now : { text: errorIn(reply) || unread, bad: true, from: "read" }));
    }
    saved.current = new Map(found.gadgets.map((gadget) => [gadget.id, gadget.place]));
    setKnown(true);
    setGadgets(found.gadgets);
    setSays((now) => (now.from === "read" ? quiet : now));
  };

  useEffect(() => {
    const look = () => {
      if (!document.hidden) void read.current();
    };
    look();
    const timer = window.setInterval(look, gadgetsEveryMs);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);

  const move = (id: string, place: Place | null) => setGadgets((now) => now.map((one) => (one.id === id ? { ...one, place } : one)));

  const send = (id: string, place: Place | null) => {
    saving.current += 1;
    asked.current += 1;
    move(id, place);
    line.current = line.current.then(async () => {
      const reply = await ask(place === null ? "DELETE" : "PUT", `/gadgets/${id}`, place ?? undefined).catch(() => null);
      saving.current -= 1;
      if (reply?.ok === true) {
        saved.current.set(id, place);
        return setSays((now) => (now.bad && now.from !== "read" && now.from !== id ? now : { text: place === null ? "Taken out of the room." : "Saved.", bad: false, from: id }));
      }
      if (carried.current?.id !== id) move(id, saved.current.get(id) ?? null);
      setSays({ text: `${errorIn(reply) || "The hub couldn't be reached."} That wasn't saved, so it's back where it was.`, bad: true, from: id });
    });
  };

  return {
    gadgets,
    known,
    says: says.text,
    bad: says.bad,
    drag: (id, place) => {
      carried.current = { id, place };
      move(id, place);
    },
    drop: () => {
      const held = carried.current;
      carried.current = null;
      if (held !== null) send(held.id, held.place);
    },
    put: send,
    take: (id) => send(id, null),
  };
}

export function GadgetChips({ gadgets, known, picked, onPick }: { gadgets: RoomGadget[]; known: boolean; picked: string | null; onPick: (key: string | null) => void }) {
  const placed = gadgets.filter((gadget) => gadget.place !== null);
  if (placed.length === 0) return null;
  return (
    <div class="rp-chips" role="group" aria-label="Your gadgets in this room">
      {placed.map((gadget) => {
        const key = `gadget-${gadget.id}`;
        const state = gadgetState(gadget);
        return (
          <button key={key} type="button" class={`rp-chip rp-is-${state}`} aria-pressed={picked === key} onClick={() => onPick(picked === key ? null : key)}>
            <span class="rp-bead" aria-hidden="true"></span>
            {gadget.name}
            <span class="rp-chip-state">{known ? stateWords[state] : "not known"}</span>
          </button>
        );
      })}
    </div>
  );
}

export function GadgetPanel({ gadget, known, outside, height, now, onTake }: { gadget: RoomGadget; known: boolean; outside: boolean; height: ComponentChildren; now: number; onTake: () => void }) {
  const door = gadgetDoors[gadget.kind];
  const kind = (gadgetWords as Record<string, string>)[gadget.kind] ?? "Gadget";
  return (
    <section class="rp-panel" aria-label="The picked gadget">
      <h2>{gadget.name}</h2>
      {kind === gadget.name ? null : <p class="small">{kind}</p>}
      {gadgetLines(gadget, now, known).map((line, i) => (
        <p key={`line-${i}`} class={i === 0 ? `rp-now rp-is-${gadgetState(gadget)}` : ""}>
          {i === 0 ? <span class="rp-bead" aria-hidden="true"></span> : null}
          {line}
        </p>
      ))}
      {outside ? <p>It's past the walls now. Drag it back in.</p> : null}
      <div class="rp-row">
        {door === undefined ? null : (
          <a class="rp-door" href={door.href}>
            {door.words}
          </a>
        )}
        <a class="rp-door" href={gadgetsPageLink}>
          Its buttons and set-up
        </a>
      </div>
      {height}
      <button type="button" class="plain" onClick={onTake}>
        Take it out of the room
      </button>
    </section>
  );
}

export function AddGadget({ gadgets, known, room, items, onPlace }: { gadgets: RoomGadget[]; known: boolean; room: RoomSize; items: Item[]; onPlace: (id: string, place: Place) => void }) {
  const [chosen, setChosen] = useState("");
  const free = gadgets.filter((gadget) => gadget.place === null);
  if (gadgets.length === 0 && !known) return null;
  if (gadgets.length === 0) {
    return (
      <div class="rp-row">
        <a class="rp-door" href={gadgetsPageLink}>
          Add a gadget on the Gadgets page
        </a>
      </div>
    );
  }
  if (free.length === 0) return null;
  const found = free.find((gadget) => gadget.id === chosen);
  return (
    <div class="rp-row">
      <select value={found?.id ?? ""} aria-label="Gadget to place" onChange={(event) => setChosen((event.target as HTMLSelectElement).value)}>
        <option value="">A gadget...</option>
        {free.map((gadget) => (
          <option key={gadget.id} value={gadget.id}>
            {gadget.name}
          </option>
        ))}
      </select>
      <button type="button" disabled={found === undefined} onClick={() => found !== undefined && (setChosen(""), onPlace(found.id, firstPlace(room, items)))}>
        Place it
      </button>
    </div>
  );
}
