# Batches and the patch script

`bash host/patches.sh` puts batches of patches in, in whatever order their zips arrived, and takes the last one back out. It replaces the apply script each chat used to write for its own batch (record 0263). It's run from `~/docker`, by you, over SSH, or from your phone with your fingerprint once you've paired it ("From your phone", below). Nothing else can run it: not Jarvis, not a chore.

## What a batch is
A zip in `~/docker/patches/` (git ignores the folder). It holds `batch.json` and the `.patch` files it names, all at the top level, and nothing else. A zip with a script, a folder, a link, a file outside its top level or a `.patch` its `batch.json` doesn't name is left out and named. No script in a zip is ever run and git applies the patches, but what the patches change is: the tests and settings check run from the changed copy, as you, before the question ("not a sandbox", below). Only put in zips from your own chats.

`batch.json`:

```json
{
  "format": 1,
  "name": "review-highs",
  "chat": "overnight 18 Dec",
  "base": { "commit": "<the commit it was made on>", "tree": "<that commit's tree>" },
  "needs": ["another-batch"],
  "records": ["why-the-lights"],
  "patches": [
    { "name": "cancel-that", "file": "01-cancel-that.patch", "subject": "cancel that leaves a reminder alone", "tree": "<the tree after this patch>", "touches": ["jarvis", "api"], "settings": ["JARVIS_REMINDERS"], "data": false }
  ]
}
```

- Names are lowercase letters, digits and dashes. A subject is one plain line with no number on it.
- `needs` names batches that must be in first. `touches` is one or more of `api`, `jarvis`, `mcp`, `hub`, `ears`, `host`, `compose`, `docs`. `settings` are names only, never values. `data: true` means the patch changes how saved data is written, so undo can't put that data back.
- `tree` is `git rev-parse 'HEAD^{tree}'` after that patch, in the chat's own copy.

## Numbers are given as a batch goes in
A patch has a name, not a number. When it goes in, its commit's subject becomes `NNN: subject`, with the next number after the highest in git's history. Wherever a patch's files need a number they don't have yet, they write a name:

- `@@PATCH:<name>@@`, with a patch's name in it, becomes that patch's number.
- `@@RECORD:<name>@@` becomes the next decision record number, four digits, in a file's text and in its name (`docs/decisions/@@RECORD:<name>@@-why-the-lights.md`).

A name can point at a patch or record in the same batch or in one that's already in (`api/data/patches/numbers.tsv` keeps them). A later patch in the batch can change a line an earlier one put a name in: its own names are filled in before it's applied. A name nothing has given a number leaves the batch out. A name that was in a file already is taken for an example and left alone. So two chats never claim the same range, and nothing is renumbered by hand.

## Building on by itself
For each waiting batch, in the order `needs` gives and then the order the zips arrived:

1. **It fits as it is.** The repo's tree is the one the batch was made on. Each patch is applied and its tree compared with the one the chat tested; a difference means the zip is damaged or was changed, and the batch is left out.
2. **Something else went in first.** Git replays each patch with a three-way merge. `jarvis/whats-new.md` and `.claude/rules/*.md` keep both sides' added lines (`merge=union` in `.gitattributes`), because nearly every patch adds a line to them. README is left out of that on purpose: its lines are whole paragraphs that patches edit in place, and keeping both sides of an edited paragraph would leave two versions of it without saying so.
3. **A real clash, or a test that fails once it's built on top.** Claude Code fits them together, in a copy, when you ran `apply` yourself (below). Three tries at most.
4. **Still not right.** The batch is left out, the ones that don't need it carry on, and it prints a line to paste into a chat. A batch that went on but fails a test is left out the same way, and the tests run again without it.

A batch that clashed is tried again whenever another one goes in during the same run, so a batch made on top of another needs no `needs` line to end up after it: it fails the first time round, the other goes in, and it then fits as it is.

### When Claude Code fits a clash together
Record 0292. Once nothing more goes on by itself, and only then, each batch that still clashes is given to Claude Code (`claude -p`, on your plan).

