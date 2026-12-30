import type { VNode } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { p } from "./shape.js";

export type Room = { wide: number; tall: number; signal: AbortSignal; canvas: () => HTMLCanvasElement };
export type Picture = HTMLCanvasElement | VNode | null;
export type ReadThumb<Thing> = (id: string, signal: AbortSignal) => Promise<Thing | null> | Thing | null;
export type DrawThumb<Thing> = (thing: Thing, room: Room) => Promise<Picture> | Picture;
export type Thumbs = { kept: (id: string, rev: number, big: boolean) => Picture; want: (id: string, rev: number, big: boolean, done: (picture: Picture) => void) => () => void; stop: () => void };

type Job = { key: string; id: string; big: boolean; askers: Set<(picture: Picture) => void>; stop: AbortController };

export const atOnce = 2;
export const mostKept = 60;
export const mostBig = 6;
const small = [320, 240] as const;
const large = [960, 720] as const;

export function createThumbs<Thing>(read: ReadThumb<Thing>, draw: DrawThumb<Thing>, breath: () => Promise<unknown> = () => new Promise((resolve) => setTimeout(resolve, 0))): Thumbs {
  const done = new Map<string, { id: string; big: boolean; picture: Exclude<Picture, null> }>();
  const waiting: Job[] = [];
  const going = new Set<Job>();
  const keyOf = (id: string, rev: number, big: boolean) => `${big ? "big" : "small"} ${rev} ${id}`;
  const keep = (job: Job, picture: Exclude<Picture, null>) => {
    for (const [key, one] of done) if (one.id === job.id && one.big === job.big) done.delete(key);
    done.set(job.key, { id: job.id, big: job.big, picture });
    const big = [...done].filter(([, one]) => one.big);
    for (const [key] of big.slice(0, Math.max(0, big.length - mostBig))) done.delete(key);
    for (const key of done.keys()) if (done.size > mostKept) done.delete(key);
  };
  const work = async (job: Job): Promise<Picture> => {
    const { signal } = job.stop;
    const thing = await read(job.id, signal);
    await breath();
    if (thing === null || signal.aborted) return null;
    const [wide, tall] = job.big ? large : small;
    return draw(thing, { wide, tall, signal, canvas: () => Object.assign(document.createElement("canvas"), { width: wide, height: tall }) });
  };
  const next = () => {
    while (going.size < atOnce && waiting.length > 0) {
      const job = waiting.shift() as Job;
      going.add(job);
      void work(job)
        .catch(() => null)
        .then((picture) => {
          if (!going.delete(job)) return;
          if (picture !== null) keep(job, picture);
          for (const tell of job.askers) tell(picture);
          next();
        });
    }
  };
  const drop = (job: Job) => {
    job.stop.abort();
    const at = waiting.indexOf(job);
    if (at >= 0) waiting.splice(at, 1);
    going.delete(job);
    next();
  };
  return {
    kept: (id, rev, big) => done.get(keyOf(id, rev, big))?.picture ?? null,
    want: (id, rev, big, tell) => {
      const key = keyOf(id, rev, big);
      let job = [...going, ...waiting].find((one) => one.key === key && !one.stop.signal.aborted);
      if (job === undefined) {
        job = { key, id, big, askers: new Set(), stop: new AbortController() };
        waiting.push(job);
      }
      const mine = job;
      mine.askers.add(tell);
      next();
      return () => {
        mine.askers.delete(tell);
        if (mine.askers.size === 0) drop(mine);
      };
    },
    stop: () => {
      for (const job of [...waiting, ...going]) drop(job);
    },
  };
}

export function useThumbs<Thing>(read: ReadThumb<Thing>, draw: DrawThumb<Thing>): Thumbs {
  const latest = useRef({ read, draw });
  latest.current = { read, draw };
  const [thumbs] = useState(() => createThumbs<Thing>((id, signal) => latest.current.read(id, signal), (thing, room) => latest.current.draw(thing, room)));
  useEffect(() => thumbs.stop, []);
  return thumbs;
}

const isCanvas = (picture: Picture): picture is HTMLCanvasElement => picture !== null && "getContext" in picture;

export function Thumb({ thumbs, id, rev, big = false }: { thumbs: Thumbs; id: string; rev: number; big?: boolean }) {
  const holder = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver !== "function");
  const [got, setGot] = useState<{ id: string; picture: Picture }>({ id, picture: null });
  const kept = thumbs.kept(id, rev, big);
  const picture = kept ?? (got.id === id ? got.picture : null);
  useEffect(() => {
    if (typeof IntersectionObserver !== "function" || holder.current === null) return undefined;
    const watch = new IntersectionObserver((entries) => setSeen(entries[entries.length - 1]?.isIntersecting === true));
    watch.observe(holder.current);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (kept !== null) setGot({ id, picture: kept });
    if (!seen || kept !== null) return undefined;
    return thumbs.want(id, rev, big, (made) => {
      if (made !== null) setGot({ id, picture: made });
    });
  }, [thumbs, seen, id, rev, big]);
  useLayoutEffect(() => {
    if (canvas.current === null || !isCanvas(picture)) return;
    canvas.current.width = picture.width;
    canvas.current.height = picture.height;
    canvas.current.getContext("2d")?.drawImage(picture, 0, 0);
  }, [picture]);
  return (
    <span ref={holder} class={`${p}-thumb`} aria-hidden="true">
      {isCanvas(picture) ? <canvas ref={canvas} class={`${p}-thumb-picture`}></canvas> : picture}
    </span>
  );
}
