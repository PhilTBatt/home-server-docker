import { mostSteps } from "./undo.js";
import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

export type ListWord = { kind: "add"; list: string; items: string[] } | { kind: "remove"; list: string; item: string } | { kind: "read"; list: string } | { kind: "clear"; list: string };
export type ListsWords = { wordIn(said: string): ListWord | null; act(word: ListWord, signal: AbortSignal): Promise<CodeWordReply> };
export type HeldItem = { id: string; text: string };

export const listDefault = "shopping";
export const listSpokenMost = 6;
export const listItemsAtOnce = 5;
export const listItemMost = 80;
export const listClearAgainMs = 30_000;
export const listsOffNote = "lists are off in the hub, so it may be older than Jarvis: rebuild it with docker compose up --build --wait api";
export const listsHubOffNote = "lists are kept on the hub, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh";
export const listsGuestSay = "The hub's in guest mode, so the lists stay as they are.";
export const listsPronounItems = ["that", "this", "it", "them", "those", "these", "one", "something", "that one", "this one", "a song", "this song", "that song"];
const hubListsOff = "Lists are switched off";
const notLists = ["play", "queue", "watch", "block", "guest wifi", "wifi", "build", "deals", "can't do", "cant do", "print", "printing", "to print", "3d print", "3d printing", "prints"];
export const sameAsDefault = ["shopping", "grocery", "groceries", "food shopping", "food"];
export const listInstructionStarts = ["add", "put", "stick", "pop", "take", "remove", "cross", "tick", "strike", "scratch", "delete", "clear", "empty", "wipe", "read", "tell", "remind", "set", "turn", "switch", "play", "show", "open", "start", "stop"];
export const listNotHeldNote = "by voice only the shopping list and lists that already have something on them are used";

export function listNotHeldSay(list: string): string {
  return `I don't have a ${list} list. Ask me to start one, or say the shopping list.`;
}

const name = "[a-z0-9]+(?: [a-z0-9]+)?";
const which = `(?:(?:the|my|our) (?:(${name}) )?|(shopping) )list`;
const addPattern = new RegExp(`^(?:add|put|stick|pop) (.+?) (?:to|on|onto) ${which}$`);
const removePattern = new RegExp(`^(?:take|remove|cross|tick|strike|scratch|delete) (.+?) (?:off|off of|from) ${which}$`);
const removeOffPattern = new RegExp(`^(?:cross|tick|strike) off (.+?) (?:on|from) ${which}$`);
const readPattern = new RegExp(`^(?:(?:what's|what is|whats) on|read|read out|read me|tell me|give me|what have i got on|what's left on|what is left on) ${which}(?: so far| at the moment| today)?$`);
const clearPattern = new RegExp(`^(?:(?:clear|empty|wipe)|(?:clear|delete|remove|take) everything (?:off|from|on)) ${which}$`);

function listOf(named: string | undefined, bare: string | undefined): string | null {
  const said = named ?? bare ?? listDefault;
  if (notLists.includes(said)) return null;
  return sameAsDefault.includes(said) ? listDefault : said;
}

