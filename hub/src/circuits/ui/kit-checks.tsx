import { clearFirst, kitCheckAfter, kitChecks, kitGroups, notHere, onBoard, runWords, whichPico, type KitCheck } from "../kit-checks.js";
import { DownIcon, TickIcon, UpIcon } from "./icons.js";
import { LoginDoor } from "./login-door.js";
import { Sheet } from "./sheet.js";

export type KitChecksSheetProps = { done: readonly string[]; current: string | null; note: string | null; onClose: () => void; onOpen: (check: KitCheck) => void; onAgain: () => void; onLeave: () => void };
export type KitCheckSheetProps = { check: KitCheck; ticked: boolean; note: string | null; onTick: (on: boolean) => void; onClose: () => void; onBoard: () => void; onCode: () => void };
export type KitCheckStripProps = { check: KitCheck; ticked: boolean; shut: boolean; note: string | null; onShut: (shut: boolean) => void; onHow: () => void; onTick: (on: boolean) => void; onNext: (check: KitCheck) => void };

export function tickedOf(done: readonly string[]): number {
  return kitChecks.filter((check) => done.includes(check.id)).length;
}

function Works({ ticked, onTick }: { ticked: boolean; onTick: (on: boolean) => void }) {
  return (
    <button type="button" class={`cs-pill cs-kit-works${ticked ? " cs-kit-worked" : ""}`} aria-pressed={ticked ? "true" : "false"} onClick={() => onTick(!ticked)}>
      <TickIcon size={18} />
      It works
    </button>
  );
}

function Listed({ title, items, numbered = false }: { title: string; items: readonly string[]; numbered?: boolean }) {
  if (items.length === 0) return null;
  const rows = items.map((item) => <li key={item}>{item}</li>);
  return (
    <section class="cs-guide-part">
      <h3 class="cs-guide-head">{title}</h3>
      {numbered ? <ol class="cs-guide-list">{rows}</ol> : <ul class="cs-guide-list">{rows}</ul>}
    </section>
  );
}