- **When:** from your own terminal only. With `--yes`, or an answer from a pipe, it's never started; `--fix` asks for it anyway and `--no-fix` turns it off. If Claude Code isn't installed, or is too old to have `--restricted`, the clash is left for a chat and it says so.
- **Where:** a plain copy of the files in the temporary folder, with no git, no settings files, no tool servers and no links, gone afterwards. It can read, search and edit there, and nothing else: no commands, no web, nothing outside the folder.
- **What it's told:** `host/patches-fix.md`, the files that clash, and the patch, as data.
- **What counts:** only a try that changed the files it was given and no others, left no conflict marked, added no test command to README, and wrote nothing that's in a settings file. Anything else is thrown away, and the next try is told why.
- **Never given to it:** a clash in `host/`, a compose file, a Dockerfile, a package file, `.claude/`, `CLAUDE.md` or anything else that runs outside the containers or decides what runs.
- **Stopping it:** Ctrl+C stops the script at once, with nothing changed. It gets at most 9 tries in one run, however many clashes there are.
- **A failing test** gets the same treatment when a batch had to be built on top: it's given the files those batches changed and what the test printed, and what it changes goes in as a patch of its own, "Claude Code fits the new patches to what went in before them". Then everything that changed is tested once more, and a test it changed is pointed out.
- **Before the question** it names the files it changed, says what it did, and gives the `git show` command to read it. Read it: the tests only catch what they cover.

All of it happens in a throwaway copy (a git worktree in `patches/`). Then, still in the copy, the settings files are checked (`host/settings-check.sh`), and the test suites for the folders that changed are run with README's own commands, with the changed `host/` scripts' tests. A changed `host/<name>.sh`, `host/<name>.mjs` or `host/<name>.py`, or a changed test of one, runs `bash host/<name>.test.sh` from the copy, when the copy has it; a host file with no test of that name runs none, and a test passes only if its last line ends `passed, 0 failed`. A batch that changes `host/patches.sh` runs `host/patches.test.sh` too, which takes a few minutes. If anything fails, nothing on the server has changed.

**A dropped download isn't a failed test** (patch 822). TypeScript and esbuild each come as a small package plus one made for the machine, and npm counts that second one as optional: if its download is dropped, `npm ci` leaves it out, says nothing and succeeds, and the suite then can't compile. That's what happened on 24 Dec, told as a test that failed. So:
- A suite that ends without counting a single test is run once more, since a test that really fails always gives a count. One that fails with a count is never run again, nor one that had shown a failing test before it was cut off, and nor is code that doesn't compile. If the package is missing the second time too, the run stops with "A download failed twice", nothing is changed, no batch is blamed or left out, and Claude Code isn't asked to mend anything.
- `bash host/hub-update.sh` asks, after each `npm ci`, whether every package made for this machine is really there, and installs once more if one isn't. `bash host/hub-build.sh` does the same by starting esbuild. Ctrl+C while either is installing stops it there, and isn't taken for a dropped download.
- `bash host/hub-build.sh` installs the pages' packages only when they aren't already there just as an earlier finished install left them, which `hub/node_modules/.installed` says. npm empties that folder before it installs, the note included, so an install that's cut off leaves none and the next build does it again.
- The Dockerfiles do it inside the one step that installs. Docker keeps a finished step and uses it again, so an install that "worked" without the compiler would otherwise fail every build after it too.

**What a failed run printed is kept** in `patches/.failures/`, one file for each suite, until the next `apply` starts, and the run ends with the command to read each. A batch left out for a test that failed has a folder of its own there. It holds what the suites printed (the last 400 lines, without the tests that passed), and only you can read it. The suites run on the files git tracks, so no settings file is in reach of them; git ignores the whole of `patches/`, and no container is lent it. `list`, `stats`, `note`, `fit` and `undo` leave it alone.

Then it shows what would go in, what had to be built on top, what was left out and why, and any setting the patches use that isn't in a settings file yet, and asks once. On `y` it moves the repo on to the tried commits, pushes, rebuilds through `bash host/hub-update.sh --since <before>` (so what gets rebuilt is decided in one place), and restarts Jarvis if his code changed and he was running. Ears comes back muted, and only you unmute it.

**Tests that passed in the last day aren't run again on the same files** (patch 1044), so an apply that ended with a no, or that you stopped, costs little to start again. When the API's, ears's, the hub tools', Jarvis's or the pages' tests pass, `patches/.passed` keeps when, how many, and one long number worked out from everything that set of tests gets: the bytes and names of every file README's line sends it, that line itself, the Node image, each file in `node_modules` it's lent (name, size and time), and `host/patches.sh`. If the next `apply` works out the same number within 24 hours, it says "6086 tests passed about 12 minutes ago on exactly the same files and packages, so they aren't run again" and leaves them out of its steps. Anything different, or anything it can't work out, and they run. Only passes from earlier runs count, and a failure is never kept. The host scripts' own tests and the fit check always run. What it gives up: a test that only fails now and then gets one fewer chance to be caught. To run everything again: `rm patches/.passed`.

