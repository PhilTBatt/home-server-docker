# 0192. The lab checks its walls before it runs anything

- Date: 2026-12-02
- Status: accepted

## Context
Records 0159, 0160 and 0161 accept the docker group on the lab (root, in effect) because the lab "holds nothing real and can't reach the server or his phone". The 2 Dec review of patches 111 to 156 (HOST-1, HOST-2, HOST-4) found that nothing in code makes that true:
- `host/lab-try.sh`, `host/lab-ai.sh` and `host/overnight.sh` checked the marker and the real server's files, but never that the lab's firewall (`lab_guard`) was loaded or its Tailscale tag applied.
- `host/lab-try.sh` and `host/lab-ai.sh` had none of overnight's "no way to write to GitHub" checks, and ran the patches' host tests and the `perf=` kit with the whole environment and the terminal. The review reproduced a patch's host test receiving `SSH_AUTH_SOCK`, `GH_TOKEN` and `GIT_ASKPASS`.
- A kit's case could bring its own `.claude/settings.json` (hooks, an `env` block), `CLAUDE.md` or `.mcp.json` into a skill run, and `claude -p` uses a folder's hooks and `env` block without asking (<https://code.claude.com/docs/en/permissions>, "What runs before you trust a folder").

## Options considered
- **Walls the lab can't take down: the router's guest Wi-Fi or a separate network** (the review's first choice): not done here. It's a router setting, and which router Phil has, and whether it offers either, isn't known. It stays the real fix, and the lab plan says so.
- **The lab user out of the docker group, with rootless Docker**: not done. The page rehearsals reach the container's own address from the host, which rootless networking doesn't allow, so `host/lab-try.sh` would need reworking, and the lab isn't built yet to try it on.
- **A check before anything runs, in all three scripts**: chosen. It refuses unless the `lab-guard` unit is running, Tailscale shows a tag on the lab, and the router (the default route's address) doesn't answer on ports 80 or 443. The same function is copied into the three scripts, because `host/overnight.sh` is installed on its own as `/usr/local/bin/home-hub-overnight`; a test checks the three copies stay the same.
- **Overnight's credential checks in lab-try and lab-ai too**: chosen, as one shared function, with VS Code's git handle (`VSCODE_GIT_IPC_HANDLE`) added to the list, since VS Code's terminal sets `GIT_ASKPASS` so that git can use VS Code's own GitHub sign-in. After the 2 Dec review of 191 to 194 (B5-10, B5-11) it also reads git's settings the way git does (every scope, includes and settings passed in the environment, so `GIT_CONFIG_COUNT` and `GIT_CONFIG_PARAMETERS` are refused too), refuses `GIT_SSH` and `GIT_SSH_COMMAND`, and in git's settings an extra header, an SSH command or an address rewritten to one holding a name or token (B6-7), looks where `XDG_CONFIG_HOME` and `GH_CONFIG_DIR` point, and refuses a folder whose git remote has a name or token in its address. An askpass that is `/bin/false` or `/usr/bin/false` is allowed, because overnight gives Claude exactly that, and refusing it stopped `home-hub-overnight test` (a bug older than this record).
- **Code from the patches and kits run with a clean environment**: chosen. The host tests and the `perf=` kit get only `HOME`, `PATH`, `LANG` and `USER`, in a session of their own (`setsid`), reading from `/dev/null`.
- **Kits**: a case whose files hold `.claude`, a `CLAUDE*.md` or `.mcp.json` is refused, as is a skill whose `SKILL.md` front matter sets `hooks` or has a top-level line that isn't a plain lower-case `key:` (so a quoted, escaped, `?`-led, flow-style or split key, which could spell `hooks` some other way, is refused too; the 2 Dec reviews, B5-14 and B6-6), whatever its line endings, a byte-order mark or a space after the opening `---`; a front matter indented as a whole, or a line starting with a tab, is refused too (B7-6). Every skill run passes `--settings '{"disableAllHooks": true}'`, which Claude Code's docs say must be on the command line, because a folder's own settings can turn hooks back on. Whether that flag also covers a skill's own hooks isn't confirmed (the docs describe it for settings files), which is why the front matter is checked too.

## Decision
All of the chosen ones, with no switch: they only refuse, and the lab isn't built yet, so nothing that works today changes. Also fixed: `host/lab-ai.sh`'s two `trap` lines named a `local` variable that was gone by the time the trap ran, so the temporary run folder was left in `/tmp` with an "unbound variable" error.

## Confidence and the case against
- High that a lab set up out of order (lab-try before step 3, the table gone after an upgrade, the tag never applied) is refused, and that a forwarded SSH agent or a token in the environment stops all three scripts.
- This doesn't stop a run that's already going. Code running as the lab user is root through Docker and can still delete `lab_guard` once it's started. The check catches mistakes, not a bad patch. Only the router's guest Wi-Fi, a separate network or rootless Docker would.
- The router check only works on a router with a web page on 80 or 443, which most home routers have. With `lab_guard`'s drop rule each port waits its full 3 seconds, so every start takes about 6 seconds longer. `HOME_HUB_LAB_ROUTER_PORTS` changes which ports are tried; it's there for the tests, it weakens the check if pointed at a closed port, and set to nothing it refuses rather than skipping the check.
- Any Tailscale tag counts, not the lab's own, since its name is yours to pick. The tag only matters because of the tailnet's policy, which no check on the lab can read (the 2 Dec review, B5-13).
- `tailscale status --json` is marked "format subject to change" in Tailscale's docs. The check looks for `"Tags":["tag:` once spaces are removed, and asks for no peers (`--peers=false`) so that another machine's tag doesn't count. That `--peers=false` leaves the peers out of the JSON too is from reading the CLI, not run here; the lab plan has a check for it.
- An SSH agent's socket in `/tmp` can still be found by anything running as the user, clean environment or not. The real answer is not forwarding the agent at all, which the lab plan now says.

- The two `trap` lines in `host/lab-ai.sh` are a separate bug fixed here because the patch was already changing that file and its tests (B5-16).

## Consequences
- Phil runs `host/lab-try.sh` and `host/lab-ai.sh` from a plain SSH session to the lab, without agent forwarding, and not from VS Code's terminal.
- A host test that needs another variable has to set it itself.
- Kits can't test a skill's hooks.
