import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { haveOps } from "../costs.js";
import { factNames, factSpecs, kindNames, placeWords, plugNames, pounds, socketWords, type Build, type Have, type Op, type Part } from "../model.js";
import { matchPart, matchWords, type DrawerPart } from "../owned.js";
import type { Selection } from "../store.js";
import type { Guests } from "../../studio/guests.js";
import { BinIcon, CloseIcon, MoveIcon } from "./icons.js";
import { useTyped, type Typed } from "./typed.js";

export type InspectorActions = { ops: (ops: Op[]) => void; move: (id: string) => void; remove: (id: string) => void; unplug: (id: string) => void; close: () => void };

const haveWords: Readonly<Record<Have, string>> = { need: "Still need", owned: "Own it", bought: "Bought" };

function amount(value: number): string {
  return String(Number(value.toPrecision(4)));
}

export function factWords(kind: Part["kind"], fact: string, value: unknown): string {
  if (value === null) return "not known";
  if (typeof value === "boolean") return value ? "yes" : "no";
  const spec = factSpecs[kind][fact];
  if (typeof value === "number") return spec !== undefined && "unit" in spec && spec.unit !== undefined ? `${amount(value)} ${spec.unit}` : amount(value);
  if (typeof value === "string") return value === "m2" ? "M.2" : value;
  if (fact === "power" && typeof value === "object" && value !== null && !Array.isArray(value)) {
    const plugs = value as { six: number; eight: number; hpwr: number };
    const list = [plugs.hpwr > 0 ? `${plugs.hpwr} × 16-pin` : "", plugs.eight > 0 ? `${plugs.eight} × 8-pin` : "", plugs.six > 0 ? `${plugs.six} × 6-pin` : ""].filter((one) => one !== "");
    return list.length === 0 ? "none" : list.join(", ");
  }
  if (fact === "m2" && Array.isArray(value)) return `${value.length} slot${value.length === 1 ? "" : "s"}`;
  if (Array.isArray(value)) return value.length === 0 ? "none" : value.join(", ");
  return "set";
}

