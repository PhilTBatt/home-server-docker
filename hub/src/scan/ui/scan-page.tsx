import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { cameraKey, openCamera, type Camera } from "../../benchcam/camera.js";
import { cameraOnWords } from "../../benchcam/page-words.js";
import { createLightHub, leaveReady } from "../../benchlight/api.js";
import { keepAwake } from "../../benchlight/ui/awake.js";
import { nextFrame } from "../../benchlight/ui/next-frame.js";
import { useBack } from "../../studio/back.js";
import { createLightFlow, noLight, type LightView } from "../light-flow.js";
import { createLink } from "../link.js";
import { matSvg } from "../mat.js";
import type { Made } from "../scan.js";
import { brokeWords, hiddenWords, idleWords, lightIdleWords, lostWords, makeBrokeWords, nameAt, readLine, whys } from "../words.js";
import { FilmPanel } from "./film-panel.js";
import { createFilming, emptyFilm, type FilmView } from "./filming.js";
import { fullSize, smaller } from "./frame.js";
import { LightPanel } from "./light-panel.js";
import { MakePanel, type Progress } from "./make-panel.js";
import { ModelSide } from "./model-side.js";
import { StartPanel } from "./start-panel.js";
import { TopBar } from "./top-bar.js";

type Stage = "start" | "film" | "make" | "model" | "light";

export const lineKey = "scan-line";
export const idleMs = 20 * 60_000;
export const holdEveryMs = 30_000;
const firstProgress: Progress = { step: "places", share: 0 };
const later = (ms: number): Promise<void> => new Promise((done) => window.setTimeout(done, ms));

function remembered(key: string, otherwise: string): string {
  try {
    return localStorage.getItem(key) ?? otherwise;
  } catch {
    return otherwise;
  }
}

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}

