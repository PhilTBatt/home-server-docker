import { useLayoutEffect, useRef } from "preact/hooks";
import type { Check, Result } from "../check.js";
import { onlyOne, type Build, type Kind, type Part, type PlugKind } from "../model.js";
import type { DrawerPart } from "../owned.js";
import { plugOrder, plugShort, summaryOf, type Selection } from "../store.js";
import type { Guests } from "../../studio/guests.js";
import { KindIcon } from "./icons.js";
import { PartPanel, PlugPanel, type PartActions } from "./part-panel.js";
import type { Typed } from "./typed.js";

export const buildOrder: readonly Kind[] = ["case", "board", "cpu", "cooler", "memory", "storage", "gpu", "psu", "fan"];
export const shortKinds: Readonly<Record<Kind, string>> = { cpu: "CPU", cooler: "Cooler", board: "Board", memory: "Memory", gpu: "Graphics", storage: "Storage", psu: "Power", case: "Case", fan: "Fan" };
export type DrawerMarks = Readonly<Partial<Record<Kind, "sure" | "guess" | "none">>>;
export const startWords = "Start with the case: everything else goes inside it.";

const markWords: Readonly<Record<Result, string>> = { fits: "Fits", unknown: "Look up", no: "Clashes" };

export function markOf(part: Part, checks: readonly Check[]): { tone: Result | "bench"; words: string } | null {
  const mine = checks.filter((check) => check.ids.includes(part.id)).map((check) => check.result);
  const worst = (["no", "unknown"] as const).find((result) => mine.includes(result));
  if (worst !== undefined) return { tone: worst, words: markWords[worst] };
  if (part.kind !== "case" && part.at === null) return { tone: "bench", words: "Not fitted" };
  return mine.length === 0 ? null : { tone: "fits", words: markWords.fits };
}

export function partsTitle(build: Build, checks: readonly Check[]): string {
  const count = build.parts.length;
  if (count === 0) return "No parts yet";
  const { problems, unknown, fits } = summaryOf(checks);
  const parts = `${count} part${count === 1 ? "" : "s"}`;
  if (problems > 0) return `${parts}, ${problems} clash${problems === 1 ? "" : "es"}`;
  if (unknown > 0) return `${parts}, ${unknown} to look up`;
  return fits > 0 && count > 1 ? `${parts}, all fit` : parts;
}

export type BuildShelfProps = {
  build: Build;
  checks: readonly Check[];
  selected: Selection | null;
  drawer: readonly DrawerPart[] | null;
  marks: DrawerMarks;
  guests: Guests;
  typed: Typed;
  actions: PartActions;
  readOnly: boolean;
  onPart: (id: string) => void;
  onCables: () => void;
};

