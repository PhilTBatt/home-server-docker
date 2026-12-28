import { useEffect, useRef, useState } from "preact/hooks";
import type { Check } from "../checks.js";
import { askHub } from "../api.js";
import type { Design } from "../model.js";
import { screws } from "../screws.js";
import { pickTool } from "../store.js";
import type { FgContext, FgPanel } from "./studio.js";

export const checkAfterMs = 350;
const none: readonly Check[] = [];
export function unchecked(why: string): Check {
  return { id: "unchecked", group: "print", answer: "unknown", say: `Not checked. ${why}`, parts: [], at: null };
}

type Seen = { checks: readonly Check[]; busy: boolean; pick: string | null; setPick: (id: string | null) => void };

export function sendable(checks: readonly Check[]): { id: string; group: string; answer: string; say: string }[] {
  return checks.slice(0, 60).map((check) => ({ id: check.id.slice(0, 60), group: check.group, answer: check.answer, say: check.say.slice(0, 300) }));
}

function useChecks(context: FgContext): Seen {
  const [found, setFound] = useState<{ of: Design | null; opened: number; checks: readonly Check[]; ran: boolean }>({ of: null, opened: -1, checks: none, ran: false });
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const turn = useRef(0);
  const { design, forge, built } = context;
  const { opened } = context.state;
  const checks = found.opened === opened ? found.checks : none;
  useEffect(() => {
    const mine = turn.current + 1;
    turn.current = mine;
    if (design.parts.length === 0) {
      setFound({ of: design, opened, checks: none, ran: false });
      setBusy(false);
      return;
    }
    setBusy(true);
    const wait = window.setTimeout(async () => {
      const answer = await forge.check(design);
      if (turn.current !== mine) return;
      setBusy(false);
      setFound(answer.kind === "checked" ? { of: design, opened, checks: answer.checks, ran: true } : { of: design, opened, checks: [unchecked(answer.kind === "failed" ? answer.words : "It couldn't be worked out.")], ran: false });
    }, checkAfterMs);
    return () => clearTimeout(wait);
  }, [design, forge, built === null]);
  const all = [...context.tried, ...checks];
  const { id, rev } = context.state.doc;
  const unsaved = context.unsaved;
  useEffect(() => {
    if (id === null || unsaved || !found.ran || found.of !== design || checks.length === 0 || context.readOnly) return;
    void askHub("PUT", `/api/forge/designs/${id}/checks`, { rev, checks: sendable(all) });
  }, [id, rev, unsaved, design, found, context.tried.map((one) => one.say).join("|")]);
  return { checks, busy, pick, setPick };
}

export const checksPanel: FgPanel = {
  id: "checks",
  use: useChecks,
  checks: (_context, mine) => (mine as Seen).checks,
  busy: (_context, mine) => (mine as Seen).busy,
  actions: (context, partId, mine) => {
    const seen = mine as Seen;
    const open = seen.pick === partId;
    return (
      <>
        <button type="button" class="fg-action" data-act="hole" aria-expanded={open ? "true" : "false"} onClick={() => seen.setPick(open ? null : partId)}>
          Screw hole
        </button>
        {open ? (
          <div class="fg-screws" role="group" aria-label="Which screw the hole is for">
            {screws.map((screw) => (
              <button
                type="button"
                class="fg-pill"
                data-screw={screw.name}
                aria-label={`A hole an ${screw.name} screw passes through, ${screw.normal} mm`}
                onClick={() => {
                  seen.setPick(null);
                  context.edit((before) => pickTool(before, { kind: "hole", id: partId, r: screw.normal / 2, name: screw.name }));
                }}
              >
                {screw.name}
              </button>
            ))}
          </div>
        ) : null}
      </>
    );
  },
};
