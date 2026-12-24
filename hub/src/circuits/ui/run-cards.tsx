import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { models, stripOf, type Circuit, type Part } from "../model.js";
import { kitHow, kitNouns } from "../kit.js";
import { ledLimit, ratings } from "../ratings.js";
import type { Rating } from "../ratings.js";
import { plainReading, plainStrip, whyNot, type Fault, type RunFrame } from "../runner.js";
import { solverConstants } from "../solver.js";
import { ampsWords, ohmsWords } from "../units.js";
import { trimmed } from "../words.js";
import { CloseIcon, WarnIcon } from "./icons.js";
import { gadgetHow, isGadget } from "../gadget-parts.js";

export type Target = { what: "part"; id: string } | { what: "strip"; hole: string };

const whyWords: Readonly<Record<string, string>> = { led: "Why isn't it lighting?", strip: "Why isn't it lighting?", motor: "Why isn't it spinning?", buzzer: "Why isn't it sounding?" };
const mendable: readonly string[] = ["led-burnt", "resistor-hot"];
const editNouns: Readonly<Record<string, string>> = { battery: "battery", supply: "supply", resistor: "resistor", pot: "pot", led: "LED", capacitor: "capacitor", button: "button", switch: "switch", diode: "diode", npn: "transistor", nmos: "MOSFET", motor: "motor", buzzer: "buzzer", ldr: "light sensor", pico: "Pico", strip: "LED strip", imu: "motion sensor", sht: "sensor", lux: "light sensor", pir: "PIR sensor", reed: "door contact", beam: "break beam" };
export const kitOhms: readonly number[] = [100, 150, 220, 330, 470, 680, 1000, 1500, 2200, 3300, 4700, 10000, 22000, 47000, 100000];
const minus = "−";

export function editWords(part: Part): string {
  return `Edit this ${editNouns[part.kind] ?? kitNouns[part.kind] ?? "part"}`;
}

export function howWords(part: Part, pressed: boolean): string | null {
  if (part.kind === "button") return pressed ? `You're holding ${part.id} down. Let go to release it.` : `Hold ${part.id} down to press it: keep your finger on it on the board.`;
  if (part.kind === "switch") return `To flip ${part.id}, tap ${editWords(part)} and pick its other side.`;
  if (part.kind === "pot") return `To turn ${part.id}, tap ${editWords(part)} and slide it.`;
  if (part.kind === "ldr") return `To change the light on ${part.id}, tap ${editWords(part)}.`;
  if (part.kind === "sht") return `Slide the room's temperature and humidity below and ${part.id} reads them next time the code asks.`;
  if (part.kind === "lux") return `Slide the light below and ${part.id} reads it next time the code asks.`;
  if (part.kind === "pir") return `Pick Movement below and ${part.id}'s OUT pin goes high.`;
  if (kitHow(part) !== null) return kitHow(part);
  if (part.kind === "reed") return `Pick Open or Shut below: shut, the magnet joins ${part.id}'s two leads.`;
  if (part.kind === "beam") return `Pick Clear or Something in the way below: clear, ${part.id}'s receiver sees the sender's light.`;
  if (isGadget(part.kind)) return gadgetHow(part);
  return null;
}

export function ledVolts(colour: Part["colour"], amps: number): number {
  const model = models.led[colour ?? "red"];
  return model.n * solverConstants.thermalVolts * Math.log(amps / model.is + 1) + amps * model.rs;
}

type Link = { to: string; ohms: number; part: string | null; source: number | null };

