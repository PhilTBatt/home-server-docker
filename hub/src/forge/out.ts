import { askMs, loginWords } from "./api.js";
import type { FileKind } from "./export.js";

export type Sent = { status: number; json: unknown } | null;
export type Send = (method: string, path: string, body?: unknown, type?: string) => Promise<Sent>;
export type Done<T> = { ok: true; value: T } | { ok: false; words: string };
export type Kept = { id: string; title: string };

export const fileMostMs = 120_000;
export const modelTypeOf: Readonly<Record<FileKind, string>> = { stl: "model/stl", "3mf": "model/3mf" };

export const sendHub: Send = async (method, path, body, type) => {
  try {
    const raw = type !== undefined;
    const response = await fetch(path, { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(raw ? fileMostMs : askMs), headers: body === undefined ? {} : { "content-type": raw ? type : "application/json" }, body: body === undefined ? undefined : raw ? (body as Blob) : JSON.stringify(body) });
    return { status: response.status, json: await response.json().catch(() => null) };
  } catch {
    return null;
  }
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function refused(reply: Sent, fallback: string): string {
  if (reply === null) return "The hub didn't answer.";
  if (reply.status === 401) return loginWords;
  const said = isObject(reply.json) && typeof reply.json.error === "string" ? reply.json.error.slice(0, 300) : null;
  return said ?? fallback;
}

export function createOut(send: Send = sendHub) {
  return {
    async keep(design: string, kind: FileKind, bytes: Uint8Array): Promise<Done<Kept>> {
      const reply = await send("POST", `/api/forge/designs/${design}/library`, new Blob([bytes as BlobPart], { type: modelTypeOf[kind] }), modelTypeOf[kind]);
      const model = reply !== null && (reply.status === 201 || reply.status === 200) && isObject(reply.json) && isObject(reply.json.model) ? reply.json.model : null;
      if (model === null || typeof model.id !== "string" || typeof model.title !== "string") return { ok: false, words: refused(reply, "The hub wouldn't keep the model.") };
      return { ok: true, value: { id: model.id, title: model.title } };
    },
    async toPrint(model: Kept): Promise<Done<{ again: boolean }>> {
      const added = await send("POST", "/api/print-list", { text: model.title, note: "Designed in the Design studio" });
      const item = added !== null && (added.status === 201 || added.status === 200) && isObject(added.json) && isObject(added.json.item) ? added.json.item : null;
      if (item === null || typeof item.id !== "string") return { ok: false, words: refused(added, "The print list wouldn't take it.") };
      const linked = await send("PUT", `/api/print-list/${item.id}/model`, { id: model.id, title: model.title });
      if (linked === null || linked.status !== 200) return { ok: false, words: `It's on the print list, but the model couldn't be linked to it: ${refused(linked, "the hub refused")}` };
      return { ok: true, value: { again: isObject(added?.json) && added.json.again === true } };
    },
    async onWall(model: Kept): Promise<Done<string>> {
      const shown = await send("POST", "/api/bench/show", { what: "model", id: model.id });
      if (shown === null || shown.status !== 200 || !isObject(shown.json)) return { ok: false, words: refused(shown, "The workbench wouldn't take it.") };
      return { ok: true, value: typeof shown.json.say === "string" ? shown.json.say.slice(0, 200) : "It's on the workbench." };
    },
  };
}

export type Out = ReturnType<typeof createOut>;