**A key pressed before a question isn't an answer** (patch 1044). The terminal keeps what's typed while the tests run, so an Enter pressed in that half hour used to answer the question the moment it came, as a no, and a `y` would have been a yes. `apply`, `undo` and `hub-update.sh` now throw away whatever was typed before each question is asked, on a terminal only: an answer sent through a pipe still counts.

**If your connection drops, it stops** (patch 876). Run over SSH with the tests on, `apply` says so before it starts, and how to be safe: `tmux new -A -s patches` first, then the same command in there. The same line brings you back to it. Inside tmux, at the server's own keyboard or with `PATCHES_TESTS=no` it says nothing.

**How long is left** (patch 823). `apply` and `undo` say each step as it starts: which it is, out of how many, what it usually takes and about how long is left, like "Step 4 of 9: the API's tests, usually about 6 minutes. About 14 minutes left."
- Only the steps this run will do are counted: the copy, each suite, each host script's test, the fit check, the move and the push, each part of the rebuild, and starting Jarvis if he needs it. How many there are is known once the copy shows what fits. A way back, an undo and a run that carries on from one that stopped count their own.
- What a step usually takes is the middle one of its last 5 times, rounded to minutes. One that's never been timed says so, what's left says how many like that it couldn't count, and the first run after this patch has nothing to go on and says that. The time at a question, the one about a host file included, counts in nothing. A step that failed, was stopped or had to be done twice isn't kept, nor is the rebuild on the way back, which is quick because Docker still has most of it. An undo goes by earlier undos when there are any, for the same reason.
- When a step that prints nothing runs well past its usual time, it says it's still going every 2 minutes, on a terminal only.
- The parts of the rebuild are still `host/hub-update.sh`'s: asked with `--steps <from> <to>` it names what it would do and does nothing. Given a file of lines in `PATCHES_STEPS`, it says each as that part starts and leaves the seconds beside it. A version from before this patch, which an undo can put back, can do neither, so the rebuild is then one step.

**The throwaway copy is not a sandbox, and the trees prove the zip is whole, not who made it.** Before the question, the copy's changed `host/` tests, README's test lines and the settings check all run as you, so a batch is trusted the way a script you were sent is trusted: only put in zips from your own chats. The update script's line-by-line show-and-ask for compose files, Dockerfiles, the Caddyfile, host scripts and Claude Code's files isn't shown on this path, so before its question the script lists every such file the batch changes, however many there are and whatever folder they're in (a `.claude/` or a `CLAUDE.md` inside another folder counts), bar the host scripts' own tests, with the `git diff` command to read one. A batch that adds a file `.gitignore` keeps out of git (a `.env`, say) is refused whole, since it would write over your own copy.

If the rebuild fails or the hub doesn't come back, it takes the patches out again with reversing commits, pushes, and rebuilds the old version. History is never rewritten.

The copy of the MCP server Jarvis runs (`mcp/dist`) is the one thing that's built in place, so it's the one that could keep something of a batch that's gone: an undo on 24 Dec failed on a test compiled from files it had just taken away. Since patch 821 its `npm test` builds in `mcp/dist.next`, tests there, and only then swaps it in, with no compiled tests in it. So a rebuild that fails leaves Jarvis the copy he had, and going back to a version from before that patch works too.

Just before it moves the repo on, it looks again for changes that aren't committed. If you've saved a file while the tests ran, nothing goes in and the file is named. If you save one after that, the rebuild stops, nothing is taken back out, and once you've committed it or put it back the next run carries on. It never touches what you haven't committed.

