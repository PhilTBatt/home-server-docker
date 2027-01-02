import { useEffect, useState } from "preact/hooks";
import type { Film } from "../film.js";
import { csvOf, type FlightsHub, type WholeFlight } from "../hub.js";
import { betweenWords, dayOf, metres, perSecond, seconds } from "../words.js";
import { Chart } from "./chart.js";
import { Numbers } from "./numbers.js";
import { Controls, Replay, useClock } from "./replay.js";

export type Opened = { flight: WholeFlight; film: Film | null };
export type SavedPanelProps = { hub: FlightsHub; ids: readonly string[]; onGone: () => void };

export const titleOf = (flight: Pick<WholeFlight, "craft" | "at">): string => flight.craft?.name ?? `Flight, ${dayOf(flight.at)}`;

function give(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fileFor = (flight: WholeFlight): string => `flight-${flight.at.slice(0, 16).replace(/[T:]/g, "-")}`;

export function launchWords({ launch }: Pick<WholeFlight, "launch">): string {
  return launch.by === "hand" ? "By hand" : launch.pull === null ? "Launcher" : `Launcher, ${launch.pull} cm`;
}

export function Compared({ flights }: { flights: readonly WholeFlight[] }) {
  const rows: [string, (flight: WholeFlight) => string][] = [
    ["Distance", (flight) => metres(flight.sums.distance)],
    ["In the air", (flight) => seconds(flight.sums.air)],
    ["Speed", (flight) => `${perSecond(flight.sums.speed)}${flight.view === "behind" ? " average" : ""}`],
    ["Highest", (flight) => metres(flight.sums.top)],
    ["Nose dropped", (flight) => (flight.sums.dropAt === null ? (flight.view === "behind" ? "can't tell" : "never") : `${seconds(flight.sums.dropAt)} in`)],
    ["Launched", launchWords],
    ["Changed", (flight) => flight.note || "-"],
  ];
  const named = flights.map((flight, n) => ({ name: `Flight ${"AB"[n]}`, distance: flight.sums.distance, spread: flight.sums.spread }));
  return (
    <>
      <p class="bc-plain">{betweenWords(named[0], named[1])}</p>
      <table class="fl-table">
        <thead>
          <tr>
            <th></th>
            {flights.map((flight, n) => (
              <th key={flight.id} scope="col" class={`fl-tone-${n}`}>
                <b>{"AB"[n]}</b> {dayOf(flight.at)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, words]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {flights.map((flight) => (
                <td key={flight.id}>{words(flight)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function SavedPanel({ hub, ids, onGone }: SavedPanelProps) {
  const [opened, setOpened] = useState<readonly Opened[] | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState("");
  const [noted, setNoted] = useState<string | null>(null);
  const films = (opened ?? []).flatMap((one) => (one.film === null ? [] : [one.film]));
  const [clock, setClock] = useClock(films);

  useEffect(() => {
    let live = true;
    setOpened(null);
    setTrouble(null);
    void Promise.all(
      ids.map(async (id) => {
        const got = await hub.flight(id);
        if (!got.ok) return got;
        const film = got.value.film === null ? null : await hub.film(id);
        return { ok: true as const, value: { flight: got.value, film: film === null || !film.ok ? null : film.value } };
      }),
    ).then((all) => {
      if (!live) return;
      const good: Opened[] = [];
      for (const one of all) {
        if (!one.ok) return setTrouble(one.words);
        good.push(one.value);
      }
      setNote(good[0].flight.note);
      setOpened(good);
    });
    return () => {
      live = false;
    };
  }, [hub, ids.join(" ")]);

  if (trouble !== null && opened === null) return <p class="bc-said bc-said-wrong fl-card" role="alert">{trouble}</p>;
  if (opened === null) return <p class="fl-wait">Opening it...</p>;
  const flights = opened.map((one) => one.flight);
  const [first] = flights;
  const lines = flights.map((flight, tone) => ({ points: flight.path, tone, dropAt: flight.sums.dropAt }));
  const remove = async () => {
    if (!sure) return setSure(true);
    const out = await hub.remove(first.id);
    if (out.ok) onGone();
    else setTrouble(out.words);
  };
  const saveNote = async () => {
    const out = await hub.note(first.id, note.trim());
    if (out.ok) setOpened((was) => was?.map((one) => (one.flight.id === out.value.id ? { ...one, flight: out.value } : one)) ?? was);
    setNoted(out.ok ? "Saved." : out.words);
  };

  return (
    <div class="fl-two">
      {films.length === 0 ? null : (
        <section class="fl-card fl-side-film" aria-label="The film">
          <div class={opened.length > 1 ? "fl-films fl-films-two" : "fl-films"}>
            {opened.map(({ film, flight }, tone) => (film === null ? <p key={flight.id} class="fl-wait">No film of this one.</p> : <Replay key={flight.id} film={film} clock={clock} tone={tone} label={`${titleOf(flight)}, with its path drawn on`} />))}
          </div>
          <Controls films={films} clock={clock} onClock={setClock} />
        </section>
      )}
      <section class="fl-card" aria-label="The numbers">
        {flights.length > 1 ? <Compared flights={flights} /> : <Numbers sums={first.sums} view={first.view} path={first.path} />}
        <Chart lines={lines} at={clock.whole || films.length === 0 ? null : clock.at} label={flights.length > 1 ? "Both paths seen from the side, in metres" : "The path seen from the side, in metres"} />
        {flights.length > 1 ? null : (
          <>
            <p class="bc-small">{`${dayOf(first.at)}. ${launchWords(first)}.`}</p>
            <form class="fl-note" onSubmit={(event) => {
              event.preventDefault();
              void saveNote();
            }}>
              <input type="text" maxLength={300} autocomplete="off" aria-label="What you changed" placeholder="What did you change?" value={note} onInput={(event) => {
                setNote(event.currentTarget.value);
                setNoted(null);
              }} />
              <button type="submit" class="bc-button" disabled={note.trim() === first.note}>
                Save
              </button>
            </form>
            {noted === null ? null : <p class="bc-small" role="status">{noted}</p>}
            <div class="fl-ends-row">
              <button type="button" class="fl-chip" onClick={() => give(`${fileFor(first)}.csv`, csvOf(first), "text/csv")}>
                CSV
              </button>
              <button type="button" class="fl-chip" onClick={() => give(`${fileFor(first)}.json`, JSON.stringify(first, null, 2), "application/json")}>
                JSON
              </button>
              <button type="button" class="fl-chip fl-gone" onClick={() => void remove()}>
                {sure ? "Yes, delete it" : "Delete"}
              </button>
            </div>
            {trouble === null ? null : <p class="bc-said bc-said-wrong" role="alert">{trouble}</p>}
          </>
        )}
      </section>
    </div>
  );
}
