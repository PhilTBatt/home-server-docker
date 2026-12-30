import type { Circuit } from "../circuits/model.js";
import { modelOf } from "./by-hand.js";
import { eyeOff, watching, type BenchHub, type Eye, type Kept, type Wanted, type Written } from "./api.js";
import type { Camera, Opened } from "./camera.js";
import type { FlatBoard, Spot } from "./flat.js";
import type { FromBenchWorker, ToBenchWorker } from "./messages.js";
import { cameraLostWords, hiddenWords, piecesFailedWords, pointingWords, stoppedWords, trackerFailedWords, trackerGettingWords, workerWords } from "./page-words.js";
import { advance, newSession, onBoard, outboxEmpty, postOf, screenOf, type Effect, type LookAsk, type Session, type SessionEvent, type Tapped } from "./session.js";
import { touchedHole } from "./touch.js";
import type { BenchMode, LookPost, Pointed, StepNow, StepVerdict } from "./types.js";
import { byTouch, noFinger, notFoundYet, nothingNew, pointedWords, thatsIt, unsureWords, verdictWrong } from "./words.js";

export type Link = { send: (message: ToBenchWorker, moved?: Transferable[]) => void; close: () => void };
export type PieceShow = { beside: (photo: CanvasImageSource, width: number, height: number, step: number, holding: boolean) => Promise<Blob | null>; close: () => void };
export type BenchDeps = {
  hub: BenchHub;
  camera: (id: string, wanted: () => boolean, lost: () => void) => Promise<Opened | null>;
  cant: () => string;
  picture: () => Promise<ImageBitmap | null>;
  worker: (hear: (message: FromBenchWorker) => void, broke: () => void) => Link;
  pieces: { open: (id: string) => Promise<PieceShow | null>; write: (id: string) => Promise<string | null>; send: (jpeg: Blob, post: LookPost) => Promise<{ status: number; words: string }> };
  photo: (picture: ImageBitmap, guide: string | null, title: string, now: number) => Promise<boolean>;
  sound: () => void;
  awake: () => Promise<{ release: () => unknown } | null>;
  now: () => number;
  every: (work: () => void, ms: number) => () => void;
};
export type BenchView = { session: Session; camera: Camera | null; torch: boolean; pointing: string | null; builds: Kept[]; aside: string; written: Written[]; talk: boolean; slow: boolean; stepless: boolean; claude: boolean; piece: boolean; model: string | null; practice: boolean; kept: Kept | null; circuit: Circuit | null; writing: boolean; eye: Eye };

export const practiceGuide = "starter-practice";
export const pictureEveryMs = 130;
export const postEveryMs = 600;
export const shownFrameMs = 250;
export const pictureMostMs = 15_000;
export const slowPictureMs = 450;

export function verdictWords(verdict: StepVerdict, step: StepNow | null): string {
  if (verdict.kind === "ticked") return thatsIt;
  if (verdict.kind === "wrong") return verdictWrong(verdict, step);
  return verdict.kind === "nothing" ? nothingNew : byTouch(unsureWords(verdict.why, step));
}

