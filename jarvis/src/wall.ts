import type { EarsVoice } from "./ears-client.js";
import { hubApiUrl } from "./hub-tools.js";
import type { Ended, LookUpProgress, LookUpSite, Progress, SiteState, Watching } from "./look-up.js";
import type { Heard } from "./talk.js";
import { usingBook, type Using, type UsingBook } from "./using.js";

export const wallSendMs = 3_000;
export const heartbeatMs = 20_000;
export const gapMs = 250;
export const heardFlashMs = 1_200;
export const doneFlashMs = 2_500;
export const speakingLingerMs = 1_500;
export const wordsShownMs = 45_000;
export const mostSaidChars = 600;
export const captionChars = 70;
export const askedChars = 200;
export const slots = 5;
export const mostCards = 4;
export const mostSiteChars = 64;
export const mostSearches = 99;
export const lookUpLingerMs = 20_000;
export const usingLingerMs = 20_000;
export const wallExtras = ["using", "yes", "button"] as const;
export const heldMostMs = 600_000;
export const sitePattern = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/;

export type WallActivity = "waiting" | "heard" | "listening" | "thinking" | "looking" | "speaking" | "done" | "needs";
export type HeldState = "listening" | "thinking" | "speaking";
export type HeldCounts = Record<HeldState, number>;
export type WallVoice = "owner" | "other" | "unknown";
export type WallHeard = { text: string; voice: WallVoice | null; slot: number | null };
export type WallLookUpStep = "asking" | "searching" | "reading" | "answering";
export type WallCard = { site: string; state: SiteState };
export type WallLookUp = { step: WallLookUpStep; searches: number; cards: WallCard[] };
export type WallReport = { activity: WallActivity; muted: boolean | null; heard: WallHeard | null; said: string | null; lookUp?: WallLookUp; answers?: string[]; using?: Using[]; yes?: WallYes };
export type WallExtra = (typeof wallExtras)[number];
export type WallYes = { counts: "voice" | "typed" | "phone"; from: "room" | "phone"; ms: number | null; id?: string; button?: boolean };
export type SpokenPiece = { text: string; ms: number };
export type WallAnswer = { text(delta: string): void; restart(): void; asking<T>(waiting: Promise<T>, how?: WallYes): Promise<T>; end(answered: boolean): void; caption(piece: SpokenPiece): () => void; looking?(tool: string): void; looked?(tool: string, ok: boolean | null): void; yesListening?(ms: number | null): void; asks?(question: string): void };
export type WallChat = { answer(): WallAnswer; listening(on: boolean): void; woke(): void; heard(heard: Heard): void; lookUp(): Watching; hold?(state: HeldState, ms: number | null): () => void; letGo?(): void; forgetWords?(): void; asked?(said: string): void; quiet: WallChat };
export type Wall = { chat: WallChat; during<T>(kind: "speaking" | "looking", work: () => Promise<T>): Promise<T>; speech(over: Promise<unknown>): void; muted(on: boolean | null): void; voiced(on: boolean): void; answers(list: readonly string[] | null): void; quiet(): boolean; ready(): Promise<string>; close(): void };
export type WallSend = (report: WallReport, signal: AbortSignal) => Promise<readonly WallExtra[] | void>;
export type WallDeps = { send: WallSend; now?: () => number; note?: (line: string) => void; heartbeatMs?: number; gapMs?: number };

export type Counts = { needs: number; playing: number; speakingUntil: number; looking: number; thinking: number; listening: boolean; heardUntil: number; doneUntil: number; held?: HeldCounts };

export const wallOnLine = "Wall: on, the hub is showing him";
export const wallOffLine = "Wall: off in the hub, so nothing shows him. He goes on it by himself once the hub has it on";

export function wallProblemLine(why: string): string {
  return `Wall: couldn't tell the hub (${why}), so trying again every ${heartbeatMs / 1000} seconds`;
}

export function wallStoppedNote(why: string): string {
  return `wall: couldn't tell the hub (${why}), so the wall may be behind until it answers again`;
}