function linksOf(circuit: Circuit, frame: RunFrame | null): Map<string, Link[]> {
  const links = new Map<string, Link[]>();
  const join = (a: string | undefined, b: string | undefined, ohms: number, part: string | null, source: number | null = null): void => {
    if (a === undefined || b === undefined) return;
    const from = stripOf(a);
    const to = stripOf(b);
    if (from === "" || to === "" || from === to) return;
    for (const [near, far] of [[from, to], [to, from]] as const) {
      const list = links.get(near) ?? [];
      list.push({ to: far, ohms, part, source });
      links.set(near, list);
    }
  };
  const pressed = new Set((frame?.parts ?? []).filter((one) => one.state === "pressed").map((one) => one.id));
  for (const wire of circuit.wires) join(wire.from, wire.to, 0, null);
  for (const part of circuit.parts) {
    const at = part.at;
    if (part.kind === "resistor") join(at[0], at[1], part.value ?? 0, part.id);
    else if (part.kind === "pot") {
      const ohms = part.value ?? 0;
      const set = part.set ?? 0;
      join(at[0], at[1], Math.max(1, ohms * set), part.id);
      join(at[1], at[2], Math.max(1, ohms * (1 - set)), part.id);
    } else if (part.kind === "battery") join(at[0], at[1], 0, null, part.value ?? 0);
    else if (part.kind === "supply") join(at[0], at[1], 0, null, 5);
    else if (part.kind === "button") {
      join(at[0], at[2], 0, null);
      join(at[1], at[3], 0, null);
      if (pressed.has(part.id)) join(at[0], at[1], 0, null);
    } else if (part.kind === "switch") join(at[1], at[part.set === 1 ? 2 : 0], 0, null);
    else if (part.kind === "reed" && part.set === 1) join(at[0], at[1], 0, null);
  }
  return links;
}

export type InLine = { ohms: number; resistors: string[]; volts: number };

export function inLineOf(circuit: Circuit, frame: RunFrame | null, partId: string): InLine | null {
  const part = circuit.parts.find((one) => one.id === partId);
  if (part === undefined || part.at.length < 2) return null;
  const links = linksOf(circuit, frame);
  const start = stripOf(part.at[0] as string);
  const goal = stripOf(part.at[1] as string);
  type Step = { cost: number; hops: number; resistors: string[]; volts: number };
  const best = new Map<string, Step>([[`${start} 0`, { cost: 0, hops: 0, resistors: [], volts: 0 }]]);
  const open: [string, number][] = [[start, 0]];
  const better = (a: Step, b: Step | undefined) => b === undefined || a.cost < b.cost - 1e-9 || (Math.abs(a.cost - b.cost) <= 1e-9 && a.hops < b.hops);
  while (open.length > 0) {
    open.sort((a, b) => (best.get(`${b[0]} ${b[1]}`) as Step).cost - (best.get(`${a[0]} ${a[1]}`) as Step).cost);
    const [strip, passed] = open.pop() as [string, number];
    const here = best.get(`${strip} ${passed}`) as Step;
    if (strip === goal && passed === 1) return { ohms: here.cost, resistors: circuit.parts.filter((one) => here.resistors.includes(one.id)).map((one) => one.id), volts: here.volts };
    for (const link of links.get(strip) ?? []) {
      const through = link.source !== null ? 1 : passed;
      if (link.source !== null && passed === 1) continue;
      const step: Step = { cost: here.cost + link.ohms, hops: here.hops + 1, resistors: link.part !== null && !here.resistors.includes(link.part) ? [...here.resistors, link.part] : here.resistors, volts: here.volts + (link.source ?? 0) };
      const key = `${link.to} ${through}`;
      if (better(step, best.get(key))) {
        best.set(key, step);
        if (!open.some(([one, two]) => one === link.to && two === through)) open.push([link.to, through]);
      }
    }
  }
  return null;
}

