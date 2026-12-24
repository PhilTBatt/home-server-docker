import type { Ahead } from "../forecast/ahead.js";
import { rainRow, staleWords, windRow } from "../forecast/said.js";
import type { CalendarDay } from "../google/calendar.js";
import { nextEvent } from "../google/day-facts.js";
import { nextEventRow, nextTrainRow, serverRows, type AnswerReaders } from "../wall/using.js";
import type { HomeTrain } from "./pages/home.js";
import type { Apps } from "./apps.js";

export type AnswerRowParts = {
  ahead?: (now: Date) => Ahead | null;
  today?: (now: Date) => Promise<CalendarDay | null>;
  train?: (now: Date) => Promise<HomeTrain>;
  apps?: () => Promise<Apps>;
  now?: () => Date;
};

export function answerReaders(parts: AnswerRowParts): AnswerReaders {
  const now = parts.now ?? (() => new Date());
  const { ahead, today, train, apps } = parts;
  return {
    ...(ahead === undefined ? {} : {
      weather: () => {
        const at = now();
        const read = ahead(at);
        return read === null || read.state !== "ok" || staleWords(read) !== null ? null : [windRow(read, at), rainRow(read, at)].filter((row) => row !== null);
      },
    }),
    ...(today === undefined ? {} : {
      calendar: async () => {
        const at = now();
        const day = await today(at);
        const next = day === null ? null : nextEvent([{ ...day, events: day.events.filter((event) => Date.parse(event.start) > at.getTime()) }], at);
        return nextEventRow(next === null ? null : { title: next.event.title ?? "Busy", clock: next.time });
      },
    }),
    ...(train === undefined ? {} : {
      trains: async () => {
        const read = await train(now());
        return read.state === "ok" ? nextTrainRow(read.train) : null;
      },
    }),
    ...(apps === undefined ? {} : { server: async () => serverRows(await apps()) }),
  };
}
