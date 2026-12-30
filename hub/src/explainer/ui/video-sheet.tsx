import { useEffect, useRef, useState } from "preact/hooks";
import type { Film } from "../film.js";
import { canSave, type CanSave, type Saved } from "../save-video.js";
import type { Screen } from "../screen.js";
import { shoot, video } from "../shoot.js";
import type { Clips } from "../voice-player.js";
import { clock } from "./controls.js";
import { Sheet } from "./sheets.js";

export type VideoProps = { film: Film; screen: Screen; clips: Clips; voice: boolean; words: boolean; onShot: () => void; onClose: () => void };

export const fileName = (name: string): string => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "explainer"}.mp4`;
const small = { width: 1280, height: 720, fps: 30 };

export function VideoSheet({ film, screen, clips, voice, words, onShot, onClose }: VideoProps) {
  const [can, setCan] = useState<CanSave | null>(null);
  const [size, setSize] = useState({ width: video.width, height: video.height, fps: video.fps });
  const [going, setGoing] = useState<{ done: number; all: number; from: number } | null>(null);
  const [made, setMade] = useState<{ saved: Saved; url: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => {
    void (async () => {
      const full = await canSave(video.width, video.height, video.fps);
      if (full.ok) return setCan(full);
      const less = await canSave(small.width, small.height, small.fps);
      if (less.ok) setSize(small);
      setCan(less.ok ? less : full);
    })();
    return () => stop.current?.abort();
  }, []);
  useEffect(() => () => (made === null ? undefined : URL.revokeObjectURL(made.url)), [made]);

  const start = async () => {
    const drawn = document.querySelector<HTMLCanvasElement>(".xp-canvas");
    const over = document.querySelector<HTMLCanvasElement>(".xp-over");
    if (drawn === null || over === null) return;
    const control = new AbortController();
    stop.current = control;
    setProblem(null);
    const from = performance.now();
    setGoing({ done: 0, all: 1, from });
    const done = await shoot({ film, screen, clips, voice, words, size, stop: control.signal, progress: (at, all) => setGoing({ done: at, all, from }) }, drawn, over).catch((error: unknown) => ({ problem: error instanceof Error ? error.message : "The film couldn't be made." }));
    onShot();
    setGoing(null);
    if ("problem" in done) return setProblem(done.problem);
    setMade({ saved: done, url: URL.createObjectURL(done.blob) });
  };
  const voiced = voice && Object.keys(clips).length > 0;
  const share = going === null ? 0 : going.done / Math.max(1, going.all);
  const left = going === null || going.done < 8 ? null : ((performance.now() - going.from) / 1000 / going.done) * (going.all - going.done);

  return (
    <Sheet title="Save it as a video" onClose={onClose}>
      {can === null ? (
        <p class="xp-note" role="status">
          Checking what this browser can do…
        </p>
      ) : (
        <p class="xp-note">{can.ok && !voiced ? `This makes a ${size.width} by ${size.height} MP4 film.` : can.words}</p>
      )}
      {can?.ok === true && made === null ? (
        <>
          <p class="xp-note">
            {clock(film.total)} long, {size.height}p, {words ? "with the words underneath" : "without the words"}
            {voiced ? " and Jarvis's voice" : ", silent"}. It's drawn a frame at a time, so a slow device takes longer and the film is just as smooth. It stays on this device.
          </p>
          {going === null ? (
            <button type="button" class="xp-pill xp-main" onClick={() => void start()}>
              Make the video
            </button>
          ) : (
            <div class="xp-going" role="status">
              <progress class="xp-progress" max={1} value={share}></progress>
              <p>
                {Math.floor(share * 100)} in a hundred{left === null ? "" : `, about ${left < 90 ? `${Math.max(1, Math.round(left / 10) * 10)} seconds` : `${Math.round(left / 60)} minutes`} left`}. Keep this page open.
              </p>
              <button type="button" class="xp-pill" onClick={() => stop.current?.abort()}>
                Stop
              </button>
            </div>
          )}
        </>
      ) : null}
      {problem === null ? null : (
        <p class="xp-problem" role="alert">
          {problem}
        </p>
      )}
      {made === null ? null : (
        <>
          <p role="status">
            Done: {Math.max(1, Math.round(made.saved.blob.size / 1e6))} MB, made in {Math.max(1, Math.round(made.saved.ms / 60000))} {Math.round(made.saved.ms / 60000) > 1 ? "minutes" : "minute"}.
          </p>
          <a class="xp-pill xp-main" href={made.url} download={fileName(film.explanation.name)}>
            Save the film
          </a>
        </>
      )}
    </Sheet>
  );
}