function capital(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

export function roundOhms(ohms: number): number {
  return Number(ohms.toPrecision(2));
}

export type BurnAdvice = { words: string; fix: string; action: string; still: boolean; need: number; volts: number; drop: number; inLine: InLine | null };

export function burnAdvice(circuit: Circuit, frame: RunFrame | null, partId: string): BurnAdvice | null {
  const part = circuit.parts.find((one) => one.id === partId);
  if (part === undefined || part.kind !== "led") return null;
  const target = ratings.ledWarnAmps.value;
  const drop = Number(ledVolts(part.colour, target).toFixed(1));
  const inLine = inLineOf(circuit, frame, partId);
  const open = frame !== null && frame.solved ? (frame.strips[stripOf(part.at[0] as string)] ?? 0) - (frame.strips[stripOf(part.at[1] as string)] ?? 0) : 0;
  const volts = Number((inLine !== null && inLine.volts > 0 ? inLine.volts : open).toFixed(1));
  if (!(volts > drop + 0.05)) return null;
  const need = (volts - drop) / target;
  const sum = `(${trimmed(volts)} ${minus} ${trimmed(drop)}) V ÷ ${ampsWords(target)}`;
  const enough = kitOhms.find((ohms) => ohms >= need * 0.999) ?? roundOhms(need);
  const about = ohmsWords(roundOhms(need));
  if (inLine === null) {
    const action = `put a ${ohmsWords(enough)} resistor in line with it`;
    return { words: `Something in line has to hold it to ${ampsWords(target)}: that's at least about ${about} here, ${sum}.`, fix: `${capital(action)} first.`, action, still: true, need, volts, drop, inLine };
  }
  if (inLine.resistors.length === 0) {
    const action = `put a ${ohmsWords(enough)} resistor in line with it`;
    return { words: `There's nothing to limit the current. It needs at least about ${about} in line here: ${sum}.`, fix: `${capital(action)} first.`, action, still: true, need, volts, drop, inLine };
  }
  const named = inLine.resistors.length === 1 ? `a ${ohmsWords(inLine.ohms)} resistor (${inLine.resistors[0]})` : `${ohmsWords(inLine.ohms)} in line (${inLine.resistors.join(" + ")})`;
  if (inLine.ohms >= roundOhms(need)) return { words: `There's ${named} now, which is enough: it needs at least about ${about} here, ${sum}.`, fix: "", action: "", still: false, need, volts, drop, inLine };
  const action = inLine.resistors.length === 1 ? `change ${inLine.resistors[0]} to ${ohmsWords(enough)} or more` : `make ${inLine.resistors.join(" + ")} add up to ${ohmsWords(enough)} or more`;
  return { words: `There's ${named}, but it needs at least about ${about} here: ${sum}.`, fix: `${capital(action)} first.`, action, still: true, need, volts, drop, inLine };
}

export function firstSentence(text: string): string {
  const end = text.search(/\.\s/);
  return end < 0 ? text : text.slice(0, end + 1);
}

export function culpritsOf(circuit: Circuit, reasons: readonly string[], skip: string): string[] {
  const text = reasons.join(" ");
  return circuit.parts.filter((part) => part.id !== skip && new RegExp(`\\b${part.id}\\b`).test(text)).map((part) => part.id);
}

function Card({ title, label, tone = "", onClose, onSize, children }: { title: ComponentChildren; label?: string; tone?: string; onClose: () => void; onSize?: (element: HTMLElement | null) => void; children: ComponentChildren }) {
  return (
    <section ref={onSize} class={`cs-inspector cs-card${tone}`} aria-label={label ?? (typeof title === "string" ? title : "Reading")}>
      <header class="cs-inspector-top">
        <h2>{title}</h2>
        <button type="button" class="cs-round" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      {children}
    </section>
  );
}

function MendButtons({ id, running, still, onMend, onPause }: { id: string; running: boolean; still: boolean; onMend: (id: string) => void; onPause?: () => void }) {
  return (
    <>
      {running && onPause !== undefined ? (
        <button
          type="button"
          class="cs-action cs-mend cs-mend-first"
          onClick={() => {
            onPause();
            onMend(id);
          }}
        >
          Fit a new one and pause
        </button>
      ) : null}
      <button type="button" class={`cs-action${running && onPause !== undefined ? "" : " cs-mend"}${still && running ? " cs-mend-risky" : ""}`} onClick={() => onMend(id)}>
        Fit a new one
      </button>
    </>
  );
}

export function againWords(advice: BurnAdvice | null, running: boolean, noun = "burn out"): string | null {
  if (advice !== null && !advice.still) return null;
  const when = running ? "straight away" : "when it runs";
  return advice === null || advice.action === "" ? `It'll ${noun} again ${when} unless the cause is fixed.` : `It'll ${noun} again ${when} unless you ${advice.action} first.`;
}

export function ReadingCard(props: { circuit: Circuit; frame: RunFrame; target: Target; onClose: () => void; onEdit: (id: string) => void; onWire: (hole: string) => void; onMend: (id: string) => void; onSize?: (element: HTMLElement | null) => void; extra?: ComponentChildren; running?: boolean; onPause?: () => void; onCulprits?: (ids: readonly string[]) => void }) {
  const { circuit, frame, target } = props;
  const [why, setWhy] = useState<string | null>(null);
  const part = target.what === "part" ? circuit.parts.find((one) => one.id === target.id) : undefined;
  const state = part === undefined ? "ok" : (frame.parts.find((one) => one.id === part.id)?.state ?? "ok");
  const reasons = part !== undefined && why === part.id ? whyNot(circuit, frame, part.id) : null;
  const culprits = part !== undefined && reasons !== null ? culpritsOf(circuit, reasons, part.id) : [];
  const culpritKey = culprits.join(" ");
  const onCulprits = props.onCulprits;
  useEffect(() => {
    onCulprits?.(culpritKey === "" ? [] : culpritKey.split(" "));
  }, [culpritKey, onCulprits]);
  useEffect(() => () => onCulprits?.([]), [onCulprits]);
  if (target.what === "strip") {
    return (
      <Card title={`Hole ${target.hole}`} onClose={props.onClose} onSize={props.onSize}>
        <p class="cs-plain">{frame.solved ? plainStrip(frame, stripOf(target.hole)) : (frame.words ?? "")}</p>
        <div class="cs-actions">
          <button type="button" class="cs-action" onClick={() => props.onWire(target.hole)}>
            Start a wire here
          </button>
        </div>
      </Card>
    );
  }
  if (part === undefined) return null;
  const reading = plainReading(circuit, frame, part.id);
  const asks = whyWords[part.kind];
  const going = state === "lit" || state === "spinning" || state === "sounding";
  const burnt = state === "burnt" || state === "smoking";
  const running = props.running ?? false;
  const advice = part.kind === "led" && state === "burnt" ? burnAdvice(circuit, frame, part.id) : null;
  const ledBurnt = part.kind === "led" && state === "burnt";
  const burnFault = ledBurnt ? frame.faults.find((one) => one.part === part.id && one.kind === "led-burnt") : undefined;
  const first = ledBurnt ? "This LED has burnt out." : (reading.lines[0] ?? "");
  const rest = reading.lines.slice(1).filter((line) => burnFault === undefined || !line.startsWith(burnFault.words));
  const how = howWords(part, state === "pressed");
  const buttons = culprits.map((id) => circuit.parts.find((one) => one.id === id)).filter((one): one is Part => one !== undefined && one.kind === "button");
  const again = burnt ? againWords(advice, running, state === "smoking" ? "smoke" : "burn out") : null;
  const reached = frame.parts.find((one) => one.id === part.id)?.amps ?? 0;
  const tooMuch = part.kind === "led" && !burnt && reached > ledLimit(part.colour).value ? burnAdvice(circuit, frame, part.id) : null;
  return (
    <Card title={reading.title} onClose={props.onClose} onSize={props.onSize}>
      <p class="cs-plain">{first}</p>
      {burnFault !== undefined ? <p class="cs-plain cs-advice">{faultWhy(burnFault, advice)}</p> : null}
      {rest.length > 0 ? (
        <ul class="cs-figures">
          {rest.map((line) => (
            <li>{line}</li>
          ))}
        </ul>
      ) : null}
      {tooMuch !== null && tooMuch.still ? <p class="cs-again">{`${tooMuch.words} ${tooMuch.fix.replace(/ first\.$/, ".")}`}</p> : null}
      {how !== null ? <p class="cs-how">{how}</p> : null}
      {reasons !== null && reasons.length === 1 ? <p class="cs-why-one">{reasons[0]}</p> : null}
      {reasons !== null && reasons.length > 1 ? (
        <ol class="cs-why">
          {reasons.map((reason) => (
            <li>{reason}</li>
          ))}
        </ol>
      ) : null}
      {buttons.map((button) => (
        <p class="cs-how">{howWords(button, false)}</p>
      ))}
      {again !== null ? <p class="cs-again">{again}</p> : null}
      {props.extra}
      <div class="cs-actions cs-card-actions">
        {asks !== undefined && !going && !burnt && reasons === null ? (
          <button type="button" class="cs-action cs-ask-why" onClick={() => setWhy(part.id)}>
            {asks}
          </button>
        ) : null}
        {burnt ? <MendButtons id={part.id} running={running} still={advice === null || advice.still} onMend={props.onMend} onPause={props.onPause} /> : null}
        <button type="button" class="cs-action" onClick={() => props.onEdit(part.id)}>
          {editWords(part)}
        </button>
      </div>
    </Card>
  );
}

function Datasheet({ rating }: { rating: Rating }) {
  return (
    <p class="cs-datasheet">
      <span class="cs-datasheet-head">{rating.confirmed ? "What the datasheet says" : "Typical for this kind of part"}</span>
      <span>{rating.words}</span>
      {rating.source !== null ? (
        <a class="cs-source" href={rating.source.url} target="_blank" rel="noopener noreferrer">
          {rating.source.title}
        </a>
      ) : null}
    </p>
  );
}

export function faultWhy(fault: Fault, advice: BurnAdvice | null): string {
  if (fault.kind !== "led-burnt") return fault.why;
  const said = firstSentence(fault.why);
  return advice === null ? fault.why.replace(/\s*Fit a new one\.\s*$/, "") : `${said} ${advice.words}`;
}

export function FaultCard({ fault, more, onMend, onClose, onSize, circuit, frame, running = false, onPause, onCulprits }: { fault: Fault; more: number; onMend: (id: string) => void; onClose: () => void; onSize?: (element: HTMLElement | null) => void; circuit?: Circuit; frame?: RunFrame | null; running?: boolean; onPause?: () => void; onCulprits?: (ids: readonly string[]) => void }) {
  const rating = (ratings as Readonly<Record<string, Rating>>)[fault.rating];
  const advice = fault.kind === "led-burnt" && circuit !== undefined ? burnAdvice(circuit, frame ?? null, fault.part) : null;
  const culpritKey = advice !== null && advice.still && advice.inLine !== null ? advice.inLine.resistors.join(" ") : "";
  useEffect(() => {
    onCulprits?.(culpritKey === "" ? [] : culpritKey.split(" "));
  }, [culpritKey, onCulprits]);
  useEffect(() => () => onCulprits?.([]), [onCulprits]);
  const mends = mendable.includes(fault.kind);
  const again = mends ? againWords(advice, running, fault.kind === "resistor-hot" ? "smoke" : "burn out") : null;
  return (
    <Card
      tone=" cs-card-fault"
      label={`Fault: ${fault.words}`}
      title={
        <span class="cs-fault-title">
          <WarnIcon />
          {fault.words}
        </span>
      }
      onClose={onClose}
      onSize={onSize}
    >
      <p class="cs-plain">{faultWhy(fault, advice)}</p>
      {again !== null ? <p class="cs-again">{again}</p> : null}
      {rating !== undefined ? <Datasheet rating={rating} /> : null}
      <div class="cs-actions cs-card-actions">
        {mends ? <MendButtons id={fault.part} running={running} still={advice === null || advice.still} onMend={onMend} onPause={onPause} /> : null}
        <button type="button" class="cs-action" onClick={onClose}>
          {more > 0 ? `Next (${more} more)` : "OK"}
        </button>
      </div>
    </Card>
  );
}

export function StuckCard({ words, onClose, onSize }: { words: string; onClose: () => void; onSize?: (element: HTMLElement | null) => void }) {
  return (
    <Card title="This one can't be worked out" tone=" cs-card-fault" onClose={onClose} onSize={onSize}>
      <p class="cs-plain">{words}</p>
    </Card>
  );
}
