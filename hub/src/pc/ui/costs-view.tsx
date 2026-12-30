import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { newSaveKey } from "../../../save-key.js";
import { budgetOps, costLines, dealWordsOf, haveOps, totalsOf, watchRequest, type CostLine } from "../costs.js";
import { createDealsClient, readPrices, startPriceLoop, type DealsClient, type Reading } from "../deals-client.js";
import { kindNames, type Build, type Have, type Op, type Part } from "../model.js";
import type { Guests } from "../../studio/guests.js";
import { TickIcon } from "./icons.js";
import { useTyped, type Typed } from "./typed.js";

export type CostsProps = { build: Build; apply: (ops: Op[]) => unknown; prefix: string; client?: DealsClient; guests?: Guests; typed?: Typed };

export type Watching = { id: string; words: string; top: string; problem: string | null; busy: boolean };

const haveWords: Readonly<Record<Have, string>> = { need: "Still need", owned: "Own it", bought: "Bought" };
const haves: readonly Have[] = ["need", "owned", "bought"];
export const guestMoneyWords = "Your budget, the prices and what you've paid are hidden while guests are here.";
export const withoutMoney = (words: string): string => words.replace(/ (?:\(paid £[\d,.]+\)|to £[\d,.]+)/g, "");
export const waitingWords = "Reading the deal watcher's prices…";

function penceText(pence: number | null): string {
  if (pence === null) return "";
  return pence % 100 === 0 ? String(pence / 100) : (pence / 100).toFixed(2);
}

export function refusal(said: unknown): string | null {
  if (typeof said === "string") return said;
  if (typeof said === "object" && said !== null && "problem" in said && typeof (said as { problem: unknown }).problem === "string") return (said as { problem: string }).problem;
  return null;
}

export function canWatch(line: CostLine, reading: Reading | null): boolean {
  if (line.have !== "need" || reading === null || "off" in reading.prices) return false;
  return line.state !== "priced" && line.state !== "empty" && (line.entry === null || line.entry.deal === null);
}

