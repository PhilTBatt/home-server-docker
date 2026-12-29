import type { SourceState } from "../beszel/types.js";

export type { SourceState };

export const footballCompetitions = ["PL", "ELC"] as const;
export type FootballCompetition = (typeof footballCompetitions)[number];
export type MotdSlot = { day: "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"; minutes: number };
export type FootballSettings = { on: true; key: string; team: number; competition: FootballCompetition; motd: MotdSlot[]; unlockMinutes: number };

export type FootballStatus = "upcoming" | "live" | "finished" | "postponed" | "suspended" | "cancelled";
export type FootballTeam = { id: number; name: string; short: string; tla: string };
export type FootballScore = { home: number; away: number };
export type FootballMatch = { id: number; competition: string; matchday: number | null; kickoff: string; provisional: boolean; status: FootballStatus; home: FootballTeam; away: FootballTeam; score: FootballScore | null };
export type FootballRow = { position: number; team: FootballTeam; played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; goalDifference: number; points: number; form: string | null };
export type FootballRead = { source: SourceState; at: string | null; season: number | null; matchday: number | null; round: FootballMatch[]; roundRead: boolean; recentRead: boolean; recent: FootballMatch[]; team: FootballMatch[]; table: FootballRow[] | null; dropped: number };
export type Football = { read(): FootballRead; refresh(): Promise<FootballRead>; start(): void; stop(): void };

export type FootballSide = { id: number; name: string; short: string; tla: string; ours: boolean };
export type FootballShown = { id: number; competition: string; matchday: number | null; kickoff: string; day: string; time: string; provisional: boolean; status: FootballStatus; home: FootballSide; away: FootballSide; score: FootballScore | null; locked: boolean; unlocksAt: string | null; unlocks: string };
export type FootballTableShown = { locked: true; why: "live" | "unwatched" | "unread"; waiting: number; unlocksAt: string | null; unlocks: string } | { locked: false; rows: FootballShownRow[] };
export type FootballShownRow = { position: number; id: number; name: string; short: string; tla: string; ours: boolean; played: number; won: number; drawn: number; lost: number; goalDifference: number; points: number; form: string | null };
export type FootballStanding = { position: number; played: number; points: number; goalDifference: number; form: string | null };
export type FootballView = {
  source: SourceState;
  at: string | null;
  credit: string;
  competition: FootballCompetition;
  competitionName: string;
  team: { id: number; name: string; short: string; tla: string } | null;
  watchedAt: string | null;
  rule: string;
  next: FootballShown[];
  recent: FootballShown[];
  round: { matchday: number | null; matches: FootballShown[] };
  table: FootballTableShown;
  standing: FootballStanding | null;
};

export const footballCaps = { name: 40, short: 24, round: 12, next: 3, recent: 5, teamMatches: 120, listMatches: 200, table: 30, watched: 500 } as const;
export const footballCredit = "Football data provided by the Football-Data.org API";
export const competitionNames: Record<FootballCompetition, string> = { PL: "Premier League", ELC: "Championship" };
