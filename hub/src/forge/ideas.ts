import { asideWords } from "../../load-line.js";
import { askHub, loginWords, type Ask } from "./api.js";
import { readDesign, readOps, type Design, type Op } from "./model.js";

export type IdeaKind = "takes" | "change" | "thing" | "photo";
export type IdeaNode = { id: string; parent: string | null; name: string; why: string; design: Design };
export type IdeaTree = { request: string; nodes: IdeaNode[] };
export type IdeaDone = { id: string; kind: "takes"; nodes: string[] } | { id: string; kind: "change"; design: string; rev: number; ops: Op[]; words: string[] } | { id: string; kind: "thing" | "photo"; name: string; design: Design };
export type IdeasView = { jarvis: boolean; today: number; most: number; work: { id: string; kind: IdeaKind; state: "waiting" | "working" } | null; done: IdeaDone | null; failed: { kind: IdeaKind; says: string } | null; tree: { request: string; nodes: number } | null; photo: boolean; aside: string };
export type Asked = { ok: true } | { ok: false; words: string };

export const mostRequest = 400;
export const mostThing = 80;
export const pollMs = 1500;
export const photoLongSide = 1600;
export const photoQuality = 0.85;
export const photoYes = "this-photo";
export const photoMostMs = 60_000;

export function photoSize(width: number, height: number, longSide = photoLongSide): { width: number; height: number } {
  const long = Math.max(width, height);
  if (!(long > 0)) return { width: 0, height: 0 };
  const by = Math.min(1, longSide / long);
  return { width: Math.max(1, Math.round(width * by)), height: Math.max(1, Math.round(height * by)) };
}

export type SendPhoto = (photo: Blob) => Promise<{ status: number; json: unknown } | null>;

export const sendPhoto: SendPhoto = async (photo) => {
  try {
    const response = await fetch("/api/forge/ideas/photo", { method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(photoMostMs), headers: { "content-type": "image/jpeg", "photo-yes": photoYes }, body: photo });
    return { status: response.status, json: await response.json().catch(() => null) };
  } catch {
    return null;
  }
};
export const kindsOfWork: readonly IdeaKind[] = ["takes", "change", "thing", "photo"];
export const workingWords: Readonly<Record<IdeaKind, string>> = {
  takes: "Claude is drawing four ideas. It can take a couple of minutes.",
  change: "Claude is working out the change.",
  thing: "Claude is building a model of it. It can take a couple of minutes.",
  photo: "Claude is looking at the photo and building a model. It can take a couple of minutes.",
};
export const lostWords = "The hub isn't answering, so there's no telling how Claude's getting on. This looks again by itself.";
export const mostMissed = 3;
export const waitingWords = "Waiting for Jarvis to pick it up.";
export const guessWords = "My best guess at the insides";
export const knownWords = "A well-known mechanism, simplified";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, most: number): string | null {
  return typeof value === "string" && value.length <= most ? value : null;
}

export function readDone(value: unknown): IdeaDone | null {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9a-f]{16}$/.test(value.id)) return null;
  if (value.kind === "takes") return Array.isArray(value.nodes) && value.nodes.every((one) => typeof one === "string" && /^n[1-9][0-9]{0,2}$/.test(one)) ? { id: value.id, kind: "takes", nodes: value.nodes as string[] } : null;
  if (value.kind === "change") {
    const ops = readOps(value.ops);
    if ("problem" in ops || typeof value.design !== "string" || typeof value.rev !== "number" || !Array.isArray(value.words) || !value.words.every((one) => typeof one === "string")) return null;
    return { id: value.id, kind: "change", design: value.design, rev: value.rev, ops: ops.ops, words: value.words as string[] };
  }
  if (value.kind === "thing" || value.kind === "photo") {
    const name = text(value.name, 60);
    const read = readDesign(value.design);
    return name === null || name === "" || "problem" in read ? null : { id: value.id, kind: value.kind, name, design: read.design };
  }
  return null;
}

export function readView(value: unknown): IdeasView | null {
  if (!isObject(value) || typeof value.jarvis !== "boolean" || typeof value.today !== "number" || typeof value.most !== "number") return null;
  let work: IdeasView["work"] = null;
  if (value.work !== null) {
    if (!isObject(value.work) || typeof value.work.id !== "string" || !(kindsOfWork as readonly unknown[]).includes(value.work.kind) || (value.work.state !== "waiting" && value.work.state !== "working")) return null;
    work = { id: value.work.id, kind: value.work.kind as IdeaKind, state: value.work.state };
  }
  let failed: IdeasView["failed"] = null;
  if (value.failed !== null) {
    if (!isObject(value.failed) || !(kindsOfWork as readonly unknown[]).includes(value.failed.kind)) return null;
    const says = text(value.failed.says, 400);
    if (says === null) return null;
    failed = { kind: value.failed.kind as IdeaKind, says };
  }
  let tree: IdeasView["tree"] = null;
  if (value.tree !== null) {
    if (!isObject(value.tree) || typeof value.tree.nodes !== "number") return null;
    const request = text(value.tree.request, mostRequest);
    if (request === null) return null;
    tree = { request, nodes: value.tree.nodes };
  }
  const done = value.done === null ? null : readDone(value.done);
  if (value.done !== null && done === null) return null;
  return { jarvis: value.jarvis, today: value.today, most: value.most, work, done, failed, tree, photo: value.photo === true, aside: asideWords(value, "Claude's ideas for you", "forge-ideas.json", "the ones from before then are gone from here. Designs you'd opened from them are still saved") };
}

