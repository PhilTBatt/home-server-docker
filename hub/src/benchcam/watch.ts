import type { SeeTrouble, StepKind, StepMark } from "./types.js";

export type Glance = { now: number; found: boolean; moving: boolean; changed: boolean; trouble: SeeTrouble | null };
export type Next = "before" | "check" | null;

export const stillMs = 1_000;
export const handPatienceMs = 4_000;
export const checkedKinds: readonly StepKind[] = ["part", "wire"];

export function isChecked(step: { kind: StepKind; mark: StepMark | null } | null): boolean {
  return step !== null && checkedKinds.includes(step.kind) && step.mark !== null && step.mark.holes.length > 0;
}

export function createWatch() {
  let on = false;
  let hasBefore = false;
  let fresh = true;
  let moved = false;
  let stillSince: number | null = null;

  return {
    begin(checked: boolean, carried: boolean): void {
      on = checked;
      hasBefore = carried;
      fresh = false;
      moved = false;
      stillSince = null;
    },
    forget(): void {
      hasBefore = false;
      moved = false;
      stillSince = null;
    },
    see({ now, found, moving, changed, trouble }: Glance): Next {
      if (!found || moving) {
        stillSince = null;
        if (moving) moved = true;
        return null;
      }
      stillSince ??= now;
      const still = now - stillSince;
      if (on && !hasBefore && trouble === null) {
        hasBefore = true;
        moved = false;
        return "before";
      }
      if (still < stillMs || !on) return null;
      if (trouble !== null && !(trouble === "hand" && still >= handPatienceMs)) return null;
      if (!fresh && !moved && !changed) {
        if (trouble === "hand") return null;
        hasBefore = true;
        fresh = true;
        moved = false;
        return "before";
      }
      if (!moved && !changed) return null;
      moved = false;
      fresh = true;
      return "check";
    },
    still: (now: number): boolean => stillSince !== null && now - stillSince >= stillMs,
  };
}

export type Watch = ReturnType<typeof createWatch>;
