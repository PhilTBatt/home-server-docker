import type { Activity, JarvisDesk } from "../wall/jarvis.js";
import { answerPage, type AnswerPlace, type Row, type Using } from "../wall/using.js";

export const answerShownMs = 20_000;
export type AnswerOpener = { open: (place: AnswerPlace, at: number, forMs: number) => void; there: (place: AnswerPlace) => boolean; quiet: () => boolean; rows?: (using: readonly Using[]) => Promise<Row[]> };

export function answered(before: Activity | null, now: Activity): boolean {
  return before === "speaking" && (now === "done" || now === "waiting" || now === "listening");
}

export function answeringDesk(desk: JarvisDesk, opener: AnswerOpener): JarvisDesk {
  let last: Activity | null = null;
  let asked = "";
  let asking = 0;
  const askRows = (using: readonly Using[]) => {
    const done = using.filter((one) => one.state === "done");
    const key = done.map((one) => one.id).join();
    if (key === asked) return;
    asked = key;
    const mine = ++asking;
    void opener.rows?.(done).then((rows) => {
      if (mine === asking && !opener.quiet()) desk.tellRows?.(rows);
    }, () => undefined);
  };
  const forgetRows = () => {
    asked = "";
    asking++;
  };
  return {
    ...desk,
    report(report, at) {
      const over = answered(last, report.activity);
      last = report.activity;
      const seq = desk.report(report, at);
      if (report.activity === "speaking" && !opener.quiet()) askRows(report.using ?? []);
      else forgetRows();
      if (!over || opener.quiet() || desk.view(at).page !== null) return seq;
      const place = answerPage(report.using ?? []);
      if (place === null || !opener.there(place)) return seq;
      opener.open(place, at, answerShownMs);
      return desk.view(at).seq;
    },
  };
}
