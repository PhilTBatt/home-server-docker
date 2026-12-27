import { cameraChoices, cameraWords, cantStartWords } from "../../hands-page.js";
import { cameraRefusedWords, noCameraWords } from "./page-words.js";

export type Zoom = { least: number; most: number; step: number; now: number };
export type Choice = { id: string; label: string };
export type Camera = {
  width: number;
  height: number;
  zoom: Zoom | null;
  torch: boolean;
  choices: Choice[];
  using: string;
  setZoom: (value: number) => Promise<void>;
  setTorch: (on: boolean) => Promise<boolean>;
  close: () => void;
};
export type Opened = { ok: true; camera: Camera } | { ok: false; words: string };

type MoreAbilities = MediaTrackCapabilities & { zoom?: { min?: number; max?: number; step?: number }; torch?: boolean; focusMode?: string[] };
type MoreSettings = MediaTrackSettings & { zoom?: number };

export const cameraKey = "bench-camera";

export function benchCameraAsked(id: string): MediaStreamConstraints {
  const size = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
  return { audio: false, video: id === "" ? { ...size, facingMode: { ideal: "environment" } } : { ...size, deviceId: { exact: id } } };
}

export function zoomOf(abilities: { zoom?: { min?: number; max?: number; step?: number } }, now: number | undefined): Zoom | null {
  const { min, max, step } = abilities.zoom ?? {};
  if (typeof min !== "number" || typeof max !== "number" || !(max > min)) return null;
  return { least: min, most: Math.min(max, min * 8), step: typeof step === "number" && step > 0 ? step : (max - min) / 50, now: typeof now === "number" ? now : min };
}

export function startingZoom(zoom: Zoom): number {
  return Math.min(zoom.most, Math.max(zoom.least, zoom.least < 1 ? 2 : zoom.least * 2));
}

export function cantOpen(): string {
  return cantStartWords(window.isSecureContext, typeof navigator.mediaDevices?.getUserMedia === "function");
}

function release(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

async function asked(id: string): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia(benchCameraAsked(id));
  } catch (error) {
    if (id === "" || !(error instanceof DOMException) || (error.name !== "OverconstrainedError" && error.name !== "NotFoundError")) throw error;
    return navigator.mediaDevices.getUserMedia(benchCameraAsked(""));
  }
}

const refusals: readonly string[] = ["NotAllowedError", "SecurityError"];

export async function openCamera(video: HTMLVideoElement, id: string, wanted: () => boolean, lost: () => void): Promise<Opened | null> {
  const cant = cantOpen();
  if (cant !== "") return { ok: false, words: cant };
  let stream: MediaStream;
  try {
    stream = await asked(id);
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    return { ok: false, words: refusals.includes(name) ? `${cameraRefusedWords} ${noCameraWords}` : cameraWords(name, window.location.hostname) };
  }
  if (!wanted()) {
    release(stream);
    return null;
  }
  const track = stream.getVideoTracks()[0];
  if (track === undefined) {
    release(stream);
    return { ok: false, words: cameraWords("NotFoundError", window.location.hostname) };
  }
  let open = true;
  track.addEventListener("ended", () => {
    if (open) lost();
  });
  const close = () => {
    open = false;
    release(stream);
    video.pause();
    video.srcObject = null;
  };
  video.srcObject = stream;
  await video.play().catch(() => undefined);
  if (!wanted()) {
    close();
    return null;
  }
  const abilities = (typeof track.getCapabilities === "function" ? track.getCapabilities() : {}) as MoreAbilities;
  const settings = track.getSettings() as MoreSettings;
  const apply = (extra: Record<string, unknown>): Promise<void> => track.applyConstraints({ advanced: [extra as MediaTrackConstraintSet] });
  if (abilities.focusMode?.includes("continuous") === true) await apply({ focusMode: "continuous" }).catch(() => undefined);
  const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  const offered = zoomOf(abilities, settings.zoom);
  const zoom = offered === null ? null : { ...offered, now: startingZoom(offered) };
  if (zoom !== null) await apply({ zoom: zoom.now }).catch(() => undefined);
  if (!wanted()) {
    close();
    return null;
  }
  return {
    ok: true,
    camera: {
      width: video.videoWidth,
      height: video.videoHeight,
      zoom,
      torch: abilities.torch === true,
      choices: cameraChoices(devices),
      using: settings.deviceId ?? "",
      setZoom: (value) => apply({ zoom: value }).catch(() => undefined),
      setTorch: async (on) => {
        try {
          await apply({ torch: on });
          return on;
        } catch {
          return false;
        }
      },
      close,
    },
  };
}
