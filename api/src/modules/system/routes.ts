import { readFile, statfs } from "node:fs/promises";
import { keptWarm } from "../../warm.js";
import { freemem, totalmem, uptime } from "node:os";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import type { Config } from "../../config.js";
import { findProblems, type Problem, type Status } from "./alerts.js";
import { backupView, readBackupState } from "./backup.js";
import { runDoctor, type DoctorSources } from "./doctor.js";

const reconnectLog = "/var/log/wifi-watchdog/reconnects.log";

type Reconnect = {
  time: string;
  message: string;
};

export function reconnectTimes(text: string): string[] {
  return text.split("\n").flatMap((line) => (line === "" ? [] : [line.slice(0, line.indexOf(" "))]));
}

export function parseReconnects(text: string) {
  const reconnects: Reconnect[] = text
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const space = line.indexOf(" ");
      return { time: line.slice(0, space), message: line.slice(space + 1) };
    });
  return { total: reconnects.length, recent: reconnects.slice(-20).reverse() };
}

async function readReconnectLog() {
  return readFile(reconnectLog, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") {
      return "";
    }
    throw error;
  });
}

export async function readStatus(): Promise<Status> {
  const disk = await statfs("/");
  return {
    uptimeSeconds: Math.round(uptime()),
    memoryTotalMB: Math.round(totalmem() / 1024 ** 2),
    memoryAvailableMB: Math.round(freemem() / 1024 ** 2),
    diskTotalGB: Math.round((disk.blocks * disk.bsize) / 1024 ** 3),
    diskAvailableGB: Math.round((disk.bavail * disk.bsize) / 1024 ** 3),
  };
}

export async function currentProblems(backupDir?: string, more: Problem[] = [], readLog: () => Promise<string> = readReconnectLog) {
  const status = await readStatus();
  const reconnects = reconnectTimes(await readLog());
  const backup = await readBackupState(backupDir).catch(() => null);
  const problems = findProblems(
    status,
    reconnects,
    backup?.lastRun ?? null,
    new Date(),
  );
  return [...problems, ...more];
}

export function doctorReads(backupDir?: string, moreProblems?: () => Problem[]) {
  return {
    problems: () => currentProblems(backupDir, moreProblems?.()),
    status: readStatus,
    backup: () => readBackupState(backupDir),
  };
}

export const doctorWarm = { everyMs: 60_000, leadMs: 4_000, goodMs: 10_000 };

export const hiddenExpiry = "Something on the expiring list";

export function answered(doctor: DoctorSources): { sources: DoctorSources; whole: () => boolean } {
  let asked = 0;
  let good = 0;
  const counted = <A extends unknown[], T>(ask: (...args: A) => Promise<T>) => async (...args: A): Promise<T> => {
    asked++;
    const value = await ask(...args);
    good++;
    return value;
  };
  const { expiries } = doctor;
  return {
    sources: { ...doctor, downloads: counted(doctor.downloads), library: counted(doctor.library), inbox: counted(doctor.inbox), trains: counted(doctor.trains), ...(expiries === undefined ? {} : { expiries: counted(expiries) }) },
    whole: () => good === asked,
  };
}

export function withoutNames(doctor: DoctorSources): DoctorSources {
  const { expiries } = doctor;
  return expiries === undefined ? doctor : { ...doctor, expiries: async (now) => (await expiries(now)).map((item) => ({ ...item, name: hiddenExpiry })) };
}

export const system: FastifyPluginAsync<Pick<Config, "features"> & { guest?: (request: FastifyRequest) => boolean; backupDir?: string; moreProblems?: () => Problem[]; doctor?: DoctorSources; now?: () => Date; backupStaleDays?: number }> = async (app, options) => {
  app.get("/wifi-reconnects", async () => {
    return parseReconnects(await readReconnectLog());
  });

  app.get("/status", async () => {
    return readStatus();
  });

  app.get("/alerts", async () => {
    const problems = await currentProblems(options.backupDir, options.moreProblems?.());
    return { ok: problems.length === 0, problems };
  });

  app.get("/features", async () => {
    return options.features;
  });

  app.get("/backup", async () => {
    return backupView(await readBackupState(options.backupDir), options.backupStaleDays, options.now?.() ?? new Date());
  });

  const doctor = options.doctor;
  const warmDoctor = doctor === undefined ? undefined : keptWarm(async () => {
    const { sources, whole } = answered(doctor);
    const report = await runDoctor(options.features, sources, doctorReads(options.backupDir, options.moreProblems), options.now?.() ?? new Date());
    return { report, whole: whole() };
  }, doctorWarm, Date.now, (made) => made.whole);
  let wasLocked = doctor?.locked?.() === true;

  app.get("/doctor", async (request, reply) => {
    if (options.doctor === undefined) return reply.code(404).send({ error: "The server doctor isn't set up" });
    if (warmDoctor !== undefined && options.guest?.(request) !== true) {
      const locked = doctor?.locked?.() === true;
      if (locked !== wasLocked) warmDoctor.forget();
      wasLocked = locked;
      return (await warmDoctor.get()).report;
    }
    return runDoctor(options.features, options.guest?.(request) === true ? withoutNames(options.doctor) : options.doctor, doctorReads(options.backupDir, options.moreProblems), options.now?.() ?? new Date());
  });
};