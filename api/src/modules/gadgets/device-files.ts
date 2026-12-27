import { cameraFile } from "./camera-file.js";
import { handheldFile } from "./handheld-file.js";
import type { SetupAsk } from "./pico-setup.js";
import type { PicoKind } from "./pico.js";

export type DeviceMore = { id: string; hub: string; server: string; token: string; root: string };
export type DeviceFile = { name: string; onlyAddress?: true; text: (ask: SetupAsk, more: DeviceMore) => string };

export const deviceFiles: Readonly<Partial<Record<PicoKind, DeviceFile>>> = { camera: cameraFile, handheld: handheldFile };
