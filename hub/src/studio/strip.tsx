import type { ComponentChildren } from "preact";
import { pastOver, stepsToApp } from "./back.js";
import { p, type Piece } from "./shape.js";

export type StripStudio = Piece & { file: string; picture: ComponentChildren };
export type StudioStripProps = { studios: readonly StripStudio[]; on: string; onHere?: () => void };

export function switchStudio(view: { location: Pick<Location, "replace">; history: Parameters<typeof pastOver>[0]["history"] }, file: string): void {
  const address = stepsToApp(view.history.state) === null ? file : `${file}?from=app`;
  pastOver(view, () => view.location.replace(address));
}

export function StudioStrip({ studios, on, onHere }: StudioStripProps) {
  const go = (event: MouseEvent, one: StripStudio) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (one.id === on) onHere?.();
    else switchStudio(window, one.file);
  };
  return (
    <nav class={`${p}-strip`} aria-label="Studios">
      {studios.map((one) => (
        <a key={one.id} class={`${p}-strip-one`} href={one.file} aria-current={one.id === on ? "page" : undefined} onClick={(event) => go(event, one)}>
          <span class={`${p}-strip-picture`} aria-hidden="true">
            {one.picture}
          </span>
          <span>{one.name}</span>
        </a>
      ))}
    </nav>
  );
}
