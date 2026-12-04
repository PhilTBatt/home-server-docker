# 0118. The hub runs the tests every night

- Date: 2026-11-29
- Status: accepted; the test containers get only tracked files through stdin, with nothing mounted (0187)

## Context
Phil wants to know each morning whether everything still passes, without asking. The `run-tests` dev chore (record 0073) already runs the API's, the MCP server's, Jarvis's and ears's suites in throwaway containers on the host, but only when someone asks, and record 0073 says each chore needs his yes first. Running it every night is the hub starting a chore by itself, with nobody asked, and a chore runs through the host runner, which is as powerful as root. So it gets a record.

## Options considered
Who starts it:
- **A systemd timer on the host writing a request file**: not chosen. It would need a second writer of `chores/requests/` besides the API, and its result would have no one to read it, tell the phone or show it.
- **The API, at a fixed London time, asking for `run-tests` like any other request**: chosen (`api/src/modules/chores/nightly.ts`). Nothing new reaches the host: the request is the same one-line file naming a job already on the runner's list, so the runner's own checks and limits are unchanged, and the runner still runs nothing from the request.

When: 04:00 London unless `NIGHTLY_TESTS_AT` says (any 24-hour time), Phil's pick. It starts within the hour after that time; if another chore holds the runner it tries again every 30 seconds and, after the hour, the night is missed as `busy`. The backup timer is at 03:30 and the digest at 04:40; the tests take up to 40 minutes, so they may overlap the digest on a slow night.

What's kept: one file, `api/data/nightly-tests.json` (mode 600): the night's London day, the chore's id, its state, which suites failed (fixed ids), whether it timed out, why it was missed (fixed words) and whether the phone was told. A restart follows the saved id and never asks twice in a night. Never output: the counts stay in the chore's own result.

Telling Phil:
- **Urgent, through bedtime**: not chosen (Phil: not urgent).
- **One alert that isn't urgent, through `sendToNtfy`**: chosen. Batching (record 0115) and bedtime (record 0068) hold it, so at 04:00 it waits until bedtime ends. Only a failed or missed night sends anything; it names the failing suites in fixed words and never a test's name or output. A send ntfy didn't take is tried again every 30 seconds.

Where it shows: the phone's Good morning card (a second line, only with it on) and the code page (a first pill, only with it on), each saying every suite passed or naming the one that failed; `GET /chores/nightly` (the hub's token, never the wall's), MCP `get_nightly_tests` and Jarvis's hub tool of the same name. The wall's morning board isn't changed: the wall's picture of the morning carries only the phase, the time and any snooze (record 0096).

## Decision
With `NIGHTLY_TESTS=on` (off by default, needs `CHORES=on` and `NTFY_TOPIC`; not a switch chore), the API asks the host runner for `run-tests` once a night at 04:00 London, follows the result, keeps one small file, and sends Phil's phone one alert that isn't urgent when a suite fails or the tests didn't run.

## Confidence and the case against
High that nothing changes with it off, and that the runner's reach is unchanged; medium on the missed cases, which are tested with a real chores folder but not with systemd on the server.

The case against:
- **A chore with no yes.** Record 0073 asked for a yes for every chore. This one is a fixed job at a fixed time, and only `run-tests`; anything else run by the clock needs its own decision.
- **`npm ci` runs other people's install scripts every night, with the internet**, inside the throwaway containers. That was true of every `run-tests`, but it's now nightly and unwatched. The containers get no secrets, `.env` or data (record 0073).
- **Load on an 8 GB laptop at 04:00**, near the backup and the digest. A slow night can run out of time and is reported as failed, out of time.
- **The runner must be installed.** Without `home-hub-runner@<user>.path` enabled, every night is missed as `runner`, and the phone says so each morning.

## Consequences
- With it off, nothing is asked, read or written; `GET /chores/nightly` is a 404, and the morning card and the code page are as before.
- Logs hold the day, the id, the state, counts and fixed words only.
- A second job run by the clock, or a change to which job this runs, needs its own decision.
