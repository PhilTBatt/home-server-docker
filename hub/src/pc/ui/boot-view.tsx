import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Icon } from "../../studio/icons.js";
import { bootRun, partName, safety, stageIds, stageNames, type Source, type Stage, type StageState } from "../boot.js";
import { rules } from "../check.js";
import type { Build } from "../model.js";
import { powerOf, restId, spare, type Power, type PowerPart } from "../power.js";

export type BootProps = { build: Build; prefix: string; onShow: (ids: string[]) => void };

export const stepMs = 300;

const stateWords: Readonly<Record<StageState, string>> = { ok: "OK", stops: "Stops here", warns: "Look at this", unknown: "Can't tell" };
const stateMarks: Readonly<Record<StageState, string>> = { ok: "✓", stops: "✕", warns: "!", unknown: "?" };

function reduced(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const PowerIcon = ({ prefix }: { prefix: string }) => (
  <Icon prefix={prefix} size={40}>
    <path d="M12 3v9" />
    <path d="M6.3 6.8a8 8 0 1 0 11.4 0" />
  </Icon>
);

function Sources({ sources }: { sources: readonly Source[] }) {
  if (sources.length === 0) return null;
  return (
    <p class="pc-boot-sources">
      <span>Sources: </span>
      {sources.map((one, index) => (
        <>
          {index > 0 ? ", " : ""}
          <a href={one.url} target="_blank" rel="noopener noreferrer">
            {one.title}
          </a>
        </>
      ))}
    </p>
  );
}

function ShowMe({ ids, onShow, name }: { ids: readonly string[]; onShow: (ids: string[]) => void; name: string }) {
  if (ids.length === 0) return null;
  return (
    <button type="button" class="pc-boot-show" aria-label={`Show me the parts for ${name.toLowerCase()} on the bench`} onClick={() => onShow([...ids])}>
      Show me
    </button>
  );
}

function StopCard({ stage, onShow }: { stage: Stage; onShow: (ids: string[]) => void }) {
  return (
    <section class="pc-boot-card" aria-label={`Stops at ${stage.name}`}>
      <h3>Stops at: {stage.name}</h3>
      <h4>What you'd see</h4>
      <p>{stage.see}</p>
      <h4>Why</h4>
      <p>{stage.why}</p>
      {stage.fix !== null ? (
        <>
          <h4>How to fix it</h4>
          <p class="pc-boot-fix">{stage.fix}</p>
        </>
      ) : null}
      <Sources sources={stage.sources} />
      <ShowMe ids={stage.ids} onShow={onShow} name={stage.name} />
    </section>
  );
}

function StageRow({ id, stage, lit, onShow }: { id: (typeof stageIds)[number]; stage: Stage | undefined; lit: "waiting" | "lit" | "never"; onShow: (ids: string[]) => void }) {
  const name = stageNames[id];
  if (lit !== "lit" || stage === undefined) {
    return (
      <li class={`pc-boot-stage pc-boot-${lit}`}>
        <span class="pc-boot-mark" aria-hidden="true" />
        <span class="pc-boot-name">{name}</span>
        <span class="pc-boot-hidden">{lit === "never" ? ": not reached" : ""}</span>
      </li>
    );
  }
  const open = stage.state === "warns" || stage.state === "unknown";
  return (
    <li class={`pc-boot-stage pc-boot-lit pc-boot-${stage.state}`}>
      <span class="pc-boot-mark" aria-hidden="true">
        {stateMarks[stage.state]}
      </span>
      <span class="pc-boot-name">
        {name}
        <span class="pc-boot-state">{stateWords[stage.state]}</span>
      </span>
      {stage.state !== "stops" ? <p class="pc-boot-see">{stage.see}</p> : null}
      {open ? (
        <div class="pc-boot-more">
          {stage.why !== "" ? <p>{stage.why}</p> : null}
          {stage.fix !== null ? <p class="pc-boot-fix">{stage.fix}</p> : null}
          <Sources sources={stage.sources} />
          <ShowMe ids={stage.ids} onShow={onShow} name={name} />
        </div>
      ) : null}
    </li>
  );
}

function wattsCell(part: PowerPart): string {
  return part.watts === null ? "not known" : `${Math.round(part.watts * 10) / 10} W`;
}

function FromCell({ part }: { part: PowerPart }) {
  if (part.from === "facts") return <>from its spec</>;
  if (part.source === null || part.watts === null) return <>not known: look up its power on its maker's spec page</>;
  return (
    <>
      typical, from{" "}
      <a href={part.source} target="_blank" rel="noopener noreferrer">
        {siteOf(part.source)}
      </a>
    </>
  );
}

export function spareWords(power: Power, supplied = true): string {
  const want = Math.round(spare.fraction * 100);
  if (!supplied) return "Can't tell: there's no power supply in the build yet.";
  if (power.psu === null) return "Can't tell: the power supply's watts aren't known.";
  if (power.known > power.psu) return `None: the parts draw at least ${Math.round(power.known)} W, more than the power supply's ${power.psu} W.`;
  if (power.headroom === null) return `Can't tell: what some parts draw isn't known (at least ${Math.round(power.known)} W so far).`;
  const share = Math.round(power.headroom * 100);
  return power.enough === "fits" ? `${share}% spare: at least the ${want}% power supply makers suggest.` : `${share}% spare: under the ${want}% power supply makers suggest.`;
}

function WattsTable({ build, power }: { build: Build; power: Power }) {
  if (power.parts.length === 0 && power.psu === null) return <p class="pc-boot-note">Add parts to see what each one draws.</p>;
  const supplied = build.parts.some((part) => part.kind === "psu");
  const rest = (part: PowerPart) => (part.id === restId ? "Board, memory, fans and SSDs" : partName(build, part.id));
  return (
    <section class="pc-boot-power" aria-label="Power">
      <h3>Power</h3>
      <p class="pc-boot-note">{rules.power}</p>
      <table class="pc-boot-watts">
        <thead>
          <tr>
            <th scope="col">Part</th>
            <th scope="col">Watts</th>
            <th scope="col">Where the figure comes from</th>
          </tr>
        </thead>
        <tbody>
          {power.parts.map((part) => (
            <tr key={part.id}>
              <th scope="row">{rest(part)}</th>
              <td class="pc-boot-num">{wattsCell(part)}</td>
              <td>
                <FromCell part={part} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td class="pc-boot-num">{power.total === null ? `at least ${Math.round(power.known)} W` : `${Math.round(power.total)} W`}</td>
            <td>{power.total === null ? "some parts aren't known" : "at most, all parts working hard"}</td>
          </tr>
          <tr>
            <th scope="row">Power supply</th>
            <td class="pc-boot-num">{!supplied ? "none yet" : power.psu === null ? "not known" : `${power.psu} W`}</td>
            <td>{!supplied ? "add one to the build" : power.psu === null ? "look it up on its label or maker's page" : "from its spec"}</td>
          </tr>
          <tr class={`pc-boot-spare-${power.enough}`}>
            <th scope="row">Spare</th>
            <td colSpan={2}>
              {spareWords(power, supplied)}{" "}
              <a href={spare.source} target="_blank" rel="noopener noreferrer">
                {siteOf(spare.source)}
              </a>
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

function Safety() {
  return (
    <footer class="pc-boot-safety" aria-label="Safety">
      <h3>Before you open it up</h3>
      <ul>
        {safety.map((line) => (
          <li key={line.words}>
            <p>{line.words}</p>
            <Sources sources={line.sources} />
          </li>
        ))}
      </ul>
    </footer>
  );
}

export function BootView({ build, prefix, onShow }: BootProps) {
  const run = useMemo(() => bootRun(build), [build]);
  const power = useMemo(() => powerOf(build), [build]);
  const [lit, setLit] = useState(-1);
  const timer = useRef<number | null>(null);
  const stop = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => {
    stop();
    setLit(-1);
  }, [build]);
  useEffect(() => stop, []);
  const total = run.stages.length;
  const press = () => {
    stop();
    if (reduced()) {
      setLit(total);
      return;
    }
    setLit(0);
    const next = (count: number) => {
      setLit(count);
      if (count < total) timer.current = window.setTimeout(() => next(count + 1), stepMs);
      else timer.current = null;
    };
    timer.current = window.setTimeout(() => next(1), stepMs);
  };
  const done = lit >= total;
  const running = lit >= 0 && !done;
  const others = done ? run.stages.filter((stage) => stage.state === "warns" || stage.state === "unknown").length : 0;
  const news = lit < 0 ? "" : done ? run.summary : `${stageNames[stageIds[Math.max(0, lit - 1)] ?? "mains"]}…`;
  return (
    <section class="pc-boot" aria-label="Turn it on">
      <div class="pc-boot-top">
        <button type="button" class={`pc-boot-button${running ? " pc-boot-going" : ""}${done ? (run.through ? " pc-boot-good" : " pc-boot-bad") : ""}`} aria-label={lit < 0 ? "Press the power button" : "Press the power button again"} onClick={press}>
          <PowerIcon prefix={prefix} />
        </button>
        <div class="pc-boot-intro">
          <h2>Turn it on</h2>
          <p>{lit < 0 ? "Press the button to start it the way the real one would, step by step, and see where it stops if something's wrong." : running ? "Starting…" : run.through ? (others > 0 ? "It goes all the way, with something to look at." : "It goes all the way.") : run.stopped !== null ? `It stops at this step: ${stageNames[run.stopped.id]}. What's wrong and how to fix it is just below.` : "It stops before the end."}</p>
        </div>
      </div>
      <p class="pc-boot-hidden" role="status" aria-live="polite">
        {news}
      </p>
      {done && run.stopped !== null ? <StopCard stage={run.stopped} onShow={onShow} /> : null}
      <ol class="pc-boot-stages">
        {stageIds.map((id, index) => (
          <StageRow key={id} id={id} stage={run.stages[index]} lit={lit < 0 || index >= lit ? (done && index >= total ? "never" : "waiting") : "lit"} onShow={onShow} />
        ))}
      </ol>
      <WattsTable build={build} power={power} />
      <Safety />
    </section>
  );
}
