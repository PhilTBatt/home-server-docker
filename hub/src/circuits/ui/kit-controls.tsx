import { keypadKeys, sonarFacts } from "../kit-types.js";
import type { Field, Part } from "../model.js";
import { trimmed } from "../words.js";

export function hasKitControls(part: Part): boolean {
  return part.kind === "joystick" || part.kind === "keypad" || part.kind === "sonar";
}

export function KitControls({ part, onSet, onPress, held = [] }: { part: Part; onSet: (field: Field, value: number, merge: boolean) => void; onPress?: ((id: string, down: boolean) => void) | undefined; held?: readonly string[] }) {
  const hold = (id: string) => ({
    onPointerDown: (event: PointerEvent) => {
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
      onPress?.(id, true);
    },
    onPointerUp: () => onPress?.(id, false),
    onPointerCancel: () => onPress?.(id, false),
    onKeyDown: (event: KeyboardEvent) => {
      if ((event.key === " " || event.key === "Enter") && !event.repeat) onPress?.(id, true);
    },
    onKeyUp: (event: KeyboardEvent) => {
      if (event.key === " " || event.key === "Enter") onPress?.(id, false);
    },
    onBlur: () => onPress?.(id, false),
  });
  if (part.kind === "joystick") {
    const across = Math.round((part.set ?? 0.5) * 100);
    const up = Math.round((part.value ?? 0.5) * 100);
    return (
      <div class="cs-controls">
        <label class="cs-slider">
          <span>left</span>
          <input type="range" min="0" max="100" step="1" aria-label="How far the stick is pushed across" value={across} onInput={(event) => onSet("set", Number((event.target as HTMLInputElement).value) / 100, true)} />
          <span>
            <strong>{across} %</strong>
          </span>
        </label>
        <label class="cs-slider">
          <span>down</span>
          <input type="range" min="0" max="100" step="1" aria-label="How far the stick is pushed up" value={up} onInput={(event) => onSet("value", Number((event.target as HTMLInputElement).value) / 100, true)} />
          <span>
            <strong>{up} %</strong>
          </span>
        </label>
        <div class="cs-units cs-wide" role="group" aria-label="The stick">
          <button
            type="button"
            class="cs-unit"
            onClick={() => {
              onSet("set", 0.5, false);
              onSet("value", 0.5, true);
            }}
          >
            Let it spring back
          </button>
          {onPress === undefined ? null : (
            <button type="button" class="cs-unit" aria-pressed={held.includes(part.id) ? "true" : "false"} {...hold(part.id)}>
              Hold to press
            </button>
          )}
        </div>
      </div>
    );
  }
  if (part.kind === "keypad") {
    if (onPress === undefined) return <p class="cs-how">Run the circuit, then hold a key here to press it.</p>;
    return (
      <div class="cs-controls">
        <div class="cs-keypad" role="group" aria-label="The keypad's keys: hold one to press it">
          {keypadKeys.map((name, key) => {
            const id = `${part.id}.${key + 1}`;
            return (
              <button type="button" class="cs-unit cs-keypad-key" aria-label={`Key ${name === "*" ? "star" : name === "#" ? "hash" : name}`} aria-pressed={held.includes(id) ? "true" : "false"} {...hold(id)}>
                {name}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  if (part.kind === "sonar") {
    const cm = part.value ?? 20;
    return (
      <div class="cs-controls">
        <label class="cs-slider">
          <span>2 cm</span>
          <input type="range" min={sonarFacts.nearestCm} max={sonarFacts.furthestCm} step="1" aria-label="How far away the nearest thing is" value={cm} onInput={(event) => onSet("value", Number((event.target as HTMLInputElement).value), true)} />
          <span>
            <strong>{cm >= sonarFacts.furthestCm ? "nothing in range" : `${trimmed(cm)} cm`}</strong>
          </span>
        </label>
      </div>
    );
  }
  return null;
}
