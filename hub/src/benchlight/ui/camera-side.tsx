import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { findBoard, followBoard, greyOf, searchBoard } from "../../benchcam/board-find.js";
import { cameraKey, openCamera, type Camera, type Zoom } from "../../benchcam/camera.js";
import { cameraOnWords } from "../../benchcam/page-words.js";
import { createLightHub, leaveReady } from "../api.js";
import { idleWords, createCameraFlow, emptyFlow, type FlowView } from "../camera-flow.js";
import { benchDot, holeRing } from "../light.js";
import { checkHole, lineUpBench, lineUpBoard } from "../run.js";
import type { Picture } from "../types.js";
import { whyWords } from "../words.js";
import { keepAwake } from "./awake.js";
import { BenchStage } from "./bench-stage.js";
import { FlowPanel } from "./flow-panel.js";
import { TopBar } from "./top-bar.js";

const frameMs = 500;
const lookEveryMs = 5_000;
export const hiddenWords = "The camera went off because this page went out of view. Start it again, then line it up again.";
export const lostWords = "The camera stopped: another app took it, or it was unplugged.";

export const idleMs = 20 * 60_000;
export const holdEveryMs = 30_000;
const later = (ms: number): Promise<void> => new Promise((done) => window.setTimeout(done, ms));

function remembered(): string {
  try {
    return localStorage.getItem(cameraKey) ?? "";
  } catch {
    return "";
  }
}

function nextFrame(video: HTMLVideoElement): Promise<void> {
  if (typeof video.requestVideoFrameCallback !== "function") return later(60);
  return Promise.race([new Promise<void>((done) => video.requestVideoFrameCallback(() => done())), later(frameMs)]);
}

export function CameraSide({ onLeave }: { onLeave: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef<Camera | null>(null);
  const opening = useRef(0);
  const [view, setView] = useState<FlowView>(emptyFlow);
  const [picture, setPicture] = useState({ width: 1280, height: 720 });
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const [copied, setCopied] = useState("");
  const flow = useMemo(() => {
    const canvas = document.createElement("canvas");
    const take = async (settleMs: number): Promise<Picture | null> => {
      const element = video.current;
      if (element === null) return null;
      await later(settleMs);
      await nextFrame(element);
      const [width, height] = [element.videoWidth, element.videoHeight];
      if (width === 0 || height === 0 || camera.current === null) return null;
      canvas.width = width;
      canvas.height = height;
      const pen = canvas.getContext("2d", { willReadFrequently: true });
      if (pen === null) return null;
      pen.drawImage(element, 0, 0);
      return { grey: greyOf(pen.getImageData(0, 0, width, height).data), width, height };
    };
    return createCameraFlow({
      hub: createLightHub(),
      sums: { lineUpBench, lineUpBoard, checkHole, benchDot, holeRing },
      why: whyWords,
      find: ({ grey, width, height }, taps, board) => findBoard(grey, width, height, taps, board),
      follow: ({ grey, width, height }, last) => {
        const near = followBoard(grey, width, height, last);
        return near !== null && near.sure ? near : searchBoard(grey, width, height, last);
      },
      picture: take,
      breathe: () => later(30),
      leaveReady,
      random: Math.random,
      changed: setView,
    });
  }, []);

  const stop = (words: string | null) => {
    opening.current += 1;
    camera.current?.close();
    camera.current = null;
    setZoom(null);
    flow.stop(words);
  };
  const start = async () => {
    const element = video.current;
    if (element === null) return;
    opening.current += 1;
    const mine = opening.current;
    flow.starting();
    const opened = await openCamera(element, remembered(), () => mine === opening.current, () => stop(lostWords));
    if (opened === null || mine !== opening.current) return;
    if (!opened.ok) return flow.refused(opened.words);
    camera.current = opened.camera;
    setPicture({ width: opened.camera.width, height: opened.camera.height });
    const offered = opened.camera.zoom;
    const wide = offered === null ? null : { ...offered, now: Math.min(offered.most, Math.max(offered.least, 1)) };
    if (wide !== null) await opened.camera.setZoom(wide.now);
    if (mine !== opening.current) return;
    setZoom(wide);
    flow.live();
  };
  const on = view.step !== "start";

  useEffect(() => {
    const hidden = () => {
      if (document.hidden && (camera.current !== null || flow.view().busy === "camera")) stop(hiddenWords);
    };
    const left = () => stop(null);
    const element = video.current;
    const resized = () => {
      if (element === null || element.videoWidth === 0) return;
      setPicture({ width: element.videoWidth, height: element.videoHeight });
      flow.reframed();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", left);
    element?.addEventListener("resize", resized);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", left);
      element?.removeEventListener("resize", resized);
      stop(null);
    };
  }, [flow]);
  useEffect(() => (on ? keepAwake() : undefined), [on]);
  useEffect(() => {
    if (!on) return;
    let timer = 0;
    const touched = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => stop(idleWords), idleMs);
    };
    const holding = window.setInterval(() => void flow.hold(), holdEveryMs);
    touched();
    document.addEventListener("pointerdown", touched);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(holding);
      document.removeEventListener("pointerdown", touched);
    };
  }, [on, flow]);
  useEffect(() => setCopied(""), [view.score.length]);
  const looking = view.step === "line" && view.busy === null;
  useEffect(() => {
    if (!looking) return;
    const timer = window.setInterval(() => void flow.look(), lookEveryMs);
    return () => window.clearInterval(timer);
  }, [looking, flow]);

  const zoomTo = (value: number) => {
    if (zoom === null) return;
    setZoom({ ...zoom, now: value });
    void camera.current?.setZoom(value);
    flow.reframed();
  };
  const copy = (text: string) => {
    setCopied("");
    void Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(
        () => setCopied("Copied."),
        () => setCopied("This phone wouldn't copy it. Press and hold the words above instead."),
      );
  };

  return (
    <div class={`bc-page${on ? " bc-running" : ""}`}>
      <TopBar says={on ? "" : "This is the camera"} />
      {on ? (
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
      <BenchStage view={view} video={video} picture={picture} onTouch={(at) => void flow.touch(at)}>
        {zoom !== null && looking ? (
          <label class="bc-zoom">
            <span>Zoom</span>
            <input type="range" min={zoom.least} max={zoom.most} step={zoom.step} value={zoom.now} onInput={(event) => zoomTo(Number(event.currentTarget.value))} />
          </label>
        ) : null}
      </BenchStage>
      <section class="bc-panel" aria-label="What to do next">
        <FlowPanel view={view} copied={copied} act={{ ...flow, onStart: () => void start(), onCopy: copy }} />
        {on ? null : (
          <button type="button" class="bc-button bl-other" onClick={onLeave}>
            Back to the choice
          </button>
        )}
      </section>
    </div>
  );
}
