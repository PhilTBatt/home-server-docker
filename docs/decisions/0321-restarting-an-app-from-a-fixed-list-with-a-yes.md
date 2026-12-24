# 0321. An app on the server can be restarted by asking, from a fixed list and with a yes

- Date: 2026-12-23
- Status: proposed

## Context
The wall says when an app has stopped, and Phil then has to open a laptop and type a command to start it again. He asked for "restart them" to work. Nothing can do that today: no container has the Docker socket (record 0073), and the runner's jobs rebuild the API, run tests and pull images. This is a new thing the outside of Docker does on a request from inside it, so it needs its own decision.

## Options considered
- Give the API the Docker socket: it would be as powerful as root for the sake of one command. Discarded, as in 0073.
- `docker compose up -d <app>`: also starts an app whose container is gone, but it recreates one whose settings or image have changed, so a restart could quietly become an update. Discarded.
- One job that takes the app's name as an argument: a name from a request on a command line. Discarded.
- Restart whatever is down by itself: Docker already does that (`restart: unless-stopped`), so an app that stays down is one a person should look at. Discarded.
- A job per app, from a list written in the runner's script: chosen.

## Decision
The runner takes `restart-<service>` for eleven services named in `host/runner.sh`. The name is compared with the list and the list's own copy is used, so nothing from the request reaches the command, which is `docker compose restart <service>` with a time limit and nothing else. The hub, its front door, the DNS and everything of Jarvis's aren't on it: restarting those can cut off the way back.

The hub asks through `POST /restart`, which takes only the hub's token and Jarvis's, never the wall's or the phone's login, and is refused in guest mode and lockdown, checked again before each app when there are several. Jarvis and Claude Code ask for a yes every time, once for the lot, with each app named from a fixed list. It needs `CHORES=on`, and `JARVIS_HUB_ACTIONS=on` for Jarvis; it has no switch of its own, since those two already say the same thing.

The runner is installed by hand, so the hub can't assume it knows the job. It writes a small file saying what it can restart, and until the hub has read one that's newer than any refusal, it says restarting isn't set up yet and no page offers it.

## Confidence and the case against
Fairly confident. The strongest case against: anyone who can write to `chores/requests`, which the API's container can, can now stop a film or a download by restarting it, without the yes. That's a nuisance and not a loss, it's logged, and the same container can already restart the API and rebuild it. A second point: a restart can hide a fault that a look at the logs would have found. The tool tells Claude to read what became of it and never to say an app is back before it is.

## Consequences
- A new container has to be put on the list or named as one that's never restarted, or the runner's test fails.
- An app whose container was removed isn't brought back this way.
- Nothing works until the new runner is installed, once, by hand.
