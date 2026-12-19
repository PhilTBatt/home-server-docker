export type Said = { by: string; label?: string };
export type Undoable<S> = { past: readonly S[]; future: readonly S[] };
export type Moved<S> = { step: S; past: S[]; future: S[] };

export const mostSteps = 100;
export const you = "you";

export function remembered<S>(past: readonly S[], step: S): S[] {
  return [...past, step].slice(-mostSteps);
}

export function merges(was: string | null, merge: string | null, past: readonly unknown[]): boolean {
  return merge !== null && was === merge && past.length > 0;
}

export function undone<S>(history: Undoable<S>, swap: (step: S) => S): Moved<S> | null {
  const step = history.past[history.past.length - 1];
  if (step === undefined) return null;
  return { step, past: history.past.slice(0, -1), future: [...history.future, swap(step)] };
}

export function redone<S>(history: Undoable<S>, swap: (step: S) => S): Moved<S> | null {
  const step = history.future[history.future.length - 1];
  if (step === undefined) return null;
  return { step, past: remembered(history.past, swap(step)), future: history.future.slice(0, -1) };
}

export function undoWords(step: Said, again = false): string | null {
  const verb = again ? "Redid" : "Undid";
  if (step.by !== you) return `${verb} ${step.by}'s change`;
  return step.label === undefined ? null : `${verb}: ${step.label}`;
}