function withCommas(said: string, words: string): string {
  const kept = said.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/,(?=\S)/g, " ").replace(/[^a-z0-9', ]+/g, " ").replace(/ *, */g, ", ").replace(/ {2,}/g, " ");
  return new RegExp(words.split(" ").join(",? ")).exec(kept)?.[0] ?? words;
}

function itemsOf(said: string, words: string): string[] | null {
  const parts = withCommas(said, words).split(/, (?:and )?| and /).map((part) => part.replace(/^(?:some|a|an|the) (?=\S)/, "").trim()).filter((part) => part !== "" && part !== "and");
  if (parts.length === 0 || parts.length > listItemsAtOnce || parts.some((part) => /^(?:not|no|never) |\blist\b/.test(part))) return null;
  if (parts.some((part) => listsPronounItems.includes(part) || [...part].length > listItemMost)) return null;
  if (parts.slice(1).some((part) => listInstructionStarts.includes(part.split(" ")[0]))) return null;
  return [...new Set(parts.map(withPoints))];
}

function wordAlone(said: string): ListWord | null {
  const request = requestIn(said);
  const read = readPattern.exec(request);
  if (read !== null) {
    const list = listOf(read[1], read[2]);
    return list === null ? null : { kind: "read", list };
  }
  const clear = /\?\s*$/.test(said) ? null : clearPattern.exec(request);
  if (clear !== null) {
    const list = listOf(clear[1], clear[2]);
    return list === null ? null : { kind: "clear", list };
  }
  const add = addPattern.exec(request);
  if (add !== null) {
    const list = listOf(add[2], add[3]);
    const items = itemsOf(said, /^add /.test(request) ? add[1] : add[1].replace(/(?<!\b(?:my|the|your|his|her|a|for)) back$/, ""));
    return list === null || items === null ? null : { kind: "add", list, items };
  }
  const remove = removeOffPattern.exec(request) ?? removePattern.exec(request);
  if (remove !== null) {
    const list = listOf(remove[2], remove[3]);
    const item = remove[1].replace(/^(?:the|some) (?=\S)/, "").trim();
    return list === null || item === "" || listsPronounItems.includes(item) || [...item].length > listItemMost ? null : { kind: "remove", list, item: withPoints(item) };
  }
  return null;
}

function folded(text: string): string {
  return text.normalize("NFD").replace(/\p{M}+/gu, "").replace(/[\u0152\u0153]/g, "oe").replace(/[\u00c6\u00e6]/g, "ae").replace(/(\d)\.(?=\d)/g, "$1 point ");
}

function withPoints(text: string): string {
  return text.replace(/(\d) point (?=\d)/g, "$1.");
}

export function listWordIn(asked: string): ListWord | null {
  const said = folded(asked);
  const whole = wordAlone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : wordAlone(last);
}

export function listDoes(word: ListWord): { does: string } | { not: string } {
  const list = `your ${word.list} list`;
  if (word.kind === "clear") return { not: "Clear a list from its Clear button in the app: it asks first." };
  if (word.kind === "add") return { does: word.items.length === 1 ? `add that to ${list}` : `add those ${word.items.length} things to ${list}` };
  if (word.kind === "remove") return { does: `take that off ${list}` };
  return { does: `read ${list}` };
}

function plain(text: string): string {
  return folded(text).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/ {2,}/g, " ").trim();
}

function speakable(text: string): string {
  return [...text.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]+/gu, " ").replace(/\s+/g, " ").trim()].slice(0, listItemMost).join("");
}

