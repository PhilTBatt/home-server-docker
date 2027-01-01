import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { beamLines, createLayoutSaver, openingLayout, newLayoutName, deviceLabel, heightOf, itemKinds, itemLabel, kindWords, layoutBody, metres, moveTo, mostItems, mostLayouts, mostParts, newItem, newPart, newProjector, notLoadedSays, partKinds, partWords, placeDevice, readRoomTwinPage, roomNote, sceneOf, turned, unplaced, unsaved, wholeFrom, without, type Item, type Layout, type Part, type Projector, type RoomColours, type RoomSize, type RoomTwinPage, type SceneSky } from "../room-twin.js";
import { roomSizeWords } from "../room-file.js";
import { dropPlace, isPastWalls, sceneGadgets, type RoomGadget } from "../room-gadgets.js";
import { colourOf, liveOf, makeLiveSays, shapeOf, usualRoom, withColour, type RoomLive, type RoomLooks } from "../room-live.js";
import { AddGadget, GadgetChips, GadgetPanel, useGadgets } from "./room/gadget-panel.js";
import { ColourField, Fold } from "./room/fields.js";
import { FilePanel } from "./room/file-panel.js";
import { LiveChips, LiveNow, useLive } from "./room/live-panel.js";
import { keyUntilSaved, saveAnswered, saveKeyHeader } from "../save-key.js";
import { placeLabels } from "./room-labels.js";
import { createRoomScene, type RoomScene } from "./room-scene.js";
import { defaults } from "./room-shapes.js";

export const phoneLabels = 24;
const askMostMs = 15_000;
const readAgainMs = 5_000;
const words = kindWords as Record<string, string>;
const parts = partWords as Record<string, string>;

const noLooks: RoomLooks = { room: null, layouts: {} };

type Status = { text: string; bad: boolean };

async function ask(method: string, path: string, body?: unknown, key?: string): Promise<{ ok: boolean; status: number; json: unknown }> {
  const end = new AbortController();
  const timer = window.setTimeout(() => end.abort(), askMostMs);
  try {
    const response = await fetch(`/api/room-twin${path}`, { method, headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(key === undefined ? {} : { [saveKeyHeader]: key }) }, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store", keepalive: method === "PUT", signal: end.signal });
    const json = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, json };
  } finally {
    window.clearTimeout(timer);
  }
}

function errorOf(json: unknown, fallback: string): string {
  const error = typeof json === "object" && json !== null ? (json as { error?: unknown }).error : undefined;
  return typeof error === "string" ? error : fallback;
}

