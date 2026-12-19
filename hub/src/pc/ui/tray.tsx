import type { Kind, PlugKind } from "../model.js";
import { plugOrder, plugShort } from "../store.js";
import { CloseIcon, KindIcon } from "./icons.js";

export const trayKinds: readonly Kind[] = ["cpu", "cooler", "board", "memory", "gpu", "storage", "psu", "case", "fan"];
export const trayNames: Readonly<Record<Kind, string>> = { cpu: "CPU", cooler: "Cooler", board: "Board", memory: "Memory", gpu: "Graphics", storage: "Storage", psu: "Power", case: "Case", fan: "Fans" };
export type TrayMarks = Readonly<Partial<Record<Kind, "sure" | "guess" | "none">>>;

export function Tray({ hand, marks, onPick, onCables }: { hand: Kind | null; marks: TrayMarks; onPick: (kind: Kind) => void; onCables: () => void }) {
  return (
    <nav class="pc-tray" aria-label="Parts to fit">
      {trayKinds.map((kind) => {
        const mark = marks[kind] ?? "none";
        const owned = mark === "sure" ? ", one's in your drawer" : mark === "guess" ? ", one might be in your drawer" : "";
        return (
          <button type="button" key={kind} class="pc-chip" aria-pressed={hand === kind ? "true" : "false"} aria-label={`${trayNames[kind]}${owned}`} onClick={() => onPick(kind)}>
            <KindIcon kind={kind} size={26} />
            <span class="pc-chip-name">{trayNames[kind]}</span>
            {mark === "sure" ? <span class="pc-chip-mark pc-chip-sure">✓</span> : mark === "guess" ? <span class="pc-chip-mark pc-chip-guess">?</span> : null}
          </button>
        );
      })}
      <button type="button" class="pc-chip pc-chip-cables" aria-pressed="false" aria-label="Cables" onClick={onCables}>
        <KindIcon kind="cables" size={26} />
        <span class="pc-chip-name">Cables</span>
      </button>
    </nav>
  );
}

export function CableTray({ cable, free, obvious, onPick, onDone, onAuto }: { cable: PlugKind | null; free: Readonly<Record<PlugKind, number>>; obvious: number; onPick: (kind: PlugKind) => void; onDone: () => void; onAuto: () => void }) {
  return (
    <nav class="pc-tray pc-tray-cables" aria-label="Cables to plug in">
      <button type="button" class="pc-chip pc-chip-done" aria-label="Done with cables" onClick={onDone}>
        <CloseIcon />
        <span class="pc-chip-name">Done</span>
      </button>
      <button type="button" class="pc-chip pc-chip-auto" aria-label={obvious === 0 ? "Auto-plug what's obvious: nothing has only one right place" : `Auto-plug what's obvious: ${obvious} cable${obvious === 1 ? "" : "s"}`} disabled={obvious === 0} onClick={onAuto}>
        <KindIcon kind="cables" size={26} />
        <span class="pc-chip-name">Auto-plug</span>
        <span class="pc-chip-count">{obvious}</span>
      </button>
      {plugOrder.map((kind) => (
        <button type="button" key={kind} class="pc-chip pc-chip-plug" aria-pressed={cable === kind ? "true" : "false"} aria-label={`${plugShort[kind]}: ${free[kind] === 0 ? "nothing left to plug" : `${free[kind]} free`}`} onClick={() => onPick(kind)}>
          <span class={`pc-plug-swatch pc-plug-${kind}`} aria-hidden="true"></span>
          <span class="pc-chip-name">{plugShort[kind]}</span>
          <span class="pc-chip-count">{free[kind]}</span>
        </button>
      ))}
    </nav>
  );
}
