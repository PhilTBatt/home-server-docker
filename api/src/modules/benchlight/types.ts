export type Point = { x: number; y: number };
export type Show = { kind: "ready" } | { kind: "dark" } | { kind: "dot"; x: number; y: number; r: number } | { kind: "ring"; points: Point[] };
export type Screen = { width: number; height: number };
export type ScreenPost = Screen & { id: string; seen: number };
export type ScreenReply = { seq: number; show: Show } | { gone: true };
export type ScreenHere = Screen & { nth: number };
export type ShowReply = { seq: number; screen: ScreenHere | null };
export type ShownReply = { shown: boolean; screen: ScreenHere | null };