function joined(parts: readonly string[]): string {
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function things(count: number): string {
  return count === 1 ? "1 thing" : `${count} things`;
}

export function readHeld(fields: Record<string, unknown>, list: string): HeldItem[] | "guest" | null {
  if (fields.guest === true) return "guest";
  if (!Array.isArray(fields.lists)) return null;
  const found = (fields.lists as unknown[]).find((one) => typeof one === "object" && one !== null && (one as { name?: unknown }).name === list) as { items?: unknown } | undefined;
  if (found === undefined) return [];
  if (!Array.isArray(found.items)) return null;
  const items: HeldItem[] = [];
  for (const one of found.items as unknown[]) {
    const { id, text } = (typeof one === "object" && one !== null ? one : {}) as Record<string, unknown>;
    if (typeof id !== "string" || !/^[0-9a-f]{8}$/.test(id) || typeof text !== "string") return null;
    const words = speakable(text);
    if (words !== "") items.push({ id, text: words });
  }
  return items;
}

export function listHeld(fields: Record<string, unknown>, list: string): boolean {
  return Array.isArray(fields.lists) && (fields.lists as unknown[]).some((one) => typeof one === "object" && one !== null && (one as { name?: unknown }).name === list && Array.isArray((one as { items?: unknown }).items) && ((one as { items: unknown[] }).items).length > 0);
}

export function spokenList(list: string, items: readonly HeldItem[]): string {
  if (items.length === 0) return `The ${list} list is empty.`;
  const first = items.slice(0, listSpokenMost).map((item) => item.text);
  const more = items.length - first.length;
  return more > 0 ? `On the ${list} list: ${first.join(", ")}, and ${more} more.` : `On the ${list} list: ${joined(first)}.`;
}

const tooLittle = new Set("the for and off with from that this them those these some any all its his her our your you one thing things".split(" "));

export function matchHeld(items: readonly HeldItem[], said: string): HeldItem | "none" | "several" {
  const wanted = plain(said);
  const exact = items.filter((item) => plain(item.text) === wanted);
  if (exact.length > 0) return exact[0];
  if (!wanted.split(" ").some((word) => word.length > 2 && !tooLittle.has(word))) return "none";
  const holding = items.filter((item) => ` ${plain(item.text)} `.includes(` ${wanted} `));
  return holding.length === 1 ? holding[0] : holding.length === 0 ? "none" : "several";
}

export function listsWords(options: { token: string | null; url?: string; now?: () => number }): ListsWords {
  const url = options.url ?? hubApiUrl;
  const now = options.now ?? (() => Date.now());
  let clearAsked: { list: string; at: number } | null = null;
  const problem = (word: ListWord): string => (word.kind === "add" ? "I couldn't add to the list." : word.kind === "remove" ? "I couldn't take that off the list." : word.kind === "clear" ? "I couldn't clear the list." : "I couldn't read the list.");
  const ask = (token: string, path: string, init: RequestInit, signal: AbortSignal) => hubAsk(path, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.body === undefined ? {} : { "content-type": "application/json" }) } }, signal, url);
  const refusal = (word: ListWord, status: number, fields: Record<string, unknown>): CodeWordReply => {
    if (status === 404 && typeof fields.error === "string" && fields.error.startsWith(hubListsOff)) return { say: failed(problem(word), offInHubWhy), note: listsOffNote };
    if (status === 403 && typeof fields.error === "string" && fields.error.includes("guest mode")) return { say: listsGuestSay };
    return { say: failed(problem(word), hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  };
  const held = async (token: string, word: ListWord, signal: AbortSignal): Promise<HeldItem[] | CodeWordReply> => {
    const { status, fields } = await ask(token, "/lists", {}, signal);
    if (status !== 200) return refusal(word, status, fields);
    const items = readHeld(fields, word.list);
    if (items === "guest") return { say: listsGuestSay };
    if (items !== null && items.length === 0 && word.list !== listDefault && !listHeld(fields, word.list)) return { say: listNotHeldSay(word.list), note: listNotHeldNote };
    return items ?? { say: failed(problem(word), hubOddWhy), note: "the hub's reply wasn't its lists" };
  };
  const path = (list: string) => `/lists/${encodeURIComponent(list)}`;
  const onThe = (list: string) => (list === listDefault ? "" : ` to the ${list} list`);
  return {
    wordIn: listWordIn,
    async act(word, signal) {
      const asked = clearAsked;
      clearAsked = null;
      if (options.token === null) return { say: failed(problem(word), hubToolsOffWhy), note: listsHubOffNote };
      const token = options.token;
      const added: string[] = [];
      const ids: string[] = [];
      const undoable = (list: string): Pick<CodeWordReply, "did"> => (ids.length === 0 || ids.length !== added.length ? {} : { did: { what: `added ${joined(added)} to the ${list} list`, undo: { kind: "hub", steps: ids.map((id) => ({ method: "DELETE", path: `${path(list)}/items/${id}` })), say: `Took ${joined(added)} off the ${list} list again.` } } });
      const partly = (failure: CodeWordReply, why: string): CodeWordReply => (added.length === 0 ? failure : { ...failure, say: failed(`Added ${joined(added)}${onThe(word.list)}, but I couldn't add the rest.`, why), ...undoable(word.list) });
      try {
        if (word.kind === "add") {
          if (word.list !== listDefault) {
            const there = await held(token, word, signal);
            if (!Array.isArray(there)) return there;
          }
          const already: string[] = [];
          for (const item of word.items) {
            const { status, fields } = await ask(token, `${path(word.list)}/items`, { method: "POST", body: JSON.stringify({ text: item }) }, signal);
            if (status === 201) {
              added.push(item);
              const made = fields.item;
              if (typeof made === "object" && made !== null && typeof (made as Record<string, unknown>).id === "string") ids.push(String((made as Record<string, unknown>).id));
            }
            else if (status === 200) already.push(item);
            else if (status === 409) {
              const tooMany = typeof fields.error === "string" && fields.error.startsWith("There are already");
              if (tooMany) return { say: "There are already as many lists as the hub keeps, so I haven't started another." };
              return { say: added.length === 0 ? `The ${word.list} list is full.` : `Added ${joined(added)}, but the ${word.list} list is full now.`, note: `added ${added.length} of ${word.items.length}` };
            }
            else return partly(refusal(word, status, fields), hubErrorWhy);
          }
          const was = already.length === 0 ? "" : `${added.length === 0 ? "" : " "}${joined(already).replace(/^./, (letter) => letter.toUpperCase())} ${already.length === 1 ? "was" : "were"} already on it.`;
          return { say: `${added.length === 0 ? "" : `Added ${joined(added)}${onThe(word.list)}.`}${was}`, note: `added ${added.length}, already there ${already.length}`, ...undoable(word.list) };
        }
        const items = await held(token, word, signal);
        if (!Array.isArray(items)) return items;
        if (word.kind === "read") return { say: spokenList(word.list, items), note: `${things(items.length)} on it` };
        if (word.kind === "clear") {
          if (items.length === 0) return { say: `The ${word.list} list is already empty.` };
          if (asked === null || asked.list !== word.list || now() - asked.at > listClearAgainMs) {
            clearAsked = { list: word.list, at: now() };
            return { say: `That would take ${items.length === 1 ? "the 1 thing" : `all ${items.length} things`} off the ${word.list} list. Say clear the ${word.list} list again to do it.`, note: "a list is only cleared when it's said twice within 30 seconds" };
          }
          const { status, fields } = await ask(token, path(word.list), { method: "DELETE" }, signal);
          return status === 200 ? { say: `Cleared the ${word.list} list.`, note: `${things(typeof fields.cleared === "number" ? fields.cleared : 0)} gone`, did: { what: `cleared the ${word.list} list`, undo: items.length > mostSteps ? { kind: "none", why: "there was too much on it" } : { kind: "hub", steps: items.map((item) => ({ method: "POST", path: `${path(word.list)}/items`, body: { text: item.text } })), say: `Everything's back on the ${word.list} list.` } } } : refusal(word, status, fields);
        }
        const found = matchHeld(items, word.item);
        if (found === "none") return { say: `${word.item.replace(/^./, (letter) => letter.toUpperCase())} isn't on the ${word.list} list.` };
        if (found === "several") return { say: "More than one thing on the list has that in it, so say the whole of the one you mean." };
        const { status, fields } = await ask(token, `${path(word.list)}/items/${found.id}`, { method: "DELETE" }, signal);
        return status === 200 ? { say: `Took ${word.item} off.`, note: `took ${found.id} off, ${things(items.length - 1)} left`, did: { what: `took ${found.text} off the ${word.list} list`, undo: { kind: "hub", steps: [{ method: "POST", path: `${path(word.list)}/items`, body: { text: found.text } }], say: `${found.text.replace(/^./, (letter) => letter.toUpperCase())} is back on the ${word.list} list.` } } } : refusal(word, status, fields);
      } catch (error) {
        return partly({ say: failed(problem(word), hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error).slice(0, 120)}` }, hubSilentWhy);
      }
    },
  };
}
