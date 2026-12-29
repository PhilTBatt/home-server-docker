import { useEffect, useRef, useState } from "preact/hooks";
import type { Circuit } from "../model.js";
import { askHub, loginWords, offlineWords } from "../api.js";
import { LoginDoor } from "./login-door.js";
import { Sheet } from "./sheet.js";

export const benchPage = "benchcam.html?from=studio";
export const unsavedWords = "Couldn't save the circuit first, so it isn't open to build yet. Try again when it says Saved.";

export type BuildDoorProps = { circuit: Circuit; name: string; id: string | null; save: () => Promise<boolean>; loggedOut?: () => boolean; go?: (address: string) => void; ask?: typeof askHub };

export async function openBuild({ circuit, name, id, save, loggedOut = () => false, go = (address) => location.assign(address), ask = askHub }: BuildDoorProps): Promise<string | null> {
  if (id !== null) {
    if (!(await save())) return loggedOut() ? loginWords : unsavedWords;
    go(`${benchPage}#circuit=${id}`);
    return null;
  }
  const reply = await ask("POST", "/api/guides/open", { circuit, title: name });
  if (reply === null) return `Couldn't open it to build: ${offlineWords}.`;
  if (reply.status === 401) return loginWords;
  if (reply.status < 200 || reply.status > 299) {
    const error = typeof reply.json === "object" && reply.json !== null ? (reply.json as { error?: unknown }).error : undefined;
    return `Couldn't open it to build: ${typeof error === "string" ? error.slice(0, 160) : "the hub said no"}.`;
  }
  go(benchPage);
  return null;
}

export const openingWords = "Opening it to build…";

export function BuildSheet({ onClose, ...props }: BuildDoorProps & { onClose: () => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const alive = useRef(true);
  const open = async () => {
    setProblem(null);
    const { go = (address: string) => location.assign(address) } = latest.current;
    const said = await openBuild({ ...latest.current, go: (address) => (alive.current ? go(address) : undefined) });
    if (alive.current) setProblem(said);
  };
  useEffect(() => {
    const cameBack = (event: PageTransitionEvent) => {
      if (event.persisted) onClose();
    };
    window.addEventListener("pageshow", cameBack);
    void open();
    return () => {
      alive.current = false;
      window.removeEventListener("pageshow", cameBack);
    };
  }, []);
  return (
    <Sheet title="Build it for real" onClose={onClose}>
      <p class="cs-muted" role={problem === null ? "status" : "alert"}>
        {problem ?? openingWords}
      </p>
      <LoginDoor words={problem} />
      {problem === null ? null : (
        <button type="button" class="cs-pill" onClick={() => void open()}>
          Try again
        </button>
      )}
    </Sheet>
  );
}
