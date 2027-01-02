import { useEffect, useMemo, useState } from "preact/hooks";
import type { Film } from "../film.js";
import type { Craft, Launch, NewFlight } from "../hub.js";
import { sizesOf, tidy } from "../hub.js";
import type { Found, Reader } from "../link.js";
import type { View } from "../measure.js";
import { cutOf, type Cut, filmPlan, firstMarks, isPlaced, knownAs, type Marks, measured, nearest, viewOf } from "../review.js";
import { type Saving, keyOf, saveSays } from "../saver.js";
import { badMarksWords, behindWords, noCutWords, seconds, sideWords } from "../words.js";
import { Chart } from "./chart.js";
import { CmField, MarksPanel } from "./marks.js";
import { Numbers } from "./numbers.js";
import { Controls, Replay, useClock } from "./replay.js";

export type ReviewPanelProps = { found: Found; reader: Reader; filmedAt: number; craft: Craft | null; saving: Saving; onSave: (track: number, flight: NewFlight, film: Film | null) => void };
type Mine = { cut: Cut; marks: Marks };

export function Segments<T extends string>({ label, value, choices, onPick }: { label: string; value: T; choices: readonly (readonly [T, string])[]; onPick: (value: T) => void }) {
  return (
    <div class="segments fl-segments" role="group" aria-label={label}>
      {choices.map(([id, name]) => (
        <button key={id} type="button" class="segment" aria-pressed={value === id} onClick={() => onPick(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

export function LaunchFields({ launch, onLaunch }: { launch: Launch; onLaunch: (launch: Launch) => void }) {
  return (
    <>
      <Segments label="How it was launched" value={launch.by} choices={[["hand", "By hand"], ["launcher", "From the launcher"]]} onPick={(by) => onLaunch(by === "hand" ? { by, pull: null, angle: null } : { ...launch, by })} />
      {launch.by === "launcher" ? <CmField name="Pulled back" value={launch.pull} onValue={(pull) => onLaunch({ ...launch, pull: pull === null ? null : Math.min(1000, pull) })} /> : null}
    </>
  );
}

export function ReviewPanel({ found, reader, filmedAt, craft, saving, onSave }: ReviewPanelProps) {
  const [now, setNow] = useState(0);
  const [mine, setMine] = useState<Record<number, Mine>>({});
  const [cutout, setCutout] = useState<Film | "cutting" | "failed">("cutting");
  const film = typeof cutout === "string" ? null : cutout;
  const [note, setNote] = useState("");
  const [launch, setLaunch] = useState<Launch>({ by: "hand", pull: null, angle: null });
  const craftLength = craft?.length ?? null;
  const track = found.tracks[now];
  const last = Object.values(mine).find((one) => one.marks.known !== "craft" && isPlaced(one.marks))?.marks ?? null;
  const { cut, marks } = useMemo(() => mine[now] ?? { cut: cutOf(track), marks: firstMarks(found, track, viewOf(track), craftLength, last) }, [found, mine, now, craftLength]);
  const [sizing, setSizing] = useState(() => !isPlaced(marks));
  const change = (next: Partial<Mine>) => setMine((was) => ({ ...was, [now]: { cut, marks, ...next } }));
  const [clock, setClock] = useClock(film === null ? [] : [film]);
  const plan = useMemo(() => filmPlan(found, track, cut), [found, track, cut]);

  useEffect(() => {
    let live = true;
    setCutout("cutting");
    void reader.film(plan.frames, plan.marks, plan.release).then((got) => {
      if (live) setCutout(got ?? "failed");
    });
    return () => {
      live = false;
    };
  }, [reader, plan]);

  const out = useMemo(() => measured(found, track, cut, marks, craftLength), [found, track, cut, marks, craftLength]);
  const look = (view: View) => change({ marks: firstMarks(found, track, view, craftLength, isPlaced(marks) ? marks : null) });
  const here = () => nearest(track, found, plan.release + clock.at);
  const flight: NewFlight | null = out === null ? null : { at: new Date(filmedAt + plan.release * 1000).toISOString(), craft: craft === null ? null : sizesOf(craft), craftId: craft?.id ?? null, note: note.trim(), view: marks.view, launch, fps: Math.min(1000, Math.max(1, Math.round(found.fps * 100) / 100)), landing: (marks.landing ?? 0) / 100, ...tidy(out) };
  const says = saveSays(saving.now, cutout === "cutting", saving.done.get(now), flight === null ? null : keyOf(flight));
  const air = found.times[track.spots[cut.landed].frame] - plan.release;

  return (
    <div class="fl-two">
      <section class="fl-card fl-side-film" aria-label="The flight">
        {found.tracks.length > 1 ? (
          <div class="fl-chips" role="group" aria-label="Flights in this video">
            {found.tracks.map((_, n) => (
              <button key={n} type="button" class="fl-chip" aria-pressed={n === now} onClick={() => {
                setNow(n);
                setClock({ at: 0, playing: true, whole: false });
              }}>
                {saving.done.has(n) ? `Flight ${n + 1} ✓` : `Flight ${n + 1}`}
              </button>
            ))}
          </div>
        ) : null}
        {film === null ? <p class="fl-wait">{cutout === "failed" ? noCutWords : "Cutting out the flight..."}</p> : <Replay film={film} clock={clock} tone={0} label="The flight, with its path drawn on" />}
        {film === null ? null : <Controls films={[film]} clock={clock} onClock={setClock} />}
        {film === null ? null : (
          <details class="fl-more">
            <summary>Fix where it starts or lands</summary>
            <p class="bc-small">Move the slider to the moment, then tap.</p>
            <div class="bc-two">
              <button type="button" class="bc-button" disabled={here() > cut.landed - 4} onClick={() => change({ cut: { ...cut, release: here() } })}>
                It left here
              </button>
              <button type="button" class="bc-button" disabled={here() < cut.release + 4} onClick={() => change({ cut: { ...cut, landed: here() } })}>
                It landed here
              </button>
            </div>
          </details>
        )}
      </section>
      <section class="fl-card" aria-label="The numbers">
        {out === null ? (
          <p class="fl-far">
            <strong>{seconds(air)}</strong>
            <span>in the air</span>
          </p>
        ) : (
          <>
            <Numbers sums={out.sums} view={marks.view} path={out.path} />
            <Chart lines={[{ points: out.path, tone: 0, dropAt: out.sums.dropAt }]} at={clock.whole ? null : clock.at} label="The path seen from the side, in metres" />
          </>
        )}
        <details class="fl-more" open={sizing} onToggle={(event) => setSizing(event.currentTarget.open)}>
          <summary>{isPlaced(marks) ? "Check the size" : "Give it a size, and it's in metres"}</summary>
          <Segments label="Where the phone was" value={marks.view} choices={[["side", "From the side"], ["behind", "From behind"]]} onPick={look} />
          <p class="bc-small">{marks.view === "side" ? sideWords : behindWords}</p>
          <MarksPanel key={`${now} ${marks.view} ${marks.known}`} found={found} reader={reader} marks={marks} craftLength={craftLength} onMarks={(next) => change({ marks: next })} onKnown={(known) => change({ marks: knownAs(found, track, marks, known, craftLength) })} />
          {isPlaced(marks) && out === null ? <p class="bc-said bc-said-unsure">{badMarksWords}</p> : null}
        </details>
        <LaunchFields launch={launch} onLaunch={setLaunch} />
        <label class="fl-field fl-field-wide">
          <span>What did you change?</span>
          <input type="text" maxLength={300} autocomplete="off" placeholder="Flaps flatter" value={note} onInput={(event) => setNote(event.currentTarget.value)} />
        </label>
        {saving.trouble === null ? null : (
          <p class="bc-said bc-said-wrong" role="alert">
            {saving.trouble}
          </p>
        )}
        <button type="button" class="bc-main" disabled={says.off} onClick={() => {
          if (flight !== null) onSave(now, flight, film);
        }}>
          {says.words}
        </button>
      </section>
    </div>
  );
}
