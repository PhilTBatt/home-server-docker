import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { pickedCamera } from "../../../hands-page.js";
import { useBack } from "../../studio/back.js";
import { createBenchHub, guestLookMs, wantedIn } from "../api.js";
import { createByHand, emptyHand, modelOf, reachedNow, type HandView } from "../by-hand.js";
import { cameraKey, cantOpen, openCamera } from "../camera.js";
import { createBench, type Bench, type BenchView } from "../engine.js";
import { cameraOnWords, offlineWords, overWords } from "../page-words.js";
import { onBoard, screenOf, type Plan } from "../session.js";
import { openPieces, writePieces } from "../pieces.js";
import { sendJpeg } from "../send-look.js";
import { sendPhoto } from "../send-photo.js";
import { createSounds } from "../sounds.js";
import { createBenchTalk, emptyTalk, type BenchTalk, type TalkView } from "../talk.js";
import { troubles } from "../words.js";
import { openWorker } from "../worker-link.js";
import { FindPanel } from "./find-panel.js";
import { HandBoard } from "./hand-board.js";
import { EyeLine, HandPanel } from "./hand-panel.js";
import { TorchIcon, ZoomIcon } from "./icons.js";
import { PhotoPanel } from "./photo-panel.js";
import { Stage } from "./stage.js";
import { StartPanel } from "./start-panel.js";
import { StepPanel } from "./step-panel.js";
import { TopBar } from "./top-bar.js";

const noPicture = { width: 1280, height: 720 };

function stored(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}

async function stayAwake(): Promise<{ release: () => unknown } | null> {
  return (await navigator.wakeLock?.request("screen")) ?? null;
}

function lineOver(view: BenchView): string | null {
  const { session } = view;
  if (session.phase !== "running") return null;
  if (session.awayAt !== null && session.said?.words === offlineWords) return offlineWords;
  if (!onBoard(session)) return null;
  const screen = screenOf(session);
  return session.trouble === null || ((session.trouble === "no-board" || session.trouble === "hand") && screen !== "step") ? null : troubles[session.trouble];
}

