import type { Activity, JarvisDesk } from "../wall/jarvis.js";
import { answerPage, type AnswerPlace } from "../wall/using.js";

export const answerShownMs = 20_000;
export type AnswerOpener = { open: (place: AnswerPlace, at: number, forMs: number) => void; there: (place: AnswerPlace) => boolean; quiet: () => boolean };

export function answered(before: Activity | null, now: Activity): boolean {
  return before === "speaking" && (now === "done" || now === "waiting");
}

export function answeringDesk(desk: JarvisDesk, opener: AnswerOpener): JarvisDesk {
  let last: Activity | null = null;
  return {
    ...desk,
    report(report, at) {
      const over = answered(last, report.activity);
      last = report.activity;
      const seq = desk.report(report, at);
      if (!over || opener.quiet() || desk.view(at).page !== null) return seq;
      const place = answerPage(report.using ?? []);
      if (place === null || !opener.there(place)) return seq;
      opener.open(place, at, answerShownMs);
      return desk.view(at).seq;
    },
  };
}
