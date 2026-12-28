import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { CatalogueItem } from "../catalogue.js";
import { fetchCatalogue, type Loaded } from "../api.js";
import { kindNames, type Build, type Kind } from "../model.js";
import { drawerRows, drawerWords, safeName, type DrawerPart } from "../owned.js";
import { addFields, choiceWords, draftFacts, factsLine, marksFor, matches, ordered, trialOf, type Answers, type Mark } from "../picker.js";
import type { Draft } from "../store.js";
import { PlusIcon } from "./icons.js";
import { Sheet } from "./sheet.js";

export const pluralNames: Readonly<Record<Kind, string>> = { cpu: "CPUs", cooler: "CPU coolers", board: "motherboards", memory: "memory kits", gpu: "graphics cards", storage: "drives", psu: "power supplies", case: "cases", fan: "case fans" };
const pageSize = 60;

type Row = CatalogueItem<Kind>;
const loaded = new Map<Kind, Loaded<Kind>>();
const loading = new Map<Kind, Promise<Loaded<Kind>>>();

export function loadCatalogue(kind: Kind, again = false): Promise<Loaded<Kind>> {
  const known = loaded.get(kind);
  if (known !== undefined && (known.ok || !again)) return Promise.resolve(known);
  const busy = loading.get(kind);
  if (busy !== undefined) return busy;
  const asking = fetchCatalogue(kind).then((result) => {
    loading.delete(kind);
    loaded.set(kind, result);
    return result;
  });
  loading.set(kind, asking);
  return asking;
}

export function knownCatalogue(kind: Kind): Loaded<Kind> | null {
  return loaded.get(kind) ?? null;
}

const markWords: Readonly<Record<Mark["result"], string>> = { fits: "Fits", unknown: "Can't tell", no: "Doesn't fit" };
const markSigns: Readonly<Record<Mark["result"], string>> = { fits: "✓", unknown: "?", no: "✕" };

function MarkChip({ mark }: { mark: Mark | undefined }) {
  if (mark === undefined) return <span class="pc-mark pc-mark-wait">…</span>;
  if (!mark.checked) return <span class="pc-mark pc-mark-wait">Not checked</span>;
  return (
    <span class={`pc-mark pc-mark-${mark.result}`}>
      <span aria-hidden="true">{markSigns[mark.result]}</span> {markWords[mark.result]}
    </span>
  );
}

function AddForm({ kind, name: given, have, onPick, onCancel }: { kind: Kind; name: string; have: Draft["have"]; onPick: (draft: Draft) => void; onCancel: () => void }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [name, setName] = useState(given);
  const [problem, setProblem] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);
  const set = (fact: string, value: string | readonly string[]) => setAnswers((before) => ({ ...before, [fact]: value }));
  const pick = () => {
    const made = draftFacts(kind, answers, name);
    if ("problem" in made) return setProblem(made.problem);
    onPick({ kind, name: made.name, ref: null, guess: false, facts: made.facts, have });
  };
  return (
    <form
      class="pc-add"
      onSubmit={(event) => {
        event.preventDefault();
        pick();
      }}
    >
      <p class="pc-muted">Only what the checks need. Leave a box empty if you don't know: the checks will say they can't tell.</p>
      <label class="pc-field">
        <span>Name</span>
        <input ref={first} class="pc-number" value={name} placeholder="Made from the facts if left empty" maxLength={60} onInput={(event) => setName((event.target as HTMLInputElement).value)} />
      </label>
      {addFields[kind].map((field) => {
        const value = answers[field.fact];
        if (field.input === "yes") {
          return (
            <div class="pc-field" role="group" aria-label={field.label}>
              <span>{field.label}</span>
              <div class="pc-units">
                {(["yes", "no", ""] as const).map((choice) => (
                  <button type="button" class="pc-unit" aria-pressed={(value ?? "") === choice ? "true" : "false"} onClick={() => set(field.fact, choice)}>
                    {choice === "yes" ? "Yes" : choice === "no" ? "No" : "Don't know"}
                  </button>
                ))}
              </div>
            </div>
          );
        }
        if (field.input === "choices") {
          const chosen = Array.isArray(value) ? (value as readonly string[]) : [];
          return (
            <div class="pc-field" role="group" aria-label={field.label}>
              <span>{field.label}</span>
              <div class="pc-row">
                {(field.from ?? []).map((choice) => (
                  <button type="button" class="pc-pill" aria-pressed={chosen.includes(choice) ? "true" : "false"} onClick={() => set(field.fact, chosen.includes(choice) ? chosen.filter((one) => one !== choice) : [...chosen, choice])}>
                    {choiceWords[choice] ?? choice}
                  </button>
                ))}
              </div>
            </div>
          );
        }
        if (field.input === "choice") {
          return (
            <label class="pc-field">
              <span>{field.label}</span>
              <select class="pc-number" value={typeof value === "string" ? value : ""} onChange={(event) => set(field.fact, (event.target as HTMLSelectElement).value)}>
                <option value="">Don't know</option>
                {(field.from ?? []).map((choice) => (
                  <option value={choice}>{choiceWords[choice] ?? choice}</option>
                ))}
              </select>
            </label>
          );
        }
        return (
          <label class="pc-field">
            <span>
              {field.label}
              {field.unit === undefined ? "" : ` (${field.unit})`}
            </span>
            <input class="pc-number" inputMode={field.input === "number" ? "decimal" : "text"} value={typeof value === "string" ? value : ""} placeholder={field.hint ?? "Don't know"} onInput={(event) => set(field.fact, (event.target as HTMLInputElement).value)} />
          </label>
        );
      })}
      {problem === null ? null : (
        <p class="pc-note" role="alert">
          {problem}
        </p>
      )}
      <div class="pc-row">
        <button type="submit" class="pc-pill pc-main">
          Pick it up
        </button>
        <button type="button" class="pc-pill" onClick={onCancel}>
          Back to the list
        </button>
      </div>
    </form>
  );
}