function Field({ label, value, least, most, onSave }: { label: string; value: number; least: number; most: number; onSave: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  const [wrong, setWrong] = useState("");
  useEffect(() => setText(String(value)), [value]);
  return (
    <label class="rp-field">
      <span>{label}</span>
      <input
        inputMode="numeric"
        value={text}
        onInput={(event) => {
          setText((event.target as HTMLInputElement).value);
          setWrong("");
        }}
        onChange={() => {
          const read = wholeFrom(text, least, most);
          if (read !== null) return onSave(read);
          setWrong(`Not ${text.trim() === "" ? "empty" : text.trim().slice(0, 8)}: a whole number, ${least} to ${most}.`);
          setText(String(value));
        }}
      />
      {wrong === "" ? null : (
        <span class="rp-wrong" role="status">
          {wrong}
        </span>
      )}
    </label>
  );
}

function Stage({ room, layout, gadgets, picked, guest, live, sky, looks, onPick, onMove, onCarry, onMoved }: { room: RoomSize; layout: Layout; gadgets: RoomGadget[]; picked: string | null; guest: boolean; live: RoomLive | null; sky: SceneSky | null; looks: RoomLooks; onPick: (key: string | null) => void; onMove: (key: string, x: number, y: number) => void; onCarry: (gadget: RoomGadget, spotAt: (height: number) => { x: number; y: number } | null) => void; onMoved: (key: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<RoomScene | null>(null);
  const [failed, setFailed] = useState(false);
  const hold = useRef<{ key: string | null; x: number; y: number; moved: boolean; carried: boolean; pointers: Map<number, { x: number; y: number }>; spread: number }>({ key: null, x: 0, y: 0, moved: false, carried: false, pointers: new Map(), spread: 0 });

  const putDown = () => {
    if (hold.current.carried && hold.current.key !== null) onMoved(hold.current.key);
    hold.current.carried = false;
    hold.current.key = null;
  };

  useEffect(() => {
    if (canvas.current === null || labels.current === null) return;
    const layer = labels.current;
    try {
      const made = createRoomScene(canvas.current, { pixelRatio: Math.min(2, window.devicePixelRatio || 1) });
      made.onRender(() => placeLabels(layer, made.labels(), phoneLabels, "rp"));
      scene.current = made;
    } catch {
      setFailed(true);
    }
    const resized = () => scene.current?.resize();
    window.addEventListener("resize", resized);
    return () => {
      window.removeEventListener("resize", resized);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const drawn = { ...sceneOf(room, layout, { picked, guest, live, sky, looks: looks.room, colours: looks.layouts[layout.id] }), gadgets: sceneGadgets(gadgets, picked) };
  useEffect(() => {
    scene.current?.draw(drawn);
  }, [JSON.stringify(drawn)]);

  const lifted = (id: number) => {
    const now = hold.current;
    now.pointers.delete(id);
    const [left] = now.pointers.size === 1 ? [...now.pointers.values()] : [];
    if (left !== undefined) [now.x, now.y] = [left.x, left.y];
  };

  const spreadOf = (pointers: Map<number, { x: number; y: number }>) => {
    const [a, b] = [...pointers.values()];
    return a === undefined || b === undefined ? 0 : Math.hypot(a.x - b.x, a.y - b.y);
  };

  if (failed) return <p class="rp-empty">This browser can't draw 3D here (WebGL is off or missing).</p>;
  return (
    <div class="rp-stage">
      <canvas
        ref={canvas}
        class="rp-canvas"
        aria-label="The room in 3D: drag to turn it, pinch or scroll to zoom, tap a thing to pick it, then drag it to move it"
        onPointerDown={(event) => {
          const now = hold.current;
          now.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
          try {
            (event.target as HTMLCanvasElement).setPointerCapture(event.pointerId);
          } catch {
            now.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
          }
          if (now.pointers.size === 2) {
            now.spread = spreadOf(now.pointers);
            putDown();
            return;
          }
          const key = scene.current?.pick(event.clientX, event.clientY) ?? null;
          now.key = key !== null && key === picked ? key : null;
          now.x = event.clientX;
          now.y = event.clientY;
          now.moved = false;
        }}
        onPointerMove={(event) => {
          const now = hold.current;
          if (!now.pointers.has(event.pointerId)) return;
          now.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (now.pointers.size === 2) {
            const spread = spreadOf(now.pointers);
            if (now.spread > 0 && spread > 0) scene.current?.zoomBy(now.spread / spread);
            now.spread = spread;
            now.moved = true;
            return;
          }
          const dx = event.clientX - now.x;
          const dy = event.clientY - now.y;
          if (!now.moved && Math.hypot(dx, dy) < 6) return;
          now.moved = true;
          if (now.key !== null) {
            const held = gadgets.find((gadget) => `gadget-${gadget.id}` === now.key);
            if (held !== undefined) {
              now.carried = true;
              return onCarry(held, (height) => scene.current?.floorAt(event.clientX, event.clientY, height) ?? null);
            }
            const spot = scene.current?.floorAt(event.clientX, event.clientY, heightOf(layout, now.key));
            if (spot !== null && spot !== undefined) {
              now.carried = true;
              onMove(now.key, spot.x, spot.y);
            }
          } else scene.current?.orbitBy(dx, dy);
          now.x = event.clientX;
          now.y = event.clientY;
        }}
        onPointerUp={(event) => {
          const now = hold.current;
          lifted(event.pointerId);
          if (now.pointers.size > 0) return;
          if (!now.moved) onPick(scene.current?.pick(event.clientX, event.clientY) ?? null);
          putDown();
        }}
        onPointerCancel={(event) => {
          lifted(event.pointerId);
          putDown();
        }}
        onWheel={(event) => {
          event.preventDefault();
          scene.current?.zoomBy(event.deltaY > 0 ? 1.1 : 0.9);
        }}
      ></canvas>
      <div ref={labels} class="rp-labels" aria-hidden="true"></div>
      {layout.items.length === 0 && layout.devices.length === 0 && layout.projector === null && gadgets.every((gadget) => gadget.place === null) ? <p class="rp-bare">This is your room with nothing in it. Add a bed or a desk under Add, below.</p> : null}
    </div>
  );
}

function ItemPanel({ item, items, room, live, colour, onPaint, onChange, onTurn, onRemove }: { item: Item; items: Item[]; room: RoomSize; live: RoomLive | null; colour: string | null; onPaint: (colour: string | null) => void; onChange: (item: Item) => void; onTurn: () => void; onRemove: () => void }) {
  const [name, setName] = useState(item.name);
  useEffect(() => setName(item.name), [item.id, item.name]);
  const kind = liveOf(item, items);
  const look = (
    <>
      <div class="rp-row">
        <button type="button" onClick={onTurn}>
          Turn a quarter
        </button>
        <ColourField label="Colour" value={colour} usual={defaults[shapeOf(item)] ?? defaults.box} onSave={onPaint} />
      </div>
      <label class="rp-field rp-wide">
        <span>Name</span>
        <input value={name} maxLength={24} placeholder={words[item.kind]} onInput={(event) => setName((event.target as HTMLInputElement).value)} onChange={() => onChange({ ...item, name: name.trim().slice(0, 24) })} />
      </label>
      {kind === null && (item.kind === "box" || item.kind === "screen") ? <p class="small">{makeLiveSays}</p> : null}
    </>
  );
  const sizes = (
    <div class="rp-fields">
      <Field label="From the left wall (cm)" value={item.x} least={0} most={room.width} onSave={(x) => onChange({ ...item, x })} />
      <Field label="From the back wall (cm)" value={item.y} least={0} most={room.depth} onSave={(y) => onChange({ ...item, y })} />
      <Field label="Off the floor (cm)" value={item.z} least={0} most={400} onSave={(z) => onChange({ ...item, z })} />
      <Field label="Width (cm)" value={item.width} least={1} most={500} onSave={(width) => onChange({ ...item, width })} />
      <Field label="Depth (cm)" value={item.depth} least={1} most={500} onSave={(depth) => onChange({ ...item, depth })} />
      <Field label="Height (cm)" value={item.height} least={1} most={500} onSave={(height) => onChange({ ...item, height })} />
    </div>
  );
  const remove = (
    <button type="button" class="plain" onClick={onRemove}>
      Take it out
    </button>
  );
  return (
    <section class="rp-panel" aria-label="The picked item">
      <h2>{itemLabel(item)}</h2>
      {kind === null ? look : <LiveNow kind={kind} live={live} />}
      <Fold key={`${item.id}-${kind === null}`} name={kind === null ? "Exact place and size" : "Move or change it"} sub={`${item.width} by ${item.depth} cm, ${item.height} high`}>
        {kind === null ? null : look}
        {sizes}
        {kind === null ? null : remove}
      </Fold>
      {kind === null ? remove : null}
    </section>
  );
}

function PartRow({ part, onChange, onRemove }: { part: Part; onChange: (part: Part) => void; onRemove: () => void }) {
  const percent = (value: number) => Math.round(value * 100);
  const fraction = (value: number) => value / 100;
  return (
    <li class="rp-part">
      <span class="rp-part-name">{parts[part.kind]}</span>
      <div class="rp-fields">
        <Field label="Left (%)" value={percent(part.left)} least={0} most={98} onSave={(left) => onChange({ ...part, left: fraction(left), width: Math.min(part.width, 1 - fraction(left)) })} />
        <Field label="Top (%)" value={percent(part.top)} least={0} most={98} onSave={(top) => onChange({ ...part, top: fraction(top), height: Math.min(part.height, 1 - fraction(top)) })} />
        <Field label="Width (%)" value={percent(part.width)} least={2} most={100 - percent(part.left)} onSave={(width) => onChange({ ...part, width: fraction(width) })} />
        <Field label="Height (%)" value={percent(part.height)} least={2} most={100 - percent(part.top)} onSave={(height) => onChange({ ...part, height: fraction(height) })} />
      </div>
      <button type="button" class="plain" onClick={onRemove}>
        Remove {parts[part.kind].toLowerCase()}
      </button>
    </li>
  );
}

function ProjectorPanel({ projector, lines, room, onChange, onRemove }: { projector: Projector; lines: string[]; room: RoomSize; onChange: (projector: Projector) => void; onRemove: () => void }) {
  return (
    <section class="rp-panel" aria-label="The projector">
      <h2>Projector</h2>
      {lines.map((line, i) => (
        <p key={`beam-${i}`}>{line}</p>
      ))}
      <div class="rp-fields">
        <Field label="From the left wall (cm)" value={projector.x} least={1} most={room.width - 1} onSave={(x) => onChange({ ...projector, x })} />
        <Field label="From the back wall (cm)" value={projector.y} least={1} most={room.depth - 1} onSave={(y) => onChange({ ...projector, y })} />
        <Field label="Lens height (cm)" value={projector.z} least={1} most={room.height - 1} onSave={(z) => onChange({ ...projector, z })} />
        <Field label="Aim (0 back wall, 90 right)" value={projector.aim} least={0} most={359} onSave={(aim) => onChange({ ...projector, aim })} />
        <Field label="Tilt up (degrees)" value={projector.tilt} least={-60} most={90} onSave={(tilt) => onChange({ ...projector, tilt })} />
        <Field label="Throw ratio (x100)" value={Math.round(projector.throw * 100)} least={30} most={300} onSave={(ratio) => onChange({ ...projector, throw: ratio / 100 })} />
      </div>
      <h3>Projected parts</h3>
      <ul class="rp-parts">
        {projector.parts.map((part, i) => (
          <PartRow key={`${part.kind}-${i}`} part={part} onChange={(next) => onChange({ ...projector, parts: projector.parts.map((one, j) => (j === i ? next : one)) })} onRemove={() => onChange({ ...projector, parts: projector.parts.filter((_, j) => j !== i) })} />
        ))}
      </ul>
      <div class="rp-row">
        {partKinds.map((kind) => (
          <button key={kind} type="button" disabled={projector.parts.length >= mostParts} onClick={() => onChange({ ...projector, parts: [...projector.parts, newPart(kind)] })}>
            Add {parts[kind].toLowerCase()}
          </button>
        ))}
        <button type="button" class="plain" onClick={onRemove}>
          Take the projector out
        </button>
      </div>
    </section>
  );
}

function RoomForm({ room, onSave }: { room: RoomSize | null; onSave: (room: RoomSize) => void }) {
  const [size, setSize] = useState(room ?? { width: 350, depth: 400, height: 240 });
  useEffect(() => {
    if (room !== null) setSize(room);
  }, [room]);
  return (
    <form
      class="rp-in"
      aria-label="The room's size"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(size);
      }}
    >
      <p class="small">Measure wall to wall at floor level, in centimetres. The back wall is the one the projector faces most; the left wall is on your left as you face it.</p>
      <div class="rp-fields">
        <Field label="Width, left to right (cm)" value={size.width} least={100} most={2000} onSave={(width) => setSize({ ...size, width })} />
        <Field label="Depth, back to front (cm)" value={size.depth} least={100} most={2000} onSave={(depth) => setSize({ ...size, depth })} />
        <Field label="Height (cm)" value={size.height} least={180} most={500} onSave={(height) => setSize({ ...size, height })} />
      </div>
      <button type="submit">Save the room's size</button>
    </form>
  );
}

function RoomPaint({ colours, onSave }: { colours: RoomColours | null; onSave: (colours: RoomColours | null) => void }) {
  const now = colours ?? usualRoom;
  return (
    <div class="rp-row" role="group" aria-label="The room's colours">
      <ColourField label="Floor" value={now.floor} onSave={(floor) => onSave({ ...now, floor: floor ?? usualRoom.floor })} />
      <ColourField label="Walls" value={now.walls} onSave={(walls) => onSave({ ...now, walls: walls ?? usualRoom.walls })} />
      <ColourField label="Ceiling" value={now.ceiling} onSave={(ceiling) => onSave({ ...now, ceiling: ceiling ?? usualRoom.ceiling })} />
      {colours === null ? null : (
        <button type="button" class="plain" onClick={() => onSave(null)}>
          Usual colours
        </button>
      )}
    </div>
  );
}

function App() {
  const [page, setPage] = useState<RoomTwinPage | null>(null);
  const [status, setStatus] = useState<Status>({ text: "Loading the room...", bad: false });
  const [chosen, setChosen] = useState<string | null>(null);
  const [draft, setDraft] = useState<Layout | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState("desk");
  const [device, setDevice] = useState("");
  const [name, setName] = useState("");
  const [looks, setLooks] = useState<RoomLooks>(noLooks);
  const painting = useRef<{ line: Promise<void>; waiting: number }>({ line: Promise.resolve(), waiting: 0 });
  const latest = useRef<Layout | null>(null);
  const known = useRef(false);
  const again = useRef<number | undefined>(undefined);
  const saver = useRef<ReturnType<typeof createLayoutSaver> | null>(null);
  saver.current ??= createLayoutSaver({ put: (layout) => ask("PUT", `/layouts/${layout.id}`, layoutBody(layout)).catch(() => null), say: (text, bad) => setStatus({ text, bad }), saved: (id) => loadNow.current(id) });
  const saves = saver.current;
  const kit = useGadgets(ask);
  const { live, sky, says: liveSays } = useLive(ask);

  const load = async (keep: string | null = chosen) => {
    window.clearTimeout(again.current);
    const reply = await ask("GET", "").catch(() => null);
    if (reply === null || reply.status >= 500) {
      if (!known.current) again.current = window.setTimeout(() => void loadNow.current(null), readAgainMs);
      return setStatus({ text: notLoadedSays(reply, known.current), bad: true });
    }
    if (reply.status === 401) return setStatus({ text: "Log in on the hub's main page first, then come back.", bad: true });
    if (reply.status === 404) return setStatus({ text: errorOf(reply.json, "The 3D room is switched off."), bad: true });
    const read = readRoomTwinPage(reply.json);
    if (!reply.ok || read === null) return setStatus({ text: "The room couldn't be read.", bad: true });
    setPage(read);
    known.current = true;
    if (painting.current.waiting === 0) setLooks(read.looks ?? noLooks);
    if (saves.waiting()) return;
    const id = openingLayout(read, keep);
    const layout = read.layouts.find((one) => one.id === id) ?? null;
    setChosen(layout?.id ?? null);
    setDraft(layout);
    latest.current = layout;
    setName(layout?.name ?? "");
    setStatus({ text: read.room === null ? `Your room isn't here yet.${read.guest ? "" : " Start one of these two ways."}` : "", bad: false });
  };

  const loadNow = useRef(load);
  loadNow.current = load;

  useEffect(() => {
    void load(null);
    const sendNow = () => void (saves.waiting() ? saves.flush() : undefined);
    const hidden = () => {
      if (document.hidden) sendNow();
    };
    const leaving = (event: BeforeUnloadEvent) => {
      if (!saves.lost()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", sendNow);
    window.addEventListener("online", sendNow);
    window.addEventListener("beforeunload", leaving);
    return () => {
      window.clearTimeout(again.current);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", sendNow);
      window.removeEventListener("online", sendNow);
      window.removeEventListener("beforeunload", leaving);
    };
  }, []);

  const change = (next: Layout, now = false) => {
    const shown = unsaved(next);
    latest.current = shown;
    setDraft(shown);
    saves.change(shown, now ? 0 : undefined);
  };

  const paint = (body: unknown, next: (now: RoomLooks) => RoomLooks) => {
    setLooks(next);
    painting.current.waiting += 1;
    painting.current.line = painting.current.line.then(async () => {
      const reply = (await saves.flush()) ? await ask("PUT", "/looks", body).catch(() => null) : null;
      painting.current.waiting -= 1;
      if (reply?.ok === true) return setStatus({ text: "Saved.", bad: false });
      const why = reply === null ? "The hub couldn't be reached" : errorOf(reply.json, "That didn't work").replace(/[.]$/, "");
      if (painting.current.waiting === 0) await loadNow.current();
      setStatus({ text: `${why}. That colour wasn't saved.`, bad: true });
    });
  };

  const act = async (method: string, path: string, body: unknown, done: string, keep?: string | null, once?: string): Promise<boolean> => {
    if (!(await saves.flush())) return false;
    const reply = await ask(method, path, body, once === undefined ? undefined : keyUntilSaved(once)).catch(() => null);
    if (once !== undefined && reply !== null && reply.status < 500) saveAnswered(once);
    if (reply === null || !reply.ok) {
      setStatus({ text: reply === null ? "The hub couldn't be reached." : errorOf(reply.json, "That didn't work."), bad: true });
      return false;
    }
    const made = typeof reply.json === "object" && reply.json !== null ? (reply.json as { id?: unknown }).id : undefined;
    await load(typeof made === "string" ? made : keep === undefined ? chosen : keep);
    setStatus({ text: done, bad: false });
    return true;
  };

  if (page === null) return <p class={`rp-status${status.bad ? " rp-bad" : ""}`}>{status.text}</p>;
  const room = page.room;
  const layout = draft;
  const pickedItem = layout !== null && picked?.startsWith("item-") ? (layout.items.find((item) => `item-${item.id}` === picked) ?? null) : null;
  const pickedDevice = layout !== null && picked?.startsWith("device-") ? (layout.devices.find((one) => `device-${one.id}` === picked) ?? null) : null;
  const pickedGadget = kit.gadgets.find((gadget) => `gadget-${gadget.id}` === picked && gadget.place !== null) ?? null;
  const free = layout === null ? [] : unplaced(page, layout);

  const measure = <RoomForm room={room} onSave={(size) => void act("PUT", "/room", size, `Saved: ${metres(size.width)} by ${metres(size.depth)}.`)} />;
  const fromFile = <FilePanel page={page} onPut={(file, says) => act("POST", "/import", file, `Put in: ${says}.`, null, JSON.stringify(file))} />;
  const said = (
    <p class={`rp-status${status.bad ? " rp-bad" : ""}`} aria-live="polite">
      {status.text}
    </p>
  );

  if (room === null) {
    return (
      <>
        {said}
        {page.guest ? null : (
          <section class="rp-panel" aria-label="Put in a room from a file">
            <h2>Put in a room from a file</h2>
            {fromFile}
          </section>
        )}
        <section class="rp-panel" aria-label="Measure it by hand">
          <h2>{page.guest ? "Measure it by hand" : "Or measure it by hand"}</h2>
          {measure}
        </section>
      </>
    );
  }

  const beam = layout === null ? [] : beamLines(layout, room);
  const isLive = layout !== null && layout.items.some((item) => liveOf(item, layout.items) !== null);

  return (
    <>
      <div class="rp-bar">
        <select
          class="rp-which"
          aria-label="Layout"
          value={chosen ?? ""}
          onChange={(event) => {
            const wanted = (event.target as HTMLSelectElement).value;
            void saves.flush().then((went) => {
              if (!went) return setPage((now) => (now === null ? null : { ...now }));
              setPicked(null);
              return load(wanted);
            });
          }}
        >
          {page.layouts.map((one) => (
            <option key={one.id} value={one.id}>
              {one.current ? `${one.name} (now)` : one.by === "ai" ? `${one.name} (suggested)` : one.name}
            </option>
          ))}
        </select>
        <button type="button" disabled={layout === null || page.layouts.length >= mostLayouts} onClick={() => layout !== null && void act("POST", "/layouts", { name: `${layout.name.slice(0, 24)} copy`, from: layout.id }, "Copied it as a new draft.")}>
          Copy
        </button>
        <button type="button" aria-label="New layout" disabled={page.layouts.length >= mostLayouts} onClick={() => void act("POST", "/layouts", { name: newLayoutName(page), items: [], devices: [], projector: null }, "Added a layout.")}>
          New
        </button>
      </div>
      {said}
      {layout !== null ? (
        <>
          {kit.says === "" ? null : (
            <p class={`rp-status${kit.bad ? " rp-bad" : ""}`} aria-live="polite">
              {kit.says}
            </p>
          )}
          <Stage
            room={room}
            layout={layout}
            gadgets={kit.gadgets}
            picked={picked}
            guest={page.guest}
            live={live}
            sky={sky}
            looks={looks}
            onPick={setPicked}
            onMove={(key, x, y) => {
              const next = moveTo(latest.current ?? layout, key, x, y, room);
              latest.current = next;
              setDraft(next);
              saves.change(next, null);
            }}
            onCarry={(gadget, spotAt) => {
              const place = dropPlace(spotAt, gadget, room, layout.items);
              if (place !== null) kit.drag(gadget.id, place);
            }}
            onMoved={(key) => (key.startsWith("gadget-") ? kit.drop() : latest.current !== null && change(latest.current))}
          />
          <div class="rp-chips">
            <LiveChips items={layout.items} live={live} picked={picked} onPick={setPicked} />
            <GadgetChips gadgets={kit.gadgets} known={kit.known} picked={picked} onPick={setPicked} />
          </div>
          {isLive && liveSays !== "" ? <p class="small">{liveSays}</p> : null}
          {pickedGadget !== null && pickedGadget.place !== null ? (
            <GadgetPanel
              gadget={pickedGadget}
              known={kit.known}
              outside={isPastWalls(pickedGadget.place, room)}
              now={Date.now()}
              height={
                <div class="rp-fields">
                  <Field label="Off the floor (cm)" value={pickedGadget.place.z} least={0} most={room.height} onSave={(z) => pickedGadget.place !== null && kit.put(pickedGadget.id, { ...pickedGadget.place, z })} />
                </div>
              }
              onTake={() => (setPicked(null), kit.take(pickedGadget.id))}
            />
          ) : null}
          {pickedItem !== null ? (
            <ItemPanel
              item={pickedItem}
              items={layout.items}
              room={room}
              live={live}
              colour={colourOf(looks.layouts[layout.id], pickedItem.id)}
              onPaint={(colour) => paint({ layout: layout.id, item: pickedItem.id, colour }, (now) => withColour(now, layout.id, pickedItem.id, colour))}
              onChange={(item) => change({ ...layout, items: layout.items.map((one) => (one.id === item.id ? { ...item, outside: false } : one)) })}
              onTurn={() => change({ ...layout, items: layout.items.map((one) => (one.id === pickedItem.id ? { ...turned(one, room), outside: false } : one)) })}
              onRemove={() => {
                setPicked(null);
                change(without(layout, `item-${pickedItem.id}`), true);
              }}
            />
          ) : null}
          {pickedDevice !== null ? (
            <section class="rp-panel" aria-label="The picked device">
              <h2>{deviceLabel(pickedDevice)}</h2>
              <p class="small">{page.guest ? "" : pickedDevice.online === true ? "On now." : pickedDevice.online === false ? "Off now." : "Whether it's on isn't known."}</p>
              <div class="rp-fields">
                <Field label="Off the floor (cm)" value={pickedDevice.z} least={0} most={room.height} onSave={(z) => change({ ...layout, devices: layout.devices.map((one) => (one.id === pickedDevice.id ? { ...one, z } : one)) })} />
              </div>
              <button type="button" class="plain" onClick={() => (setPicked(null), change(without(layout, `device-${pickedDevice.id}`), true))}>
                Take it off
              </button>
            </section>
          ) : null}
          {picked === "projector" && layout.projector !== null ? <ProjectorPanel projector={layout.projector} lines={beam} room={room} onChange={(projector) => change({ ...layout, projector })} onRemove={() => (setPicked(null), change(without(layout, "projector"), true))} /> : null}
          {picked === null ? <p class="small">Tap a thing to see it, then drag it to move it. Drag empty space to turn the room, and pinch or scroll to zoom.</p> : null}
          <Fold name="Add" sub="Furniture, devices, gadgets and the projector">
            <div class="rp-row">
              <select value={adding} aria-label="What to add" onChange={(event) => setAdding((event.target as HTMLSelectElement).value)}>
                {itemKinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {words[kind]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={layout.items.length >= mostItems}
                onClick={() => {
                  const item = newItem(adding, room, layout.items, Object.keys(looks.layouts[layout.id] ?? {}));
                  setPicked(`item-${item.id}`);
                  change({ ...layout, items: [...layout.items, { ...item, outside: false }] }, true);
                }}
              >
                Add it
              </button>
            </div>
            {page.devices.state === "off" ? null : (
              <div class="rp-row">
                <select value={device} aria-label="Device to place" onChange={(event) => setDevice((event.target as HTMLSelectElement).value)}>
                  <option value="">A device from the network...</option>
                  {free.map((one) => (
                    <option key={one.id} value={one.id}>
                      {deviceLabel(one)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={device === ""}
                  onClick={() => {
                    const found = free.find((one) => one.id === device);
                    if (found === undefined) return;
                    setPicked(`device-${found.id}`);
                    setDevice("");
                    change(placeDevice(layout, found, room), true);
                  }}
                >
                  Place it
                </button>
              </div>
            )}
            {page.guest ? null : (
              <AddGadget
                gadgets={kit.gadgets}
                known={kit.known}
                room={room}
                items={layout.items}
                onPlace={(id, place) => {
                  setPicked(`gadget-${id}`);
                  kit.put(id, place);
                }}
              />
            )}
            {layout.projector === null ? (
              <button
                type="button"
                onClick={() => {
                  setPicked("projector");
                  change({ ...layout, projector: newProjector(room) }, true);
                }}
              >
                Add the projector
              </button>
            ) : null}
            <p class="small">{makeLiveSays}</p>
          </Fold>
          {layout.projector === null || picked === "projector" ? null : (
            <Fold name="The projector's picture" sub={beam.slice(0, 2).join(" ")}>
              {beam.map((line, i) => (
                <p key={`beam-${i}`}>{line}</p>
              ))}
              <button type="button" onClick={() => setPicked("projector")}>
                Change the projector
              </button>
            </Fold>
          )}
          <Fold name="This layout" sub={layout.current ? "How the room is now" : layout.by === "ai" ? "Suggested by Jarvis or Claude" : "A draft: nothing in the room changes"}>
            <p class="small">{layout.current ? "This is how the room is now." : layout.by === "ai" ? "Suggested by Jarvis or Claude: a draft until you make it how the room is now." : "A draft: nothing in the room changes."}</p>
            <div class="rp-row">
              <input value={name} maxLength={32} aria-label="Layout name" onInput={(event) => setName((event.target as HTMLInputElement).value)} />
              <button type="button" disabled={name.trim() === "" || name.trim() === layout.name} onClick={() => change({ ...layout, name: name.trim() }, true)}>
                Rename
              </button>
            </div>
            <div class="rp-row">
              <button type="button" disabled={layout.shown} onClick={() => void act("POST", "/shown", { id: layout.id }, "The wall shows this layout now.")}>
                Show this one on the wall
              </button>
              <button type="button" disabled={layout.current} onClick={() => void act("POST", "/current", { id: layout.id }, "That's how the room is now.")}>
                The room is like this now
              </button>
              <button type="button" class="plain" disabled={layout.current} onClick={() => {
                  if (!window.confirm(`Delete ${layout.name}? It can't be brought back.`)) return;
                  saves.forget();
                  void act("DELETE", `/layouts/${layout.id}`, undefined, "Deleted that layout.", null);
                }}
              >
                Delete it
              </button>
            </div>
          </Fold>
        </>
      ) : (
        <p class="rp-empty">Add a layout to start: New, above.</p>
      )}
      <Fold name="Room size and colours" sub={`${roomSizeWords(room)}, ${metres(room.height)} high`}>
        {page.guest ? null : <RoomPaint colours={looks.room} onSave={(colours) => paint({ room: colours }, (now) => ({ ...now, room: colours }))} />}
        {measure}
      </Fold>
      {page.guest ? null : (
        <Fold name="Put in a room from a file" sub="Adds its layouts to the ones here">
          {fromFile}
        </Fold>
      )}
      <p class="small">{roomNote}</p>
    </>
  );
}

const box = document.getElementById("rp-app");
const waiting = document.getElementById("rp-waiting");
if (box !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<App />, box);
}