function PartPanel({ part, build, drawer, guests, actions, typed }: { typed?: Typed; part: Part; build: Build; drawer: readonly DrawerPart[] | null; guests: Guests; actions: InspectorActions }) {
  const [paid, setPaid] = useTyped(typed, `paid ${part.id}`, part.paid === null ? "" : (part.paid / 100).toFixed(2));
  const [problem, setProblem] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const told = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (problem !== null) told.current?.scrollIntoView({ block: "nearest" });
  }, [problem]);
  useEffect(() => setProblem(null), [part.id, part.paid]);
  const facts = Object.entries(part.facts as Record<string, unknown>);
  const known = facts.filter(([, value]) => value !== null);
  const shown = all ? facts : known.slice(0, 6);
  const match = drawer === null ? null : matchWords(matchPart(part, drawer));
  const where = part.kind === "case" ? "The frame everything sits in" : part.at === null ? "On the bench, not fitted" : `In ${placeWords(part.at)}`;
  const setHave = (have: Have, text: string) => {
    const made = haveOps(part, have, text);
    if ("problem" in made) return setProblem(made.problem);
    setProblem(null);
    actions.ops(made.ops);
  };
  return (
    <>
      <div class="pc-inspector-top">
        <h2>
          <span class="pc-kind-name">{kindNames[part.kind]}</span>
          <span class="pc-part-name">{part.name}</span>
        </h2>
        <button type="button" class="pc-round" aria-label="Close" onClick={actions.close}>
          <CloseIcon />
        </button>
      </div>
      <p class="pc-where">
        {where}
        {part.guess ? <span class="pc-guess-note"> · a guess from your parts drawer</span> : null}
        {part.ref === null ? <span class="pc-guess-note"> · added by hand</span> : null}
      </p>
      {match === null ? null : <p class={`pc-drawer-line${match.startsWith("Might") ? " pc-drawer-guess" : ""}`}>{match}</p>}
      <dl class="pc-facts">
        {shown.map(([fact, value]) => (
          <div class="pc-fact" key={fact}>
            <dt>{factNames[fact] ?? fact}</dt>
            <dd class={value === null ? "pc-unknown" : ""}>{factWords(part.kind, fact, value)}</dd>
          </div>
        ))}
      </dl>
      {facts.length > shown.length || all ? (
        <button type="button" class="pc-pill pc-more-facts" onClick={() => setAll(!all)}>
          {all ? "Fewer facts" : `All ${facts.length} facts`}
        </button>
      ) : null}
      <div class="pc-units" role="group" aria-label="Have it?">
        {(["need", "owned", "bought"] as const).map((have) => (
          <button type="button" class="pc-unit" aria-pressed={part.have === have ? "true" : "false"} onClick={() => setHave(have, have === "need" ? "" : paid)}>
            {haveWords[have]}
          </button>
        ))}
      </div>
      {part.have === "need" ? null : (
        <div class="pc-paid" hidden={guests !== "none"}>
          <label class="pc-paid-label" for="pc-paid">
            Paid (£)
          </label>
          <input id="pc-paid" class="pc-number" inputMode="decimal" value={paid} placeholder={part.paid === null ? "not set" : pounds(part.paid)} onInput={(event) => setPaid((event.target as HTMLInputElement).value)} onKeyDown={(event) => (event.key === "Enter" ? setHave(part.have, paid) : undefined)} />
          <button type="button" class="pc-pill" onClick={() => setHave(part.have, paid)}>
            Save
          </button>
        </div>
      )}
      {part.have !== "need" && guests === "here" ? <p class="pc-muted">What you paid is hidden while guests are here.</p> : null}
      {problem === null ? null : (
        <p ref={told} class="pc-note" role="alert">
          {problem}
        </p>
      )}
      <div class="pc-actions">
        {part.kind === "case" ? null : (
          <button type="button" class="pc-action" onClick={() => actions.move(part.id)}>
            <MoveIcon />
            <span>Move</span>
          </button>
        )}
        <button type="button" class="pc-action pc-danger" onClick={() => actions.remove(part.id)}>
          <BinIcon />
          <span>Remove</span>
        </button>
      </div>
    </>
  );
}

export function Inspector({ build, selected, drawer, guests = "none", actions, onSize, typed }: { typed?: Typed; build: Build; selected: Selection; drawer: readonly DrawerPart[] | null; guests?: Guests; actions: InspectorActions; onSize: (element: HTMLElement | null) => void }) {
  const part = selected.what === "part" ? build.parts.find((one) => one.id === selected.id) : undefined;
  const plug = selected.what === "plug" ? build.plugs.find((one) => one.id === selected.id) : undefined;
  return (
    <section ref={onSize} class="pc-inspector" aria-label="Selected">
      {part !== undefined ? <PartPanel part={part} build={build} drawer={drawer} guests={guests} actions={actions} typed={typed} /> : null}
      {plug !== undefined ? (
        <>
          <div class="pc-inspector-top">
            <h2>
              <span class="pc-kind-name">Cable</span>
              <span class="pc-part-name">{plugNames[plug.kind].replace(/^(a|an|the) /, "").replace(/^./, (first) => first.toUpperCase())}</span>
            </h2>
            <button type="button" class="pc-round" aria-label="Close" onClick={actions.close}>
              <CloseIcon />
            </button>
          </div>
          <p class="pc-where">
            From {plug.from === "monitor" ? "the monitor" : (build.parts.find((one) => one.id === plug.from)?.name ?? plug.from)} into {socketWords(build, plug.to)}
          </p>
          <div class="pc-actions">
            <button type="button" class="pc-action pc-danger" onClick={() => actions.unplug(plug.id)}>
              <BinIcon />
              <span>Unplug</span>
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
