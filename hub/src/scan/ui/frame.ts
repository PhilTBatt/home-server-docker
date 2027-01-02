export type Size = { width: number; height: number };

const fit = ({ width, height }: Size, wide: number, high: number): Size => {
  const by = Math.min(1, wide / width, high / height);
  return { width: Math.max(1, Math.round(width * by)), height: Math.max(1, Math.round(height * by)) };
};

export const smaller = (size: Size): Size => fit(size, 640, 900);
export const fullSize = (size: Size): Size => fit(size, 1440, 1440);
