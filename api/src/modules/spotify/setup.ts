import { createSpotifyAuth, type SpotifyLog, type SpotifySettings } from "./auth.js";
import { createSpotifyClient } from "./client.js";
import { createDip } from "./dip.js";
import type { SpotifyParts } from "./routes.js";

export function spotifyFor(settings: SpotifySettings, log: SpotifyLog, locked?: () => boolean): SpotifyParts {
  const auth = createSpotifyAuth({ settings, log });
  const client = createSpotifyClient({ auth, log });
  return { auth, client, dip: createDip({ client, log, locked }) };
}
