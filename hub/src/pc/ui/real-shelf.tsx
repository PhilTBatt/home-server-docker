import type { Guests } from "../../studio/guests.js";
import type { Build, Op } from "../model.js";
import type { BuildGuide } from "../lessons.js";
import { CostsView } from "./costs-view.js";
import { CaseIcon, LessonsIcon } from "./icons.js";
import { guides } from "./lessons-view.js";
import type { Typed } from "./typed.js";

export const gotOf = (build: Build): number => build.parts.filter((part) => part.have !== "need").length;

export function gotTitle(build: Build): string {
  return build.parts.length === 0 ? "Nothing to get yet" : `${gotOf(build)} of ${build.parts.length} got`;
}

export function RealLead({ build }: { build: Build }) {
  return <progress class="pc-got" aria-label="Parts you have" max={Math.max(1, build.parts.length)} value={gotOf(build)}></progress>;
}

export function RealShelf({ build, apply, guests, typed, onGuide, onLessons, onPhoto }: { build: Build; apply: (ops: Op[]) => unknown; guests: Guests; typed: Typed; onGuide: (guide: BuildGuide) => void; onLessons: () => void; onPhoto: (() => void) | null }) {
  return (
    <>
      <CostsView build={build} apply={apply} prefix="pc" guests={guests} typed={typed} />
      <section class="pc-group">
        <h2 class="pc-group-head">Put it together</h2>
        <ul class="pc-rows">
          {guides.map((guide) => (
            <li key={guide.title}>
              <button type="button" class="pc-row-part" onClick={() => onGuide(guide)}>
                <CaseIcon />
                <span class="pc-row-name pc-row-main">{guide.title}</span>
                <span class="pc-row-mark">{guide.order.length} steps</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" class="pc-row-part" onClick={onLessons}>
              <LessonsIcon />
              <span class="pc-row-name pc-row-main">Lessons on building it</span>
            </button>
          </li>
          {onPhoto === null ? null : (
            <li>
              <button type="button" class="pc-row-part" onClick={onPhoto}>
                <CaseIcon />
                <span class="pc-row-name pc-row-main">Is my build right?</span>
                <span class="pc-row-mark">From a photo</span>
              </button>
            </li>
          )}
        </ul>
      </section>
    </>
  );
}
