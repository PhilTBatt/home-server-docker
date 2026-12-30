import type { ModelLibrary, LibraryModel } from "../../modellibrary/library.js";
import type { Models } from "../../models/models.js";
import type { PrintFile, PrintFiles } from "../../printer/prints.js";
import { isBusy, printerFacts, type NowFacts, type PrinterFactParts, type PrinterFacts, type WatchFacts } from "../../printer/look-facts.js";
import { kindWords } from "../../printer/watch.js";
import { modelShapeKey, printShapeKey, type Shapes, type ShapeState } from "../../shapes/shapes.js";
import { modelFor } from "../../workshoplog/setup.js";
import { noAnswerBody, sinceClock } from "../media-words.js";
import { bodyOf, clockOf, cut, emptyBody, failedBody, pageOf, rowValueMost, within } from "../parts.js";
import type { LookBody, LookReader, LookTab, LookTone } from "../types.js";

export const endedShownMs = 12 * 60 * 60_000;
export const foundShownMs = 30 * 60_000;
export const modelsShown = 3;
export const cardNameMost = 28;
const gap = "\u00a0";

export type ModelCard = { name: string; note: string; more: string | null; tone: LookTone; shape: string | null; picture: string | null };
export type ModelsFacts = { ready: { title: string; minutes: number }[]; readyCount: number; saved: number; savedSliced: number; cards: ModelCard[]; finds: boolean; found: { query: string; count: number; cards: ModelCard[]; at: string } | null };
export type PrinterLookParts = { facts?: () => Promise<PrinterFacts>; files?: Pick<PrintFiles, "list">; library?: Pick<ModelLibrary, "list">; found?: () => ReturnType<Models["last"]>; finds?: boolean; shapes?: Pick<Shapes, "want" | "state"> };

export async function modelShapeFor(names: readonly (string | null)[], library: Pick<ModelLibrary, "list" | "get">): Promise<string | null> {
  const found = await modelFor(names, library, undefined);
  const model = found === null ? null : await library.get(found.id);
  return model === null || model.files[0] === undefined || model.files[0].plates.length > 1 ? null : modelShapeKey(model.id);
}

export function printerPartsOf(from: { printer: PrinterFactParts["printer"] | undefined; stock?: PrinterFactParts["stock"]; shapes: Shapes; library: Pick<ModelLibrary, "list" | "get">; models?: Pick<Models, "last"> }): PrinterLookParts {
  const { printer, stock, shapes, library, models } = from;
  if (printer === undefined) return {};
  return { facts: () => printerFacts({ printer, stock, shapes, model: (names) => modelShapeFor(names, library) }), files: printer.files, library, shapes, found: models === undefined ? undefined : () => models.last(), finds: models !== undefined };
}

const numbers = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

