# 0116. The Beszel hub is pinned to the agent's version

- Date: 2026-11-29
- Status: accepted

## Context
Record 0088 pinned `beszel-agent` by version and digest and left the Beszel hub (`henrygd/beszel`) on `:latest`. Phil asked, 29 Nov, for the hub to be pinned too, to the agent's version, so a `docker compose pull` (or the `pull-images` chore) can't move the hub ahead of the agent or pull a bad image pushed under `latest`. The hub has no Docker socket and no host network, but it holds the agent's key and its page is on the server.

## Options considered
- **The tag and the digest, like the agent**: not chosen here. The digest has to be read from Docker Hub and checked with `docker pull` on the server, and this workspace can't pull. The steps have Phil read it and add it; the test already allows a digest.
- **The tag only, `0.21.2`**: chosen. It's the agent's version, and the newest Beszel release on 29 Nov (GitHub's releases page: v0.21.2, 12 Nov; Docker Hub lists the `0.21.2` tag for `henrygd/beszel`, pushed the same day).
- **Leave it on `latest`**: not chosen; Phil asked for the pin.

## Decision
`beszel` runs `henrygd/beszel:0.21.2`. `host/ports.test.sh` fails if the hub's version isn't the agent's.

## Confidence and the case against
Confident about the version. The case against: a tag alone can still be pushed over, so until the digest is added this guards against moving versions, not against a replaced image; and the hub no longer gets fixes by itself.

## Consequences
Updating Beszel means moving both lines together, by hand, and the test says so if only one moves. `pull-images` and Dependabot don't move either.
