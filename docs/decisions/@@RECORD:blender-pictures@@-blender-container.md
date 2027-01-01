# @@RECORD:blender-pictures@@. Blender runs in a locked-down container of its own, and only makes two fixed things

- Date: 2027-01-01
- Status: proposed

## Context
Phil wants a realistic picture of a model in his library, or a short film of it turning, from his phone or by voice. Blender draws those, but it's a big program that uses a lot of memory and CPU, and its Python can do anything the process can. The models come from strangers as often as not. It's also a new container, and the rule is none without a reason.

## Options considered
- Blender inside the API's container: no new service, but the API holds every setting and `api/data`, a render that ran out of memory could take the hub down with it, and the API's image would grow by well over a gigabyte. Discarded.
- OpenSCAD's own picture: that container is already here, but it only draws plain shaded shapes, and not in the filament's colour or with real light. Discarded.
- Drawing it in the phone's browser: nothing on the server, and it's what **See it in 3D** already does with three.js. Jarvis's voice couldn't make one with no phone open, and the look is what it already is. Discarded as the way to get a realistic one.
- Only in chats with Claude in the cloud: no load on the server, but the model has to be sent out of the house each time, and it can't be a button or something to say. Discarded.
- Blender 5.3: newer, but 5.2 is the release with long support. Discarded for now.
- Its own container, with Blender 5.2 as the Python package `bpy`: chosen.

## Decision
A service `blender`, built from `blender/Dockerfile` on `python:3.13-slim-trixie` pinned by digest, with `bpy` 5.2 LTS and `numpy` each pinned to a version and a SHA-256. 5.2 is supported until July 2028 (https://www.blender.org/releases/5-2/), and `bpy` is GPL-3.0 (https://pypi.org/project/bpy/).

- **Nothing to read and nowhere to send it.** A network of its own (`pictures`) that only the API shares, internal and isolated; no port, no volume, no settings; a read-only filesystem with one 96 MB memory-only scratch folder mounted `noexec`; every capability dropped and no way to gain one; an ordinary user; 96 processes.
- **It can't starve the hub.** 1 GB with no swap past it, two CPUs at the lowest priority, one render at a time with none waiting, and a refusal when less than about 1.35 GB of the server's memory is free. If memory runs out all the same, the render is the first thing Linux stops. A picture is stopped after 6 minutes and a film after 30, and either at once if the hub hangs up. 1 GB was measured: 512 MB wasn't enough, and 768 MB was only enough for simple models.
- **Two fixed kinds.** It takes a mesh, a colour, and `still` or `turn`. The scene is written in the repo. Nobody, Claude and Jarvis included, can send it a script, a scene or a setting.
- **What the wall may read.** The wall's token gets one route, `GET /renders/:id/file`, for any picture that's kept. It can't list, ask, stop or delete. In guest mode and a lockdown it gets nothing.
- **What's kept.** The newest 60, or 300 MB, the oldest dropped first, since any of them can be made again. They go with their model.

There's no switch: it costs nothing, opens no door and does nothing until it's asked (record 0260).

## Confidence and the case against
Confident about the lockdown, less about how it will feel on the server. Measured where this was written, on a 4-core machine with the container held to 2 cores: a picture took 28 to 52 seconds and a film about 4 minutes. It hasn't been tried on the real server.

The strongest case against: three.js already draws the model live, on the phone and on the wall, and lets you turn it. All this adds is looks, for a 1.9 GB image and one more thing to keep up to date.

## Consequences
- Phil can have a picture or a film of any model he's saved, by a button or by asking, and nothing leaves the house.
- About 1.9 GB more on the disk, and about 15 MB of memory while it waits.
- The server is slower while one is being made, and on a day when memory is short it refuses.
- Another image to keep updated: the base by its digest, and `bpy` and `numpy` by hand.
- A render that crashes can't reach the hub: it ends as "couldn't be made", with a reason.
- Other scenes, angles or sizes mean a change to the repo, not a thing to ask for.
