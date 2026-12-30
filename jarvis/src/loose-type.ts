import type { Before } from "./follow-on.js";

export type Fits = (phrase: string, id: string) => boolean;
export type Moment = { fits: Fits; live: Fits; last: Before | null; talking?: boolean; chains: (phrase: string) => boolean; back?: () => void };
export type Taken = { phrase: string; wrong?: true; parts?: string[] };
export type Loosely = ((said: string, now: Moment) => Taken | null) & { held?(said: string, live: Fits, took?: string): boolean };
