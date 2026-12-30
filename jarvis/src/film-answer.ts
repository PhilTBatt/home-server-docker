export type Edit = { op: "replace" | "add"; path: string; value: unknown } | { op: "remove"; path: string };
export type FilmAnswer = { kind: "film"; film: Record<string, unknown> } | { kind: "edits"; edits: Edit[] } | { kind: "good" } | { kind: "cannot"; why: "not-good" | "not-safe" };
export type FilmProblem = { problem: string };

export const mostFilmEdits = 60;
export const mostFilmAnswer = 200 * 1024;
export const designGiven = "as given";
const mostPath = 200;
const mostDeep = 60;
const never = ["__proto__", "constructor", "prototype"];
const shapes = `one JSON object with exactly one of the keys "film", "edits", "good" and "cannot"`;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const keysAre = (value: Record<string, unknown>, keys: string): boolean => Object.keys(value).sort().join(",") === keys;
const quoted = (words: string): string => `'${words.replace(/[^\x20-\x7e]/g, " ").slice(0, 60)}'`;

function objectsIn(text: string): { found: string[]; open: boolean } {
  const found: string[] = [];
  let depth = 0;
  let from = 0;
  let inWords = false;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (inWords) {
      if (char === "\\") at += 1;
      else if (char === '"') inWords = false;
    } else if (char === '"' && depth > 0) inWords = true;
    else if (char === "{") {
      if (depth === 0) from = at;
      depth += 1;
    } else if (char === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0) found.push(text.slice(from, at + 1));
    }
  }
  return { found, open: depth > 0 };
}

function parsed(text: string): { value: unknown } | FilmProblem {
  const { found, open } = objectsIn(text);
  if (open) return { problem: `The answer isn't whole: it stops, or a bracket or a quote mark in it is never closed. Send ${shapes}, all of it.` };
  if (found.length === 0) return { problem: `There's no JSON object in the answer. Send ${shapes}, and nothing else.` };
  if (found.length > 1) return { problem: `There are ${found.length} JSON objects in the answer. Send ${shapes}, and nothing else.` };
  try {
    return { value: JSON.parse(found[0] as string) as unknown };
  } catch (error) {
    return { problem: `The answer isn't JSON that can be read: ${(error instanceof Error ? error.message : String(error)).replace(/[^\x20-\x7e]/g, " ").slice(0, 160)}` };
  }
}

function tooDeep(value: unknown, left = mostDeep): boolean {
  if (typeof value !== "object" || value === null) return false;
  return left === 0 || Object.values(value).some((one) => tooDeep(one, left - 1));
}

function barred(value: unknown): string | null {
  if (typeof value !== "object" || value === null) return null;
  for (const [key, one] of Object.entries(value)) {
    const found = !Array.isArray(value) && never.includes(key) ? key : barred(one);
    if (found !== null) return found;
  }
  return null;
}

function readEdit(value: unknown, at: number): Edit | FilmProblem {
  const where = `Edit ${at + 1}`;
  if (!isObject(value) || typeof value.op !== "string") return { problem: `${where} has to be like {"op":"replace","path":"/moments/3/say","value":"..."}.` };
  if (value.op !== "replace" && value.op !== "add" && value.op !== "remove") return { problem: `${where} has the op ${quoted(value.op)}: it has to be "replace", "add" or "remove".` };
  const keys = value.op === "remove" ? "op,path" : "op,path,value";
  if (!keysAre(value, keys)) return { problem: `${where}, a "${value.op}", has to have exactly these keys: ${keys.split(",").join(", ")}.` };
  if (typeof value.path !== "string" || !value.path.startsWith("/") || value.path.length < 2 || value.path.length > mostPath || /~(?![01])/.test(value.path)) return { problem: `${where} needs a path like /moments/3/say.` };
  return value.op === "remove" ? { op: "remove", path: value.path } : { op: value.op, path: value.path, value: value.value };
}