## The commands
- `bash host/patches.sh` or `list`: what's waiting, in what order, what's already in and as which numbers, what can't go in yet, and anything added to the build list by voice. If the last run stopped part way, it says that first.
- `bash host/patches.sh apply`: as above. `--yes` skips the one question, for a run with no terminal, and leaves clashes for a chat. `--fix` has Claude Code fit them together even then; `--no-fix` never does.
- `bash host/patches.sh undo`: takes the last batch back out with new commits that reverse it, rebuilds and restarts. It says which patches changed saved data. It takes out everything the last `apply` put in, so two batches that went in together come out together. With a batch's name after it, it does nothing and says so (patch 877).
- `bash host/patches.sh note "words"`: your remark on the last batch.
- `bash host/patches.sh stats`: how many runs, how many went in first time, how long they took, what stopped the others, your notes, the slowest step, and what each step usually takes and its longest.
- `bash host/patches.sh fit`: whether everything lines up (below).
- `bash host/patches.sh asked`: what you've asked Jarvis to put on the build list, to paste into a chat. `asked done` clears it once a chat has it, keeping the last lot in `asked-done.txt`.

### An undo and the ready-made apps
A batch can move the ready-made apps (Seerr, Sonarr, Jellyfin and the rest) to newer versions. The rebuild does that last, one app at a time, with a copy of each one's data (README, "Newer versions of the ready-made apps"). `undo`, and the way back from a rebuild that failed, take the patches out but leave each app on the version it's on, because its saved data belongs to that version by then. An app that went back by itself doesn't fail the run: it's named near the end of what the rebuild prints, and the patches stay in. To have an older app back with its older data: `bash host/hub-apps.sh back <app>`, before the undo, since the undo takes that script out if the same batch brought it.

### The fit check
Git can merge two batches cleanly and they can still be wrong together: patch 505 existed only because newer pages opened behind the rebuilt app. `fit` looks for that kind of thing with ordinary code (`host/fit.mjs`, in a throwaway container with no network, given only files git tracks and your switches as names with on, off or set).

- **Wrong** (it exits 1): a page of the phone's that nothing opens, has no picture, isn't in `index.html`, or that the hub doesn't know can be opened; a tile that opens a file that isn't there; a side page that nothing opens, or that doesn't go back to the page its door is on; a wall page in no folder or two, that no words open, that shares its words with another, or that nothing draws; a setting README never mentions; a doc that names a file that isn't there; a line two batches both added; a name left where a number should be; a patch or record number used twice; a settings line the hub or Jarvis can't read.
- **Also wrong** (record 0382): a container of ours in `docker-compose.yaml` that can write its own files, keeps Linux's special powers, could gain more or runs as root, a ready-made app that could gain more, and an add-on file in `compose/` that undoes one of these. A container that `readyMade` in `host/fit.mjs` doesn't name counts as ours.
- **Worth a look** (it still passes): an empty section in a wall folder, and something on in the hub and off in Jarvis, or the other way round.

`apply` runs it on the copy too, with your switches left out, and compares it with how things are now: only what a batch makes wrong stops it, and it stops it like a failing test does.

What it can't see: how a page looks, whether something opens out of view, what Back does with a sheet open. Run on the repo as it was before 505, it finds the eight side pages that went back to Home instead of the page they were opened from, and none of the other three things 505 fixed, which only show when the page is used.

A batch that was put back or undone counts as waiting again, not as in: its reversed commits don't count, its old numbers are never used again, and trying it again gives it new ones. Two zips with the same batch name: the older is used and the newer is named and left alone. `list` won't run while an `apply` is going.

It refuses to start with uncommitted changes, while another run is going, or with under 1 GB of disk or 300 MB of memory free.

### From your phone
Record 0405. Off until you pair a phone. Then Jarvis > Inbox puts in what's waiting and takes the last run out.

**How a fingerprint can be trusted.** When you pair, the phone makes two keys that belong together. The private one stays in the phone's own locked store and only signs after your fingerprint. The public one goes to the server, where it can check a signature but never make one. Each time you say yes, the server writes a question (what to do, a number used once, when it runs out, and the hash of every zip or the exact commits), the phone signs it, and `host/phone-patches.py` checks the signature outside Docker. The hub only carries the two back and forth, so it can't say yes for you, and an old yes can't be used again.

**To pair:** `CHORES=on`, and the runner from this patch: `sudo install host/runner.sh /usr/local/bin/home-hub-runner`. In Chrome or the installed page (not the Android app), at `https://hub.home`: Jarvis > Inbox > Set up my fingerprint. It shows a code. Open that page yourself, not from a link: the code is only worth comparing on the hub's real page. Then run `bash host/phone-patches.sh pair` on the server, and say yes only if the code is the same. One phone at a time; pairing another takes the first one's place. `bash host/phone-patches.sh unpair` turns it off.