export const wallBackNote = "wall: the hub is answering again";

export function slotGiver(): (who: string) => number {
  const given = new Map<string, number>();
  return (who) => {
    const known = given.get(who);
    if (known !== undefined) return known;
    const slot = given.size % slots;
    given.set(who, slot);
    return slot;
  };
}

export function voiceOnWall(voice: EarsVoice | undefined, slotFor: (who: string) => number): { voice: WallVoice | null; slot: number | null } {
  if (voice === undefined) return { voice: null, slot: null };
  if (voice.owner) return { voice: "owner", slot: null };
  if (voice.who === null) return { voice: "unknown", slot: null };
  return { voice: "other", slot: slotFor(voice.who) };
}

export function activityOf(counts: Counts, at: number): WallActivity {
  if (counts.needs > 0) return "needs";
  if (counts.playing > 0 || at < counts.speakingUntil || (counts.held?.speaking ?? 0) > 0) return "speaking";
  if (at < counts.heardUntil) return "heard";
  if (counts.listening) return "listening";
  if (counts.looking > 0) return "looking";
  if (counts.thinking > 0 || (counts.held?.thinking ?? 0) > 0) return "thinking";
  if (at < counts.doneUntil) return "done";
  if ((counts.held?.listening ?? 0) > 0) return "listening";
  return "waiting";
}

export function wallCards(sites: readonly LookUpSite[], most = mostCards): WallCard[] {
  const fit: WallCard[] = [];
  for (const one of sites) if (one.site.length <= mostSiteChars && sitePattern.test(one.site) && !fit.some((had) => had.site === one.site)) fit.push({ site: one.site, state: one.state });
  if (fit.length <= most) return fit;
  const chosen = new Set(fit.filter((one) => one.state !== "found").slice(0, most));
  for (const one of fit) if (chosen.size < most && one.state === "found") chosen.add(one);
  return fit.filter((one) => chosen.has(one));
}

export function wallLookUp(progress: LookUpProgress): WallLookUp {
  const cards = wallCards(progress.sites);
  const searches = Math.min(mostSearches, Math.max(0, Math.floor(progress.searches)));
  return { step: cards.length > 0 ? "reading" : searches > 0 ? "searching" : "asking", searches, cards };
}

function tail(text: string): string {
  if (text.length <= mostSaidChars) return text;
  const cut = text.slice(text.length - mostSaidChars);
  const space = cut.indexOf(" ");
  return space === -1 || space > 40 ? cut : cut.slice(space + 1);
}

