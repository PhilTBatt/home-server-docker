import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Edit } from "../edit.js";
import type { Film } from "../film.js";
import { most, type Moment } from "../format.js";
import { DownIcon, UpIcon } from "./icons.js";

export type EditorProps = { film: Film; at: number; turned: boolean; problem: string | null; unsaid: Unsaid; onEdit: (edit: Edit, words: string) => void; onGo: (at: number) => void; onView: (id: string) => void };

export type Unsaid = { current: (() => void) | null };

const tidy = (text: string): string => text.trim().replace(/\s+/g, " ");

function Words({ moment, unsaid, onDone }: { moment: Moment; unsaid: Unsaid; onDone: (say: string) => void }) {
  const [text, setText] = useState(moment.say);
  const kept = useRef(moment.say);
  useEffect(() => {
    if (moment.say !== kept.current) setText(moment.say);
    kept.current = moment.say;
  }, [moment.say]);
  const done = () => (tidy(text) === moment.say ? undefined : onDone(text));
  const latest = useRef(done);
  latest.current = done;
  useLayoutEffect(() => {
    const mine = () => void latest.current();
    unsaid.current = mine;
    return () => {
      if (unsaid.current === mine) unsaid.current = null;
      latest.current();
    };
  }, []);
  const left = most.say - text.length;
  return (
    <label class="xp-field">
      <span>What Jarvis says</span>
      <textarea class="xp-text" rows={4} maxLength={most.say} value={text} onInput={(event) => setText((event.target as HTMLTextAreaElement).value)} onBlur={done}></textarea>
      {left < 40 ? <small role="status">{left} characters left</small> : null}
    </label>
  );
}

export function Editor({ film, at, turned, problem, unsaid, onEdit, onGo, onView }: EditorProps) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.querySelector(".xp-moment-now")?.scrollIntoView({ block: "nearest" });
  }, [at]);
  return (
    <div class="xp-editor">
      {problem === null ? null : (
        <p class="xp-problem" role="alert">
          {problem}
        </p>
      )}
      <ol ref={list} class="xp-moments">
        {film.beats.map((beat) => {
          const { moment } = beat;
          const now = beat.at === at;
          const least = Math.max(most.least, Math.ceil(beat.seconds * 2) / 2);
          return (
            <li key={moment.id} class={now ? "xp-moment xp-moment-now" : "xp-moment"}>
              <button type="button" class="xp-moment-head" aria-expanded={now} onClick={() => onGo(beat.at)}>
                <i>{beat.at + 1}</i>
                <b>{moment.title}</b>
                <small>{beat.seconds.toFixed(1)} s</small>
              </button>
              {now ? (
                <div class="xp-moment-body">
                  <Words moment={moment} unsaid={unsaid} onDone={(say) => onEdit({ do: "words", id: moment.id, say }, "the words")} />
                  <div class="xp-row">
                    <span class="xp-label">How long</span>
                    <button type="button" class="xp-pill xp-small" aria-label="Shorter" disabled={moment.seconds === undefined} onClick={() => onEdit({ do: "seconds", id: moment.id, seconds: least - 1 <= Math.ceil(beat.spoken) || least - 1 < most.least ? null : least - 1 }, "how long it takes")}>
                      −1 s
                    </button>
                    <button type="button" class="xp-pill xp-small" aria-label="Longer" disabled={least + 1 > most.seconds} onClick={() => onEdit({ do: "seconds", id: moment.id, seconds: least + 1 }, "how long it takes")}>
                      +1 s
                    </button>
                    <button type="button" class="xp-pill xp-small" onClick={() => onEdit({ do: "look", id: moment.id, look: moment.look === "real" ? "technical" : "real" }, "the look")}>
                      {moment.look === "real" ? "Make it technical" : "Make it real"}
                    </button>
                  </div>
                  <div class="xp-row">
                    <button type="button" class="xp-pill xp-small" disabled={!turned} onClick={() => onView(moment.id)}>
                      See it from here
                    </button>
                    <button type="button" class="xp-pill xp-small" aria-label="Move it earlier" disabled={beat.at === 0} onClick={() => onEdit({ do: "move", id: moment.id, by: -1 }, "the order")}>
                      <UpIcon />
                    </button>
                    <button type="button" class="xp-pill xp-small" aria-label="Move it later" disabled={beat.at === film.beats.length - 1} onClick={() => onEdit({ do: "move", id: moment.id, by: 1 }, "the order")}>
                      <DownIcon />
                    </button>
                    <button type="button" class="xp-pill xp-small" onClick={() => onEdit({ do: "copy", id: moment.id }, "the copy")}>
                      Copy
                    </button>
                    <button type="button" class="xp-pill xp-small" disabled={film.beats.length === 1} onClick={() => onEdit({ do: "remove", id: moment.id }, "taking a moment out")}>
                      Take out
                    </button>
                  </div>
                  {turned ? null : <p class="xp-hint">To change where it's seen from, turn the picture with your finger, then See it from here.</p>}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
