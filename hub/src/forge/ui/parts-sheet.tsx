import { colourHex, kindWords, type Design } from "../model.js";
import { sizeWords } from "./inspector.js";
import type { Boxes } from "./stage.js";
import { Sheet } from "./sheet.js";

export function PartsSheet({ design, boxes, selected, onPick, onClose }: { design: Design; boxes: Boxes; selected: string | null; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <Sheet title="Parts" onClose={onClose}>
      {design.parts.length === 0 ? <p class="fg-muted">Nothing on the bed yet. Tap a shape at the bottom to add one.</p> : null}
      <ul class="fg-saved-list fg-sheets-first">
        {design.parts.map((part) => (
          <li key={part.id} class={`fg-saved fg-saved-card${part.id === selected ? " fg-saved-open" : ""}`}>
            <button type="button" class="fg-saved-card-open" aria-label={`Pick ${part.name}`} onClick={() => onPick(part.id)}>
              <span class="fg-part-dot" style={{ backgroundColor: colourHex[part.colour] }} aria-hidden="true"></span>
              <span class="fg-saved-card-words">
                <strong>{part.name}</strong>
                <span>
                  {kindWords[part.shape.kind]} · {sizeWords(boxes[part.id])}
                </span>
                {part.does !== "" ? <span>{part.does}</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
