import { useState } from "preact/hooks";
import { Sheet } from "../../circuits/ui/sheet.js";
import type { Craft } from "../hub.js";

export type CraftForm = Omit<Craft, "id">;
const fields = [["length", "Nose to tail", "mm"], ["span", "Wing tip to wing tip", "mm"], ["weight", "Weight", "g"], ["balance", "Balance point, behind the wing's front edge", "mm"]] as const;

export function readSize(text: string, unit: string): number | null | "odd" {
  if (text.trim() === "") return null;
  const value = Number(text.trim().replace(",", "."));
  const [least, most] = unit === "g" ? [0.1, 20_000] : [1, 5000];
  return Number.isFinite(value) && value >= least && value <= most ? Math.round(value * 10) / 10 : "odd";
}

export function CraftSheet({ craft, busy, trouble, onSave, onRemove, onClose }: { craft: Craft | null; busy: boolean; trouble: string | null; onSave: (form: CraftForm) => void; onRemove: () => void; onClose: () => void }) {
  const [name, setName] = useState(craft?.name ?? "");
  const [note, setNote] = useState(craft?.note ?? "");
  const [texts, setTexts] = useState(() => Object.fromEntries(fields.map(([key]) => [key, craft?.[key] == null ? "" : String(craft[key])])) as Record<(typeof fields)[number][0], string>);
  const [sure, setSure] = useState(false);
  const read = fields.map(([key, , unit]) => [key, readSize(texts[key], unit)] as const);
  const fine = name.trim() !== "" && read.every(([, value]) => value !== "odd");
  return (
    <Sheet title={craft === null ? "Add what's flying" : craft.name} onClose={onClose}>
      <form class="fl-form" onSubmit={(event) => {
        event.preventDefault();
        if (fine && !busy) onSave({ name: name.trim(), note: note.trim(), ...(Object.fromEntries(read) as Pick<CraftForm, "length" | "span" | "weight" | "balance">) });
      }}>
        <label class="fl-field fl-field-wide">
          <span>Name</span>
          <input type="text" maxLength={60} autocomplete="off" value={name} placeholder="Small paper glider" onInput={(event) => setName(event.currentTarget.value)} />
        </label>
        {fields.map(([key, label, unit]) => (
          <label key={key} class="fl-field">
            <span>{label}</span>
            <input type="text" inputMode="decimal" autocomplete="off" maxLength={7} value={texts[key]} aria-invalid={readSize(texts[key], unit) === "odd"} onInput={(event) => setTexts({ ...texts, [key]: event.currentTarget.value })} />
            <span>{unit}</span>
          </label>
        ))}
        <label class="fl-field fl-field-wide">
          <span>Note</span>
          <input type="text" maxLength={300} autocomplete="off" value={note} onInput={(event) => setNote(event.currentTarget.value)} />
        </label>
        <p class="bc-small">Only the name is needed. With nose to tail filled in, a flight filmed from the side measures itself.</p>
        {trouble === null ? null : (
          <p class="bc-said bc-said-wrong" role="alert">
            {trouble}
          </p>
        )}
        <button type="submit" class="bc-main" disabled={!fine || busy}>
          Save
        </button>
        {craft === null ? null : (
          <button type="button" class="bc-button" disabled={busy} onClick={() => (sure ? onRemove() : setSure(true))}>
            {sure ? "Yes, delete it. Its flights stay" : "Delete"}
          </button>
        )}
      </form>
    </Sheet>
  );
}
