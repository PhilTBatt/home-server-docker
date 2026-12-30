import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Check } from "../check.js";
import { haveOps } from "../costs.js";
import { factNames, factSpecs, kindNames, onlyOne, placeWords, plugNames, pounds, socketWords, type Build, type Have, type Kind, type Op, type Part, type Plug } from "../model.js";
import { matchPart, matchWords, type DrawerPart } from "../owned.js";
import type { Guests } from "../../studio/guests.js";
import { PartPrice } from "./part-price.js";
import { BackIcon, KindIcon } from "./icons.js";
import { useTyped, type Typed } from "./typed.js";

export type PartActions = { ops: (ops: Op[]) => void; move: (id: string) => void; remove: (id: string) => void; unplug: (id: string) => void; close: () => void; pick: (kind: Kind) => void };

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

function PanelTop({ kind, title, where, onBack }: { kind: Kind | "cables"; title: string; where: string; onBack: () => void }) {
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (document.activeElement === null || document.activeElement === document.body) back.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div class="pc-panel-top">
      <button ref={back} type="button" class="stu-back" aria-label="Back to the parts" onClick={onBack}>
        <BackIcon />
      </button>
      <KindIcon kind={kind} size={30} />
      <h2>
        <span class="pc-part-name">{title}</span>
        <span class="pc-where">{where}</span>
      </h2>
    </div>
  );
}

export function PartPanel({ part, build, checks, drawer, guests = "none", actions, typed }: { typed?: Typed; part: Part; build: Build; checks: readonly Check[]; drawer: readonly DrawerPart[] | null; guests?: Guests; actions: PartActions }) {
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
  const shown = all ? facts : known.slice(0, 5);
  const match = drawer === null || guests !== "none" ? null : matchWords(matchPart(part, drawer));
  const where = part.kind === "case" ? "The frame everything sits in" : part.at === null ? "On the bench, not fitted" : `In ${placeWords(part.at)}`;
  const wrong = checks.filter((check) => check.result !== "fits" && check.ids.includes(part.id));
  const setHave = (have: Have, text: string) => {
    const made = haveOps(part, have, text);
    if ("problem" in made) return setProblem(made.problem);
    setProblem(null);
    actions.ops(made.ops);
  };
  return (
    <section class="pc-panel" aria-label="Selected">
      <PanelTop kind={part.kind} title={part.name} where={`${kindNames[part.kind].replace(/^./, (first) => first.toUpperCase())}. ${where}`} onBack={actions.close} />
      {part.guess ? <p class="pc-guess-note">A guess from your parts drawer.</p> : null}
      {part.ref === null ? <p class="pc-guess-note">Added by hand.</p> : null}
      {match === null ? null : <p class="pc-drawer-line">{match}</p>}
      {wrong.length === 0 ? null : (
        <ul class="pc-wrong">
          {wrong.map((check) => (
            <li key={`${check.rule} ${check.say}`} class={`pc-wrong-${check.result}`}>
              {check.say}
              {check.lookUp === null ? "" : ` Look up ${check.lookUp}.`}
            </li>
          ))}
        </ul>
      )}
      <div class="pc-actions">
        <button type="button" class="pc-action" onClick={() => actions.pick(part.kind)}>
          {onlyOne.includes(part.kind) ? "Swap" : "Add another"}
        </button>
        {part.kind === "case" ? null : (
          <button type="button" class="pc-action" onClick={() => actions.move(part.id)}>
            Move
          </button>
        )}
        <button type="button" class="pc-action" onClick={() => actions.remove(part.id)}>
          Remove
        </button>
      </div>
      <dl class="pc-facts">
        {guests === "none" && part.have === "need" ? <PartPrice part={part} /> : null}
        {shown.map(([fact, value]) => (
          <div class="pc-fact" key={fact}>
            <dt>{factNames[fact] ?? fact}</dt>
            <dd class={value === null ? "pc-unknown" : ""}>{factWords(part.kind, fact, value)}</dd>
          </div>
        ))}
      </dl>
      {facts.length > shown.length || all ? (
        <button type="button" class="pc-link" onClick={() => setAll(!all)}>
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
    </section>
  );
}

export function PlugPanel({ plug, build, actions }: { plug: Plug; build: Build; actions: PartActions }) {
  const from = plug.from === "monitor" ? "the monitor" : (build.parts.find((one) => one.id === plug.from)?.name ?? plug.from);
  return (
    <section class="pc-panel" aria-label="Selected">
      <PanelTop kind="cables" title={plugNames[plug.kind].replace(/^(a|an|the) /, "").replace(/^./, (first) => first.toUpperCase())} where={`From ${from} into ${socketWords(build, plug.to)}`} onBack={actions.close} />
      <div class="pc-actions">
        <button type="button" class="pc-action" onClick={() => actions.unplug(plug.id)}>
          Unplug
        </button>
      </div>
    </section>
  );
}
