# 0292. Claude Code fits clashing patches together, in a copy, when I run the script

- Date: 2026-12-18
- Status: proposed

## Context
Record 0263's script builds a batch on top of whatever went in first, but only where git can merge it. A real clash, or two patches that merge cleanly and fail a test together, went back to a chat. Phil said batches must build on each other by themselves. This is security-sensitive: it has Claude write code on the server, from files a chat made, and that code goes live after one yes.

## Options considered
- **Claude Code edits a plain copy of the files, and the script checks what it changed**: chosen. The copy is in the temporary folder, outside this repo, with no git, no settings files, no Claude Code settings, skills or tool servers, and no links. Claude Code runs with `--restricted`, which its docs say keeps the file tools inside the working folder and takes away the tools that run commands or fetch pages (<https://code.claude.com/docs/en/cli-reference>), with both settings that refuse reads and writes outside it as well (<https://code.claude.com/docs/en/permissions>, "Block file-tool reads and writes outside the working directories"). A Claude Code without `--restricted` isn't used at all.
- **No tools: give it the clash and splice its answer in**, as `host/explain.sh` does: the safest, but a clash often needs the rest of the file, or another file, read first, and a failing test nearly always does.
- **Claude Code in a container**: not chosen. It would need his plan's sign-in inside the container and a way out to the network, which is most of what the container would be for.
- **Leave it to a chat**: still what happens for anything it can't do, and for every run with nobody there.

## Decision
`bash host/patches.sh apply` has Claude Code fit a clash together, or mend a test that only fails because a batch was built on another, with three tries at most for each. It only does it from Phil's own terminal: never with `--yes` or an answer from a pipe, unless he adds `--fix`, and `--no-fix` turns it off. It uses his plan. What it changes counts only if every changed file is one it was asked to change, no conflict is still marked, README's test commands are ones that were already there or in the batch, and nothing from a settings file turns up in what it wrote. A clash in anything that runs outside the containers or decides what runs (`host/`, compose files, Dockerfiles, package files, `.claude/`, `CLAUDE.md` and the like) is never given to it. The tests then run on the result, with no network where the suite's packages are already installed. Before the one question, the script says which files it changed, in its own words, and the command to read them. If it can't, the batch is left out, the others carry on, and it prints a line for a chat.

## Confidence and the case against
Fairly confident in the fence: each check was taken out on purpose and a test failed, with a stand-in for Claude Code. The real one hasn't been run through it, so how often it fits a clash well is unknown. The case against: the tests are what says it's right, so a clash in code no test covers can be mended wrongly and look fine, and Phil has to read it. The API's tests still have the network, because they fetch their packages in the same container. And `--restricted` is Claude Code's own promise, not something this script can prove; the checks on what it changed, and there being no secrets in the copy, are there in case it's wrong.

## Consequences
Most clashes no longer need a chat. An apply that meets one takes longer, up to 15 minutes a try, and uses some of the plan. A host file that two batches both change still goes back to a chat. `patches.sh stats` counts how many it fitted and in how many tries, so it can be judged after ten batches.
