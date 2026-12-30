# 0263. Batches go in through one script

- Date: 2026-12-18
- Status: proposed

## Context
In December four batches were redone by hand because another chat's went in first, two settings mistakes took the hub or Jarvis down at a restart, and every batch came with an apply script written from scratch by the chat that made it. Nobody could say what was waiting without reading several chats against GitHub. Phil asked for a system that tracks and applies patches from many chats safely, and said batches must build on each other by themselves whatever order they arrive in.

## Options considered
- **One tested script on the server, batches as data, numbers given as they go in**: chosen. `host/patches.sh` is tested once, with made-up repos, and used for every batch. A zip holds patches and a `batch.json` and no script, so no script in a download is run (what its patches change is, though: the tests and settings check run from the changed copy before the question, as `docs/patches.md` says). Patches and decision records have names until they go in.
- **Keep an apply script in every zip**: not chosen. Each is a new chance of a bug, and it's a download that gets run.
- **Only one chat ever builds at a time**: not chosen alone. It would remove most clashes for free, and it's still good practice, but it's a rule to remember, and it was broken four times in a month.
- **Let Jarvis or the phone apply a batch**: not chosen. Applying runs new code on the server, so it stays in Phil's own terminal, behind his SSH key.

## Decision
Batches go in through `bash host/patches.sh apply`, run by Phil over SSH. It tries everything in a throwaway copy, checks the settings and runs the tests for what changed there, asks once, then goes live through `host/hub-update.sh --since`, and takes the batch back out by itself if the hub doesn't come back. `undo` reverses the last batch with new commits. Jarvis and the phone may read what it writes to `api/data/patches/`, and may never apply or undo.

## Confidence and the case against
Fairly confident in the script: every guard in it was broken on purpose and a test failed. Less sure about the automatic merge: git can merge two patches cleanly that are wrong together, and the tests are the only thing in the way, so a suite that doesn't cover a page won't catch it. That's why the fit check comes before letting Claude Code fix clashes on the server, which isn't built. The case against the whole thing: it's a tool for building tools, and one bug in it breaks every batch. It hasn't run on the real server yet.

## Consequences
A chat no longer claims a number range or writes an apply script. A batch built on an old commit usually goes in without being redone. README is not merged line by line, so two batches that edit the same README paragraph still clash and go back to a chat. The first batch after this record still goes in the old way, because the script arrives in it.