export function captionParts(text: string, most = captionChars): string[] {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat === "") return [];
  if (flat.length <= most) return [flat];
  const pieces: string[] = [];
  const cut = (part: string) => {
    if (part.length <= most) return void pieces.push(part);
    const clauses = part.split(/(?<=[,;:\u2014\u2013])\s+/);
    if (clauses.length > 1) return void join(clauses, cut);
    let line = "";
    for (const word of part.split(" ")) {
      if (word.length > most) {
        if (line !== "") pieces.push(line);
        line = "";
        for (let at = 0; at < word.length; at += most) pieces.push(word.slice(at, at + most));
        continue;
      }
      if (line !== "" && line.length + 1 + word.length > most) {
        pieces.push(line);
        line = word;
      } else line = line === "" ? word : `${line} ${word}`;
    }
    if (line !== "") pieces.push(line);
  };
  const join = (parts: string[], tooLong: (part: string) => void) => {
    let line = "";
    for (const part of parts) {
      if (part.length > most) {
        if (line !== "") pieces.push(line);
        line = "";
        tooLong(part);
        continue;
      }
      if (line !== "" && line.length + 1 + part.length > most) {
        pieces.push(line);
        line = part;
      } else line = line === "" ? part : `${line} ${part}`;
    }
    if (line !== "") pieces.push(line);
  };
  join(flat.split(/(?<=[.!?\u2026]["'\u201d\u2019)\]]*)\s+/), cut);
  return pieces;
}

export function captionTimes(parts: readonly string[], ms: number): number[] {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  let before = 0;
  return parts.map((part) => {
    const at = total === 0 ? 0 : Math.round((ms * before) / total);
    before += part.length;
    return at;
  });
}

export function wantsAnswer(said: string): boolean {
  return /\?["'\u201d\u2019)\]]*\s*$/.test(said);
}

export function lastAsked(said: string, most = askedChars): string {
  const all = said.replace(/\s+/g, " ").trim().split(/(?<=[.!?\u2026]["'\u201d\u2019)\]]*)\s+/);
  let asked = all.pop() ?? "";
  while (all.length > 0 && asked.length + 1 + all[all.length - 1].length <= most) asked = `${all.pop()} ${asked}`;
  return asked;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createWall(deps: WallDeps): Wall {
  const now = deps.now ?? (() => performance.now());
  const every = deps.heartbeatMs ?? heartbeatMs;
  const between = deps.gapMs ?? gapMs;
  const closing = new AbortController();
  const counts: Counts = { needs: 0, playing: 0, speakingUntil: 0, looking: 0, thinking: 0, listening: false, heardUntil: 0, doneUntil: 0, held: { listening: 0, thinking: 0, speaking: 0 } };
  const holds = new Set<() => void>();
  let voices = 0;
  let doneDue = false;
  let muted: boolean | null = null;
  let heard: WallHeard | null = null;
  let said: string | null = null;
  let heardTimer: ReturnType<typeof setTimeout> | null = null;
  let saidTimer: ReturnType<typeof setTimeout> | null = null;
  let voiced = false;
  let lookUp: WallLookUp | null = null;
  let lookUps = 0;
  let lookUpShown = 0;
  let lookUpTimer: ReturnType<typeof setTimeout> | null = null;
  let answers: string[] | null = null;
  let takes: readonly WallExtra[] = [];
  let book: UsingBook | null = null;
  let bookTimer: ReturnType<typeof setTimeout> | null = null;
  let yes: WallYes | null = null;
  let question: string | null = null;
  const dropBook = () => {
    if (bookTimer !== null) clearTimeout(bookTimer);
    bookTimer = null;
    book = null;
  };
  const saying = () => counts.playing > 0 || voices > 0 || now() < counts.speakingUntil;
  const lingerBook = () => {
    if (bookTimer !== null) clearTimeout(bookTimer);
    const timer = setTimeout(() => {
      if (bookTimer !== timer) return;
      if (saying()) return lingerBook();
      dropBook();
      pump();
    }, usingLingerMs);
    timer.unref?.();
    bookTimer = timer;
  };
  const extras = (): Pick<WallReport, "using" | "yes"> => {
    const using = book?.list() ?? [];
    const { id, button, ...plain } = yes ?? {};
    return { ...(takes.includes("using") && using.length > 0 ? { using } : {}), ...(takes.includes("yes") && yes !== null ? { yes: takes.includes("button") ? { ...yes } : (plain as WallYes) } : {}) };
  };
  const dropLookUp = () => {
    if (lookUpTimer !== null) clearTimeout(lookUpTimer);
    lookUpTimer = null;
    if (lookUp === null) return;
    lookUp = null;
    pump();
  };
  const dropAnswered = () => {
    if (lookUp?.step === "answering") dropLookUp();
  };
  const captionTimers = new Set<ReturnType<typeof setTimeout>>();
  const stopCaptions = () => {
    for (const timer of captionTimers) clearTimeout(timer);
    captionTimers.clear();
  };
  const wakeTimers = new Set<ReturnType<typeof setTimeout>>();
  let dirty = true;
  let sending: Promise<void> | null = null;
  let failing: string | null = null;
  let first: Promise<string> | null = null;
  const slotFor = slotGiver();

  const idle = (at: number) => counts.needs === 0 && counts.playing === 0 && at >= counts.speakingUntil && counts.looking === 0 && counts.thinking === 0 && !counts.listening && voices === 0 && (counts.held?.thinking ?? 0) === 0 && (counts.held?.speaking ?? 0) === 0;

  const settle = () => {
    const at = now();
    if (doneDue && idle(at)) {
      doneDue = false;
      counts.doneUntil = at + doneFlashMs;
      wakeAt(counts.doneUntil);
    }
  };

  const report = (): WallReport => {
    settle();
    return { activity: activityOf(counts, now()), muted, heard, said, ...(lookUp === null ? {} : { lookUp }), ...(answers === null ? {} : { answers }), ...extras() };
  };

  const heardBack = (got: readonly WallExtra[] | void) => {
    const had = takes;
    takes = wallExtras.filter((one) => got?.includes(one) === true);
    if (takes.some((one) => !had.includes(one)) && Object.keys(extras()).length > 0) dirty = true;
  };

  const pump = () => {
    dirty = true;
    if (sending !== null || closing.signal.aborted) return;
    sending = (async () => {
      while (dirty && !closing.signal.aborted) {
        dirty = false;
        const sent = report();
        try {
          heardBack(await deps.send(sent, AbortSignal.any([closing.signal, AbortSignal.timeout(wallSendMs)])));
          if (failing !== null && failing !== wallOffWhy) deps.note?.(wallBackNote);
          failing = null;
        } catch (error) {
          if (closing.signal.aborted) return;
          const why = reasonOf(error);
          if (why === wallRefusedWhy && takes.length > 0 && wallExtras.some((one) => one in sent)) {
            takes = [];
            dirty = true;
            continue;
          }
          const off = why === wallOffWhy;
          const complained = failing !== null && failing !== wallOffWhy;
          if (off === complained) deps.note?.(off ? wallBackNote : wallStoppedNote(why));
          failing = why;
          return;
        }
        if (dirty && between > 0) await new Promise((resolve) => setTimeout(resolve, between));
      }
    })().finally(() => {
      sending = null;
      if (dirty && failing === null && !closing.signal.aborted) pump();
    });
  };

  const wakeAt = (at: number) => {
    const timer = setTimeout(() => {
      wakeTimers.delete(timer);
      pump();
    }, Math.max(0, at - now()) + 5);
    timer.unref?.();
    wakeTimers.add(timer);
  };

  const beat = setInterval(pump, every);
  beat.unref?.();

  const forgetLater = (which: "heard" | "said") => {
    const old = which === "heard" ? heardTimer : saidTimer;
    if (old !== null) clearTimeout(old);
    const timer = setTimeout(() => {
      if (which === "heard") heard = null;
      else said = null;
      pump();
    }, wordsShownMs);
    timer.unref?.();
    if (which === "heard") heardTimer = timer;
    else saidTimer = timer;
  };

  const askOnWall = (text: string) => {
    const flat = text.replace(/\s+/g, " ").trim();
    if (flat === "") return;
    stopCaptions();
    question = flat.length <= mostSaidChars ? flat : `${flat.slice(0, mostSaidChars - 1).trimEnd()}\u2026`;
    said = question;
    forgetLater("said");
    pump();
  };
  const dropQuestion = () => {
    if (question !== null && said === question) said = null;
    question = null;
  };

  const makeChat = (words: boolean): WallChat => {
    const chat: WallChat = {
      answer() {
        let ended = false;
        let text = "";
        let captioned = false;
        const captions = voiced;
        const mine = words ? usingBook() : null;
        counts.thinking++;
        if (words) {
          dropBook();
          book = mine;
          dropAnswered();
          said = null;
          stopCaptions();
          if (saidTimer !== null) clearTimeout(saidTimer);
          saidTimer = null;
        }
        pump();
        const showCaption = (part: string) => {
          said = part;
          forgetLater("said");
          pump();
        };
        return {
          text(delta) {
            if (!words || ended || delta === "") return;
            text = tail(text + delta);
            if (captions) return;
            dropAnswered();
            said = text.trim() === "" ? null : text.trim();
            pump();
          },
          restart() {
            if (!words || ended) return;
            text = "";
            stopCaptions();
            said = null;
            pump();
          },
          caption(piece) {
            if (!words || !captions) return () => {};
            const parts = captionParts(piece.text);
            if (parts.length === 0) return () => {};
            captioned = true;
            stopCaptions();
            const times = captionTimes(parts, piece.ms);
            showCaption(parts[0]);
            const mine = parts.slice(1).map((part, i) => {
              const timer = setTimeout(() => {
                captionTimers.delete(timer);
                showCaption(part);
              }, times[i + 1]);
              timer.unref?.();
              captionTimers.add(timer);
              return timer;
            });
            return () => {
              for (const timer of mine) {
                clearTimeout(timer);
                captionTimers.delete(timer);
              }
            };
          },
          looking(tool) {
            if (mine?.looking(tool) === true && book === mine) pump();
          },
          looked(tool, ok) {
            if ((ok === null ? mine?.dropped(tool) : mine?.done(tool, ok)) === true && book === mine) pump();
          },
          yesListening(ms) {
            if (yes === null || yes.ms === ms) return;
            yes = { ...yes, ms };
            pump();
          },
          asks(text) {
            if (words && !ended && counts.needs > 0) askOnWall(text);
          },
          async asking(waiting, how) {
            counts.needs++;
            yes = how ?? null;
            if (!words && !saying()) said = null;
            pump();
            try {
              return await waiting;
            } finally {
              counts.needs--;
              yes = null;
              dropQuestion();
              pump();
            }
          },
          end(answered) {
            if (ended) return;
            ended = true;
            counts.thinking--;
            if (answered) doneDue = true;
            mine?.finish();
            if (mine !== null && book === mine) lingerBook();
            if (words && captions && !captioned && answered && text.trim() !== "") said = text.trim();
            if (words && said !== null) forgetLater("said");
            pump();
          },
        };
      },
      listening(on) {
        if (counts.listening === on) return;
        counts.listening = on;
        if (!on && answers === null) dropQuestion();
        pump();
      },
      asked(text) {
        if (words && (answers !== null || wantsAnswer(text))) askOnWall(lastAsked(text));
      },
      forgetWords() {
        stopCaptions();
        heard = null;
        said = null;
        lookUpShown = lookUps + 1;
        dropLookUp();
        pump();
      },
      woke() {
        heard = null;
        counts.heardUntil = now() + heardFlashMs;
        wakeAt(counts.heardUntil);
        pump();
      },
      heard(got) {
        if (!words) return;
        const text = got.text.replace(/\s+/g, " ").trim();
        if (text === "") return;
        dropAnswered();
        heard = { text, ...voiceOnWall(got.voice, slotFor) };
        stopCaptions();
        forgetLater("heard");
        pump();
      },
      lookUp() {
        if (!words) return { progress() {}, end() {} };
        const id = ++lookUps;
        const progress: Progress = (got) => {
          if (id < lookUpShown) return;
          lookUpShown = id;
          if (lookUpTimer !== null) clearTimeout(lookUpTimer);
          lookUpTimer = null;
          lookUp = wallLookUp(got);
          pump();
        };
        return {
          progress,
          end(ended: Ended) {
            if (id !== lookUpShown || lookUp === null || lookUp.step === "answering") return;
            if (ended !== "answered") return dropLookUp();
            lookUp = { ...lookUp, step: "answering" };
            const timer = setTimeout(() => {
              if (lookUpTimer !== timer) return;
              lookUpTimer = null;
              lookUp = null;
              pump();
            }, lookUpLingerMs);
            timer.unref?.();
            lookUpTimer = timer;
            pump();
          },
        };
      },
      hold(state, ms) {
        const held = counts.held ?? { listening: 0, thinking: 0, speaking: 0 };
        counts.held = held;
        held[state]++;
        const timer = setTimeout(() => release(), ms === null ? heldMostMs : Math.min(ms, heldMostMs));
        timer.unref?.();
        const release = () => {
          if (!holds.delete(release)) return;
          clearTimeout(timer);
          held[state]--;
          pump();
        };
        holds.add(release);
        pump();
        return release;
      },
      letGo() {
        for (const release of [...holds]) release();
      },
      get quiet() {
        return words ? makeChat(false) : chat;
      },
    };
    return chat;
  };

  return {
    chat: makeChat(true),
    async during(kind, work) {
      if (kind === "speaking") dropAnswered();
      if (kind === "speaking") counts.playing++;
      else counts.looking++;
      pump();
      try {
        return await work();
      } finally {
        if (kind === "speaking") {
          counts.playing--;
          counts.speakingUntil = now() + speakingLingerMs;
          wakeAt(counts.speakingUntil);
        } else counts.looking--;
        pump();
      }
    },
    speech(over) {
      voices++;
      const end = () => {
        voices--;
        pump();
      };
      void over.then(end, end);
    },
    muted(on) {
      if (muted === on) return;
      muted = on;
      pump();
    },
    voiced(on) {
      voiced = on;
    },
    answers(list) {
      answers = list === null || list.length === 0 ? null : [...list];
      if (answers === null && !counts.listening && counts.needs === 0) dropQuestion();
      pump();
    },
    quiet() {
      return idle(now());
    },
    ready() {
      first ??= deps.send(report(), AbortSignal.any([closing.signal, AbortSignal.timeout(wallSendMs)])).then(
        (got) => {
          heardBack(got);
          return wallOnLine;
        },
        (error: unknown) => {
          const why = reasonOf(error);
          failing = why;
          return why === wallOffWhy ? wallOffLine : wallProblemLine(why);
        },
      );
      return first;
    },
    close() {
      closing.abort();
      clearInterval(beat);
      for (const timer of wakeTimers) clearTimeout(timer);
      wakeTimers.clear();
      if (heardTimer !== null) clearTimeout(heardTimer);
      if (saidTimer !== null) clearTimeout(saidTimer);
      if (lookUpTimer !== null) clearTimeout(lookUpTimer);
      dropBook();
      stopCaptions();
      for (const release of [...holds]) release();
    },
  };
}

export const wallOffWhy = "the hub's wall is off";
export const wallRefusedWhy = "the hub answered 400";

export function takesIn(body: unknown): WallExtra[] {
  const takes = typeof body === "object" && body !== null ? (body as Record<string, unknown>).takes : undefined;
  return Array.isArray(takes) ? wallExtras.filter((one) => takes.includes(one)) : [];
}

export function playOnWall<Parts extends { play: (sound: Uint8Array, signal: AbortSignal, text?: string) => Promise<void> }>(parts: Parts, wall: Wall | undefined, rate = 24_000, caption?: (piece: SpokenPiece) => (() => void) | void): Parts {
  if (wall === undefined) return parts;
  return {
    ...parts,
    play: (sound: Uint8Array, signal: AbortSignal, text?: string) =>
      wall.during("speaking", async () => {
        const cancel = text !== undefined && caption !== undefined && !signal.aborted ? caption({ text, ms: Math.round((sound.length / 2 / rate) * 1000) }) : undefined;
        const stop = () => cancel?.();
        signal.addEventListener("abort", stop, { once: true });
        try {
          await parts.play(sound, signal, text);
        } catch (error) {
          stop();
          throw error;
        } finally {
          signal.removeEventListener("abort", stop);
        }
      }),
  };
}

export function lookingOnWall<Ask extends (question: string, signal: AbortSignal, progress?: Progress) => Promise<unknown>>(ask: Ask, wall: Wall | undefined): Ask {
  if (wall === undefined) return ask;
  return ((question: string, signal: AbortSignal, progress?: Progress) => wall.during("looking", () => ask(question, signal, progress))) as unknown as Ask;
}

export function hubWall(token: string, url = hubApiUrl): WallSend {
  return async (report, signal) => {
    const response = await fetch(`${url}/wall/jarvis`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(report), redirect: "error", signal });
    if (response.status === 200) return takesIn(await response.json().catch(() => null));
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) throw new Error(wallOffWhy);
    if (response.status === 401) throw new Error("the hub refused his token");
    throw new Error(`the hub answered ${response.status}`);
  };
}