export function KitChecksSheet({ done, current, note, onClose, onOpen, onAgain, onLeave }: KitChecksSheetProps) {
  const next = current === null ? (kitChecks.find((check) => !done.includes(check.id)) ?? null) : null;
  const ticked = tickedOf(done);
  return (
    <Sheet title="Kit checks" onClose={onClose}>
      {current !== null ? (
        <div class="cs-row cs-lessons-row">
          <button type="button" class="cs-pill" onClick={onAgain}>
            Start this one again
          </button>
          <button type="button" class="cs-pill" onClick={onLeave}>
            Back to my circuit
          </button>
        </div>
      ) : null}
      {next !== null ? (
        <button type="button" class="cs-lessons-go" aria-label={`Next to check: ${next.name}`} onClick={() => onOpen(next)}>
          <span class="cs-lessons-go-word">Next to check</span>
          <strong>{next.name}</strong>
        </button>
      ) : null}
      <p class="cs-muted cs-lessons-progress">
        {ticked === kitChecks.length ? `All ${kitChecks.length} ticked.` : `${ticked} of ${kitChecks.length} ticked.`} One for each part in your kit: how to wire it, the code, and what should happen. {whichPico}
      </p>
      {note !== null ? (
        <p class="cs-note cs-lessons-note" role="status">
          {note}
        </p>
      ) : null}
      <LoginDoor words={note} />
      {kitGroups.map((group) => (
        <section key={group}>
          <h3 class="cs-sheet-head">{group}</h3>
          <ol class="cs-saved-list cs-lessons" start={kitChecks.find((check) => check.group === group)?.number}>
            {kitChecks
              .filter((check) => check.group === group)
              .map((check) => {
                const worked = done.includes(check.id);
                const open = check.id === current;
                return (
                  <li key={check.id}>
                    <button type="button" class={`cs-lesson-row${open ? " cs-lesson-row-open" : ""}${worked ? " cs-lesson-row-done" : ""}`} aria-current={open ? "true" : undefined} aria-label={`${check.name}.${worked ? " Ticked." : ""}${open ? " Open now." : ""}`} onClick={() => onOpen(check)}>
                      <span class="cs-lesson-n">{check.number}</span>
                      <span class="cs-lesson-words">
                        <strong>{check.name}</strong>
                      </span>
                      {worked ? (
                        <span class="cs-lesson-tick">
                          <TickIcon />
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
          </ol>
        </section>
      ))}
    </Sheet>
  );
}

export function KitCheckSheet({ check, ticked, note, onTick, onClose, onBoard: toBoard, onCode }: KitCheckSheetProps) {
  const coded = check.circuit.code !== "";
  const nothing = check.id === "kit-pico";
  return (
    <Sheet title={check.name} onClose={onClose} full>
      <p class="cs-kit-clear">{clearFirst}</p>
      {check.warn.length > 0 ? (
        <section class="cs-kit-warn" aria-label="Mind this">
          <h3 class="cs-kit-warn-head">Mind this</h3>
          {check.warn.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </section>
      ) : null}
      <Listed title="Read it off the part" items={check.read} />
      <Listed title={nothing ? "Wiring" : coded ? "Wiring, with the Pico unplugged" : "Wiring"} items={check.wiring} numbered={check.wiring.length > 1} />
      <p class="cs-muted cs-kit-where">{check.stand ?? (nothing ? "There's nothing to wire, so this is the one to do first." : check.simulated ? onBoard : notHere)}</p>
      <section class="cs-guide-part">
        <h3 class="cs-guide-head">What should happen</h3>
        <p class="cs-kit-says">{check.works}</p>
      </section>
      <Listed title="If it doesn't" items={check.trouble} />
      {coded ? <p class="cs-muted cs-kit-where">{runWords}</p> : null}
      {note !== null ? (
        <p class="cs-note" role="status">
          {note}
        </p>
      ) : null}
      <LoginDoor words={note} />
      <div class="cs-kit-foot">
        {coded ? (
          <button type="button" class="cs-pill cs-main" onClick={onCode}>
            Go to the code
          </button>
        ) : null}
        <button type="button" class={`cs-pill${coded ? "" : " cs-main"}`} onClick={toBoard}>
          See the board
        </button>
        <Works ticked={ticked} onTick={onTick} />
      </div>
    </Sheet>
  );
}

export function KitCheckStrip({ check, ticked, shut, note, onShut, onHow, onTick, onNext }: KitCheckStripProps) {
  const next = kitCheckAfter(check.id);
  return (
    <section class={`cs-lesson cs-lesson-alone${shut ? " cs-lesson-shut" : ""}`} aria-label={`Kit check ${check.number}: ${check.name}`}>
      <div class="cs-lesson-head">
        <button type="button" class="cs-lesson-top" aria-expanded={shut ? "false" : "true"} aria-label={`Kit check ${check.number}: ${check.name}${ticked ? ", ticked" : ""}. ${shut ? "Show it" : "Fold it away"}`} onClick={() => onShut(!shut)}>
          <span class={`cs-lesson-n${ticked ? " cs-lesson-n-done" : ""}`}>{ticked ? <TickIcon /> : check.number}</span>
          <span class="cs-lesson-title">{check.name}</span>
          {shut ? <DownIcon /> : <UpIcon />}
        </button>
        {shut ? null : (
          <button type="button" class={`cs-pill${check.warn.length > 0 ? " cs-kit-mind" : ""}`} aria-label={check.warn.length > 0 ? "Wiring, and what to mind" : "Wiring"} onClick={onHow}>
            Wiring
          </button>
        )}
      </div>
      {shut ? null : (
        <div class="cs-lesson-body">
          <p class="cs-lesson-say">{check.works}</p>
          {note !== null ? (
            <p class="cs-note" role="status">
              {note}
            </p>
          ) : null}
          <LoginDoor words={note} />
          <div class="cs-lesson-foot">
            <Works ticked={ticked} onTick={onTick} />
            <span class="cs-lesson-gap"></span>
            {next !== null ? (
              <button type="button" class="cs-pill" aria-label={`Next check: ${next.name}`} onClick={() => onNext(next)}>
                Next check
              </button>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
