import type { ComponentChildren } from "preact";
import { useMemo } from "preact/hooks";
import type { Circuit } from "../model.js";
import type { DrawerPart } from "../owned.js";
import type { Selection } from "../store.js";
import { hiddenEnds, wireGroups } from "../wire-steps.js";
import { DownIcon, TickIcon } from "./icons.js";
import { NeedsList } from "./needs-list.js";
import { wireHues } from "./part-shapes.js";

export type RealShelfProps = {
  circuit: Circuit;
  name: string;
  drawer: readonly DrawerPart[] | null;
  ticks: ReadonlySet<string>;
  shown: Selection | null;
  onTick: (key: string) => void;
  onShow: (thing: Selection) => void;
  onGuide?: (() => void) | undefined;
  onPhoto?: (() => void) | undefined;
  onClearMarks?: (() => void) | undefined;
  onPractice: () => void;
  onCode?: (() => void) | undefined;
  onStudio: (file: string) => void;
};

function Go({ title, line, onClick }: { title: string; line: string; onClick: () => void }) {
  return (
    <button type="button" class="cs-go" onClick={onClick}>
      <span>
        <strong>{title}</strong>
        <span>{line}</span>
      </span>
      <DownIcon />
    </button>
  );
}

function Group({ title, side, children }: { title: string; side?: string; children: ComponentChildren }) {
  return (
    <section class="cs-group" aria-label={title}>
      <div class="cs-part-head">
        <h2>{title}</h2>
        {side === undefined ? null : <span class="cs-muted">{side}</span>}
      </div>
      {children}
    </section>
  );
}

export function RealShelf(props: RealShelfProps) {
  const { circuit, ticks, shown } = props;
  const groups = useMemo(() => wireGroups(circuit), [circuit]);
  const hidden = useMemo(() => hiddenEnds(circuit), [circuit]);
  const steps = groups.flatMap((group) => group.steps);
  if (steps.length === 0)
    return (
      <>
        <p class="cs-muted">Nothing on the board yet. Add a part in Build, then come here for what to get and how to wire it.</p>
        <Practice onPractice={props.onPractice} />
      </>
    );
  return (
    <>
      <NeedsList circuit={circuit} name={props.name} drawer={props.drawer} />
      <Group title="Wire it up" side={`${steps.filter((step) => ticks.has(step.key)).length} of ${steps.length} done`}>
        <p class="cs-muted">Keep the power out until the last step. Tap one to see where it goes.</p>
        {hidden === 0 ? null : <p class="cs-note">{hidden === 1 ? "One end here is" : `${hidden} ends here are`} drawn under the Pico, where nothing fits. Build it step by step moves {hidden === 1 ? "it" : "them"} for you.</p>}
        {groups.map((group) => (
          <section key={group.name} aria-label={group.name}>
            <h3 class="cs-steps-head">{group.name}</h3>
            <ul class="cs-wire-steps">
              {group.steps.map((step) => {
                const done = ticks.has(step.key);
                const on = shown?.what === step.what && shown.id === step.id;
                return (
                  <li key={step.key} class={`cs-wire-step${done ? " cs-wire-done" : ""}${on ? " cs-wire-on" : ""}`}>
                    <button type="button" class="cs-wire-show" aria-pressed={on ? "true" : "false"} aria-label={`Show ${step.title}, ${step.line}, on the board`} onClick={() => props.onShow({ what: step.what, id: step.id })}>
                      {step.colour === undefined ? null : (
                        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                          <circle cx="6" cy="6" r="5.5" fill={wireHues[step.colour]} />
                        </svg>
                      )}
                      <span>
                        <strong>{step.title}</strong>
                        <span>{step.line}</span>
                      </span>
                    </button>
                    <button type="button" class="cs-step-tick" role="checkbox" aria-checked={done ? "true" : "false"} aria-label={`${step.title}, ${step.line}: done`} onClick={() => props.onTick(step.key)}>
                      <span>{done ? <TickIcon size={18} /> : null}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {props.onGuide === undefined ? null : <Go title="Build guide" line="Parts, meter checks, wiring and code for this lesson" onClick={props.onGuide} />}
      </Group>
      {props.onCode === undefined ? null : (
        <Group title="Put it on a Pico">
          <Go title="Open the code" line="Run on my Pico is beside Play there" onClick={props.onCode} />
        </Group>
      )}
      <Group title="Check it">
        {props.onPhoto === undefined ? null : <Go title="Is my wiring right?" line="Take a photo and Claude looks" onClick={props.onPhoto} />}
        {props.onClearMarks === undefined ? null : <Go title="Clear marks" line="Take the photo's marks off the board" onClick={props.onClearMarks} />}
        <Practice onPractice={props.onPractice} />
      </Group>
      <Group title="Make a case">
        <Go title="Gadget studio" line="Pick the parts and it makes a case that fits" onClick={() => props.onStudio("gadget.html")} />
        <Go title="Design studio" line="Start from a case or draw your own" onClick={() => props.onStudio("forge.html")} />
      </Group>
    </>
  );
}

function Practice({ onPractice }: { onPractice: () => void }) {
  return <Go title="Practice board" line="Try the bench camera on a board on this screen" onClick={onPractice} />;
}
