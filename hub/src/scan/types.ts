export type Spot = { x: number; y: number };
export type Picture = { width: number; height: number; data: Uint8Array | Uint8ClampedArray };
export type Lens = { f: number; cx: number; cy: number; k1: number; k2: number };
export type Place = { turn: number[]; move: number[] };
export type Corner = Spot & { X: number; Y: number };
export type Seen = { camera: number; width: number; height: number; corners: Corner[]; tags: number };
export type View = { camera: number; lens: Lens; place: Place; error: number };
