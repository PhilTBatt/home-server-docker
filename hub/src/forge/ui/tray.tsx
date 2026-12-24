import { makers, type MakerId } from "../makers.js";
import { MakerIcon } from "./icons.js";

export function Tray({ onAdd, extra }: { onAdd: (id: MakerId) => void; extra?: preact.ComponentChildren }) {
  return (
    <nav class="fg-tray" aria-label="Shapes to add">
      {extra}
      {makers.map((maker) => (
        <button type="button" key={maker.id} class={`fg-chip${maker.group === "machines" ? " fg-chip-machine" : ""}`} aria-label={`Add a ${maker.name.toLowerCase()}`} data-maker={maker.id} onClick={() => onAdd(maker.id)}>
          <MakerIcon id={maker.id} />
          <span class="fg-chip-name">{maker.name}</span>
        </button>
      ))}
    </nav>
  );
}