export function ScanPage() {
  const video = useRef<HTMLVideoElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const camera = useRef<Camera | null>(null);
  const opening = useRef(0);
  const lined = useRef(false);
  const numbers = useRef(new Map<string, number>());
  const touched = useRef<() => void>(() => undefined);
  const [stage, setStage] = useState<Stage>("start");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [line, setLine] = useState(() => remembered(lineKey, "200"));
  const [film, setFilm] = useState<FilmView>(emptyFilm);
  const [cameras, setCameras] = useState<{ choices: Camera["choices"]; using: string }>({ choices: [], using: "" });
  const [progress, setProgress] = useState<Progress>(firstProgress);
  const [made, setMade] = useState<{ made: Made; name: string } | null>(null);
  const [light, setLight] = useState<LightView>(noLight);
  const measured = readLine(line);

  const { link, filming, lamp } = useMemo(() => {
    const broke = () => {
      shut();
      filming.clear();
      lamp.stop(null);
      setTrouble(brokeWords);
      setStage("start");
    };
    const link = createLink(broke);
    const filming = createFilming({
      link,
      async grab(full) {
        const element = video.current;
        if (element === null || camera.current === null || element.videoWidth === 0) return null;
        const { width, height } = (full ? fullSize : smaller)({ width: element.videoWidth, height: element.videoHeight });
        return createImageBitmap(element, { resizeWidth: width, resizeHeight: height, resizeQuality: "medium" }).catch(() => null);
      },
      camera: numbered,
      now: () => performance.now(),
      later,
      kept() {
        touched.current();
        navigator.vibrate?.(25);
      },
      changed: setFilm,
    });
    const lamp = createLightFlow({
      hub: createLightHub(),
      sums: () => import("../point.js"),
      async picture(settleMs) {
        const element = video.current;
        if (element === null) return null;
        await later(settleMs);
        await nextFrame(element);
        if (camera.current === null || element.videoWidth === 0) return null;
        const { width, height } = fullSize({ width: element.videoWidth, height: element.videoHeight });
        const pen = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d", { willReadFrequently: true });
        if (pen === null) return null;
        pen.drawImage(element, 0, 0, width, height);
        return { width, height, data: pen.getImageData(0, 0, width, height).data };
      },
      camera: numbered,
      leaveReady,
      changed: setLight,
    });
    return { link, filming, lamp };
  }, []);

  function numbered(): number {
    const element = video.current;
    const key = `${camera.current?.using ?? ""} ${element?.videoWidth ?? 0} ${element?.videoHeight ?? 0}`;
    const held = numbers.current.get(key);
    if (held !== undefined) return held;
    numbers.current.set(key, numbers.current.size);
    return numbers.current.size - 1;
  }
  function shut() {
    opening.current += 1;
    camera.current?.close();
    camera.current = null;
    setBusy(false);
  }
  const stop = (words: string | null) => {
    const lining = lined.current;
    shut();
    filming.stop();
    lined.current = false;
    lamp.stop(lining ? words : null);
    setTrouble(lining ? null : words);
    setStage(lining ? "model" : "start");
  };
  const open = async (id: string, lining = false) => {
    const element = video.current;
    if (element === null) return;
    shut();
    filming.stop();
    lined.current = lining;
    const mine = opening.current;
    setBusy(true);
    setTrouble(null);
    const opened = await openCamera(element, id, () => mine === opening.current, () => stop(lostWords));
    if (opened === null || mine !== opening.current) return;
    setBusy(false);
    if (!opened.ok) return stop(opened.words);
    camera.current = opened.camera;
    if (opened.camera.zoom !== null) await opened.camera.setZoom(Math.min(opened.camera.zoom.most, Math.max(1, opened.camera.zoom.least)));
    if (mine !== opening.current) return;
    setCameras({ choices: opened.camera.choices, using: opened.camera.using });
    if (lining) return;
    setStage("film");
    void filming.start();
  };
  const again = () => {
    stop(null);
    filming.clear();
    numbers.current.clear();
    setMade(null);
  };
  const make = async () => {
    if (measured === null) return;
    shut();
    filming.stop();
    setTrouble(null);
    setProgress(firstProgress);
    setStage("make");
    const out = await link.make(measured, (step, share) => setProgress({ step, share }));
    if (out.ok) {
      setMade({ made: out.made, name: nameAt(new Date()) });
      return setStage("model");
    }
    if (out.why === "cancelled") return;
    setTrouble(out.why === "broke" ? makeBrokeWords : whys[out.why]);
    setStage("start");
  };
  const cancel = () => {
    link.cancel();
    setStage("start");
  };
  const more = () => {
    lamp.stop(null);
    setStage("start");
    void open(remembered(cameraKey, ""));
  };
  const point = () => {
    lamp.stop(null);
    setTrouble(null);
    setStage("light");
    void open(remembered(cameraKey, ""), true);
  };
  const lineUp = async () => {
    if (made === null || !(await lamp.lineUp(made.made))) return;
    shut();
    lined.current = false;
    setStage("model");
  };
  const print = () => {
    const holder = sheet.current;
    if (holder === null) return;
    if (holder.firstChild === null) holder.append(document.importNode(new DOMParser().parseFromString(matSvg(), "image/svg+xml").documentElement, true));
    window.print();
  };

  useBack(stage !== "start", () => (stage === "make" ? cancel() : stop(null)));
  useEffect(() => {
    if (!light.lit) return;
    const holding = window.setInterval(() => void lamp.hold(), holdEveryMs);
    let timer = 0;
    const touched = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => lamp.stop(lightIdleWords), idleMs);
    };
    touched();
    document.addEventListener("pointerdown", touched);
    return () => {
      window.clearInterval(holding);
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", touched);
    };
  }, [light.lit]);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden && (camera.current !== null || busy)) stop(hiddenWords);
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [busy]);
  useEffect(() => {
    const left = () => {
      if (camera.current !== null) stop(hiddenWords);
      else {
        shut();
        lamp.stop(null);
      }
    };
    window.addEventListener("pagehide", left);
    return () => {
      window.removeEventListener("pagehide", left);
      stop(null);
      link.close();
    };
  }, []);
  useEffect(() => (stage === "film" || stage === "make" || stage === "light" || light.lit ? keepAwake() : undefined), [stage, light.lit]);
  useEffect(() => {
    if (stage !== "film" && stage !== "light") return;
    let timer = 0;
    touched.current = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => stop(idleWords), idleMs);
    };
    const tapped = () => touched.current();
    tapped();
    document.addEventListener("pointerdown", tapped);
    return () => {
      window.clearTimeout(timer);
      touched.current = () => undefined;
      document.removeEventListener("pointerdown", tapped);
    };
  }, [stage]);

  const filmed = stage === "film";
  const seeing = filmed || stage === "light";
  return (
    <>
      <div class={`bc-page sc-page${seeing || stage === "model" ? " bc-running" : ""}`}>
        <TopBar />
        {filmed || (seeing && !busy) ? (
          <div class="bc-mark">
            <p class="bc-on">
              <span class="bc-dot" aria-hidden="true"></span>
              {cameraOnWords}
            </p>
            <button type="button" class="bc-stop" onClick={() => stop(null)}>
              Stop
            </button>
          </div>
        ) : null}
        <div class="bc-stage sc-stage" role="group" aria-label="The camera's picture" hidden={!seeing}>
          <video ref={video} class="sc-video" muted playsinline></video>
          {cameras.choices.length > 1 ? (
            <label class="sc-cameras">
              <span>Camera</span>
              <select
                value={cameras.using}
                disabled={busy || light.busy}
                onChange={(event) => {
                  remember(cameraKey, event.currentTarget.value);
                  void open(event.currentTarget.value, stage === "light");
                }}
              >
                {cameras.choices.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        {made !== null ? <ModelSide made={made.made} firstName={made.name} hidden={stage !== "model"} light={light} onMore={more} onAgain={again} onLight={point} onDark={() => void lamp.dark()} onPoint={(at) => void lamp.point(at)} /> : null}
        {stage === "model" ? null : (
          <div class="bc-panel">
            {filmed ? (
              <FilmPanel view={film} onMake={() => void make()} />
            ) : stage === "light" ? (
              <LightPanel view={light} opening={busy} onLineUp={() => void lineUp()} onBack={() => stop(null)} />
            ) : stage === "make" ? (
              <MakePanel progress={progress} onCancel={cancel} />
            ) : (
              <StartPanel
                taken={film.taken}
                line={line}
                lineOk={measured !== null}
                opening={busy}
                trouble={trouble}
                onModel={made === null ? null : () => setStage("model")}
                onLine={(text) => {
                  setLine(text);
                  if (readLine(text) !== null) remember(lineKey, text);
                }}
                onPrint={print}
                onStart={() => void open(remembered(cameraKey, ""))}
                onMake={() => void make()}
                onAgain={again}
              />
            )}
          </div>
        )}
      </div>
      <div ref={sheet} class="sc-sheet" aria-hidden="true"></div>
    </>
  );
}
