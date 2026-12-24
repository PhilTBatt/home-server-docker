import { createSpotifyAuth, type SpotifyLog, type SpotifySettings } from "./auth.js";
import { createSpotifyClient } from "./client.js";
import { createCovers } from "./covers.js";
import { createDip } from "./dip.js";
import type { SpotifyParts } from "./routes.js";

export function spotifyFor(settings: SpotifySettings, log: SpotifyLog, locked?: () => boolean): SpotifyParts {
  const auth = createSpotifyAuth({ settings, log });
  const covers = createCovers();
  const client = createSpotifyClient({ auth, log, covers });
  return { auth, client, covers, dip: createDip({ client, log, locked }) };
}
