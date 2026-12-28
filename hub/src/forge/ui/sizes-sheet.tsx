import { useState } from "preact/hooks";
import { envOf, isSizeName, limits, namesIn, numsOf, type Design, type Op, type Shape } from "../model.js";
import { NumberRow } from "./number-row.js";
import { Sheet } from "./sheet.js";

export function usedSizes(design: Design): Set<string> {
  const used = new Set<string>();
  const visit = (shape: Shape) => {
    for (const number of numsOf(shape)) for (const name of namesIn(number.value)) used.add(name);
    if (shape.kind === "join" || shape.kind === "cut" || shape.kind === "meet") shape.of.forEach(visit);
    else if (shape.kind === "repeat" || shape.kind === "ring") visit(shape.of);
  };
  for (const part of design.parts) {
    visit(part.shape);
    for (const value of [...part.at, ...part.turn]) for (const name of namesIn(value)) used.add(name);
  }
  return used;
}

export function SizesSheet({ design, onOps, onClose }: { design: Design; onOps: (ops: readonly Op[]) => string | null; onClose: () => void }) {
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const env = envOf(design);
  const used = usedSizes(design);
  const add = () => {
    const typed = name.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
    if (!isSizeName(typed)) return setProblem("A size's name is small letters, digits and _, starting with a letter.");
    if (design.sizes.some((one) => one.name === typed)) return setProblem(`There's already a size called ${typed}.`);
    if (design.sizes.length >= limits.sizes) return setProblem(`A design can have ${limits.sizes} sizes.`);
    const refused = onOps([{ op: "size", name: typed, value: 10 }]);
    setProblem(refused);
    if (refused === null) setName("");
  };
  return (
    <Sheet title="Sizes" onClose={onClose}>
      <p class="fg-muted">Every size with a name. Change one and everything worked out from it follows. Type a size's name in any number box to use it, like wall*2.</p>
      <div class="fg-numrows fg-sheets-first">
        {design.sizes.map((size) => (
          <div class="fg-size-row" key={size.name}>
            <NumberRow name={`size-${size.name}`} label={size.name} value={size.value} env={env} onSet={(value) => (typeof value === "number" ? onOps([{ op: "size", name: size.name, value }]) : null)} />
            {used.has(size.name) ? null : (
              <button type="button" class="fg-pill" aria-label={`Take away ${size.name}, which nothing uses`} onClick={() => setProblem(onOps([{ op: "unsize", name: size.name }]))}>
                Remove
              </button>
            )}
          </div>
        ))}
        {design.sizes.length === 0 ? <p class="fg-muted">No named sizes yet. Hollow makes some, or add your own below.</p> : null}
      </div>
      <h3 class="fg-sheet-head">Gap for parts that move or fit together</h3>
      <div class="fg-numrows">
        <NumberRow name="gap" label="gap" value={design.gap} env={env} onSet={(value) => (typeof value === "number" ? onOps([{ op: "gap", value }]) : null)} />
      </div>
      <p class="fg-muted">Lids, hinges and anything printed in place leave this much room. 0.3 mm suits a 0.4 mm nozzle; go up if things come out stuck.</p>
      <h3 class="fg-sheet-head">Add a size</h3>
      <form
        class="fg-row"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input class="fg-number" aria-label="The new size's name" placeholder="name, like arm_length" autoComplete="off" autoCapitalize="none" spellcheck={false} maxLength={24} value={name} onInput={(event) => setName((event.target as HTMLInputElement).value)} />
        <button type="submit" class="fg-pill fg-main">
          Add
        </button>
      </form>
      {problem !== null ? (
        <p class="fg-rename-problem" role="status">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}