export function BenchPage() {
  const video = useRef<HTMLVideoElement>(null);
  const sounds = useMemo(createSounds, []);
  const hub = useMemo(() => createBenchHub(), []);
  const [alone, setAlone] = useState(false);
  const [handView, setHandView] = useState<HandView>(emptyHand);
  const [zooming, setZooming] = useState(false);
  const [picture, setPicture] = useState(noPicture);
  const [talkView, setTalkView] = useState<TalkView>(emptyTalk);
  const bench = useMemo<Bench>(
    () =>
      createBench({
        hub,
        camera: async (id, wanted, lost) => {
          const element = video.current;
          if (element === null) return null;
          const opened = await openCamera(element, id, wanted, lost);
          if (opened !== null && opened.ok) {
            setPicture({ width: opened.camera.width, height: opened.camera.height });
            store(cameraKey, opened.camera.using);
          }
          return opened;
        },
        cant: cantOpen,
        picture: async () => {
          const element = video.current;
          if (element === null || element.videoWidth === 0) return null;
          setPicture((was) => (was.width === element.videoWidth && was.height === element.videoHeight ? was : { width: element.videoWidth, height: element.videoHeight }));
          return createImageBitmap(element);
        },
        worker: openWorker,
        pieces: { open: openPieces, write: writePieces, send: sendJpeg },
        photo: sendPhoto,
        sound: sounds.tick,
        awake: stayAwake,
        now: () => Date.now(),
        every: (work, ms) => {
          const timer = window.setInterval(work, ms);
          return () => window.clearInterval(timer);
        },
      }),
    [],
  );
  const talk = useMemo<BenchTalk>(
    () =>
      createBenchTalk({
        ask: async (method, path, body) => {
          try {
            const response = await fetch(path, { method, credentials: "same-origin", cache: "no-store", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body }) });
            return { status: response.status, json: (await response.json().catch(() => null)) as unknown };
          } catch {
            return null;
          }
        },
        sound: async (path) => {
          const response = await fetch(path, { credentials: "same-origin" });
          return response.ok ? response.arrayBuffer() : null;
        },
        context: sounds.context,
        later: (work, ms) => {
          const timer = window.setTimeout(work, ms);
          return () => window.clearTimeout(timer);
        },
        now: () => Date.now(),
        changed: setTalkView,
      }),
    [],
  );
  const hand = useMemo(
    () =>
      createByHand({
        hub,
        every: (work, ms) => {
          const timer = window.setInterval(work, ms);
          return () => window.clearInterval(timer);
        },
        hidden: () => document.hidden,
        now: () => Date.now(),
        awake: stayAwake,
        changed: setHandView,
      }),
    [],
  );
  const [view, setView] = useState<BenchView>(bench.view());
  const { session, camera } = view;
  const running = session.phase === "running";
  const byHand = session.plan !== null && !session.login && (session.phase === "ready" || session.phase === "stopped") && (alone || view.eye.kind !== "there");
  const walking = byHand && handView.step !== null;
  const useCamera = () => {
    setAlone(false);
    void bench.begin(null);
  };
  useBack(running || (alone && byHand), () => (running ? bench.stop() : useCamera()));

  useEffect(() => bench.watch(setView), [bench]);
  useEffect(() => {
    const begin = () => {
      setAlone(false);
      setHandView(emptyHand);
      void bench.begin(wantedIn(location.hash));
    };
    bench.remember(stored(cameraKey));
    begin();
    const hidden = () => {
      if (!document.hidden) return hand.seen();
      talk.drop();
      bench.hidden();
    };
    window.addEventListener("hashchange", begin);
    window.addEventListener("pagehide", bench.hidden);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("hashchange", begin);
      window.removeEventListener("pagehide", bench.hidden);
      document.removeEventListener("visibilitychange", hidden);
      bench.stop();
    };
  }, [bench, talk, hand]);
  const guestsOnly = session.phase === "empty" && view.eye.kind === "guest";
  useEffect(() => {
    if (!guestsOnly) return;
    const timer = window.setInterval(() => (document.hidden ? undefined : void bench.begin(null)), guestLookMs);
    return () => window.clearInterval(timer);
  }, [guestsOnly, bench]);
  const shut = session.phase === "shut" && !session.login;
  useEffect(() => {
    if (!shut) return;
    const timer = window.setInterval(() => (document.hidden ? undefined : void bench.begin(wantedIn(location.hash))), guestLookMs);
    return () => window.clearInterval(timer);
  }, [shut, bench]);
  useEffect(() => {
    if (!byHand) return;
    hand.start();
    return hand.leave;
  }, [byHand, session.plan?.title, hand]);
  useEffect(() => {
    if (handView.over !== null) void bench.begin(null).then((guide) => (guide === null ? undefined : hand.start()));
  }, [handView.over, bench, hand]);
  useEffect(() => {
    if (!(running || byHand) || !view.talk) return;
    void talk.status();
    const timer = window.setInterval(() => void talk.status(), 15_000);
    return () => {
      window.clearInterval(timer);
      talk.drop();
    };
  }, [running, byHand, view.talk, talk]);

  const start = (take: boolean) => {
    sounds.ready();
    bench.start(take);
  };
  const line = lineOver(view);
  const finding = running && !["step", "photo"].includes(screenOf(session));
  const step = handView.step;
  const reached = useRef<Plan | null>(null);
  reached.current = reachedNow(reached.current, handView, walking);
  const plan = reached.current ?? session.plan;
  const choices = camera?.choices ?? [];

  return (
    <div class={`bc-page${running || walking ? " bc-running" : ""}${walking && handView.drawing === null && modelOf(handView.guide) === null ? " bc-drawless" : ""}`}>
      <TopBar plan={plan} />
      {byHand || (session.phase === "empty" && view.eye.kind === "off") ? <EyeLine eye={view.eye} onCamera={useCamera} /> : null}
      {running ? (
        <div class="bc-mark">
          <p class="bc-on" role="status">
            <span class="bc-dot" aria-hidden="true"></span>
            {cameraOnWords}
          </p>
          {camera?.torch === true ? (
            <button type="button" class="cs-round bc-torch" aria-label={view.torch ? "Torch off" : "Torch on"} aria-pressed={view.torch ? "true" : "false"} onClick={() => void bench.torch(!view.torch)}>
              <TorchIcon />
            </button>
          ) : null}
          {camera?.zoom !== null && camera?.zoom !== undefined && !finding ? (
            <button type="button" class="cs-round bc-torch" aria-label={zooming ? "Hide the zoom" : "Zoom"} aria-pressed={zooming ? "true" : "false"} onClick={() => setZooming(!zooming)}>
              <ZoomIcon />
            </button>
          ) : null}
          <button type="button" class="bc-stop" onClick={() => bench.stop()}>
            Stop
          </button>
        </div>
      ) : null}
      <Stage session={session} video={video} picture={picture} onTouch={(at) => bench.touch(at)}>
        {line !== null ? (
          <p class="bc-line" role="status">
            {line}
          </p>
        ) : null}
        {running && camera?.zoom !== null && camera?.zoom !== undefined && (finding || zooming) ? (
          <label class="bc-zoom">
            <span>Zoom</span>
            <input type="range" min={camera.zoom.least} max={camera.zoom.most} step={camera.zoom.step} value={camera.zoom.now} onInput={(event) => void bench.zoom(Number((event.currentTarget as HTMLInputElement).value))} />
          </label>
        ) : null}
        {walking && step !== null ? <HandBoard guide={handView.guide ?? ""} step={step} lit={handView.lit} drawing={handView.drawing} /> : null}
      </Stage>
      <section class="bc-panel" aria-label="Your build">
        {byHand ? (
          <HandPanel hand={hand} view={handView} kept={view.kept} talk={view.talk ? talk : null} talkView={talkView} />
        ) : !running ? (
          <StartPanel session={session} builds={view.builds} aside={view.aside} written={view.written} choices={choices} camera={pickedCamera(choices, camera?.using ?? "", stored(cameraKey))} stepless={view.stepless} claude={view.claude} piece={view.piece} practice={view.practice} kept={view.kept} writing={view.writing} over={session.plan === null ? overWords(handView.over?.words ?? "", view.eye.kind === "guest") : ""} onStart={start} onAgain={() => void bench.begin(wantedIn(location.hash))} onCamera={(id) => bench.pick(id)} onWrite={() => void bench.write()} onHand={() => setAlone(true)} />
        ) : screenOf(session) === "photo" ? (
          <PhotoPanel session={session} onPhoto={(yes) => bench.photo(yes)} />
        ) : finding ? (
          <FindPanel session={session} onBoard={(board) => bench.board(board)} onUntap={() => bench.untap()} onAgree={() => bench.agree()} onAgain={() => bench.again()} />
        ) : (
          <StepPanel session={session} slow={view.slow} model={view.model} circuit={view.circuit} pointing={view.pointing} talk={view.talk ? talk : null} talkView={talkView} onPress={(what) => bench.press(what)} onPoint={() => bench.point()} onLook={(ask) => bench.look(ask)} />
        )}
        {finding && session.said !== null ? (
          <p class={`bc-said bc-said-${session.said.tone}`} role="status">
            {session.said.words}
          </p>
        ) : null}
      </section>
    </div>
  );
}