export function readTree(value: unknown): IdeaTree | null | undefined {
  if (!isObject(value)) return undefined;
  if (value.tree === null) return null;
  if (!isObject(value.tree) || !Array.isArray(value.tree.nodes)) return undefined;
  const request = text(value.tree.request, mostRequest);
  if (request === null) return undefined;
  const nodes: IdeaNode[] = [];
  for (const one of value.tree.nodes as unknown[]) {
    if (!isObject(one) || typeof one.id !== "string" || !/^n[1-9][0-9]{0,2}$/.test(one.id) || (one.parent !== null && typeof one.parent !== "string")) return undefined;
    const name = text(one.name, 60);
    const why = text(one.why, 240);
    const read = readDesign(one.design);
    if (name === null || why === null || "problem" in read) return undefined;
    nodes.push({ id: one.id, parent: one.parent as string | null, name, why, design: read.design });
  }
  return { request, nodes };
}

export function childrenOf(tree: IdeaTree, parent: string | null): IdeaNode[] {
  return tree.nodes.filter((node) => node.parent === parent);
}

export function pathTo(tree: IdeaTree, id: string | null): IdeaNode[] {
  const path: IdeaNode[] = [];
  let at = id;
  while (at !== null && path.length < 40) {
    const node = tree.nodes.find((one) => one.id === at);
    if (node === undefined) break;
    path.unshift(node);
    at = node.parent;
  }
  return path;
}

export function groupOf(tree: IdeaTree, nodes: readonly string[]): string | null {
  const first = tree.nodes.find((node) => node.id === nodes[0]);
  return first === undefined ? null : first.parent;
}

export function leftWords(view: Pick<IdeasView, "today" | "most">): string {
  const left = Math.max(0, view.most - view.today);
  return left === 0 ? "Today's asks are used up." : `${left} of ${view.most} asks left today.`;
}

export function sureWords(design: Pick<Design, "sure">): string | null {
  return design.sure === "guess" ? guessWords : design.sure === "known" ? knownWords : null;
}

export function workWords(work: { kind: IdeaKind; state: "waiting" | "working" }, lost: string | null): string {
  return lost ?? (work.state === "waiting" ? waitingWords : workingWords[work.kind]);
}

export function createIdeas(ask: Ask = askHub, send: SendPhoto = sendPhoto) {
  const words = (reply: { status: number; json: unknown } | null, fallback: string): string => {
    if (reply === null) return "The hub didn't answer.";
    if (reply.status === 401) return loginWords;
    const said = isObject(reply.json) ? text(reply.json.error, 300) : null;
    return said ?? fallback;
  };
  const post = async (path: string, body: unknown): Promise<Asked> => {
    const reply = await ask("POST", path, body);
    return reply !== null && reply.status === 202 ? { ok: true } : { ok: false, words: words(reply, "The hub wouldn't take that.") };
  };
  return {
    async view(): Promise<IdeasView | "off" | "login" | null> {
      const reply = await ask("GET", "/api/forge/ideas");
      if (reply === null) return null;
      if (reply.status === 404) return "off";
      if (reply.status === 401) return "login";
      return reply.status === 200 ? readView(reply.json) : null;
    },
    async tree(): Promise<IdeaTree | null | undefined> {
      const reply = await ask("GET", "/api/forge/ideas/tree");
      return reply === null || reply.status !== 200 ? undefined : readTree(reply.json);
    },
    takes: (request: string, from: string | null) => post("/api/forge/ideas/takes", { request, from }),
    change: (id: string, rev: number, request: string) => post("/api/forge/ideas/change", { id, rev, request }),
    thing: (request: string) => post("/api/forge/ideas/thing", { request }),
    async photo(photo: Blob): Promise<Asked> {
      const reply = await send(photo);
      return reply !== null && reply.status === 202 ? { ok: true } : { ok: false, words: words(reply, "The hub wouldn't take that photo.") };
    },
    async landed(id: string): Promise<void> {
      await ask("DELETE", `/api/forge/ideas/done/${id}`);
    },
    async clear(): Promise<boolean> {
      const reply = await ask("DELETE", "/api/forge/ideas/tree");
      return reply !== null && reply.status === 200;
    },
  };
}

export type Ideas = ReturnType<typeof createIdeas>;
