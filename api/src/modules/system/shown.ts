import type { Config, Features } from "../../config.js";

export type ShownFeatures = Features & { loginSessions?: true; imageUpdates?: true; deck?: true; explain?: true };

export function featuresShown(config: Config, loginSessions: boolean): ShownFeatures {
  return { ...config.features, ...(loginSessions ? { loginSessions: true as const } : {}), ...(config.updateWatch?.on === true ? { imageUpdates: true as const } : {}), ...(config.deck !== undefined ? { deck: true as const } : {}), ...(config.explain?.on === true ? { explain: true as const } : {}) };
}
