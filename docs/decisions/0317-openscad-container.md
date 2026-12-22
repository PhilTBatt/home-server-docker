# 0317. OpenSCAD runs in a locked-down container of its own, built from the pinned Node image

- Date: 2026-12-22
- Status: proposed

## Context
When no model Phil finds fits, he wants Claude to write one: a part as OpenSCAD with named sizes he can slide, turned into an STL on the server and shown in 3D. That needs OpenSCAD running somewhere, fed with code a language model wrote. Two things make that worth a record.

1. **The code is untrusted.** OpenSCAD has no network and can't run a program, but its language reads files: `include`, `use`, `import()` and `surface()` open any path the process can, and an error message can reveal whether a path exists. A few lines can also ask for hours of CPU or gigabytes of memory.
2. **It's a new container.** The rule is no new container without a reason, and this is the first since ears.

## Options considered
- OpenSCAD inside the API's container: no new service, but the API holds every setting, `api/data` and the folders mounted into it, and a runaway render would take the hub down with it. Discarded.
- OpenSCAD compiled to WebAssembly in the phone's browser: nothing on the server at all, but it's a large download the hub would have to serve and keep up to date, it's slow on a phone, the wall and Jarvis's voice couldn't make a model, and it would be a new package. Discarded.
- A prebuilt OpenSCAD image from a registry: quickest, but a new image to pin and trust, with whatever else it carries, and none is published by the project for the stable release in a small form. Discarded.
- The release candidate (2026.11) for its faster Manifold engine: it isn't a final release, and Alpine doesn't package it. Left for later; the script drops any flag OpenSCAD doesn't know, so a newer OpenSCAD can replace this one without changing it.
- Its own container, built from the `node:26-alpine` digest the API already pins plus Alpine's `openscad` package (2021.01), with one small Node script and no packages: chosen.

## Decision
A service `openscad`, built from `openscad/Dockerfile`, with nothing worth reading and nowhere to send it: a network of its own that only the API shares, internal and isolated; no port; no volume, no settings file and no environment; a read-only filesystem with one 96 MB memory-only scratch folder mounted `noexec`; every capability dropped and no way to gain one; the `node` user; 768 MB with no swap past it, one and a half cores and 64 processes. Inside, `openscad/server.mjs` runs one render at a time (one more may wait), each as a child started with a list of arguments and an environment of its own, in a fresh folder removed afterwards, killed with everything it started after 60 seconds, with caps on the source, the output and its triangles.

The container is the wall. In front of it, as a courtesy and not a lock, both the hub and the script refuse any source containing `include`, `use`, `import(`, `surface(`, `dxf_dim(`, `dxf_cross(` or `file=`, in the text as written (so even in a comment) and again with comments and strings taken out (so a comment between a word and its bracket doesn't hide it). That check is a list of the ways OpenSCAD 2021.01 is known to open a file, and a list like that can miss one: nothing relies on it, and the container, which has no network, no data and nothing worth reading, is what keeps a design from reaching anything. Sizes reach the command line only as numbers, booleans or short plain words the script has checked. Claude's design is treated as data from outside at every step: the hub never runs it as anything but an OpenSCAD model.

The hub never calls Claude. Jarvis takes a request from an in-memory desk and asks once with no tools, as he does for the PC photo check, behind `MODEL_DESIGN` (off) with a cap of designs a day; Claude Code can send a design itself through a tool that asks first.

A design made to go with one of Phil's models is a remix in name and credit only: OpenSCAD can't edit a mesh in any useful way and the designer refuses to load one, so nothing of the original's file is used. It is still marked as a remix, credits the original and keeps its licence. The hub never publishes a model; a download to Phil's own devices is his own use. A no-derivatives, closed or unstated licence shows "for your own use only, don't share it", and `mayPublish` is the one check anything that ever sends a model out of the house must pass.

## Confidence and the case against
Fairly confident about the container, less about the engine. The strongest case against: OpenSCAD 2021.01 is nearly six years old and slow on curved or complicated parts, so some designs will hit the 60 seconds, and Claude has to be told to keep `$fn` low. A second point: a model's source and sizes are kept in their own file beside the library's list rather than in it, so that list's strict reader, and an undo of this patch, are left alone; the cost is two files to keep in step.

What couldn't be checked: **the image has never been built or run**, because where this was written has no Docker. So these are unverified until the first build on the server: that `apk add 'openscad=~2021.01'` finds the package for the Alpine release under the pinned Node image; that 2021.01 runs headless there with a read-only root and a `noexec` scratch folder; the spelling of `--export-format binstl` and `--hardwarnings` (the script drops a flag OpenSCAD rejects and tries again, and turns an ASCII STL into a binary one, so either being wrong costs one retry); whether 64 processes and 768 MB are enough for real parts; and whether Alpine's build can write 3MF (not relied on: STL is the output). The script itself is tested against a pretend OpenSCAD, and the compose rules by a test that breaks each one.

## Consequences
- Phil can ask for a part and change it by sliders with no further Claude usage. Each design or spoken change costs one Claude call, counted in Jarvis's spend.
- One more always-running container, idle at a few tens of MB, and an image to rebuild when the Node pin moves.
- A design can't include a library (no MCAD, no BOSL2) or load a file, so anything it needs it must write itself. Lettering depends on fonts the image may not have.
- A remix never contains the original's geometry, so a licence's no-derivatives term is kept by construction as far as the file goes; the credit and the chip are there because the idea came from someone's work.
- Anything that ever shares a model outside the house must go through `mayPublish`.