function PartRow({ part, line, reading, apply, prefix, watching, onWatch, typed }: { typed?: Typed; part: Part; line: CostLine; reading: Reading | null; apply: CostsProps["apply"]; prefix: string; watching: Watching | null; onWatch: (next: Watching | null) => void }) {
  const [paid, setPaid] = useTyped(typed, `paid ${part.id}`, penceText(part.paid));
  const [problem, setProblem] = useState<string | null>(null);

  const run = (read: { ops: Op[] } | { problem: string }) => {
    if ("problem" in read) return setProblem(read.problem);
    setProblem(refusal(apply(read.ops)));
  };
  const [open, setOpen] = useState(false);
  const choose = (have: Have) => run(choiceOps(part, have));
  const tick = () => {
    if (part.have === "need") choose("owned");
    else if (part.paid === null) choose("need");
    else setOpen(true);
  };
  const savePaid = () => run(haveOps(part, part.have, paid));

  return (
    <li class={`pc-cost-line pc-cost-${line.state}`}>
      <details class="pc-cost-more" open={open} onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}>
        <summary class="pc-cost-head">
          <span class="pc-cost-name">
            <strong>{part.name}</strong>
            <span class="pc-cost-kind">{kindNames[part.kind]}</span>
          </span>
          <span class="pc-cost-words">{reading === null && part.have === "need" ? waitingWords : line.words}</span>
        </summary>
        <div class="pc-cost-body">
      <div class="pc-cost-haves" role="group" aria-label={`Have ${part.name}?`}>
        {haves.map((have) => (
          <button key={have} type="button" class={`pc-cost-btn pc-cost-have${part.have === have ? " pc-cost-on" : ""}`} aria-pressed={part.have === have} onClick={() => part.have !== have && choose(have)}>
            {haveWords[have]}
          </button>
        ))}
      </div>
      {part.have !== "need" ? (
        <form
          class="pc-cost-paid-form"
          onSubmit={(event) => {
            event.preventDefault();
            savePaid();
          }}
        >
          <label class="pc-cost-label">
            Paid £
            <input class="pc-cost-field" inputMode="decimal" autoComplete="off" value={paid} placeholder="0.00" onInput={(event) => setPaid((event.currentTarget as HTMLInputElement).value)} />
          </label>
          <button type="submit" class={`pc-cost-btn ${prefix}-pill`}>
            Save
          </button>
        </form>
      ) : null}
      {problem !== null ? (
        <p class="pc-cost-problem" role="alert">
          {problem}
        </p>
      ) : null}
      {line.why.length > 0 ? (
        <details class="pc-cost-why">
          <summary class="pc-cost-why-open">How it was matched</summary>
          <ul>
            {line.why.map((why) => (
              <li key={why}>{why}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {canWatch(line, reading) && watching === null ? (
        <button type="button" class={`pc-cost-btn pc-cost-watch ${prefix}-pill`} onClick={() => onWatch({ id: part.id, words: dealWordsOf(part.name), top: "", problem: null, busy: false })}>
          Watch for deals
        </button>
      ) : null}
        </div>
      </details>
      <button type="button" class="pc-cost-tick" role="checkbox" aria-checked={part.have === "need" ? "false" : "true"} aria-label={`Got ${part.name}`} onClick={tick}>
        <TickIcon size={18} />
      </button>
    </li>
  );
}

function WatchForm({ part, watching, reading, client, onChange, onDone }: { part: Part; watching: Watching; reading: Reading; client: DealsClient; onChange: (next: Watching | null) => void; onDone: (words: string, id: string) => void }) {
  const drawer = "off" in reading.prices ? [] : reading.prices.live.drawer;
  const [saveKey] = useState(newSaveKey);
  const shut = useRef(false);
  useEffect(() => () => void (shut.current = true), []);
  const save = async () => {
    const request = watchRequest(part, drawer, watching.words, watching.top);
    if ("problem" in request) return onChange({ ...watching, problem: request.problem });
    onChange({ ...watching, busy: true, problem: null });
    const reply = await client.watch(request, saveKey);
    if (reply.ok) return onDone(`${request.words}${reading.drawerWords === null ? "" : ` ${reading.drawerWords}`}`, part.id);
    if (!shut.current) onChange({ ...watching, busy: false, problem: `Not saved: ${reply.words}` });
  };
  return (
    <form
      class="pc-cost-watch-form"
      aria-label={`Watch for deals on ${part.name}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!watching.busy) void save();
      }}
    >
      <p class="pc-cost-note">Adds it to the parts drawer as missing, with these deal words. With PARTS_DEALS on, the drawer hands it to the deal watcher as a search, switched off until parts-wanted.json is switched on in its list. Nothing here buys, bids or messages anyone.</p>
      <label class="pc-cost-label pc-cost-wide">
        Deal words
        <input class="pc-cost-field" autoComplete="off" readOnly={watching.busy} value={watching.words} maxLength={100} onInput={(event) => onChange({ ...watching, words: (event.currentTarget as HTMLInputElement).value })} />
      </label>
      <label class="pc-cost-label">
        Top price £
        <input class="pc-cost-field" inputMode="decimal" autoComplete="off" placeholder="none" readOnly={watching.busy} value={watching.top} onInput={(event) => onChange({ ...watching, top: (event.currentTarget as HTMLInputElement).value })} />
      </label>
      {reading.drawerWords !== null ? <p class="pc-cost-note">{reading.drawerWords}</p> : null}
      {watching.problem !== null ? (
        <p class="pc-cost-problem" role="alert">
          {watching.problem}
        </p>
      ) : null}
      <div class="pc-cost-row">
        <button type="submit" class="pc-cost-btn pc-cost-main" disabled={watching.busy}>
          {watching.busy ? "Saving…" : "Save to the drawer"}
        </button>
        <button type="button" class="pc-cost-btn" onClick={() => onChange(null)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function choiceOps(part: Part, have: Have): { ops: Op[] } | { problem: string } {
  return haveOps(part, have, have === "need" ? "" : penceText(part.paid));
}

export type PanelProps = { build: Build; apply: CostsProps["apply"]; prefix: string; reading: Reading | null; client: DealsClient; watching: Watching | null; onWatch: (next: Watching | null) => void; news: string | null; onWatched: (words: string, id: string) => void; guests?: Guests; typed?: Typed };

export function CostsPanel({ build, apply, prefix, reading, client, watching, onWatch, news, onWatched, guests = "none", typed }: PanelProps) {
  const [budget, setBudget] = useTyped(typed, "budget", penceText(build.budget));
  const [budgetProblem, setBudgetProblem] = useState<string | null>(null);

  const prices = reading === null ? { off: "still reading the deal watcher." } : reading.prices;
  const lines = costLines(build, prices);
  const totals = totalsOf(build, lines, prices);

  const saveBudget = () => {
    const read = budgetOps(budget);
    if ("problem" in read) return setBudgetProblem(read.problem);
    setBudgetProblem(refusal(apply(read.ops)));
  };

  return (
    <section class={`pc-cost${guests === "none" ? "" : " pc-cost-shut"}`} aria-labelledby={`${prefix}-cost-title`}>
      <h2 class="pc-cost-title" id={`${prefix}-cost-title`}>
        What it costs
      </h2>
      {guests === "none" ? null : (
        <p class="pc-cost-note pc-cost-guests" role="status">
          {guests === "here" ? guestMoneyWords : "Asking the hub…"}
        </p>
      )}
      <ul class="pc-cost-totals">
        {totals.words.map((words) => (
          <li key={words}>{words}</li>
        ))}
      </ul>
      {news !== null ? (
        <p class="pc-cost-news" role="status">
          {news}
        </p>
      ) : null}
      {build.parts.length === 0 ? <p class="pc-cost-note">No parts in this build yet.</p> : null}
      <ul class="pc-cost-lines">
        {build.parts.map((part, at) => {
          const line = lines[at] as CostLine;
          const mine = watching !== null && watching.id === part.id ? watching : null;
          return [
            <PartRow key={part.id} part={part} line={line} reading={reading} apply={apply} prefix={prefix} watching={watching} onWatch={onWatch} typed={typed} />,
            mine !== null && reading !== null ? (
              <li key={`${part.id}-watch`} class="pc-cost-watch-item">
                <WatchForm part={part} watching={mine} reading={reading} client={client} onChange={onWatch} onDone={onWatched} />
              </li>
            ) : null,
          ];
        })}
      </ul>
      <form
        class="pc-cost-budget"
        onSubmit={(event) => {
          event.preventDefault();
          saveBudget();
        }}
      >
        <label class="pc-cost-label">
          Budget £
          <input class="pc-cost-field" inputMode="decimal" autoComplete="off" placeholder="none" value={budget} onInput={(event) => setBudget((event.currentTarget as HTMLInputElement).value)} />
        </label>
        <button type="submit" class={`pc-cost-btn ${prefix}-pill`}>
          Set
        </button>
      </form>
      {budgetProblem !== null ? (
        <p class="pc-cost-problem" role="alert">
          {budgetProblem}
        </p>
      ) : null}
      {"off" in prices ? null : <p class="pc-cost-note">Prices are the cheapest each watched search has now, postage included, read from the deal watcher every minute while this shows. They're never saved, with the build or anywhere else.</p>}
      {reading !== null && reading.drawerFailed !== null ? <p class="pc-cost-note">{reading.drawerFailed}</p> : null}
    </section>
  );
}

export function useReading(client: DealsClient): { reading: Reading | null; read: () => void } {
  const [reading, setReading] = useState<Reading | null>(null);
  const turn = useRef(0);
  const read = () => {
    const mine = ++turn.current;
    void readPrices(client).then((next) => {
      if (mine === turn.current) setReading(next);
    });
  };
  useEffect(() => startPriceLoop(read, document, { every: (run, ms) => window.setInterval(run, ms), stop: (handle) => window.clearInterval(handle as number) }), [client]);
  return { reading, read };
}

export function CostsView({ build, apply, prefix, client: given, guests = "none", typed }: CostsProps) {
  const client = useMemo(() => given ?? createDealsClient(), [given]);
  const { reading, read } = useReading(client);
  const [watching, setWatching] = useState<Watching | null>(null);
  const [news, setNews] = useState<string | null>(null);
  const watched = (words: string, id: string) => {
    setWatching((open) => (open !== null && open.busy && open.id === id ? null : open));
    setNews(words);
    read();
  };
  return <CostsPanel build={build} apply={apply} prefix={prefix} reading={reading} client={client} watching={watching} onWatch={setWatching} news={news} onWatched={watched} guests={guests} typed={typed} />;
}