**To put zips in:** Put them in, then Test them with your fingerprint, because the tests run as you. A zip that lands after that yes waits for the next time. It's `apply --no-fix`: the same copy, checks and tests, and a clash is left out for a chat. The phone shows each step and buzzes when the tests have passed. Then it shows the numbers, what goes in, what's left out, and what runs outside the containers, and waits an hour for a second fingerprint. No answer is a no. If a zip is changed, added or taken away after you were asked, that yes is refused and you're asked again.

**Afterwards** it says how it ended and lists what's left to run on the server. The runner can't use `sudo`, so a changed host file is never installed from here. If git can't push from there, `git push` is on that list too.

**To take them out:** under Zips that went in, Take the last ones out. It says what would come out and waits for your fingerprint. A run that was cut off has to be finished first: Carry on with it, then your fingerprint. That finishes that run and starts nothing else, so zips waiting are asked about separately. `bash host/phone-patches.sh no` on the server ends a question that's waiting, and `unpair` does too.

The run doesn't belong to the phone: lose the signal or close the page and it carries on, and the page picks it up again. What it keeps is in `patches/.phone/`, for you only.

### If it stops part way
From the moment the repo is about to move until everything is back up, `patches/.state` holds what's being done (an apply, the way back from one, or an undo), from which commit to which, its numbers and zips, and whether Jarvis was running. It's the last thing to go, after he's back.

- **The connection drops, or the server restarts.** `list` says first what's in or out of git and that what's running may not match. The next `apply` or `undo`, whichever you run, carries on from the rebuild, finishes that job, starts Jarvis again if he was running before, and stops there. Before the repo moved, nothing had changed, so it starts again.
- **Ctrl+C.** While the tests run, or while Claude Code works, it stops with nothing changed. Once the patches are in, it takes them back out and rebuilds the old version. On the way back or in an undo, it stops, and the next run finishes. Pressed again while the patches are being reversed, it's ignored, since that takes a second and half of it would be worse. At a question about installing a host file, it ends the questions: the update is in, and only what you haven't installed is listed.
- **The old version won't rebuild either, or an undo's rebuild fails.** It says so, starts Jarvis again and keeps its note, so the next run tries the rebuild again. Until that works, no other batch can go in. If you've put it right by hand, delete `patches/.state`. If it takes a new batch to put it right, delete it, put the batch in, then run the `bash host/hub-update.sh --since` line it printed, for whatever was left half done.
- **You started Jarvis yourself in the meantime,** or a restart did. He's stopped again for the rebuild if it needs that, and started after.
- **Git can't reverse the patches,** because something of yours on top changes the same lines. They stay in, it says so, and the next `apply` or `undo` tries the rebuild again with them in.
- **You've committed something since.** It carries on with your commit on top. If the patches were reversed by hand in the meantime, it says the repo isn't where it left it and does nothing.

A run of the script as it was before patch 546 left a note with less in it. That's still understood: the numbers come from git, which patches change saved data comes from the zips, and whether it stopped Jarvis comes from when he was last stopped. Undoing the batch that brought that patch puts the older script back, and it can't tell an undo from an apply, so `undo` says beforehand what it'll get wrong if it's cut off.

