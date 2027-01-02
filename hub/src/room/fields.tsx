import type { ComponentChildren } from "preact";

export function Fold({ name, sub, children }: { name: string; sub: string; children: ComponentChildren }) {
  return (
    <details class="fold">
      <summary>
        <span class="fold-words">
          <span class="fold-name">{name}</span>
          <span class="fold-sub">{sub}</span>
        </span>
      </summary>
      <div class="rp-in">{children}</div>
    </details>
  );
}

export function ColourField({ label, value, usual, onSave }: { label: string; value: string | null; usual?: string; onSave: (colour: string | null) => void }) {
  return (
    <>
      <label class="rp-colour">
        <input type="color" value={value ?? usual ?? "#000000"} onChange={(event) => onSave((event.target as HTMLInputElement).value)} />
        <span>{label}</span>
      </label>
      {value === null || usual === undefined ? null : (
        <button type="button" class="plain" aria-label={`${label}: back to usual`} onClick={() => onSave(null)}>
          Usual
        </button>
      )}
    </>
  );
}
