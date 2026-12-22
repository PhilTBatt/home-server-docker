export type Capability = "watch" | "light" | "control" | "speed" | "start";
export const capabilities: readonly Capability[] = ["watch", "light", "control", "speed", "start"];

export type CommandGroup = "pushing" | "info" | "system" | "print";
export type Command = { capability: Capability; group: CommandGroup; name: string; body(sequence: string): Record<string, unknown> };
export type Built = { ok: true; command: Command } | { ok: false; why: string };

export const speedLevels = { silent: 1, standard: 2, sport: 3, ludicrous: 4 } as const;
export type Speed = keyof typeof speedLevels;
export const speedNames: readonly Speed[] = ["silent", "standard", "sport", "ludicrous"];

export const mostPlate = 36;
export const mostFileName = 100;
export const mostTrays = 16;
export const sliced = ".gcode.3mf";
export const fileNamePattern = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

function command(capability: Capability, group: CommandGroup, name: string, rest: Record<string, unknown>): Command {
  return { capability, group, name, body: (sequence) => ({ [group]: { sequence_id: sequence, command: name, ...rest } }) };
}

export function pushAll(): Command {
  return command("watch", "pushing", "pushall", { version: 1, push_target: 1 });
}

export function getVersion(): Command {
  return command("watch", "info", "get_version", {});
}

export function light(on: boolean): Command {
  return command("light", "system", "ledctrl", { led_node: "chamber_light", led_mode: on ? "on" : "off", led_on_time: 500, led_off_time: 500, loop_times: 0, interval_time: 0 });
}

export function pause(): Command {
  return command("control", "print", "pause", { param: "" });
}

export function resume(): Command {
  return command("control", "print", "resume", { param: "" });
}

export function stop(): Command {
  return command("control", "print", "stop", { param: "" });
}

export function speed(level: unknown): Built {
  if (typeof level !== "string" || !speedNames.includes(level as Speed)) return { ok: false, why: "the speed is silent, standard, sport or ludicrous" };
  return { ok: true, command: command("speed", "print", "print_speed", { param: String(speedLevels[level as Speed]) }) };
}

export type ProjectFile = { file: unknown; plate: unknown; md5: unknown; useAms?: unknown; amsMapping?: unknown; bedLevelling?: unknown; flowCali?: unknown; timelapse?: unknown };

export function slicedFileName(file: unknown): string | null {
  if (typeof file !== "string" || file.length > mostFileName || !file.endsWith(sliced) || file.length === sliced.length) return null;
  if (!fileNamePattern.test(file) || file.includes("..")) return null;
  return file;
}

function yesOrNo(value: unknown, otherwise: boolean): boolean | null {
  if (value === undefined) return otherwise;
  return typeof value === "boolean" ? value : null;
}

export function projectFile(facts: ProjectFile): Built {
  const file = slicedFileName(facts.file);
  if (file === null) return { ok: false, why: `the file's name is letters, numbers, dots, dashes and underscores ending ${sliced}, ${mostFileName} characters at most` };
  if (typeof facts.plate !== "number" || !Number.isInteger(facts.plate) || facts.plate < 1 || facts.plate > mostPlate) return { ok: false, why: `the plate is a whole number from 1 to ${mostPlate}` };
  if (typeof facts.md5 !== "string" || !/^[0-9A-Fa-f]{32}$/.test(facts.md5)) return { ok: false, why: "the plate's checksum is 32 hex characters" };
  const useAms = yesOrNo(facts.useAms, false);
  const bedLevelling = yesOrNo(facts.bedLevelling, true);
  const flowCali = yesOrNo(facts.flowCali, false);
  const timelapse = yesOrNo(facts.timelapse, false);
  if (useAms === null || bedLevelling === null || flowCali === null || timelapse === null) return { ok: false, why: "each choice is true or false" };
  const mapping = facts.amsMapping ?? (useAms ? [0] : []);
  if (!Array.isArray(mapping) || mapping.length > mostTrays || mapping.some((tray) => typeof tray !== "number" || !Number.isInteger(tray) || tray < -1 || tray >= mostTrays)) return { ok: false, why: `the tray for each filament is a whole number from -1 to ${mostTrays - 1}, ${mostTrays} at most` };
  if (useAms && mapping.length === 0) return { ok: false, why: "a print from the AMS names a tray for each filament" };
  return {
    ok: true,
    command: command("start", "print", "project_file", {
      param: `Metadata/plate_${facts.plate}.gcode`,
      project_id: "0",
      profile_id: "0",
      task_id: "0",
      subtask_id: "0",
      subtask_name: file.slice(0, -sliced.length),
      file: "",
      url: `ftp:///${file}`,
      md5: facts.md5.toUpperCase(),
      timelapse,
      bed_type: "auto",
      bed_levelling: bedLevelling,
      flow_cali: flowCali,
      vibration_cali: false,
      layer_inspect: false,
      ams_mapping: [...mapping],
      use_ams: useAms,
    }),
  };
}
