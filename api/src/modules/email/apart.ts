import { Worker } from "node:worker_threads";
import { EmailShut } from "./opened.js";
import type { MailWords, RawMail } from "./types.js";
import type { EmailLog } from "./undo.js";
import { bytesIn, fetchParts, wordsGiven, type MailParts } from "./words.js";

export const apartMs = 5_000;
export const apartStartMs = 10_000;
export const apartIdleMs = 30_000;
export const apartAgainMs = 10 * 60_000;
export const apartMemoryMb = 256;
export const apartWatchMs = 100;
export const hereMostBytes = 256 * 1024;
export const apartFile = new URL("./apart-worker.js", import.meta.url);

export type ApartAsked = { id: number; given: MailParts };
export type ApartAnswer = "ready" | { id: number; words: MailWords | null };
export type Apart = {
  read(given: MailParts, soon?: boolean): Promise<MailWords>;
  note(log: EmailLog): void;
  stop(): void;
  state(): "off" | "starting" | "idle" | "reading" | "here";
};

type Job = { given: MailParts; resolve(words: MailWords): void; reject(error: Error): void };
type Hand = { worker: Worker; ready: boolean; starting: NodeJS.Timeout };
type Reading = { id: number; job: Job; late: NodeJS.Timeout; watch: NodeJS.Timeout };

export function notRead(): MailWords {
  return { text: "", links: [], pictures: [], hiddenWords: 0, cut: true, attachments: 0, unreadable: true };
}

export function createApart(options: { file?: URL; ms?: number; startMs?: number; idleMs?: number; againMs?: number; now?: () => number } = {}): Apart {
  const now = options.now ?? (() => Date.now());
  let log: EmailLog = () => undefined;
  let hand: Hand | null = null;
  let queue: Job[] = [];
  let reading: Reading | null = null;
  let idle: NodeJS.Timeout | undefined;
  let hereUntil = 0;
  let hereNow = false;
  let ids = 0;

  function letGo(): void {
    clearTimeout(idle);
    if (hand === null) return;
    clearTimeout(hand.starting);
    const { worker } = hand;
    hand = null;
    void worker.terminate();
  }

  function unwatch(): void {
    clearTimeout(reading?.late);
    clearInterval(reading?.watch);
  }

  function settle(words: MailWords): void {
    if (reading === null) return;
    unwatch();
    const { job } = reading;
    reading = null;
    job.resolve(words);
  }

  function lost(why: string): void {
    log({ email: "not read", why, bytes: reading === null ? 0 : bytesIn(reading.job.given) }, "an email's words couldn't be read, so it goes by who sent it, its subject and its first words");
    settle(notRead());
  }

  function broke(why: string): void {
    letGo();
    lost(why);
    pump();
  }

  async function watch(mine: Hand, id: number): Promise<void> {
    const used = await mine.worker.getHeapStatistics().then((heap) => heap.used_heap_size, () => 0);
    if (hand === mine && reading?.id === id && used > apartMemoryMb * 1024 * 1024) broke("too much memory");
  }

  function noHand(): void {
    letGo();
    hereUntil = now() + (options.againMs ?? apartAgainMs);
    log({ email: "read here" }, "the part of the hub that reads emails by itself couldn't start, so only small ones are read for now");
    pump();
  }

  function told(mine: Hand, answer: ApartAnswer): void {
    if (hand !== mine) return;
    if (answer === "ready") {
      clearTimeout(mine.starting);
      mine.ready = true;
      mine.worker.unref();
    } else if (answer.id === reading?.id) {
      if (answer.words === null) lost("odd");
      else settle(answer.words);
    }
    pump();
  }

  function start(): void {
    let worker: Worker;
    try {
      worker = new Worker(options.file ?? apartFile, { env: {}, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: apartMemoryMb * 2 } });
    } catch {
      return noHand();
    }
    const mine: Hand = { worker, ready: false, starting: setTimeout(() => hand === mine && noHand(), options.startMs ?? apartStartMs) };
    hand = mine;
    const gone = () => {
      if (hand !== mine) return;
      if (!mine.ready) noHand();
      else if (reading !== null) broke("broke");
      else letGo();
    };
    worker.on("message", (answer: ApartAnswer) => told(mine, answer));
    worker.on("error", gone);
    worker.on("exit", gone);
  }

  async function readHere(): Promise<void> {
    if (hereNow) return;
    hereNow = true;
    for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
      job.resolve(bytesIn(job.given) > hereMostBytes ? notRead() : await wordsGiven(job.given).catch(notRead));
      await new Promise((resolve) => setImmediate(resolve));
    }
    hereNow = false;
  }

  function pump(): void {
    if (reading !== null) return;
    if (queue.length === 0) {
      if (hand?.ready !== true) return;
      hand.worker.unref();
      clearTimeout(idle);
      idle = setTimeout(letGo, options.idleMs ?? apartIdleMs).unref();
      return;
    }
    if (now() < hereUntil) return void readHere();
    if (hand === null) return start();
    if (!hand.ready) return;
    clearTimeout(idle);
    const job = queue.shift() as Job;
    ids += 1;
    const [mine, id] = [hand, ids];
    reading = { id, job, late: setTimeout(() => broke("too slow"), options.ms ?? apartMs), watch: setInterval(() => void watch(mine, id), apartWatchMs) };
    hand.worker.ref();
    hand.worker.postMessage({ id: ids, given: job.given } satisfies ApartAsked);
  }

  return {
    read(given, soon = false) {
      return new Promise((resolve, reject) => {
        if (soon) queue.unshift({ given, resolve, reject });
        else queue.push({ given, resolve, reject });
        pump();
      });
    },
    note(next) {
      log = next;
    },
    stop() {
      const dropped = [...(reading === null ? [] : [reading.job]), ...queue];
      unwatch();
      reading = null;
      queue = [];
      letGo();
      for (const job of dropped) job.reject(new EmailShut("the hub stopped reading while an email was being read"));
    },
    state: () => (now() < hereUntil ? "here" : hand === null ? "off" : !hand.ready ? "starting" : reading === null ? "idle" : "reading"),
  };
}

export const apart = createApart();

export async function wordsApart(raw: Pick<RawMail, "root">, part: (attachmentId: string) => Promise<Uint8Array | null>, soon = false, by: Pick<Apart, "read"> = apart): Promise<MailWords> {
  return by.read(await fetchParts(raw.root, part), soon);
}
