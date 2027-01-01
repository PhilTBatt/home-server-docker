import type { Reading } from "./learn.js";

export type ShapeName = "circle" | "slash" | "zigzag";

const g = 50;
const ways: Record<ShapeName, (at: number) => readonly [number, number, number]> = {
  circle: (at) => [Math.cos(at * Math.PI * 2), 0.1, Math.sin(at * Math.PI * 2)],
  slash: (at) => [1.3 * Math.sin(at * Math.PI * 2), 0, -1.3 * Math.sin(at * Math.PI * 2)],
  zigzag: (at) => [1.2 * Math.sin(at * Math.PI * 6), 0.2 * Math.sin(at * Math.PI), 0],
};

export function drawnShape(name: ShapeName, { goes = 1, many = 45, size = 0.7, lean = 0, still = 6 }: { goes?: number; many?: number; size?: number; lean?: number; still?: number } = {}): Reading[] {
  let seed = goes * 7919 + 13;
  const shake = (): number => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * 3;
  const speed = 1 + ((goes % 5) - 2) * 0.06;
  const ends = Array.from({ length: still }, () => 0);
  const along = [...ends, ...Array.from({ length: Math.round(many * speed) }, (_, at, all = Math.round(many * speed)) => at / (all - 1)), ...ends.map(() => 1)];
  return along.map((at, index): Reading => {
    const moving = index >= still && index < along.length - still;
    const [x, y, z] = moving ? ways[name](at) : [0, 0, 0];
    const put = (value: number): number => Math.max(-127, Math.min(127, Math.round(value * size * speed * g + shake())));
    return [put(x + lean), put(y), put(z)];
  });
}