`api/data/patches/log.jsonl` gets a line for each run: when, the numbers, how long, how many seconds each step took, what stopped it, whether it was built on top. Numbers, times and fixed words only (a step's word is one of a list in the script, or the name of the host test that ran), never a subject or a batch's name. The seconds are read back only as whole numbers of a sensible size against those words, 200 of them at most, so the worst a line put there could do is a wrong guess at the time. `waiting.json` beside it is rewritten at the end of every `list`, `apply` and `undo`: the commit the repo is on, and each batch still waiting, by name, with how many patches and why in fixed words (a clash is only still said while the repo is on the same commit). `subjects.tsv` beside it has each waiting batch's subjects, one line each, for the phone's Patches card. The hub's container can write to that folder, so the script only takes names and numbers from it, checked, and never runs or prints anything else from there as it is. Which commits `undo` reverses isn't taken on the log's word either: they have to be the ones git's own note of where the repo has been (its reflog, in `.git`, which no container has) says this script moved it on over, with no numbered patch still in on top, and a line that doesn't match is named and refused, with `--yes` too. Nor does it read or write through a link there: the log, `numbers.tsv`, the note for the hub and what you asked for by voice are only ever opened as plain files, inside the folder as it was opened (`plain_file`), so a link or a pipe put there is left alone and named, with how to look at it, and never copied, emptied, printed, moved or waited on. If the folder itself is a link when a command starts, it stops before doing anything; if it becomes one part way through, nothing more is read from it or written to it, and it says so. Jarvis and the wall's build list page read both, and can do nothing else with them.

## From the laptop
```powershell
$p = "$HOME\Downloads\patches"
New-Item -ItemType Directory -Force $p | Out-Null
Move-Item "$HOME\Downloads\batch-*.zip" $p -Force -ErrorAction SilentlyContinue
ssh your-server "mkdir -p docker/patches docker/patches/done && ls docker/patches docker/patches/done" | Set-Variable have
Get-ChildItem "$p\batch-*.zip" | Where-Object { $have -notcontains $_.Name } | ForEach-Object { scp $_.FullName your-server:docker/patches/ }
ssh -t your-server "cd docker && bash host/patches.sh list && bash host/patches.sh apply"
```
`ssh -t` gives the script a terminal, so it can ask its one question. `your-server` is your server's hostname, as `hostname` prints it on the server.

Claude can also put a zip there itself, once `bash host/look.sh zips on` is run (README, "Zips from Claude"). `list` marks those, and `bash host/patches.sh check <zip>` says a zip's batch name, or why this script wouldn't take it, and changes nothing.

## How it was checked
- `bash host/patches.test.sh` makes throwaway repos, a pretend GitHub and a pretend chat's clone, and puts the script through each case: a batch from an old commit, the same batch twice, batches in the wrong order with and without `needs`, a patch that doesn't give the tested tree, a bad settings line, a failing test, a dropped download, a hub that doesn't come back, stopped at each step of an apply, an undo and the way back, a lost connection and a Ctrl+C in the tests and in the rebuild, a run of the version before this one cut off, hand-made changes before, during and after, a full disk, low memory, a page a batch leaves with nothing to open it, a second run, and zips that try to leave their folder, bring a script, aren't zips or claim their own number. Each guard was taken out once to see a test fail.
- Until patch 797 no host test was ever picked: the line that turns a changed file's name into its test's used `|` both to separate its parts and to mean "or", so it matched nothing, and no case in the test changed a host script that had a test. The same file now has made-up host scripts with tests: one that passes, one that fails and stops the batch, one that says nothing at its end, a `.mjs`, a `.py`, a test the batch brings, and host files with no test or an odd name. The line was put back as it was once and ten of those checks failed.
- The same file has a stand-in for Claude Code, which fits a clash, changes nothing, leaves a marker, changes or adds another file, swaps one for a link, deletes one, writes a setting's value, changes a test command, or stops part way. The real one hasn't been run through it.
- **December's history, replayed (18 Dec).** The repo was put back to patch 382, and the four batches that followed (the circuit studio, hand control, research, and the Jarvis round as it was redone on 504: 30 patches) were handed over in the wrong order, the Jarvis round first, with no `needs` at all. All 30 went in by themselves in one run, and the files at the end were identical to what was done by hand (`git diff` against the real commit after 390 was empty). The circuit studio fitted as it was; research and hand control were built on top in the other order from the real one and still gave the same files; the Jarvis round then fitted as it was. What it doesn't show: the Jarvis round as first built on 382 is gone, so the real clash couldn't be replayed. Trying the redone one straight onto 382 clashes in its first patch (`CLAUDE.md`, which that patch splits up and the other batches edit), and that kind still goes back to a chat.
- **A real undo, rehearsed (25 Dec).** A copy of the repo with a pretend GitHub, and a stand-in for Docker that really ran every command it was given with Node 26 (its own files, `/tmp` and user, no network where none was asked for, packages from a local copy of npm's registry), was given a made-up batch with a new MCP tool, its test and a file of the hub's that the test reads. With the scripts as they were, `apply` worked and `undo` failed on the leftover test, then left Jarvis with half of each. With the change it put the old version back, and the same undo worked on a server that had only just had the change put in by the older script. The starting of the containers was only pretended.
- One mistake made while replaying is worth keeping: the first try merged every file line by line, because a `merge=union` line had been appended to a `.gitattributes` with no line break at its end, which put it on the `*` line. Everything "went in", with the same line three times in two test files and no clash reported. That is exactly what `merge=union` does to a line two batches both changed, and why README isn't given it.

## What isn't built yet
- The look of a new page beside its neighbours: a chat checks that in a browser, and the `hub-patches` skill says so.
