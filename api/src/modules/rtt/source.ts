import { createRttClient, reserved, type RttClient, type RttClientOptions } from "./client.js";
import type { RttSettings } from "./settings.js";
import { createRttStandIn } from "./stand-in.js";

export function rttClientFor(settings: RttSettings, options: RttClientOptions = {}): RttClient {
  return createRttClient(settings, { ...options, fetcher: settings.standIn ? createRttStandIn(options.now) : options.fetcher });
}

export function explorerClientFor(settings: RttSettings, options: RttClientOptions = {}): RttClient {
  return reserved(rttClientFor(settings, options), "page");
}
