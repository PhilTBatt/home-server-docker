import { caseFor } from "../cases.js";
import { summaryOf } from "../checks.js";
import { RowDoor, Shot } from "./bits.js";
import { sizeWords } from "./inspector.js";
import { OutBody } from "./out-panel.js";
import { alone, markNumber } from "./pictures.js";
import { CaseSteps } from "./shelf-panel.js";
import { CheckRow } from "./try-shelf.js";
import type { FgContext, FgSheet } from "./studio.js";

export function realTitle(context: FgContext): string {
  const count = context.design.parts.length;
  return count === 0 ? "Nothing to make yet" : caseFor(context.design) !== null ? "Measure, then print" : `${count} to print`;
}

export function RealShelf({ context, sheets }: { context: FgContext; sheets: readonly FgSheet[] }) {
  const { design, boxes, checks, thumbs } = context;
  const one = caseFor(design);
  const wrong = summaryOf(checks).problems;
  const cost = checks.filter((check) => check.group === "cost");
  const holes = checks.filter((check) => /^(hole|pico|pocket)-/.test(check.id));
  return (
    <>
      {wrong > 0 ? <RowDoor name={`${wrong} problem${wrong === 1 ? "" : "s"} to look at first`} line="It may not print as it is" data-act="look-first" onClick={() => context.go("try")} /> : null}
      {one !== null ? <CaseSteps {...context} one={one} /> : null}
      <OutBody {...context} />
      <section class="fg-block">
        <h3 class="fg-head">Print</h3>
        {design.parts.map((part) => (
          <div class="fg-need" key={part.id} data-print={part.id}>
            <Shot thumbs={thumbs} id={`part:${part.id}`} rev={markNumber(alone(design, part))} />
            <span class="fg-row-words">
              <span class="fg-row-name">{part.name}</span>
              <span class="fg-row-line">{sizeWords(boxes[part.id])}</span>
            </span>
          </div>
        ))}
        <ul class="fg-check-list">
          {cost.map((check) => (
            <CheckRow key={check.id} check={check} />
          ))}
        </ul>
      </section>
      {holes.length > 0 ? (
        <section class="fg-block">
          <h3 class="fg-head">Screws and parts to get</h3>
          <ul class="fg-check-list">
            {holes.map((check) => (
              <CheckRow key={check.id} check={check} />
            ))}
          </ul>
        </section>
      ) : null}
      {sheets.map((sheet) => (
        <RowDoor key={sheet.id} name={sheet.name} data-sheet={sheet.id} onClick={() => context.openSheet(`extra:${sheet.id}`)} />
      ))}
    </>
  );
}
