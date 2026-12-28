import { join } from "node:path";
import type { Config } from "../../config.js";
import type { EventSink } from "../events/feed.js";
import { sendToNtfy } from "../notify/notifier.js";
import { createEbaySource } from "./ebay.js";
import { createFeedSource } from "./feed.js";
import { createGuideBook, type GuideBook, type GuideLog } from "./guides.js";
import { isElectronics, loadSearches } from "./searches.js";
import type { Source } from "./source.js";
import { createStarBook, starsFile, type StarBook, type StarLog } from "./stars.js";
import { createStore } from "./store.js";
import { createDealWatcher, type DealWatcher } from "./watcher.js";

export const dealsDir = "/deals";

export function dealGuidesFor(config: Pick<Config, "features" | "deals">, dir = dealsDir, log?: GuideLog): GuideBook | undefined {
  return config.features.deals && config.deals.page === true ? createGuideBook(join(dir, "guides.json"), log) : undefined;
}

export function dealStarsFor(config: Pick<Config, "features">, dir = dealsDir, log?: StarLog): StarBook | undefined {
  return config.features.deals ? createStarBook(join(dir, starsFile), log) : undefined;
}

export function dealWatcherFor(config: Pick<Config, "deals" | "ntfyTopic">, dir = dealsDir, events?: EventSink, guides?: GuideBook): DealWatcher {
  const sources: Record<string, Source> = {
    ebay: createEbaySource({
      clientId: config.deals.ebayClientId,
      clientSecret: config.deals.ebayClientSecret,
      environment: config.deals.ebayEnvironment,
    }),
    hotukdeals: createFeedSource(),
  };
  return createDealWatcher({
    loadSearches: async () => {
      const list = await loadSearches(join(dir, "searches.json"), Object.keys(sources));
      if (guides !== undefined && list.leftOut.length === 0) await guides.note(list.searches.filter((search) => !isElectronics(search)), new Date()).catch(() => undefined);
      return list;
    },
    sources,
    store: createStore(join(dir, "state.json"), config.deals.seen === "disk"),
    notify: (notification) => sendToNtfy(config.ntfyTopic, notification),
    sandbox: config.deals.ebayEnvironment === "sandbox",
    events,
  });
}