export function PickerSheet({ kind, build, drawer, onPick, onClose }: { kind: Kind; build: Build; drawer: readonly DrawerPart[] | null; onPick: (draft: Draft) => void; onClose: () => void }) {
  const [list, setList] = useState<Loaded<Kind> | null>(() => knownCatalogue(kind));
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(pageSize);
  const [adding, setAdding] = useState<{ name: string; have: Draft["have"] } | null>(null);
  const [marks, setMarks] = useState<Map<Row, Mark> | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const rows = list !== null && list.ok ? (list.catalogue.parts as Row[]) : null;

  const load = (again: boolean) => {
    setList(knownCatalogue(kind)?.ok === true ? knownCatalogue(kind) : null);
    void loadCatalogue(kind, again).then(setList);
  };
  useEffect(() => {
    if (list === null || !list.ok) load(false);
  }, [kind]);
  useEffect(() => {
    if (rows === null) return;
    setMarks(null);
    const timer = window.setTimeout(() => setMarks(marksFor(trialOf(build, kind), kind, rows)), 30);
    return () => clearTimeout(timer);
  }, [rows, build, kind]);

  const found = useMemo(() => (rows === null ? [] : rows.filter((row) => matches(row.name, query))), [rows, query]);
  const sorted = useMemo(() => (marks === null ? found : ordered(found, (row) => marks.get(row) ?? { result: "unknown", say: "", checked: false })), [found, marks]);
  const fromDrawer = useMemo(() => (drawer === null || rows === null ? [] : drawerRows(kind, drawer, rows)), [drawer, rows, kind]);
  const plural = pluralNames[kind];

  const take = (row: Row, guess: boolean, have: Draft["have"]) => onPick({ kind, name: row.name, ref: row.id, guess, facts: row.facts, have });

  return (
    <Sheet title={adding === null ? `Pick ${kindNames[kind] === "memory" ? "memory" : `a ${kindNames[kind]}`}` : `Add ${kindNames[kind] === "memory" ? "memory" : `a ${kindNames[kind]}`} that isn't listed`} onClose={onClose} full>
      {adding !== null ? (
        <AddForm kind={kind} name={adding.name} have={adding.have} onPick={onPick} onCancel={() => setAdding(null)} />
      ) : (
        <>
          <div class="pc-search-row">
            <input ref={search} class="pc-number pc-search" type="search" aria-label={`Search ${plural}`} placeholder={`Search ${plural}`} value={query} onInput={(event) => {
              setQuery((event.target as HTMLInputElement).value);
              setShown(pageSize);
            }} />
          </div>
          <button type="button" class="pc-pill pc-add-own" onClick={() => setAdding({ name: "", have: "need" })}>
            <PlusIcon />
            <span>Add one that isn't listed</span>
          </button>
          {list === null ? <p class="pc-muted" role="status">Loading the list of {plural}…</p> : null}
          {list !== null && !list.ok ? (
            <p class="pc-note pc-load-bad" role="alert">
              <span>
                Couldn't load the list of {plural}: {list.words}.
              </span>
              <button type="button" class="pc-pill" onClick={() => load(true)}>
                Try again
              </button>
            </p>
          ) : null}
          {fromDrawer.length > 0 ? (
            <>
              <h3 class="pc-sheet-head">From your parts drawer</h3>
              <ul class="pc-pick-list">
                {fromDrawer.map((one) => (
                  <li>
                    <button type="button" class={`pc-pick pc-pick-drawer${one.how === "guess" ? " pc-guess" : ""}`} onClick={() => (one.row === null ? setAdding({ name: safeName(one.entry.name), have: "owned" }) : take(one.row as Row, one.how === "guess", "owned"))}>
                      <span class="pc-pick-words">
                        <strong>{one.row === null ? safeName(one.entry.name) : one.row.name}</strong>
                        <span class="pc-pick-facts">{drawerWords(one)}</span>
                      </span>
                      {one.row === null ? <span class="pc-mark pc-mark-unknown">Add</span> : <MarkChip mark={marks?.get(one.row as Row)} />}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {rows === null ? null : (
            <>
              <h3 class="pc-sheet-head">
                {found.length === rows.length ? `All ${rows.length} ${plural}` : `${found.length} of ${rows.length} ${plural}`}
                {marks === null ? " · checking against this build…" : [...marks.values()].some((one) => one.checked) ? " · fits first" : " · nothing in this build to check them against"}
              </h3>
              {found.length === 0 ? <p class="pc-muted">Nothing called that. Try fewer words, or add it yourself.</p> : null}
              <ul class="pc-pick-list">
                {sorted.slice(0, shown).map((row) => {
                  const mark = marks?.get(row);
                  return (
                    <li key={row.id}>
                      <button type="button" class={`pc-pick${mark?.result === "no" ? " pc-pick-no" : ""}`} onClick={() => take(row, false, "need")}>
                        <span class="pc-pick-words">
                          <strong>{row.name}</strong>
                          <span class="pc-pick-facts">{factsLine(kind, row.facts).join(" · ")}</span>
                          {mark !== undefined && mark.result !== "fits" ? <span class="pc-pick-why">{mark.say}</span> : null}
                        </span>
                        <MarkChip mark={mark} />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {sorted.length > shown ? (
                <button type="button" class="pc-pill pc-see-more" onClick={() => setShown(shown + pageSize)}>
                  Show {Math.min(pageSize, sorted.length - shown)} more
                </button>
              ) : null}
            </>
          )}
        </>
      )}
    </Sheet>
  );
}
