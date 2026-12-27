import { notSaved, pressStopped, projectorWordsFor, type Busy, type OpenResult, type PowerResult, type Projector, type ProjectorLog } from "./projector.js";
import type { LgConnect, SocketMiss } from "./lg-socket.js";
import { browserApp, greet, isLgKey, isMac, keyIn, lgUris, macsIn, openLgTalk, prompting, registration, screenOf, took, type LgReply, type LgScreen, type LgTalk } from "./lg-talk.js";
import { wakeTv } from "./lg-wake.js";
import type { KeptStore } from "./store.js";

export type LgPairing = { kind: "lg"; key: string; cert: string; macs: string[]; pairedAt: string };

export type TvShut = "locked" | "guest" | null;
export type TvGate = { shut(): TvShut; use(ask: () => TvShut): void };

export function createTvGate(): TvGate {
  let ask: () => TvShut = () => "locked";
  return {
    shut: () => ask(),
    use(next) {
      ask = next;
    },
  };
}

export type LgTimes = { connectMs: number; greetMs: number; askMs: number; okMs: number; replyMs: number; offMs: number; pauseMs: number; budgetMs: number; graceMs: number };

export const lgTimes: LgTimes = { connectMs: 2_000, greetMs: 1_500, askMs: 8_000, okMs: 130_000, replyMs: 2_500, offMs: 5_000, pauseMs: 1_000, budgetMs: 9_500, graceMs: 1_500 };
export const mostMacs = 2;

export function readLgPairing(text: string): LgPairing | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const fields = parsed as Record<string, unknown>;
  if (Object.keys(fields).sort().join(",") !== "cert,key,kind,macs,pairedAt") return null;
  const { kind, key, cert, macs, pairedAt } = fields;
  if (kind !== "lg" || !isLgKey(key) || typeof cert !== "string" || !/^[0-9a-f]{64}$/.test(cert)) return null;
  if (!Array.isArray(macs) || macs.length > mostMacs || !macs.every(isMac)) return null;
  if (typeof pairedAt !== "string" || Number.isNaN(Date.parse(pairedAt)) || new Date(pairedAt).toISOString() !== pairedAt) return null;
  return { kind, key, cert, macs, pairedAt };
}

export type LgWords = ReturnType<typeof lgWordsFor>;

export function lgWordsFor(name: string, file: string) {
  const tv = `The ${name} TV`;
  return {
    notPairedYet: `${tv} isn't paired with the hub yet: press Pair on the phone, then OK on the TV`,
    busyPairing: `${tv} is being asked to let the hub in: finish that first`,
    busySending: `The hub is already talking to the ${name} TV: try again in a moment`,
    unreadable: projectorWordsFor(`${name} TV`, file).unreadable,
    locked: `The hub is locked down, so it leaves the ${name} TV alone until that's undone`,
    guest: `The hub's in guest mode, so it leaves the ${name} TV alone until that's off`,
    changed: `${tv} shows a different certificate from when it was paired, so nothing was sent. If it's been reset or updated, press Pair again. If not, check what's at its address`,
    odd: `Something answered at the ${name} TV's address, but it doesn't talk like an LG TV, so nothing was sent`,
    away: `The ${name} TV's address isn't on your home network, so nothing was sent`,
    forgotten: `${tv} doesn't know the hub any more: press Pair again`,
    notReady: `${tv} answered, but didn't let the hub in. It may still be starting up, so try again in a moment, and press Pair again if it keeps on`,
    unsure: `${tv} didn't say whether it's on, so nothing was sent`,
    offAlready: `${tv} isn't answering, so it's probably off already, and nothing was sent`,
    neverWoken: `${tv} isn't answering, and the hub hasn't learnt how to wake it: switch it on with its remote first`,
    notUpYet: `${tv} isn't on yet. The hub tried to wake it, so if it comes on, ask again in a moment. If it doesn't, switch it on with its remote first`,
    wakeUnsure: `${tv} hasn't answered since the hub tried to wake it. If it stays off, use its remote, and look for Wake on LAN in its settings, under Support, IP control settings`,
    noOff: `${tv} said no to switching off. If it keeps on, press Pair again`,
    noOpen: `${tv} said no to opening the wall. If it keeps on, press Pair again`,
    pairSilent: `${tv} isn't answering. Check it's on, and that its address in PROJECTOR_TVS is right, then press Pair again`,
    pairShut: `There's something at the ${name} TV's address, but it isn't taking calls from the hub. Look under Support, IP control settings on the TV, then press Pair again`,
    neverAsked: `${tv} answered, but never said it was asking you. If nothing showed on its screen, switch it off at the plug for a minute and press Pair again. If it's the same, run bash host/tv-check.sh on the server`,
    refusedToAsk: `${tv} turned the hub away without asking you. Run bash host/tv-check.sh on the server and paste what it says into a chat`,
    turnedDown: `${tv} said no, so it isn't paired. Press Pair to ask again`,
    unanswered: `Nobody pressed OK on the ${name} TV in time, so it isn't paired. Press Pair to ask again`,
    dropped: `${tv} hung up before it was paired. Press Pair to ask again`,
  };
}

