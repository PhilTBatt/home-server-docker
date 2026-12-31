# @@RECORD:memory-split@@. Measuring what uses the memory and the disk

- Date: 2026-12-31
- Status: accepted

## Context
Phil wants the memory and the disk split up by what uses them, on the phone and on the wall. The hub reads both totals itself, but not the parts: memory by container came only from Beszel, whose login isn't set, and nothing measured the disk by part. The API has no Docker access and sees few of the server's folders. The runner outside Docker (record 0073) has both, and is as powerful as root because its user is in the `docker` group, so each new job on its list needs a decision.

## Options considered
- Two fixed jobs for the runner that only look: chosen. Nothing new is installed and no login is needed.
- Only Beszel's login: it gives memory by container but not the disk by folder, and needs an account made by hand. Not chosen on its own. The wall still uses it first where it's set.
- A Docker socket or the server's folders mounted into the API: a web page would then stand next to root. Not chosen.
- A timer that measures all day: `du` over a film library is work for an old laptop with nobody looking. Not chosen.

## Decision
- `memory-use` runs `docker stats --no-stream`. `disk-use` runs `docker system df` and `du` at the lowest priority on a fixed list of folders. Neither takes anything from its request but its name, and neither writes anything but its own result.
- Sizes and app names are kept, never a file's name. Links aren't followed and other disks aren't entered.
- The hub asks only while Health is open on a phone or the wall is on its Server page without Beszel's login, at most every 2 minutes for memory and every hour for the disk, or when "Measure again" is pressed. The wall asks for memory only.
- A chore asked for by hand goes before a measurement.
- `POST /chores/<job>` refuses both jobs. Guest mode and a lockdown measure nothing.
- No switch of its own: it needs `CHORES=on`, as every job of the runner's does.

## Confidence and the case against
Sure of what the jobs run and what they refuse, which tests hold, and both were run against a real Docker. Not measured on the server itself: how long `du` takes over its library is unknown, and 2 minutes is the limit.

The strongest case against: it puts two more jobs on a list that's as powerful as root, for a picture. They take no input and change nothing, so what's added is the risk of a mistake in the script, and the phone's login can now read which apps run and how big they are.

## Consequences
- Easier: seeing what filled the disk before clearing anything.
- Harder: the runner has to be installed again by hand once for this to work.
- Ruled out: clearing anything from this page. That would be a new job and a new decision.