export function BuildShelf({ build, checks, selected, drawer, marks, guests, typed, actions, readOnly, onPart, onCables }: BuildShelfProps) {
  const root = useRef<HTMLDivElement>(null);
  const listAt = useRef(0);
  const from = useRef<string | null>(null);
  const part = selected?.what === "part" ? build.parts.find((one) => one.id === selected.id) : undefined;
  const plug = selected?.what === "plug" ? build.plugs.find((one) => one.id === selected.id) : undefined;
  const shown = part?.id ?? plug?.id ?? null;
  const scroller = (): Element | null => root.current?.parentElement ?? null;
  useLayoutEffect(() => {
    const box = scroller();
    if (box === null) return;
    box.scrollTop = shown === null ? listAt.current : 0;
    if (shown === null && from.current !== null && (document.activeElement === null || document.activeElement === document.body)) root.current?.querySelector<HTMLElement>(`[data-row="${from.current}"]`)?.focus({ preventScroll: true });
  }, [shown]);
  const open = (id: string) => {
    listAt.current = scroller()?.scrollTop ?? 0;
    from.current = id;
    onPart(id);
  };
  const more = buildOrder.filter((kind) => !onlyOne.includes(kind) && build.parts.some((one) => one.kind === kind));
  return (
    <div ref={root}>
      {part !== undefined ? <PartPanel key={part.id} part={part} build={build} checks={checks} drawer={drawer} guests={guests} actions={actions} typed={typed} /> : null}
      {plug !== undefined ? <PlugPanel plug={plug} build={build} actions={actions} /> : null}
      {shown !== null ? null : (
        <>
          {build.parts.length === 0 && !readOnly ? <p class="pc-muted">{startWords}</p> : null}
          <ul class="pc-rows" aria-label="Parts">
            {buildOrder.flatMap((kind) => {
              const mine = build.parts.filter((one) => one.kind === kind);
              if (mine.length > 0)
                return mine.map((one) => {
                  const mark = markOf(one, checks);
                  return (
                    <li key={one.id}>
                      <button type="button" class="pc-row-part" data-row={one.id} onClick={() => open(one.id)}>
                        <KindIcon kind={kind} size={22} />
                        <span class="pc-row-kind">{shortKinds[kind]}</span>
                        <span class="pc-row-name">{one.name}</span>
                        {mark === null ? null : <span class={`pc-row-mark pc-row-${mark.tone}`}>{mark.words}</span>}
                      </button>
                    </li>
                  );
                });
              if (readOnly) return [];
              const owned = guests === "none" ? (marks[kind] ?? "none") : "none";
              return [
                <li key={kind}>
                  <button type="button" class="pc-row-part pc-row-empty" aria-label={`Add: ${shortKinds[kind]}${owned === "sure" ? ", one's in your drawer" : owned === "guess" ? ", one might be in your drawer" : ""}`} onClick={() => actions.pick(kind)}>
                    <KindIcon kind={kind} size={22} />
                    <span class="pc-row-kind">{shortKinds[kind]}</span>
                    <span class="pc-row-name">{owned === "sure" ? "One's in your drawer" : owned === "guess" ? "Maybe in your drawer" : ""}</span>
                    <span class="pc-row-mark pc-row-add">Add</span>
                  </button>
                </li>,
              ];
            })}
            {readOnly ? null : (
              <li>
                <button type="button" class="pc-row-part" onClick={onCables}>
                  <KindIcon kind="cables" size={22} />
                  <span class="pc-row-kind">Cables</span>
                  <span class="pc-row-name">{build.plugs.length === 0 ? "None plugged in" : `${build.plugs.length} plugged in`}</span>
                  <span class="pc-row-mark pc-row-add">Plug in</span>
                </button>
              </li>
            )}
          </ul>
          {readOnly || more.length === 0 ? null : (
            <div class="pc-another" role="group" aria-label="Add another">
              <span>Add another</span>
              {more.map((kind) => (
                <button key={kind} type="button" class="pc-pill" onClick={() => actions.pick(kind)}>
                  {shortKinds[kind]}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function CableList({ cable, free, obvious, onPick, onDone, onAuto }: { cable: PlugKind | null; free: Readonly<Record<PlugKind, number>>; obvious: number; onPick: (kind: PlugKind) => void; onDone: () => void; onAuto: () => void }) {
  return (
    <div>
      <div class="pc-actions">
        <button type="button" class="pc-action" aria-label={obvious === 0 ? "Auto-plug what's obvious: nothing has only one right place" : `Auto-plug what's obvious: ${obvious} cable${obvious === 1 ? "" : "s"}`} disabled={obvious === 0} onClick={onAuto}>
          Plug the obvious ({obvious})
        </button>
        <button type="button" class="pc-action" aria-label="Done with cables" onClick={onDone}>
          Done
        </button>
      </div>
      <ul class="pc-rows" aria-label="Cables to plug in">
        {plugOrder.map((kind) => (
          <li key={kind}>
            <button type="button" class="pc-row-part" aria-pressed={cable === kind ? "true" : "false"} aria-label={`${plugShort[kind]}: ${free[kind] === 0 ? "nothing left to plug" : `${free[kind]} free`}`} onClick={() => onPick(kind)}>
              <span class={`pc-plug-swatch pc-plug-${kind}`} aria-hidden="true"></span>
              <span class="pc-row-name pc-row-cable">{plugShort[kind]}</span>
              <span class="pc-row-mark">{free[kind] === 0 ? "None left" : `${free[kind]} free`}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
