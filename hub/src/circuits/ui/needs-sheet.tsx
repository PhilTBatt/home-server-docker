import { useEffect, useRef, useState } from "preact/hooks";
import type { Circuit } from "../model.js";
import { alsoNeeded, counts, marked, missingList, needsOf, needsSummary, type DrawerPart } from "../owned.js";
import { Sheet } from "./sheet.js";

type Copied = { at: "idle" } | { at: "done"; words: string } | { at: "by-hand"; text: string };

export function NeedsSheet({ circuit, drawer, name, onClose }: { circuit: Circuit; drawer: readonly DrawerPart[] | null; name?: string; onClose: () => void }) {
  const needs = needsOf(circuit);
  const rows = drawer === null ? null : marked(circuit, drawer);
  const list = missingList(rows, needs, name);
  const [copied, setCopied] = useState<Copied>({ at: "idle" });
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => setCopied({ at: "idle" }), [list.text]);
  useEffect(() => {
    if (copied.at !== "by-hand" || box.current === null) return;
    box.current.focus();
    box.current.select();
  }, [copied]);

  const done = (lines: number) => setCopied({ at: "done", words: `Copied the list (${lines === 1 ? "one thing" : `${lines} things`}). Paste it into a note or a message.` });
  const copy = async () => {
    try {
      if (navigator.clipboard === undefined) throw new Error("no clipboard");
      await navigator.clipboard.writeText(list.text);
      done(list.lines);
    } catch {
      setCopied({ at: "by-hand", text: list.text });
    }
  };
  const copyBox = () => {
    box.current?.select();
    let worked = false;
    try {
      worked = document.execCommand("copy");
    } catch {
      worked = false;
    }
    if (worked) done(list.lines);
  };

  return (
    <Sheet title="What you'd need" onClose={onClose}>
      <p class="cs-needs-sum" role="status">
        {needsSummary(rows, needs.length)}
      </p>
      <p class="cs-muted">{drawer === null ? "Everything this circuit uses, to build it for real." : "Everything this circuit uses, checked against your parts drawer by name."}</p>
      {list.lines > 0 ? (
        <div class="cs-needs-copy">
          <button type="button" class="cs-pill cs-needs-copy-go" onClick={() => void copy()}>
            {drawer === null ? "Copy the list" : "Copy the list of what's missing"}
          </button>
          {copied.at === "done" ? (
            <p class="cs-needs-copied" role="status">
              {copied.words}
            </p>
          ) : null}
          {copied.at === "by-hand" ? (
            <div class="cs-needs-hand">
              <p class="cs-needs-copied" role="status">
                This phone wouldn't let the page copy it. It's selected below: press and hold it to copy.
              </p>
              <textarea ref={box} class="cs-needs-text" readOnly rows={Math.min(10, copied.text.split("\n").length + 2)} value={copied.text} aria-label="The list to copy" onFocus={(event) => (event.currentTarget as HTMLTextAreaElement).select()}></textarea>
              <button type="button" class="cs-pill" onClick={copyBox}>
                Try copying again
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      <ul class="cs-needs">
        {(rows ?? needs.map((need) => ({ need, match: null, words: "" }))).map((row) => (
          <li key={row.need.key} class={`cs-need${row.match === null ? "" : ` cs-need-row-${row.match.how}`}`}>
            <span class="cs-need-count">{counts(row.need.count)}</span>
            <span class="cs-need-words">
              <strong>{row.need.words}</strong>
              {row.match !== null ? <span class={`cs-need-mark cs-need-${row.match.how}`}>{row.words}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <p class="cs-muted">{alsoNeeded(needs.length)}</p>
    </Sheet>
  );
}
