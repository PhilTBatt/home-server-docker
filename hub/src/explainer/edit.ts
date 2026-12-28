import { most, readExplanation, type Explanation, type Moment, type Problem, type Ready } from "./format.js";

export type Edit =
  | { do: "words"; id: string; say: string }
  | { do: "title"; id: string; title: string }
  | { do: "seconds"; id: string; seconds: number | null }
  | { do: "view"; id: string; from: [number, number]; fill: number }
  | { do: "look"; id: string; look: Moment["look"] }
  | { do: "move"; id: string; by: -1 | 1 }
  | { do: "copy"; id: string }
  | { do: "remove"; id: string }
  | { do: "name"; name: string; about?: string };

const cueless = (moment: Moment, say: string): Moment => {
  const heard = (one: { say?: string }) => one.say === undefined || say.toLowerCase().includes(one.say.toLowerCase());
  const without = <T extends { say?: string }>(one: T): T => {
    const { say: _gone, ...rest } = one;
    return heard(one) ? one : (rest as T);
  };
  return { ...moment, say, ...(moment.labels === undefined ? {} : { labels: moment.labels.map(without) }), ...(moment.arrows === undefined ? {} : { arrows: moment.arrows.map(without) }) };
};

export function freshId(taken: readonly string[], from: string): string {
  const stem = from.replace(/-\d+$/, "").slice(0, 20);
  for (let at = 2; ; at += 1) if (!taken.includes(`${stem}-${at}`)) return `${stem}-${at}`;
}

export function edited(before: Explanation, edit: Edit, ready: Ready): { explanation: Explanation } | Problem {
  const moments = [...before.moments];
  let next: Explanation = before;
  if (edit.do === "name") next = { ...before, name: edit.name, about: edit.about ?? before.about };
  else {
    const at = moments.findIndex((one) => one.id === edit.id);
    const moment = moments[at];
    if (moment === undefined) return { problem: "That moment isn't there any more." };
    if (edit.do === "words") moments[at] = cueless(moment, edit.say.trim().replace(/\s+/g, " "));
    else if (edit.do === "title") moments[at] = { ...moment, title: edit.title };
    else if (edit.do === "look") moments[at] = { ...moment, look: edit.look };
    else if (edit.do === "view") moments[at] = { ...moment, view: { ...moment.view, from: edit.from, fill: edit.fill } };
    else if (edit.do === "seconds") {
      const { seconds: _gone, ...rest } = moment;
      moments[at] = edit.seconds === null ? rest : { ...rest, seconds: edit.seconds };
    } else if (edit.do === "move") {
      const to = at + edit.by;
      if (to < 0 || to >= moments.length) return { explanation: before };
      moments.splice(at, 1);
      moments.splice(to, 0, moment);
    } else if (edit.do === "copy") {
      if (moments.length >= most.moments) return { problem: `An explanation can have ${most.moments} moments.` };
      moments.splice(at + 1, 0, { ...moment, id: freshId(moments.map((one) => one.id), moment.id) });
    } else if (edit.do === "remove") {
      if (moments.length === 1) return { problem: "The last moment has to stay." };
      moments.splice(at, 1);
    }
    next = { ...before, moments };
  }
  const read = readExplanation(next, ready);
  return "problem" in read ? read : { explanation: read.explanation };
}
