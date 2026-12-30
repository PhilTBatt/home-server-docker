import type { Spot } from "../benchcam/flat.js";

export type Show = { kind: "ready" } | { kind: "dark" } | { kind: "dot"; x: number; y: number; r: number } | { kind: "ring"; points: Spot[] };
export type Screen = { width: number; height: number };
export type ScreenHere = Screen & { nth: number };
export type Picture = { grey: Uint8Array; width: number; height: number };
export type Why = "unseen" | "few" | "uneven" | "off-board" | "not-lit" | "stopped";
