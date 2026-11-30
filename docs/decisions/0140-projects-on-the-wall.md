# 0140. Projects on the wall

- Date: 2026-11-29
- Status: accepted

## Context
Phil asked for "show me my projects": for each of his projects, the last commit, the days worked this month, open to-dos, test results and his next step, on the wall and, in patch 107, in the hub app. The GitHub page (record 0110) already reads his GitHub with a fine-grained read-only token, but that token is made with Metadata, Pull requests and Actions only, "never Contents", and none of its calls reads commits, files or issues. Commits and a `TODO.md` need Contents, and issues need Issues, so following projects needs a token that can read code. The next step is Phil's own words, which the hub would keep for the first time.

## Options considered
Chosen by Phil:
- **Which repos**: a list in `api/.env`, `PROJECTS=owner/repo,...` (names never in the repo).
- **To-dos**: a `TODO.md` if the repo has one, else its open GitHub issues.
- **Tests**: only when the repo runs GitHub Actions.
- **The next step**: Phil types it in the app, and it's kept on the server.

The token:
- **Reuse the GitHub page's `GITHUB_TOKEN`, with Contents and Issues added**: not chosen. It covers all of Phil's repos, so adding Contents would let it read the code of every one of them, and it would break record 0110's "never Contents" rule.
- **A separate token, `PROJECTS_GITHUB_TOKEN`, limited to the listed repos (Metadata, Contents, Issues and Actions, all read-only)**: chosen by Phil (29 Nov). Only the project repos' code is readable with it, and `GITHUB_TOKEN` stays as record 0110 made it. The cost is a second secret to make and renew.
- **Avoid Contents**: not possible. The commit list and a file's contents both need it on GitHub's fine-grained tokens (checked on docs.github.com, November 2026).

Claude's picks, each easy to change:
- **No new switch**: empty `PROJECTS` is off, and its token isn't read. It doesn't need `GITHUB`; the API refuses to start with `PROJECTS` set and no valid `PROJECTS_GITHUB_TOKEN`.
- **Every 30 minutes on a timer**, never per request, the last good read kept on disk with GitHub's waits, as the GitHub page does. At most 7 calls a project, about 42 a round for 6.
- **Days worked** are London days with a commit on the main branch, by author time.
- **`TODO.md`**: open checkboxes, or list items when it has no checkboxes; code blocks skipped. Up to 20 kept.
- **The next step**: `PUT /projects/<owner>/<repo>/next`, the hub's token only, never the wall's, up to 200 characters (code points) once tidied to one line, in `api/data/projects/next.json` (mode 600). Jarvis and Claude Code only read it.
- **Guest mode**: private projects lose their names, commit messages and to-dos, and every next step is hidden; the page belongs on `WALL_PRIVATE_PAGES`. A page read just before the wall turns to guest mode is blanked the same way at once, by the wall's own picture. `GET /projects` in guest mode leaves private projects out and hides every next step, and a private project's own read is refused (403).

## Decision
With repos in `PROJECTS`, the hub reads each project's commits, `TODO.md` or issues and latest Actions run from GitHub every 30 minutes with its own read-only `PROJECTS_GITHUB_TOKEN`, limited to those repos, keeps Phil's typed next step on the server, and shows them on the wall's "Your projects" page, at `GET /projects` and through `get_projects`. It never writes to GitHub.

## Confidence and the case against
Medium. The reading is tested against stand-in servers built from GitHub's documented answers; Phil's real repos are checked when it's switched on.

The case against:
- **A token that can read code lives in `api/.env`.** With Contents, `PROJECTS_GITHUB_TOKEN` can read every file in the repos it covers, private ones included. If the API were broken into, whoever did it could read those repos' code. It's read-only, limited to the project repos, never logged, and can be revoked on github.com at any time.
- **Two GitHub secrets to keep.** Each expires on its own; an expired one shows on its own page as GitHub refusing the token.
- **Untrusted words.** Commit messages, `TODO.md` lines and issue titles reach the wall, the app and Claude's context, and anyone can open an issue on a public repo. They're tidied, cut and labelled untrusted, which lowers that risk without removing it.
- **Phil's words kept on the server.** The next steps are a new file of his own text. It's mode 600, never logged and hidden in guest mode, but it is in the backups with the rest of `api/data`.
- **Days can be off.** Work on other branches isn't counted, and over 200 commits in a month can undercount.

## Consequences
- The wall shows his projects, and patch 107's app pages read the same module, including the next step's write route.
- `PROJECTS_GITHUB_TOKEN` is a new secret, made as the README says; `GITHUB_TOKEN` is unchanged and still never has Contents.
- Any write to GitHub (issues, commits, edits), a write tool for Jarvis or Claude Code, or reading other people's repos needs its own record.