function numbered(said: string, reply: LgReply | null): string {
  return reply === null || reply.code === null ? said : `${said} (its answer was ${reply.code})`;
}

type Miss = SocketMiss | "forgotten" | "notReady" | "stopped" | "locked" | "guest";
type Clock = { left(): number; most(ms: number): number };
type Up = { ok: true; talk: LgTalk; was: boolean | null; woke: boolean } | { ok: false; refused: string } | { ok: "late"; was: boolean | null };

export function createLgTv(options: { host: string; store: KeptStore<LgPairing>; words: LgWords; gate: Pick<TvGate, "shut">; log?: ProjectorLog; now?: () => Date; connect?: LgConnect; wake?: (macs: readonly string[], host: string) => Promise<boolean>; times?: Partial<LgTimes> }): Projector {
  const { host, store, words, gate, log, connect } = options;
  const now = options.now ?? (() => new Date());
  const wake = options.wake ?? wakeTv;
  const times = { ...lgTimes, ...options.times };
  let pairing: LgPairing | null = null;
  let busy: Busy | null = null;
  let on: boolean | null = null;
  let onSeenAt: string | null = null;
  let problem: string | null = null;
  let closed = false;
  let run = 0;
  let talking: LgTalk | null = null;
  let endPause: (() => void) | null = null;
  let saving: Promise<void> | null = null;

  function seen(value: boolean): void {
    if (on !== value) log?.info?.({ projector: { on: value } }, "lg tv: it says it's on or off");
    on = value;
    onSeenAt = now().toISOString();
  }

  function stopAll(): void {
    run++;
    talking?.close();
    talking = null;
    endPause?.();
  }

  function pause(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => endPause?.(), ms);
      endPause = () => {
        clearTimeout(timer);
        endPause = null;
        resolve();
      };
    });
  }

  function keep(next: LgPairing): Promise<void> {
    pairing = next;
    saving = store.save(next);
    return saving;
  }

  const shutWords = (shut: Exclude<TvShut, null>) => (shut === "locked" ? words.locked : words.guest);

  function missWords(why: Miss): string {
    if (why === "locked" || why === "guest") return shutWords(why);
    if (why === "stopped") return pressStopped;
    if (why === "silent" || why === "shut") return words.offAlready;
    return words[why];
  }

  function refuse(why: Miss | "unsure" | "noOff" | "noOpen" | "neverWoken" | "notUpYet", reply: LgReply | null = null): { refused: string } {
    const said = numbered(why === "unsure" || why === "noOff" || why === "noOpen" || why === "neverWoken" || why === "notUpYet" ? words[why] : missWords(why), reply);
    if (why !== "stopped" && why !== "silent" && why !== "shut") problem = said;
    log?.warn?.({ projector: { why, ...(reply === null || reply.code === null ? {} : { code: reply.code }) } }, "lg tv: nothing was done");
    return { refused: said };
  }

  async function join(kept: LgPairing, mine: number, clock: Clock, waitMs = times.connectMs): Promise<{ ok: true; talk: LgTalk } | { ok: false; why: Miss }> {
    const before = gate.shut();
    if (before !== null) return { ok: false, why: before };
    const opened = await openLgTalk({ host, pin: kept.cert, waitMs: Math.min(waitMs, Math.max(clock.left(), 1)), connect });
    if (!opened.ok) return run === mine ? opened : { ok: false, why: "stopped" };
    const { talk } = opened;
    if (run !== mine) {
      talk.close();
      return { ok: false, why: "stopped" };
    }
    talking = talk;
    await greet(talk, () => clock.most(times.greetMs));
    const shut = gate.shut();
    if (shut !== null || run !== mine) {
      talk.close();
      return { ok: false, why: shut ?? "stopped" };
    }
    const reply = await talk.say("register", null, registration(kept.key)).next(clock.most(times.replyMs));
    if (run === mine && reply?.type === "registered") return { ok: true, talk };
    talk.close();
    return { ok: false, why: run !== mine ? "stopped" : reply !== null && prompting(reply) ? "forgotten" : "notReady" };
  }

  async function learnCards(talk: LgTalk, kept: LgPairing, mine: number, clock: Clock): Promise<void> {
    if (kept.macs.length > 0) return;
    const reply = await talk.say("request", lgUris.network, {}).next(clock.most(times.replyMs));
    const macs = reply === null ? [] : macsIn(reply.payload).slice(0, mostMacs);
    if (macs.length === 0 || run !== mine) return;
    await keep({ ...kept, macs }).catch(() => log?.warn?.({}, "lg tv: how to wake it couldn't be saved"));
  }

  async function bringUp(kept: LgPairing, mine: number, clock: Clock): Promise<Up> {
    let was: boolean | null = null;
    let woke = false;
    for (;;) {
      const joined = await join(kept, mine, clock);
      if (!joined.ok) {
        const { why } = joined;
        const waking = woke && (why === "odd" || why === "notReady");
        if (why !== "silent" && why !== "shut" && !waking) return { ok: false, ...refuse(why) };
        if (kept.macs.length === 0) return { ok: false, ...refuse("neverWoken") };
      } else {
        const { talk } = joined;
        const screen = screenOf(await talk.say("request", lgUris.power, {}).next(clock.most(times.replyMs)));
        const shut = gate.shut();
        if (run !== mine || shut !== null || (screen === null && !woke)) {
          talk.close();
          return { ok: false, ...refuse(run !== mine ? "stopped" : (shut ?? "unsure")) };
        }
        if (screen === "on") {
          seen(true);
          return { ok: true, talk, was: woke ? was : true, woke };
        }
        if (screen !== null) {
          seen(false);
          was = false;
          await talk.say("request", screen === "screen off" ? lgUris.screenOn : lgUris.on, {}).next(clock.most(times.replyMs));
        }
        talk.close();
      }
      const shut = gate.shut();
      if (run !== mine || shut !== null) return { ok: false, ...refuse(run !== mine ? "stopped" : (shut as Exclude<TvShut, null>)) };
      if (kept.macs.length > 0) await wake(kept.macs, host).catch(() => false);
      if (!woke) log?.info?.({ projector: { was, cards: kept.macs.length } }, "lg tv: tried to wake it");
      woke = true;
      if (clock.left() <= times.pauseMs) return { ok: "late", was };
      await pause(times.pauseMs);
      if (run !== mine) return { ok: false, ...refuse("stopped") };
    }
  }

  async function switchOn(kept: LgPairing, mine: number, clock: Clock): Promise<PowerResult> {
    const up = await bringUp(kept, mine, clock);
    if (up.ok === false) return { refused: up.refused };
    if (up.ok === "late") {
      problem = words.wakeUnsure;
      log?.warn?.({ projector: { want: "on", was: up.was } }, "lg tv: it didn't say it came on");
      return { sent: true, was: up.was, on: null };
    }
    await learnCards(up.talk, kept, mine, clock);
    up.talk.close();
    problem = null;
    if (!up.woke) return { sent: false, on: true };
    log?.info?.({ projector: { want: "on", was: up.was, now: true } }, "lg tv: it came on");
    return { sent: true, was: up.was, on: true };
  }

  async function switchOff(kept: LgPairing, mine: number, clock: Clock): Promise<PowerResult> {
    const joined = await join(kept, mine, clock, times.connectMs * 2);
    if (!joined.ok) return refuse(joined.why);
    const { talk } = joined;
    const stop = <T>(result: T): T => {
      talk.close();
      return result;
    };
    const watch = talk.say("subscribe", lgUris.power, {});
    const screen = screenOf(await watch.next(clock.most(times.replyMs)));
    if (run !== mine) return stop(refuse("stopped"));
    if (screen === null) return stop(refuse("unsure"));
    if (screen === "standby") {
      seen(false);
      problem = null;
      return stop({ sent: false, on: false });
    }
    await learnCards(talk, kept, mine, clock);
    const shut = gate.shut();
    if (run !== mine || shut !== null) return stop(refuse(run !== mine ? "stopped" : (shut as Exclude<TvShut, null>)));
    const reply = await talk.say("request", lgUris.off, {}).next(clock.most(times.replyMs));
    if (reply !== null && !took(reply)) return stop(refuse("noOff", reply));
    let shown: LgScreen | null = null;
    const until = Date.now() + Math.min(times.offMs, clock.left());
    while (shown !== "standby") {
      const next: LgReply | null = await watch.next(until - Date.now());
      if (next === null) break;
      shown = screenOf(next) ?? shown;
    }
    if (run !== mine) return stop({ sent: true, was: true, on: null });
    const off = shown === "standby" || (reply !== null && talk.closed());
    if (off) seen(false);
    problem = null;
    log?.info?.({ projector: { want: "off", was: true, now: off ? false : null } }, "lg tv: asked it to switch off");
    return stop({ sent: true, was: true, on: off ? false : null });
  }

  async function openWall(link: string, kept: LgPairing, mine: number, clock: Clock): Promise<OpenResult> {
    let woke = false;
    for (;;) {
      const up = await bringUp(kept, mine, clock);
      if (up.ok === false) return { refused: up.refused };
      if (up.ok === "late") return refuse("notUpYet");
      woke ||= up.woke;
      const { talk } = up;
      const first = await talk.say("request", lgUris.open, { target: link }).next(clock.most(times.replyMs));
      const second = first === null || took(first) || run !== mine ? null : await talk.say("request", lgUris.launch, { id: browserApp, params: { target: link } }).next(clock.most(times.replyMs));
      const told = took(first) || took(second);
      const answered = second ?? first;
      if (run === mine && (told || answered === null)) await learnCards(talk, kept, mine, clock);
      talk.close();
      if (run !== mine) return refuse("stopped");
      if (told || answered === null) {
        problem = null;
        log?.info?.({ projector: { open: told ? "it said yes" : "it didn't answer", way: took(first) ? 1 : 2 } }, "lg tv: asked it to open the hub");
        return { sent: true, told };
      }
      if (!woke || clock.left() <= times.pauseMs) return refuse("noOpen", answered);
      await pause(times.pauseMs);
      if (run !== mine) return refuse("stopped");
    }
  }

  async function oneAtATime<T>(act: (kept: LgPairing, mine: number, clock: Clock) => Promise<T>): Promise<T | { refused: string }> {
    const shut = gate.shut();
    if (shut !== null) return { refused: shutWords(shut) };
    if (busy === "asking" || busy === "ok") return { refused: words.busyPairing };
    const kept = pairing;
    if (kept === null) return { refused: words.notPairedYet };
    if (busy !== null || closed) return { refused: words.busySending };
    busy = "sending";
    const mine = ++run;
    const until = Date.now() + times.budgetMs;
    const clock: Clock = { left: () => until - Date.now(), most: (ms) => Math.max(1, Math.min(ms, until + times.graceMs - Date.now())) };
    try {
      return await act(kept, mine, clock);
    } finally {
      if (run === mine) {
        busy = null;
        talking = null;
      }
    }
  }

  async function askForOk(mine: number): Promise<{ ended: string } | null> {
    const opened = await openLgTalk({ host, pin: null, waitMs: times.connectMs * 2, connect });
    if (run !== mine) {
      if (opened.ok) opened.talk.close();
      return null;
    }
    if (!opened.ok) return { ended: opened.why === "silent" ? words.pairSilent : opened.why === "shut" ? words.pairShut : words[opened.why] };
    const { talk } = opened;
    talking = talk;
    try {
      await greet(talk, () => times.greetMs);
      const shut = gate.shut();
      if (run !== mine) return null;
      if (shut !== null) return { ended: shutWords(shut) };
      const asked = talk.say("register", null, registration(null));
      let reply = await asked.next(times.askMs);
      if (run !== mine) return null;
      if (reply === null) return { ended: words.neverAsked };
      if (prompting(reply)) {
        busy = "ok";
        log?.info?.({}, "lg tv: it's asking on its screen");
        const from = Date.now();
        reply = await asked.next(times.okMs);
        if (run !== mine) return null;
        const late = Date.now() - from >= times.okMs * 0.9;
        if (reply === null && !talk.closed()) return { ended: words.unanswered };
        if (reply === null) return { ended: words.dropped };
        if (reply.type === "error") return { ended: late ? words.unanswered : words.turnedDown };
      } else if (reply.type === "error") {
        log?.warn?.({ projector: { code: reply.code } }, "lg tv: it wouldn't ask");
        return { ended: numbered(words.refusedToAsk, reply) };
      }
      const key = keyIn(reply);
      if (key === null) return { ended: words.odd };
      const shutNow = gate.shut();
      if (shutNow !== null) return { ended: shutWords(shutNow) };
      const network = await talk.say("request", lgUris.network, {}).next(times.replyMs);
      const screen = screenOf(await talk.say("request", lgUris.power, {}).next(times.replyMs));
      if (run !== mine) return null;
      if (screen === "on") seen(true);
      const kept: LgPairing = { kind: "lg", key, cert: talk.cert, macs: network === null ? [] : macsIn(network.payload).slice(0, mostMacs), pairedAt: now().toISOString() };
      problem = null;
      await keep(kept).then(
        () => log?.info?.({ projector: { pairedAt: kept.pairedAt, cards: kept.macs.length } }, "lg tv: paired"),
        () => {
          if (run === mine) problem = notSaved;
          log?.warn?.({}, "lg tv: paired, but the pairing couldn't be saved");
        },
      );
      return null;
    } finally {
      talk.close();
    }
  }

  return {
    async start() {
      const kept = await store.load();
      if (kept === null) log?.warn?.({}, "lg tv: the saved pairing couldn't be read, so it was moved aside and the TV needs pairing again");
      if (kept === "unreadable") {
        problem = words.unreadable;
        log?.warn?.({}, "lg tv: the saved pairing couldn't be opened, so the TV can't be reached until that's fixed");
      }
      pairing = kept === "missing" || kept === "unreadable" ? null : kept;
      log?.info?.({ projector: { paired: pairing !== null, cards: pairing?.macs.length ?? 0 } }, "lg tv at start");
    },
    status() {
      return { paired: pairing !== null, pairedAt: pairing?.pairedAt ?? null, busy, on, onSeenAt, problem, wakes: (pairing?.macs.length ?? 0) > 0 };
    },
    pair() {
      if (busy !== null || closed) return "busy";
      busy = "asking";
      problem = null;
      const mine = ++run;
      log?.info?.({}, "lg tv: pairing started");
      void askForOk(mine)
        .catch(() => ({ ended: words.dropped }))
        .then((result) => {
          if (run !== mine) return;
          busy = null;
          talking = null;
          if (result === null) return;
          problem = result.ended;
          log?.info?.({}, "lg tv: pairing ended without pairing");
        });
      return "started";
    },
    code() {
      return Promise.resolve("not pairing");
    },
    power(want) {
      return oneAtATime<PowerResult>((kept, mine, clock) => (want ? switchOn(kept, mine, clock) : switchOff(kept, mine, clock)));
    },
    open(link) {
      return oneAtATime<OpenResult>((kept, mine, clock) => openWall(link, kept, mine, clock));
    },
    async forget() {
      stopAll();
      pairing = null;
      on = null;
      onSeenAt = null;
      problem = null;
      busy = null;
      await saving?.catch(() => {});
      saving = null;
      await store.forget();
      log?.info?.({}, "lg tv: pairing forgotten");
    },
    close() {
      closed = true;
      stopAll();
    },
  };
}
