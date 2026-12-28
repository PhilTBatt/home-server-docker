import type { ComponentChildren, ComponentType } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { askHub, padWords, wirePad } from "../../bench-pad.js";

export const sending = "Putting it on the wall…";
export const loginWords = "Log in on the hub's main page first, then come back.";
export const askMs = 30_000;

export async function putOnWall(what: "circuit" | "pc" | "model", id: string | null, ask: typeof askHub = askHub): Promise<{ on: boolean; words: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { status, reply } = await Promise.race([ask("/api/bench/show", { what, id }), new Promise<never>((_, refuse) => (timer = setTimeout(refuse, askMs)))]);
    if (status === 401) return { on: false, words: loginWords };
    const fields = typeof reply === "object" && reply !== null ? (reply as Record<string, unknown>) : {};
    return status === 200 ? { on: true, words: typeof fields.say === "string" ? fields.say.slice(0, 160) : "It's on the wall." } : { on: false, words: padWords(status, reply) };
  } catch {
    return { on: false, words: "Couldn't reach the hub." };
  } finally {
    clearTimeout(timer);
  }
}

export function WallSheet({ what, id, unsaved, prefix, Sheet, onClose }: { what: "circuit" | "pc"; id: string | null; unsaved: boolean; prefix: "cs" | "pc"; Sheet: ComponentType<{ title: string; onClose: () => void; children: ComponentChildren }>; onClose: () => void }) {
  const [shown, setShown] = useState<{ on: boolean; words: string }>({ on: false, words: sending });
  const [turning, setTurning] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const pad = useRef<ReturnType<typeof wirePad> | null>(null);
  useEffect(() => {
    let live = true;
    void putOnWall(what, id).then((answer) => (live ? setShown(answer) : undefined));
    return () => {
      live = false;
    };
  }, [what, id]);
  useEffect(() => {
    if (!shown.on || box.current === null) return;
    const wired = wirePad(box.current, setTurning);
    pad.current = wired;
    return () => wired.close();
  }, [shown.on]);
  return (
    <Sheet title="On the wall" onClose={onClose}>
      <p class={`${prefix}-muted`} role="status">
        {shown.words}
      </p>
      {shown.words === loginWords ? (
        <a class={`${prefix}-pill`} href={what === "pc" ? "/#pc" : "/#circuits"}>
          Log in
        </a>
      ) : null}
      {unsaved && shown.on ? <p class={`${prefix}-muted`}>Your last change shows there once it's saved.</p> : null}
      {shown.on ? (
        <>
          <div ref={box} class={`${prefix}-wall-pad`} aria-label="Drag here to turn it on the wall, pinch to zoom">
            <span aria-hidden="true">Drag to turn it. Pinch to zoom.</span>
          </div>
          <p class={`${prefix}-muted`} aria-live="polite">
            {turning}
          </p>
          <button type="button" class={`${prefix}-pill`} onClick={() => void pad.current?.straighten()}>
            Straighten
          </button>
        </>
      ) : null}
    </Sheet>
  );
}