function said(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function sentence(words: string): string {
  const tidy = words.trim();
  return /[.!?…]$/.test(tidy) ? tidy : `${tidy}.`;
}

function typed(words: string): string {
  return words.replace(/'/g, "’").replace(/Wi-Fi/g, "Wi‑Fi");
}

export function spanWords(minutes: number): string {
  if (minutes < 1) return "under a minute";
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return hours === 0 ? `${rest}${gap}min` : rest === 0 ? `${hours}${gap}h` : `${hours}${gap}h${gap}${String(rest).padStart(2, "0")}`;
}

export function moneyWords(pence: number): string {
  return pence < 100 ? `${Math.round(pence)}p` : `£${(pence / 100).toFixed(2)}`;
}

function degrees(value: number | null): string | null {
  return value === null ? null : `${Math.round(value)}°`;
}

function heat(heatNow: { now: number | null; target: number | null }): string | null {
  const now = degrees(heatNow.now);
  const target = heatNow.target === null || heatNow.target === 0 ? null : Math.round(heatNow.target);
  return now === null ? null : target === null || Math.abs((heatNow.now as number) - target) <= 3 ? now : `${now} of ${target}°`;
}

export function shareOf(now: Pick<NowFacts, "layer" | "layers" | "percent">): number | null {
  if (now.layer !== null && now.layers !== null && now.layers > 0) return Math.min(1, Math.max(0, now.layer / now.layers));
  return now.percent === null ? null : Math.min(1, Math.max(0, now.percent / 100));
}

function doneWords(now: Pick<NowFacts, "doneAt">, at: Date): string | null {
  return now.doneAt === null ? null : `about ${sinceClock(now.doneAt, at)}`;
}

export function minutesLeft(now: { doneAt?: string | null; minutesLeft: number | null }, at: Date): number | null {
  return now.minutesLeft === null || now.doneAt === null || now.doneAt === undefined ? now.minutesLeft : Math.max(0, Math.round((Date.parse(now.doneAt) - at.getTime()) / 60_000));
}

function layerWords(layer: number | null, layers: number | null): string | null {
  return layer === null || layers === null || layers === 0 ? null : `${Math.min(layer, layers)} of ${layers}`;
}

export function goingWell(now: Pick<NowFacts, "tone"> & { errors: readonly string[] }, watch: Pick<WatchFacts, "verdict" | "at" | "everyMinutes"> | null, at: number): boolean {
  return now.errors.length === 0 && now.tone === "ok" && watch !== null && watch.verdict === "fine" && watch.at !== null && at - Date.parse(watch.at) < 2 * watch.everyMinutes * 60_000;
}

export function endedLately(facts: PrinterFacts, now: Date): boolean {
  return facts.ended !== null && now.getTime() - Date.parse(facts.ended.at) < endedShownMs;
}

function drawn(facts: PrinterFacts, share: number | null, kind: string): Record<string, unknown> {
  const { shape, camera } = facts;
  return {
    kind,
    share,
    shape: shape !== null && shape.state === "ready" ? shape.key : null,
    camera: camera === null ? null : camera.live ? { kind: "live", clock: camera.at === null ? null : clockOf(camera.at) } : camera.last !== null ? { kind: "last", id: camera.last.id, clock: camera.last.clock } : { kind: "none", words: camera.line === null ? "Waiting for a picture" : cut(typed(camera.line.split(":")[0]), 60) },
    plate: facts.plate,
    bed: facts.bed,
    ...(shape !== null && shape.state === "ready" ? {} : { words: shape === null ? "It wasn’t started from here, so there’s no shape to draw" : shape.state === "coming" ? "Working out its shape" : "I can’t read a shape out of its file" }),
  };
}

function stageBody(facts: PrinterFacts, now: NowFacts, at: Date): LookBody {
  const nozzle = heat(now.nozzle);
  const bed = heat(now.bed);
  const warm = [nozzle === null ? null : `nozzle ${nozzle}`, bed === null ? null : `bed ${bed}`].filter((one) => one !== null).join(", ");
  return bodyOf({ kick: "Preparing", big: "Getting ready", sub: [now.stage === null ? "" : sentence(said(now.stage)), warm === "" ? "" : sentence(said(warm))].filter((one) => one !== "").join(" "), rows: [["Nozzle", nozzle], ["Bed", bed], ["Done at", doneWords(now, at)]], tone: "media", draw: drawn(facts, 0, "preparing") });
}

function endedClock(facts: PrinterFacts, at: Date): string | null {
  return facts.ended === null || facts.ended.clock === null ? null : sinceClock(facts.ended.at, at);
}

function endedBody(facts: PrinterFacts, now: Date): LookBody | null {
  const { ended } = facts;
  if (ended === null) return null;
  const share = ended.result === "finished" ? 1 : ended.layer !== null && ended.layers !== null && ended.layers > 0 ? Math.min(1, ended.layer / ended.layers) : null;
  const rows: [string, string | null][] = [["Took", ended.minutes === null ? null : spanWords(ended.minutes)], ["Cost", ended.pence === null ? null : moneyWords(ended.pence)], ["Used", ended.grams === null || ended.result !== "finished" ? null : `${Math.round(ended.grams)}${gap}g`], ["Got to layer", ended.result === "finished" ? null : layerWords(ended.layer, ended.layers)]];
  const clock = endedClock(facts, now);
  const at = clock === null ? "" : ` ${clock}`;
  if (ended.result === "finished") return bodyOf({ kick: `Finished${at}`, big: "It’s done", sub: ended.minutes === null ? "Take it off once the bed’s cool." : `It took ${spanWords(ended.minutes)}. Take it off once the bed’s cool.`, rows, tone: "watch", draw: drawn(facts, share, "ended") });
  if (ended.result === "stopped") return bodyOf({ kick: `Stopped${at}`, big: "Stopped", sub: "It was stopped before it was done.", rows, tone: "soft", draw: drawn(facts, share, "ended") });
  if (ended.result === "failed") return bodyOf({ kick: `Failed${at}`, big: "It failed", sub: ended.fault === null ? "The printer gave no reason." : sentence(typed(ended.fault)), rows, tone: "bad", draw: drawn(facts, share, "ended") });
  return bodyOf({ kick: "It’s over", big: "It ended", sub: "I wasn’t watching when it did, so I can’t say how it went.", rows, tone: "soft", draw: drawn(facts, share, "ended") });
}

function idleBody(facts: PrinterFacts): LookBody {
  const loaded = facts.loaded === null ? null : facts.loaded.left === null ? facts.loaded.type : `${facts.loaded.type}, about ${facts.loaded.left}${gap}g`;
  return emptyBody({ kick: "The printer", big: "Nothing printing", sub: `${facts.loaded === null ? "" : facts.loaded.left === null ? `${facts.loaded.type} is loaded. ` : `${facts.loaded.type} is loaded, about ${facts.loaded.left}${gap}g of it. `}Start one from your phone.`, rows: [["Loaded", loaded], ["Needs doing", facts.upkeep[0] === undefined ? null : typed(facts.upkeep[0])], ["Using", facts.watts === null ? null : `${Math.round(facts.watts)}${gap}watts`]], tone: "media", draw: { ...drawn(facts, null, "idle"), shape: null, plate: null, camera: null, words: null } });
}

export function printingBody(facts: PrinterFacts, at: Date): LookBody {
  const { now } = facts;
  if (now === null || !isBusy(now.state)) return (endedLately(facts, at) ? endedBody(facts, at) : null) ?? idleBody(facts);
  if (now.state === "preparing") return stageBody(facts, now, at);
  const share = shareOf(now);
  const rows: [string, string | null][] = [["Layer", layerWords(now.layer, now.layers)], ["Nozzle", heat(now.nozzle)], ["Bed", heat(now.bed)]];
  if (now.state === "paused") return bodyOf({ kick: now.percent === null ? "Part way" : `At ${now.percent}%`, big: "Paused", sub: now.errors.length > 0 ? sentence(typed(now.errors[0])) : "Carry on from your phone or on the printer itself.", rows, tone: now.tone === "red" ? "bad" : "next", draw: drawn(facts, share, "paused") });
  const minutes = minutesLeft(now, at);
  const left = minutes === null ? null : `${spanWords(minutes)} to go`;
  const done = doneWords(now, at);
  const until = done === null ? (left === null ? "The printer hasn’t said how long yet." : `About ${left}.`) : `Done at ${done}${left === null ? "" : `, ${left}`}.`;
  const trouble = now.errors.length > 0 && now.tone !== "ok";
  return bodyOf({ kick: trouble ? "Needs a look" : goingWell(now, facts.watch, at.getTime()) ? "Going well" : now.stage !== null ? said(now.stage) : "Printing", big: now.percent === null ? "Printing" : `${now.percent}%`, sub: trouble ? `${sentence(typed(now.errors[0]))} ${until}` : until, rows, tone: trouble ? (now.tone === "red" ? "bad" : "next") : "media", draw: drawn(facts, share, "printing") });
}

function lookedWords(looks: number, since: string | null, at: Date): string {
  const times = looks === 1 ? "once" : looks === 2 ? "twice" : `${looks} times`;
  if (since === null) return times;
  const from = ` since ${sinceClock(since, at)}`;
  return times.length + from.length > rowValueMost ? `${looks}${from}` : `${times}${from}`;
}

export function frameBody(facts: PrinterFacts, at: Date): LookBody | null {
  const { camera, watch, lapse } = facts;
  const busy = facts.now !== null && isBusy(facts.now.state);
  if (busy ? camera === null : !endedLately(facts, at) || (lapse === null && camera?.last == null)) return null;
  const share = facts.now === null ? null : shareOf(facts.now);
  const pictures = facts.lapseCount === 0 ? null : busy ? `${facts.lapseCount} picture${facts.lapseCount === 1 ? "" : "s"} so far` : lapse === null ? null : `${lapse.frames.length} pictures`;
  if (!busy) {
    const over = endedClock(facts, at);
    const clock = camera?.last == null ? over : sinceClock(camera.last.at, at);
    return bodyOf({ kick: clock === null ? "The camera" : `The camera, ${clock}`, big: lapse === null ? "The last picture" : facts.ended?.result === "finished" ? "The whole print" : "As far as it got", sub: lapse === null ? "Taken as it ended." : "Every picture I kept, from the first layer to the last.", rows: [["Timelapse", pictures], ["Ended", over]], tone: "jarvis", draw: { ...drawn(facts, share, "ended"), lapse, look: null } });
  }
  if (camera === null) return null;
  const kick = camera.live && camera.at !== null ? `The camera, ${clockOf(camera.at)}` : "The camera";
  const draw = (look: Record<string, unknown> | null) => ({ ...drawn(facts, share, facts.now?.state ?? "printing"), lapse: null, look });
  const timelapse: [string, string | null] = ["Timelapse", pictures];
  if (!camera.live) return bodyOf({ state: "waiting", kick, big: facts.lapseCount > 0 || (watch?.looks ?? 0) > 0 ? "No picture now" : "No picture yet", sub: camera.line === null ? "I’m waiting for the camera’s first one." : sentence(typed(camera.line)), rows: [timelapse], tone: "soft", draw: draw(null) });
  const rows: [string, string | null][] = watch === null ? [timelapse] : [["Looked", watch.looks === 0 ? "not yet" : lookedWords(watch.looks, watch.since, at)], ["Worried", watch.looks === 0 ? null : watch.worried === 0 ? "never" : watch.worried === 1 ? "once" : `${watch.worried} times`], timelapse];
  const every = watch === null ? "" : watch.everyMinutes === 1 ? "I look every minute." : `I look every ${(numbers[watch.everyMinutes] ?? String(watch.everyMinutes)).toLowerCase()} minutes.`;
  const recent = watch !== null && watch.at !== null && at.getTime() - Date.parse(watch.at) < 2 * watch.everyMinutes * 60_000;
  if (watch === null || (!recent && watch.verdict !== "failed")) return bodyOf({ kick, big: "Live now", sub: watch === null ? "Straight from the printer." : watch.state === "no jarvis" ? "I’m not checking it just now." : watch.state === "no picture" ? "The camera’s picture can’t be read, so I’m not checking it." : watch.state === "capped" ? "I’ve had all my looks for today." : watch.state === "early" ? `I start looking at it a few layers in. ${every}` : every, rows, tone: "jarvis", draw: draw(null) });
  const looked = `I looked at ${sinceClock(watch.at as string, at)}.`;
  if (watch.verdict === "fine") return bodyOf({ kick, big: "Looks fine", sub: `${looked} ${every}`, rows, tone: "jarvis", draw: draw({ words: "Looks fine", tone: "watch" }) });
  if (watch.verdict === "failed") return bodyOf({ kick, big: "Looks wrong", sub: `${looked} ${sentence(said(typed(kindWords[watch.kind ?? "other"])))}`, rows, tone: "bad", draw: draw({ words: "Looks wrong", tone: "bad" }) });
  return bodyOf({ kick, big: "Couldn’t tell", sub: `${looked} ${every}`, rows, tone: "jarvis", draw: draw({ words: "Couldn’t tell", tone: "soft" }) });
}

export function plateWords(bed: string): string {
  const kind = /textured/i.test(bed) ? "a textured plate" : /supertack/i.test(bed) ? "a SuperTack plate" : /cool/i.test(bed) ? "a cool plate" : /engineering/i.test(bed) ? "an engineering plate" : /high temp|smooth/i.test(bed) ? "a smooth plate" : null;
  return kind ?? bed;
}

export function plateBody(facts: PrinterFacts, at: Date): LookBody | null {
  const busy = facts.now !== null && isBusy(facts.now.state);
  const { shape } = facts;
  if ((!busy && !endedLately(facts, at)) || ((shape === null || shape.state !== "ready" || shape.size === null) && facts.plate === null)) return null;
  const rows: [string, string | null][] = [["Sliced for", shape?.bed == null ? null : plateWords(shape.bed)], [busy ? "Uses" : "Used", facts.grams === null || (!busy && facts.ended?.result !== "finished") ? null : `${Math.round(facts.grams)}${gap}g`], ["Left on the reel", facts.spool === null || (busy && !facts.live) ? null : `about ${facts.spool.left}${gap}g`]];
  const share = busy && facts.now !== null ? shareOf(facts.now) : 1;
  if (shape === null || shape.state !== "ready" || shape.size === null) return bodyOf({ kick: "The slicer’s picture", big: "The plate", sub: "How it looked when you sliced it.", rows, tone: "civic", draw: drawn(facts, share, "plate") });
  const [wide, deep, tall] = shape.size.map((side) => Math.max(1, Math.round(side / 10)));
  const size = `${wide} × ${deep}${gap}mm`;
  if (shape.from === "mesh") return bodyOf({ kick: "From above", big: size, sub: `And ${tall}${gap}mm tall. It’s from your model’s own file, so I can’t say where on the plate it sits.`, rows, tone: "civic", draw: drawn(facts, share, "plate") });
  const pieces = shape.pieces;
  return bodyOf({ kick: "From above", big: pieces === null ? size : pieces === 1 ? "One part" : `${numbers[pieces] ?? pieces} parts`, sub: pieces === null ? `On a ${facts.bed} plate, ${tall}${gap}mm tall.` : `${size}, on a ${facts.bed} plate.`, rows, tone: "civic", draw: { ...drawn(facts, share, "plate"), words: `${facts.bed}${gap}mm` } });
}

const cardTones: readonly LookTone[] = ["watch", "jarvis", "civic"];

export async function modelsFacts(parts: PrinterLookParts, now: Date): Promise<ModelsFacts | null> {
  const [files, models] = await Promise.all([parts.files === undefined ? [] : within(parts.files.list()), parts.library === undefined ? [] : within(parts.library.list())]);
  if (files === null || models === null) return null;
  const shapeOf = (key: string): string | null => {
    parts.shapes?.want(key);
    const state: ShapeState = parts.shapes?.state(key) ?? "none";
    return state === "ready" ? key : null;
  };
  const minutesOf = (file: PrintFile): number | null => (file.plates.every((plate) => plate.minutes === null) ? null : file.plates.reduce((sum, plate) => sum + (plate.minutes ?? 0), 0));
  const fromFile = (file: PrintFile): Omit<ModelCard, "tone"> => {
    const minutes = minutesOf(file);
    return { name: cut(file.title, cardNameMost), note: minutes === null ? "ready to print" : spanWords(minutes), more: null, shape: file.plates[0] === undefined ? null : shapeOf(printShapeKey(file.id, file.plates[0].plate)), picture: null };
  };
  const fromModel = (model: LibraryModel): Omit<ModelCard, "tone"> => {
    const plate = model.files[0]?.plates[0];
    return { name: cut(model.title, cardNameMost), note: model.files[0]?.sliced === true ? "sliced" : "not sliced yet", more: null, shape: shapeOf(modelShapeKey(model.id)), picture: model.files[0]?.kind === "3mf" && plate !== undefined ? `/api/model-library/${model.id}/plates/${plate}` : null };
  };
  const ready = [...(files ?? [])].sort((a, b) => b.at.localeCompare(a.at));
  const titles = new Set(ready.map((file) => file.title.toLowerCase()));
  const newest = [...(models ?? [])].sort((a, b) => b.added.localeCompare(a.added)).filter((model) => !titles.has(model.title.toLowerCase()));
  const picked = [...ready.map((file) => () => fromFile(file)), ...newest.map((model) => () => fromModel(model))].slice(0, modelsShown).map((make, at) => ({ ...make(), tone: cardTones[at % cardTones.length] }));
  const last = parts.found?.() ?? null;
  const fresh = last !== null && last.results.length > 0 && now.getTime() - Date.parse(last.at) < foundShownMs;
  return {
    ready: ready.flatMap((file) => ((minutes) => (minutes === null ? [] : [{ title: file.title, minutes }]))(minutesOf(file))).sort((a, b) => a.minutes - b.minutes),
    readyCount: ready.length,
    saved: (models ?? []).length,
    savedSliced: (models ?? []).filter((model) => model.files[0]?.sliced === true).length,
    cards: picked,
    finds: parts.finds === true,
    found: !fresh || last === null ? null : { query: last.query, at: last.at, count: last.results.length, cards: last.results.slice(0, modelsShown).map((one, at) => ({ name: cut(one.title, cardNameMost), note: one.author === null ? "maker not given" : cut(`by ${one.author}`, 24), more: cut(one.licence, 26), tone: cardTones[at % cardTones.length], shape: null, picture: one.picture === null ? null : `/api/models/pictures/${one.picture}` })) },
  };
}

export function modelsBody(models: ModelsFacts | null, facts: PrinterFacts | null): LookBody {
  if (models === null) return failedBody("your models");
  const busy = facts?.now != null && isBusy(facts.now.state);
  const loaded = facts?.loaded == null ? null : facts.loaded.left === null ? facts.loaded.type : `${facts.loaded.type}, about ${facts.loaded.left}${gap}g`;
  const { ready, readyCount, saved, savedSliced, found } = models;
  const kick = busy ? "Your models" : facts !== null && facts.live ? "Nothing printing" : "Your models";
  const draw = { kind: "models", cards: models.cards, found: found?.cards ?? null };
  const find: [string, string | null] = ["Find more", models.finds ? "“find me a hook”" : null];
  const timed: [string, string | null][] = [["Shortest", ready[0] === undefined ? null : `${cut(ready[0].title, 18)}, ${spanWords(ready[0].minutes)}`], ["Longest", ready.length < 2 ? null : `${cut(ready[ready.length - 1].title, 18)}, ${spanWords(ready[ready.length - 1].minutes)}`]];
  const rows: [string, string | null][] = busy || loaded === null ? [...timed, find] : [["Loaded", loaded], ...timed];
  const kept = saved === 0 ? "" : `${saved} saved. `;
  const mine = readyCount === 0 && saved === 0
    ? emptyBody({ kick, big: "No models yet", sub: "Share a 3MF or an STL to Home Hub from your phone, and it’s kept here.", rows: [["Loaded", loaded], find], draw: null })
    : bodyOf({ kick, big: readyCount === 0 ? `${saved} saved` : `${readyCount} ready`, sub: readyCount === 0 ? (savedSliced === 0 ? "None of them is sliced yet, so there’s nothing to print." : "None of them is with the printer’s files, so there’s nothing to print. Share a sliced one from your phone again.") : `${kept}Start one from your phone${busy ? " when this one’s done" : ""}.`, rows, tone: "watch", draw });
  if (found === null) return mine;
  const words = { kick: `Found: ${found.query}`, big: `${found.count} to look at`, sub: "Each one says who made it and its licence. The links are on your phone, under Models." };
  return bodyOf({ ...words, tone: "jarvis", draw, ...(mine.state === "empty" ? {} : { flip: { on: "My own", off: "What I found", words: { kick: mine.kick, big: mine.big, sub: mine.sub, rows: mine.rows } } }) });
}

const quietWhy: Record<string, string> = {
  settings: "It’s waiting for its settings. The printer’s card on your phone says which.",
  "access code": "It turned my code down. Check it against the one on its screen.",
  certificate: "Its certificate has changed. If you’ve just reset it, trust it again on your phone.",
  first: "I haven’t been told to trust it yet. The printer’s card on your phone asks.",
  "not the printer": "Something else answered at its address, so I’ve sent it nothing.",
  note: "I can’t read my note of its certificate, so I won’t connect.",
  connecting: "I’m just getting through to it.",
};

export function quietBody(facts: PrinterFacts | null, now: Date): LookBody {
  if (facts === null) return failedBody("the printer");
  const words = facts.why === null ? undefined : quietWhy[facts.why];
  if (facts.why === "connecting") return bodyOf({ state: "waiting", kick: "The printer", big: "One moment", sub: words ?? "", tone: "media" });
  const kept = noAnswerBody("the printer", facts.heardAt, now);
  return words === undefined ? { ...kept, sub: cut(`It may be switched off. ${kept.sub}`, 200) } : { ...kept, sub: words };
}

export function printerLook(parts: PrinterLookParts): LookReader | undefined {
  if (parts.facts === undefined) return undefined;
  const read = parts.facts;
  return async ({ guest, now }) => {
    const page = { id: "printer", title: "The printer", now, guest };
    if (guest) return pageOf({ ...page, under: "Private while guests are here", tabs: [] });
    const [facts, models] = await Promise.all([within(read()), within(modelsFacts(parts, now))]);
    const live = facts !== null && facts.live && facts.now !== null;
    const busy = facts?.now != null && isBusy(facts.now.state);
    const shown = facts !== null && (busy || endedLately(facts, now));
    const main = live || (facts !== null && !busy && shown) ? printingBody(facts, now) : quietBody(facts, now);
    const tabs: (LookTab | null)[] = [
      { id: "printer", name: "Printing", body: main },
      ((body) => (body === null ? null : { id: "frame", name: "Last frame", body }))(facts === null || (busy && !live) ? null : frameBody(facts, now)),
      ((body) => (body === null ? null : { id: "plate", name: "The plate", body }))(facts === null ? null : plateBody(facts, now)),
      { id: "models", name: "Models", body: modelsBody(models, facts) },
    ];
    const name = busy ? facts?.now?.name : shown ? facts?.ended?.name : null;
    return pageOf({ ...page, under: name ?? (live ? "Nothing printing" : "Not answering"), opens: live && !shown ? "models" : "printer", tabs });
  };
}