export function readFilmAnswer(text: string): FilmAnswer | FilmProblem {
  if (Buffer.byteLength(text) > mostFilmAnswer) return { problem: `The answer is too big: ${mostFilmAnswer / 1024} KB is the most. Send "edits", or a film with fewer parts and shorter outlines.` };
  const read = parsed(text);
  if ("problem" in read) return read;
  const { value } = read;
  if (!isObject(value) || Object.keys(value).length !== 1) return { problem: `The answer has to be ${shapes}. It has ${isObject(value) ? Object.keys(value).slice(0, 8).map(quoted).join(", ") || "none" : "none"}.` };
  if (tooDeep(value)) return { problem: `The answer has brackets inside brackets more than ${mostDeep} deep.` };
  const bad = barred(value);
  if (bad !== null) return { problem: `The answer has a key called ${quoted(bad)}, which can't be used.` };
  if (Object.hasOwn(value, "film")) return isObject(value.film) ? { kind: "film", film: value.film } : { problem: '"film" has to be the whole film, in curly brackets.' };
  if (Object.hasOwn(value, "edits")) {
    if (!Array.isArray(value.edits) || value.edits.length < 1 || value.edits.length > mostFilmEdits) return { problem: `"edits" has to be a list of 1 to ${mostFilmEdits} edits${Array.isArray(value.edits) ? `, and it has ${value.edits.length}` : ""}.` };
    const edits: Edit[] = [];
    for (const [at, one] of value.edits.entries()) {
      const edit = readEdit(one, at);
      if ("problem" in edit) return edit;
      edits.push(edit);
    }
    return { kind: "edits", edits };
  }
  if (Object.hasOwn(value, "good")) return value.good === true ? { kind: "good" } : { problem: '"good" can only be true. If it isn\'t good, send "edits" that mend it, or {"cannot":"not-good"}.' };
  if (Object.hasOwn(value, "cannot")) return value.cannot === "not-good" || value.cannot === "not-safe" ? { kind: "cannot", why: value.cannot } : { problem: '"cannot" has to be "not-good" or "not-safe".' };
  return { problem: `The answer has the key ${quoted(Object.keys(value)[0] as string)}. It has to be ${shapes}.` };
}

const placePattern = /^(?:0|[1-9][0-9]{0,4})$/;

function change(root: Record<string, unknown>, edit: Edit): string | null {
  const keys = edit.path.split("/").slice(1).map((one) => one.replaceAll("~1", "/").replaceAll("~0", "~"));
  const bad = keys.find((one) => never.includes(one));
  if (bad !== undefined) return `the path has ${quoted(bad)} in it, which can't be used`;
  if (keys[0] === "sources") return `"sources" isn't yours to change: the pages the facts came from are added for you`;
  if (edit.op !== "remove") {
    const inside = barred(edit.value);
    if (inside !== null) return `the value has a key called ${quoted(inside)}, which can't be used`;
    if (tooDeep(edit.value)) return "the value has brackets inside brackets too deep";
  }
  let into: unknown = root;
  for (const [depth, key] of keys.slice(0, -1).entries()) {
    const here = `/${keys.slice(0, depth + 1).join("/")}`;
    if (Array.isArray(into)) {
      if (!placePattern.test(key) || Number(key) >= into.length) return `there's nothing at ${quoted(here)}: that list has ${into.length}, counted from 0`;
      into = into[Number(key)];
    } else if (isObject(into)) {
      if (!Object.hasOwn(into, key)) return `there's nothing at ${quoted(here)}`;
      into = into[key];
    } else return `there's nothing inside ${quoted(`/${keys.slice(0, depth).join("/")}`)}`;
  }
  const key = keys.at(-1) as string;
  if (Array.isArray(into)) {
    if (edit.op === "add" && key === "-") {
      into.push(structuredClone(edit.value));
      return null;
    }
    const most = edit.op === "add" ? into.length : into.length - 1;
    if (!placePattern.test(key) || Number(key) > most) return `there's no place ${quoted(key)} in that list to ${edit.op}: it has ${into.length}, counted from 0`;
    if (edit.op === "add") into.splice(Number(key), 0, structuredClone(edit.value));
    else if (edit.op === "remove") into.splice(Number(key), 1);
    else into[Number(key)] = structuredClone(edit.value);
    return null;
  }
  if (!isObject(into)) return `there's nothing inside ${quoted(`/${keys.slice(0, -1).join("/")}`)}`;
  if (edit.op !== "add" && !Object.hasOwn(into, key)) return `there's no ${quoted(key)} there to ${edit.op}${edit.op === "replace" ? ': "add" puts in a new one' : ""}`;
  if (edit.op === "remove") delete into[key];
  else into[key] = structuredClone(edit.value);
  return null;
}

export function applyEdits(film: Record<string, unknown>, edits: readonly Edit[]): { film: Record<string, unknown> } | FilmProblem {
  if (edits.length < 1 || edits.length > mostFilmEdits) return { problem: `There have to be 1 to ${mostFilmEdits} edits, and there are ${edits.length}.` };
  const copy = structuredClone(film);
  for (const [at, edit] of edits.entries()) {
    const problem = change(copy, edit);
    if (problem !== null) return { problem: `Edit ${at + 1} (${edit.op} ${quoted(edit.path)}) can't be done: ${problem}. None of the edits were made.` };
  }
  if (Buffer.byteLength(JSON.stringify(copy)) > mostFilmAnswer) return { problem: `With those edits the film is over ${mostFilmAnswer / 1024} KB. None of them were made.` };
  return { film: copy };
}
