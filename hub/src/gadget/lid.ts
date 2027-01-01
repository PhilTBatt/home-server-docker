export type Lid = ReturnType<typeof createLid>;

const slideMs = 750;
const reduced = (): boolean => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
const eased = (t: number): number => t * t * (3 - 2 * t);

export function createLid() {
  let open = 0;
  let moving: number | null = null;
  const heard = new Set<(open: number) => void>();
  const still = () => {
    if (moving !== null) window.cancelAnimationFrame(moving);
    moving = null;
  };
  const put = (by: number) => {
    open = Math.min(1, Math.max(0, by));
    for (const tell of heard) tell(open);
  };
  return {
    open: () => open,
    hear(tell: (open: number) => void): () => void {
      heard.add(tell);
      return () => void heard.delete(tell);
    },
    set(by: number) {
      still();
      put(by);
    },
    slide(to: number) {
      still();
      if (reduced()) return put(to);
      const from = open;
      let began: number | null = null;
      const step = (now: number) => {
        began ??= now;
        const t = Math.min(1, (now - began) / slideMs);
        moving = t < 1 ? window.requestAnimationFrame(step) : null;
        put(from + (to - from) * eased(t));
      };
      moving = window.requestAnimationFrame(step);
    },
    still,
  };
}