export function createBench(deps: BenchDeps) {
  let session: Session = newSession;
  let mode: BenchMode = "board";
  let camera: Camera | null = null;
  let cameraId = "";
  let torch = false;
  let pointing: string | null = null;
  let builds: Kept[] = [];
  let aside = "";
  let written: Written[] = [];
  let guide: string | null = null;
  let wantedNow: Wanted | null = null;
  let stepless = false;
  let claude = false;
  let writing = false;
  let pieces: PieceShow | null = null;
  let talk = false;
  let eye: Eye = watching;
  let slow = 0;
  let link: Link | null = null;
  let id: string | null = null;
  let run = 0;
  let stops: (() => void)[] = [];
  let lock: { release: () => unknown } | null = null;
  let lookingSince: number | null = null;
  let posting = false;
  let postAgain = false;
  let restarting = false;
  let circuit: { key: string; circuit: Circuit | null } | null = null;
  let frameMs = 0;
  let size = { width: 0, height: 0 };
  const listeners = new Set<(view: BenchView) => void>();
  let seen: BenchView | null = null;

  const keptOf = (): Kept | null => builds.find((one) => one.id === guide && session.plan !== null && one.step > session.plan.step) ?? null;
  const view = (): BenchView => (seen ??= { session, camera, torch, pointing, builds, aside, written, talk, slow: slow >= slowPictureMs, stepless, claude, piece: mode === "piece", model: modelOf(guide), practice: guide === practiceGuide, kept: keptOf(), circuit: circuit?.circuit ?? null, writing, eye });
  const changed = (): void => {
    seen = null;
    for (const listener of listeners) listener(view());
  };

  function dispatch(event: SessionEvent): void {
    const was = session;
    const next = advance(session, event);
    session = next.state;
    if (session !== was) changed();
    for (const effect of next.effects) enact(effect);
    if (was.plan !== null && session.plan === null && session.phase === "stopped") void relist();
  }

  async function relist(): Promise<void> {
    const kept = await deps.hub.builds();
    if (kept === null || session.plan !== null) return;
    builds = kept;
    changed();
  }

  function sendStep(carried: boolean): void {
    const step = session.step;
    const ready = step !== null && (session.agreed || !onBoard(session));
    link?.send({ kind: "step", step: ready ? { id: step.id, kind: step.kind, mark: step.mark, need: step.need } : null, circuit: circuit?.circuit ?? null, whole: mode !== "board", carried });
  }

  function enact(effect: Effect): void {
    if (effect.do === "open") void open(effect.take);
    else if (effect.do === "close") close();
    else if (effect.do === "restart") void restart(effect.reopen);
    else if (effect.do === "post") void post();
    else if (effect.do === "sound") deps.sound();
    else if (effect.do === "step") sendStep(effect.carried);
    else if (effect.do === "fit") link?.send({ kind: "fit", board: effect.board, taps: effect.taps });
    else if (effect.do === "unfit") link?.send({ kind: "unfit", board: effect.board });
    else if (effect.do === "photo") void photograph();
    else if (effect.do === "point") {
      pointing = pointingWords;
      changed();
      link?.send({ kind: "point", ask: effect.ask });
    } else if (id !== null) look({ session: id, ask: effect.ask, key: effect.key, by: effect.by, request: effect.request });
  }

  async function photograph(): Promise<void> {
    const mine = run;
    const picture = await deps.picture().catch(() => null);
    const ok = picture !== null && run === mine && (await deps.photo(picture, guide, session.plan?.title ?? "", deps.now()));
    picture?.close();
    if (run === mine) dispatch({ on: "photographed", ok });
  }

  function look(post: LookPost): void {
    const model = mode === "piece" ? modelOf(guide) : null;
    if (model !== null) void lookBeside(post, model);
    else link?.send({ kind: "look", post });
  }

  async function lookBeside(post: LookPost, model: string): Promise<void> {
    const mine = run;
    const step = session.step?.step ?? 1;
    const told = (sent: { status: number; words: string }): void => {
      if (run === mine) dispatch({ on: "looked", now: deps.now(), ok: sent.status >= 200 && sent.status <= 299, words: sent.words, cannot: null });
    };
    if (pieces === null) {
      const made = await deps.pieces.open(model).catch(() => null);
      if (run !== mine || pieces !== null || modelOf(guide) !== model) made?.close();
      else pieces = made;
    }
    const photo = run === mine ? await deps.picture().catch(() => null) : null;
    if (pieces === null || photo === null) {
      photo?.close();
      return told({ status: 0, words: "" });
    }
    const jpeg = await pieces.beside(photo, photo.width, photo.height, step, post.ask === "part" || post.ask === "where").catch(() => null);
    photo.close();
    if (run !== mine) return;
    told(jpeg === null ? { status: 0, words: "" } : await deps.pieces.send(jpeg, post));
  }

  function close(): void {
    run += 1;
    posting = false;
    postAgain = false;
    restarting = false;
    for (const stop of stops) stop();
    stops = [];
    camera?.close();
    camera = null;
    torch = false;
    pointing = null;
    link?.send({ kind: "stop" });
    link?.close();
    link = null;
    pieces?.close();
    pieces = null;
    void lock?.release();
    lock = null;
    lookingSince = null;
    if (circuit?.circuit === null) circuit = null;
    if (id !== null) void deps.hub.stop(id);
    id = null;
    frameMs = 0;
    slow = 0;
    changed();
  }

  function shutEye(refused: { status: number; words: string; taken: boolean }, starting: boolean): void {
    if (refused.status === 409 && !refused.taken) eye = { kind: "guest", words: refused.words };
    else if (refused.status === 404 && starting) eye = eyeOff;
  }

  async function open(take: boolean): Promise<void> {
    run += 1;
    const mine = run;
    const wanted = (): boolean => run === mine;
    const started = await deps.hub.start(mode, take);
    if (!wanted()) {
      if (started.ok) void deps.hub.stop(started.session);
      return;
    }
    if (!started.ok) shutEye(started, true);
    if (!started.ok) return dispatch({ on: "stop", words: started.words, login: started.status === 401, taken: started.taken });
    id = started.session;
    const opened = await deps.camera(cameraId, wanted, () => {
      if (wanted()) dispatch({ on: "stop", words: cameraLostWords });
    });
    if (opened === null || !wanted()) return;
    if (!opened.ok) return dispatch({ on: "stop", words: opened.words });
    camera = opened.camera;
    link = deps.worker(hear, () => {
      if (wanted()) dispatch({ on: "stop", words: workerWords });
    });
    link.send({ kind: "begin", session: id, board: session.board, last: session.found === null ? null : { found: session.found, ...size } });
    size = { width: camera.width, height: camera.height };
    dispatch({ on: "live", now: deps.now() });
    stops = [deps.every(() => void shoot(mine), pictureEveryMs), deps.every(() => void post(), postEveryMs), deps.every(() => tick(mine), 1_000)];
    const held = await deps.awake().catch(() => null);
    if (wanted()) lock = held;
    else void held?.release();
  }

  async function restart(reopen: boolean): Promise<void> {
    restarting = true;
    const mine = run;
    if (reopen) await deps.hub.again(guide, session.plan);
    const started = run === mine ? await deps.hub.start(mode, false) : null;
    if (run !== mine) {
      if (started?.ok === true) void deps.hub.stop(started.session);
      return;
    }
    restarting = false;
    if (started === null) return;
    if (!started.ok) {
      if (started.status === 0 || started.status >= 500) return;
      shutEye(started, true);
      return dispatch({ on: "stop", words: started.words, login: started.status === 401, taken: started.taken });
    }
    id = started.session;
    link?.send({ kind: "session", session: id });
  }

  function tick(mine: number): void {
    if (run !== mine) return;
    const now = deps.now();
    if (lookingSince !== null && now - lookingSince >= pictureMostMs) return dispatch({ on: "stop", words: workerWords });
    dispatch({ on: "clock", now });
  }

  async function shoot(mine: number): Promise<void> {
    if (run !== mine || link === null || lookingSince !== null) return;
    lookingSince = deps.now();
    const picture = await deps.picture().catch(() => null);
    if (run !== mine || link === null || picture === null) {
      picture?.close();
      if (run === mine) lookingSince = null;
      return;
    }
    link.send({ kind: "picture", picture, now: deps.now() }, [picture]);
  }

  async function post(): Promise<void> {
    if (id === null || session.phase !== "running" || restarting) return;
    if (posting) {
      postAgain = true;
      return;
    }
    posting = true;
    const mine = run;
    const sent = session.outbox;
    const answer = await deps.hub.seen(postOf(session, id));
    if (run !== mine) return;
    posting = false;
    const again = postAgain;
    postAgain = false;
    if (answer.ok) {
      const had = circuit?.key ?? null;
      dispatch({ on: "posted", now: deps.now(), sent, reply: answer.reply });
      const wants = session.wanted ? shownFrameMs : 0;
      if (wants !== frameMs) {
        frameMs = wants;
        link?.send({ kind: "tv", everyMs: wants });
      }
      if (answer.reply.circuit !== had) void fetchCircuit(answer.reply.circuit, mine);
    } else {
      shutEye(answer, false);
      dispatch({ on: "refused", now: deps.now(), status: answer.status, sent, words: answer.words, taken: answer.taken, ended: answer.ended });
    }
    if ((again || !outboxEmpty(session.outbox)) && answer.ok && session.phase === "running") void post();
  }

  async function fetchCircuit(key: string | null, mine: number): Promise<void> {
    circuit = key === null ? null : { key, circuit: null };
    if (key === null) return link?.send({ kind: "circuit", circuit: null });
    const read = await deps.hub.circuit();
    if (run !== mine || circuit?.key !== key) return;
    if (read === null) circuit = null;
    else circuit = { key, circuit: read };
    changed();
    link?.send({ kind: "circuit", circuit: read });
  }

  function hear(message: FromBenchWorker): void {
    const now = deps.now();
    if (message.kind === "seen") {
      lookingSince = null;
      slow = slow === 0 ? message.ms : slow * 0.9 + message.ms * 0.1;
      dispatch({ on: "seen", now, found: message.found, by: message.by, trouble: message.trouble, moving: message.moving });
    } else if (message.kind === "unfit") dispatch({ on: "unfit", trouble: message.trouble, now });
    else if (message.kind === "verdict") dispatch({ on: "verdict", now, id: message.id, verdict: message.verdict, words: verdictWords(message.verdict, session.step) });
    else if (message.kind === "getting") {
      pointing = trackerGettingWords;
      changed();
    } else if (message.kind === "tip") {
      pointing = null;
      changed();
      told(message.ask, message.pointed !== null && message.pointed.holes.length > 0 ? message.pointed : null, message.cannot);
    } else if (message.kind === "looked") dispatch({ on: "looked", now, ok: message.status >= 200 && message.status <= 299, words: message.words, cannot: message.cannot });
    else {
      lookingSince = null;
      dispatch({ on: "stop", words: workerWords });
    }
  }

  function told(ask: string | null, pointed: Pointed | null, cannot: "tracker" | "no-finger" | "no-board" | null): void {
    const words = pointed !== null ? pointedWords(pointed, session.step) : cannot === "tracker" ? trackerFailedWords : cannot === "no-board" ? notFoundYet : noFinger;
    const right = pointed !== null && pointed.sure && session.step?.mark?.holes.includes(pointed.holes[0] ?? "") === true;
    const missed: Pointed | null = cannot === "no-finger" ? { holes: [], sure: false } : null;
    dispatch({ on: "pointed", now: deps.now(), ask, pointed: pointed ?? missed, cannot: pointed === null && missed === null ? cannot : null, words, right });
  }

  return {
    view,
    watch(listener: (view: BenchView) => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async begin(wanted: Wanted | null): Promise<string | null> {
      wantedNow = wanted;
      const opening = await deps.hub.open(wanted);
      if (wantedNow !== wanted) return null;
      stepless = !opening.ok && opening.why === "no steps" && wanted !== null && "model" in wanted;
      claude = opening.claude === true;
      if (!opening.ok) {
        dispatch({ on: "shut", words: opening.words, login: opening.login });
        return null;
      }
      const cant = deps.cant();
      eye = opening.eye.kind === "there" && cant !== "" ? { kind: "cannot", words: cant } : opening.eye;
      mode = opening.mode;
      if (guide !== opening.guide) {
        pieces?.close();
        pieces = null;
      }
      guide = opening.guide;
      builds = opening.builds;
      aside = opening.aside ?? "";
      written = opening.written;
      talk = opening.talk;
      dispatch({ on: "opened", plan: opening.plan, board: opening.board });
      changed();
      return opening.guide;
    },
    async write(): Promise<void> {
      const wanted = wantedNow;
      if (writing || !claude || wanted === null || !("model" in wanted)) return;
      writing = true;
      changed();
      const problem = await deps.pieces.write(wanted.model).catch(() => piecesFailedWords);
      writing = false;
      changed();
      if (wantedNow !== wanted) return;
      if (problem === null) await this.begin(wanted);
      else {
        dispatch({ on: "shut", words: problem, login: false });
        changed();
      }
    },
    start: (take = false) => dispatch({ on: "start", now: deps.now(), take }),
    stop: (words: string = stoppedWords) => dispatch({ on: "stop", words }),
    hidden: () => dispatch({ on: "stop", words: hiddenWords }),
    touch(at: Spot): void {
      if (screenOf(session) === "taps") return dispatch({ on: "tap", now: deps.now(), at });
      const { found } = session;
      if (screenOf(session) !== "step" || !onBoard(session) || found === null) return;
      const pointed = touchedHole(at, found);
      if (pointed.holes.length > 0) told(null, pointed, null);
    },
    untap: () => dispatch({ on: "untap" }),
    board: (board: FlatBoard) => dispatch({ on: "board", board }),
    agree: () => dispatch({ on: "agree", now: deps.now() }),
    again: () => dispatch({ on: "again", now: deps.now() }),
    press: (what: Tapped) => dispatch({ on: "press", now: deps.now(), what }),
    photo: (yes: boolean) => dispatch({ on: "photo", now: deps.now(), yes }),
    point: () => dispatch({ on: "point", now: deps.now() }),
    look: (ask: LookAsk) => dispatch({ on: "look", now: deps.now(), ask }),
    async torch(on: boolean): Promise<void> {
      const mine = camera;
      if (mine === null) return;
      const lit = await mine.setTorch(on);
      if (camera !== mine) return;
      torch = lit;
      changed();
    },
    async zoom(value: number): Promise<void> {
      const mine = camera;
      if (mine === null || mine.zoom === null) return;
      camera = { ...mine, zoom: { ...mine.zoom, now: value } };
      changed();
      await mine.setZoom(value);
    },
    pick(next: string): void {
      cameraId = next;
      if (session.phase !== "running") return;
      dispatch({ on: "stop", words: stoppedWords });
      dispatch({ on: "start", now: deps.now() });
    },
    remember(next: string): void {
      cameraId = next;
    },
  };
}

export type Bench = ReturnType<typeof createBench>;
