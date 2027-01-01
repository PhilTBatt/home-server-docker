# Explainers

`hub/explainer.html`, `hub/src/explainer/`, `api/src/modules/explainer/`. A studio that turns a design into a film that explains it. On screen and in files it's Explainers; its class prefix is `xp-`. It follows `docs/studios.md`, and its shapes, machines and engine are the Design studio's (`docs/forge.md`).

A film starts real, goes see-through and technical while it explains, and ends real again. That change is the studio's signature, so it's the same sweep of light in every film and no file can alter it.

## Writing one

An explanation is a plain file, never code. The same file always makes the same film, frame for frame.

1. **Say the one idea in a sentence.** If someone could only remember one thing, what is it? Every moment serves that.
2. **Get the design.** A ready-made one by name (`"from": { "ready": "planetary" }`: `lock`, `escapement`, `planetary`, `spanner`, `valve`, `gears`, `rack`, `hinge`, `slider`, `crank`, `cam`, `ratchet`, `omni-wheel`, `rover`, `rover-wheel-rollers`, `rover-wheel-hub`, `rover-wheel-cap`, `rover-motor-plates`, `rover-body`, `rover-deck`, `rover-top`, `rover-trim`, `rover-phone-holder`), or a whole design in the Design studio's format (`"from": { "design": { ... } }`, `docs/forge.md`). Then look at it: `node hub/explainer-check.mjs --parts escapement` (or a film's file) says what its parts and joints are called, the box each part fills, what drives it, where that takes everything and where anything jumps. `--design escapement` gives the whole design, to change and put in the film. Everything below names them.
3. **Write the moments,** each with one idea, one thing moving and one or two short sentences. Then what each one shows.
4. **Check it:** `node hub/explainer-check.mjs film.json --keep film.kept.json`. It says what's wrong in a sentence, works every run out from the shapes, and points at what would look wrong: labels that cross or cover each other, a camera that swings too fast, a spring squashed past solid, parts that go through each other, a label on something that's hidden, something lit that can't be seen. Aim for "nothing looks wrong", which isn't the same as good: look at it as well. It also says how far each joint went and the most it moved in one step: a wheel that went round ten times when you wanted once is only seen there. `--again` works them out afresh, after the design or the engine has changed. The kept file only saves the checker working them out next time. A pasted film doesn't bring it along: the phone works the moves out itself when the film's opened, which can take half a minute for a machine with a lot of steps.
5. **Look at it.** `--stills <folder>` on the same command draws a plain picture of how every moment ends up, six to a sheet, and says which is which and what the numbered labels are. It needs no browser. Is everything that's named in plain sight, and does the picture show what the words say? `--still bite@0.5` draws one moment large, half-way through and without the numbers. Then open Explainers on the phone or the laptop, tap Make one, then Paste one that's already written, and watch it with the sound off. Can you still follow it? Copy its file, in the menu under the film's name, gives any film's file back: a first go is a good thing to start from.

Claude Code does all five from one line, with the `explainer` skill (`.claude/skills/explainer/`): "make an explainer of how a door handle works", or "explain the design I've got open".

## What makes one clear

Looked up before the studio was built, on 28 December 2026. The studio does what it can of these by itself; the rest is up to the words.

- **One part at a time, in the order the push goes through it.** [Bartosz Ciechanowski's watch](https://ciechanow.ski/mechanical-watch/) starts at the spring and adds a part at a time to a growing whole, hiding what doesn't matter yet. People work machines out in that order anyway ([Mitra and others](https://www.cs.princeton.edu/courses/archive/spring11/cos598A/pdfs/Mitra10b.pdf)).
- **A colour for each part, kept all through.** So nobody has to hold the names in their head.
- **Say it as it happens.** Words and picture at the same moment is the strongest effect found in [Mayer's studies of teaching with pictures](https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-research-based-principles-for-designing-multimedia-instruction-mayer.pdf); next come talking like a person, leaving out what doesn't help, and naming the parts first.
- **One thing happens in each step, and no step is skipped.** Building instructions made that way took about a third less time and halved the mistakes ([Heiser, Agrawala, Tversky and others](https://www.tc.columbia.edu/faculty/bt2158/faculty-profile/files/esforautomatedgenerationofassemblyinstructions.pdf)).
- **The picture does the explaining and the words help.** [Jared Owen](https://diginomica.com/telling-3d-stories-about-things-learnings-jared-owen-provide-digital-twins-and-industrial-metaverse) shows drafts to people who don't know the subject, and changes what they can't follow. Do that: show someone only the pictures and words and ask how it works.
- **Slow it down, and say what's simplified.**
- **Move the camera or the machine, not both,** slowly, keeping the same way up.

Rules of thumb with no study behind them, which the studio keeps to: the camera never turns faster than 34 degrees a second, labels wait until the camera has nearly stopped, captions run to two lines on a wide screen and three on an upright phone.

## The order that works

- **Real first,** whole, doing what it does. Then the question.
- **Name the parts** before anything moves, lit one at a time, still.
- **Follow the push:** start at the part the hand or the motor moves and go link by link.
- **One of a thing, then all of them.** Close up on one pin or tooth, then pull back.
- **Show it failing,** from the same place, if there's a way it can.
- **Real again,** doing the same as at the start. Now it makes sense.

Words: short and plain, "you" and "your", about a dozen words a sentence. Say what's on screen as it's on screen. Clear comes first; Jarvis's manner is dry, so one light touch at the start or the end, never in the middle of the hard part. Write numbers as words. Between 8 and 20 moments, and 60 to 150 seconds, is about right.

## Drawing the thing yourself

When there's no design to start from, it goes whole in the film's `from`. `hub/explainer/lock.json` is a film with a design of its own, and the best one to read: its `moments`, `marks` and `runs`. Skip its parts, which are 30 KB of outlines.

- **The format** is in `docs/forge.md`: read "A design" and "Machines", and leave the rest, which is about printing. `--design ratchet` prints a whole one, with its parts, joints and drive, to copy the shape of. For links between joints (gears, belts, rods), copy `planetary`. `ends` is `"runs"`, or `"stops"` for a machine that's meant to jam.
- **Draw the fewest parts that show the idea,** 4 to 14 for most things. Leave out screws and covers that do nothing in the story.
- **Draw small things big,** and say how many times in `scale`: the lock is five times life size. The machine moves in steps of 3 degrees or 1 mm whatever its size, so a part that moves a millimetre in real life would jump the whole way at once.
- **A long lever moves a long way in one step.** The end of one 20 mm long goes 1 mm in 3 degrees, far enough to land inside what it was meant to touch and stick there. `"fine"` on the run, from 1 to 4, makes the steps that many times smaller.
- **Laying a shape down.** Shapes stand up along z. `"turn": [90, 0, 0]` lays one along y, running from its `at` towards minus y, and an outline's second number becomes its height. `"turn": [0, 90, 0]` lays one along x, running towards plus x.
- **Which way is a positive turn?** Point your right thumb along the axis and your fingers curl that way. About y, the top goes towards plus x. About z, seen from above, it's anticlockwise.
- **Give everything that moves its real joint,** and let the shapes do the pushing: a finger that touches a hook moves it because it's in the way. A `link` is for what's meshed or tied together, never for the thing the film is about: if it still runs with the finger taken out, the film isn't true.
- **A push has a limit.** A part that's pushed moves 0.8 mm or 6 degrees at most in one step. When its pusher goes further, the run stops with "X hits Y" though nothing's really in the way. Raise `fine`.
- **Two set-ups of one thing** (working and jammed, say) are two runs of one design: draw both sets of parts, and take out the ones each run doesn't want with `remove`. `--parts` runs the design's own `drive` with everything in, so it can call a clash that no run has.
- **Something that gets longer,** like a thread or a rope, is a coil with one turn between two parts that move apart. It keeps a slight curl.
- **Tall or thin things** leave most of a wide picture empty. Come close to what matters, or frame the shot with a mark you never show.

## The file

| Key | What it is |
|---|---|
| `v` | `1` |
| `name`, `about` | its title, and one sentence |
| `from` | `{ "ready": id }` or `{ "design": design }` |
| `scale` | how many times bigger than life the design is drawn, 1 if left out. It sets how fine the scratches and printed layers look |
| `stage` | `bench` (stands on a surface) or `none` |
| `surfaces` | what each part is made of: `{ "plug": { "finish": "brass", "turned": "x" } }` |
| `coils` | springs drawn between two parts |
| `marks` | lines and rings that can be shown, pointed at or looked at |
| `trails` | something travelling: `sound`, `signal` or `words` |
| `faces` | sides of parts that show a picture, like a screen |
| `runs` | the machine's moves by name |
| `moments` | the film |
| `notes`, `sources` | what's simplified or made up, a sentence each, and where the facts are from, as `{ "title", "url" }`. Shown on Watch, under the film |

Everything is in millimetres, z up, in the design's own coordinates, as `--parts` gives them.

**Surfaces.** `finish` is `brass`, `bronze`, `steel`, `dark-steel`, `nickel`, `aluminium`, `plastic`, `print` (with its layers), `clear`, `rubber`, `wood`, `paint` or `fabric`. `colour` (`#c9a44a`) tints plastic, print, paint, rubber, fabric, wood and clear. `inside` is what a cut face shows, for plated things. `turned` is the axis it was spun about on a lathe, `brushed` the axis its scratches run along. A part left out is brass or steel if the design's colour says so, and printed otherwise.

**Coils:** `{ "id", "name", "from": { "part", "at": [x, y, z] }, "to": { ... }, "r", "wire", "turns" }`. The ends ride on their parts, so it squashes by itself. `turns` is at least 1, and `wire` is less than `r`.

**Marks:** `{ "id", "name", "kind": "line", "from", "to" }` or `{ ..., "kind": "ring", "at", "across": "x", "r" }`.

**Trails:** `{ "id", "name", "kind", "through": [[x, y, z], ...], "text" }`. `words` carries its `text` along once, in the moment's own time.

**Faces:** `{ "id", "part", "side": "y-", "inset" }`. A moment's `"faces": { "id": showing }` puts something on it until another moment changes it: `off`, `clock`, `wave`, `weather`, or `{ "words": "...", "under": "..." }`.

**Runs:** `{ "name": "open" }` uses the design's own `drive`. Give it a `drive` of its own, or `ops` that change the design first: that's how a wrong key is the same lock with another key in it.

```json
"runs": [
  { "name": "swing", "drive": [{ "joint": "anchor-turn", "by": "hand", "from": 4, "to": -4, "rpm": 10 }, { "joint": "anchor-turn", "by": "hand", "from": -4, "to": 4, "rpm": 10 }] },
  { "name": "loose", "ops": [{ "op": "remove", "id": "anchor" }], "drive": [{ "joint": "wheel-turn", "by": "motor", "from": 0, "to": -360, "rpm": 10 }] },
  { "name": "wrong", "ops": [{ "op": "shape", "id": "key", "shape": { "kind": "box", "size": [30, 6, 2] } }, { "op": "colour", "id": "key", "colour": "orange" }] }
]
```

A `drive` has six steps at most, one joint each, in degrees or millimetres from where it was drawn; `by` is `hand` or `motor`. `"fine": 4` on a run works it out in steps a quarter the size (any whole number from 1 to 4), for a part that rides over a slope and sticks in the usual ones. At 4 it takes four times as long, on the phone too, and it isn't always better: a sprung part can slip through a gap that bigger steps carry it over, so read how far it went.

The ops most worth having are `{ "op": "shape", "id", "shape" }`, `{ "op": "colour", "id", "colour" }` (`grey`, `white`, `black`, `red`, `orange`, `yellow`, `green`, `blue`, `purple`, `brass` or `steel`), `{ "op": "move", "id", "at": [x, y, z] }`, `{ "op": "turn", "id", "turn": [x, y, z] }`, `{ "op": "remove", "id" }` and `{ "op": "joint", "joint": { ... } }`, which takes a whole joint as `--design` writes one. All of them are named in `docs/forge.md`, and one that's wrong is answered with what it needs. A joint with a spring goes where its spring sends it and can't be driven by hand: for a run that lifts it out of the way, give it back with `"spring": "none"`. An op can change a part or take one away (`hide` it as well), never add one: put everything in the design from the start. Give a part that's been swapped another `colour`, so nobody mixes the two up. A moment that names a different run changes over to it, from its start unless it says `from`, so a machine can carry on past six steps in another run that begins where the last one ended. A run starts with its driven joint where its first step says, every other joint at nought, and then the springs settle: that may not be quite where the last run left them, so start it somewhere they'd agree. Where things end up is worked out from the solids. If something gets in the way, it stops there, and so does the film.

**A moment** says everything you see in it. Only the camera, the machine and the pictures on faces stay as the moment before left them, so moments can be moved about.

| Key | What it does |
|---|---|
| `id`, `title` | its name in the file, and on the steps under the film |
| `say` | the words, up to 280 characters. The moment lasts as long as they take |
| `look` | `real` or `technical` |
| `view` | `{ "on": [ids], "from": [round, up], "fill": 0.8, "shift": [x, y] }`. `on` can name parts, coils, marks or `everything`; a mark needn't be shown to be looked at, so a line you never show can frame a shot. `shift` moves what's seen by a share of the picture: `[0.1, 0]` is a tenth of its width to the right, `[0, 0.1]` a tenth of its height up. `from` is in degrees: -90 is the front, 0 the right, 90 the back, 180 the left; up 0 is level, 89 straight down. `fill` is how much of the picture it takes |
| `seconds` | the least time it takes, 2 to 40 |
| `cut` | `{ "across": "y", "at": 0, "keep": "more", "whole": [ids] }` cuts everything but `whole` with a flat plane and shows solid faces. `more` keeps the side with the bigger numbers, `less` the other. To see inside a hollow thing, put the plane in the hollow: in the wall, it leaves a skin of wall over everything. It sweeps in and out by itself; `from` starts the sweep somewhere else |
| `glass` | parts you can see through |
| `hide` | parts that aren't there |
| `run` | `{ "name": "open", "to": 1.5 }`. 1 is the end of the first step of its drive, 2 the end of the second. `from` if it doesn't carry on from where it was |
| `apart` | `[{ "parts": [ids], "by": [x, y, z] }, ...]`, one after another in that order. The next moment without it puts them back in the opposite order |
| `light` | what matters now. The rest goes quiet |
| `labels` | `[{ "on": id, "text": "Plug", "at": [x, y, z], "say": "plug" }]`, six at most, three is better. It comes in as its words are said: `say` picks which words, or its own text if that's said. `at` is where the line points, `side` (`left`, `right`, `above`, `below`) where the words go if it matters |
| `arrows` | `[{ "on": id, "push": [x, y, z] }]` or `"turn": { "about": "x", "by": 70, "r": 12 }`, with `mid` for where round it the arrow sits (90 if left out), `at` for the point it starts from, `say` for the words it comes in on, as a label has, and `"tone": "bad"` or `"good"` for a red or a green one |
| `marks` | which to show: `["line"]`, or `[{ "id": "line", "tone": "good" }]` to say that it's right (`good`, green) or wrong (`bad`, red) |
| `trails` | which to show: `["wire"]`, or `[{ "id": "wire", "when": [0.3, 0.7] }]` for only that share of the moment |
| `faces` | what each screen shows, from here on |
| `when` | on a `run`, a `cut` or a trail, the share of the moment it happens in: `[0.4, 0.9]` |

`at` for a cut, a label or an arrow is where the point is in the design as it was drawn, with every joint at nought, and it goes along with its part from there. A run that starts somewhere else (`--parts` says where) has already moved it.

## An example

From the ready-made pair of gears and the sentence "a small gear turning a big one trades speed for strength":

```json
{
  "v": 1,
  "name": "Why gears come in two sizes",
  "about": "A small gear turning a big one trades speed for strength.",
  "from": { "ready": "gears" },
  "surfaces": { "gear-a": { "finish": "brass", "turned": "z" }, "gear-b": { "finish": "steel", "turned": "z" } },
  "runs": [{ "name": "turn" }],
  "moments": [
    { "id": "start", "title": "Two gears", "say": "Two gears. One is twice the size of the other, and that's the whole trick.", "look": "real", "view": { "on": ["everything"], "from": [-60, 38] }, "run": { "name": "turn", "to": 0.12 } },
    { "id": "names", "title": "Sixteen and thirty-two", "say": "The small one has sixteen teeth. The big one has thirty-two.", "look": "technical", "view": { "on": ["everything"], "from": [-80, 62] }, "light": ["gear-a", "gear-b"], "labels": [{ "on": "gear-a", "text": "16 teeth", "say": "sixteen" }, { "on": "gear-b", "text": "32 teeth", "say": "thirty-two" }] },
    { "id": "tooth", "title": "Tooth by tooth", "say": "Each tooth of the small gear pushes exactly one tooth of the big one. None are skipped.", "look": "technical", "view": { "on": ["gear-a"], "from": [-88, 70], "fill": 0.9 }, "light": ["gear-a"], "run": { "name": "turn", "to": 0.2 } },
    { "id": "half", "title": "Half as fast, twice as strong", "say": "So the small one goes round twice for each turn of the big one. Half the speed, and twice the push.", "look": "technical", "view": { "on": ["everything"], "from": [-80, 58] }, "run": { "name": "turn", "to": 0.7 }, "seconds": 9 },
    { "id": "end", "title": "Two gears again", "say": "Nothing is gained and nothing is lost. It's only swapped.", "look": "real", "view": { "on": ["everything"], "from": [-52, 30] }, "run": { "name": "turn", "to": 1 } }
  ]
}
```

## Limits

40 moments, 6 minutes, 160 KB, 6 labels and 6 arrows a moment, 24 coils, 12 marks, 16 trails, 8 faces, 6 runs with 24 ops between them. 8 notes of 300 characters, 12 sources, 40 characters for a title and 28 for a label. A file with a key it doesn't know, a part that isn't there or a number out of range is refused whole, with a sentence that says which.

## Watching

Explainers opens on its front door: the film to carry on with, the ready-made ones by what they're about, Make one, and Yours. An address that names a film goes straight to it. Which film you left, and where in it, is only remembered while the page is open. After that Carry on is the film of yours that changed last.

A film has three tabs over it, and what goes with each is in the shelf underneath. Pull the shelf up for more, or tap its handle to fold it away.

- **Watch** is the film. Under it are what it's about, what to watch next, every step with its words, what's simplified and where the facts are from.
- **How it works** is the thing itself, stopped, a step at a time. Slide the bar to work it by hand, or play one step. Turn back to Watch and the film is where your hand left it. The list lights the parts that are in the step, and tapping one goes to the step that shows it.
- **Make one** is a new film, or changes to the one that's open if it's yours.

On Watch: play, pause, drag along the bar (it has a gap at each step), or go a step at a time: paused, a step shows how that moment ends up, and Play starts it from its beginning. Drag the picture to look round, pinch to come closer, and let go to carry on. The words are under the picture, never on it, and can be turned off. Full screen, in the corner of the picture, fills a laptop or a TV; the arrow keys step and the space bar plays.

With movement turned down in the phone's settings, a film is a row of still pictures that change as the words finish.

- **Two ways to draw.** The light one is a phone's: one pass, small shadows. The full one has finer shadows. A film starts with whichever suits the device and moves down a step when frames take longer than 24 ms, or back up after a while of quick ones (`pacer` in `screen.ts`). Stand still and it draws the picture again six times over, with soft light and a lens. A video uses eight, and four where it's technical and holding still.
- **It draws only when something changes.** Paused, hidden or on the front door, nothing runs. The pictures of your own films are drawn one at a time, as they come into sight, and thrown away when the page closes.

## Yours

**Make one** takes a design from the Design studio, a ready-made machine or a model from the library, and makes a first go: round it, apart, each part by name, together, and running. It's saved as yours straight away.

- **How it comes apart is tried, not guessed.** Each part is slid out in a straight line on the real solids, and only a way that touches nothing is used (`planApart`). What can't come out like that stays together, and the film says which.
- **Changing it** is the Make one tab: the words, how long, real or technical, the order, copies, and where it's seen from: turn the picture with a finger, then See it from here. Undo and Redo go back 100 steps. Everything else is in the file: see above.
- **A model file is only shapes.** A print plate has its pieces laid out flat, so its film names each piece and says that how they fit isn't in the file. It never guesses.
- **Make a copy to change**, on the same tab, does it for a built-in film.
- **Its name, a video, its file and the bin** are in the menu under the film's name.

Saved films are kept on the server in `api/data/explainer.json`: 30 at most, each with its whole design in it, so changing the design afterwards doesn't change the film. Two devices can't write over each other: the second save is told what's there now. Guests can watch the built-in films and see none of yours, a lockdown closes yours to everyone, and Forget on "What the hub knows about me" removes them all.

## Asking Jarvis for one

With `EXPLAINER_FILMS=on` (README, Explainers), say or type "make me a film about how a door handle works", or use the box in Explainers. He makes it the way this page says to: he looks up how the thing really works, draws the design, writes the moments, has it checked, looks at the stills and mends it, a few goes at most. What he can't get right he says so about, and nothing's saved.

- **What he keeps to that a film of yours needn't:** no web addresses, no code, nothing that talks as him or as anybody else, nothing that tells anybody to do something outside the film, and his sources by the name of the site only. One that breaks a rule is refused whole.
- **He says what he guessed.** It's on Watch, under How sure it is, with what he simplified. A film he made can still be wrong and look sure of itself.
- **"Make it slower", "the second bit's wrong"** make a new film from the last one you opened, or the last one he made. So does Ask Jarvis to change it, in the menu under the film's name. The one you had is never written over.
- **He doesn't read it out until you've opened it.** After that it's a film like any other.

## Jarvis's voice

Jarvis reads each line once, in his own voice on the server, and the hub keeps it. It's the same voice whatever `JARVIS_VOICE` is, it costs nothing, and no words leave the house. He does it when nobody needs him, so the first time takes a minute or more for a film with two minutes of talking; after that it's there at once. Change a line and only that line is made again. The words on screen are the words he says, from the same place in the file, and the speaker button turns him off.

With `JARVIS_VOICE` off, or on Piper, Kokoro isn't running, so there's no voice and the film times itself by how long each line would take to say. Clips are in `api/data/explainer-clips/`, up to 1,500 of them and 600 MB, about 2.9 MB for each minute of talking. A clip is only made again when its words change: if you change his house voice, or teach him to say a word differently, the clips already made stay as they are.

## Saving it as a video

Save it as a video is in the menu under the film's name. It's made on the device, a frame at a time, at 1080p and 30 frames a second, so a slow laptop takes longer and the film is just as smooth. It has the words underneath if they're on, and Jarvis's voice if it's there. Nothing is sent anywhere: the film is a file on that device.

It uses the browser's own `VideoEncoder` ([WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API)) and a small MP4 writer of our own (`mp4.ts`), so there's no new package. It only works over https, which `hub.home` is.

| Browser | Video | Sound in it |
|---|---|---|
| Chrome and Edge on Windows, Mac and Android; Samsung Internet | yes | AAC, which plays everywhere |
| Chrome on Linux, Firefox on a computer | yes | Opus, which iPhones and some TVs play as silence |
| Safari 26 and later | yes | AAC |
| Safari 16.4 to 18 | yes | none |
| Firefox on Android, anything older | no: open the hub in Chrome instead | |

Checked in December 2026 from [caniuse](https://caniuse.com/webcodecs) and [MDN](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder). Only Chrome on Linux has been tried, and the page checks what the browser can really do before it offers.

## How it's put together

- `format.ts` is the file: its types, its limits and the one strict reader. Nothing in a file is ever run. A design inside one goes through the Design studio's own reader.
- `film.ts` turns a file and the seconds each line takes into `at(t)`: where everything is at any moment. It's plain sums with no clock, no chance and no memory, which is why a film is the same every time and a video can be drawn as slowly as it likes. `lens.ts` is the camera.
- `worked.ts` holds what the runs came to. They're worked out from the solids by the Design studio's `runDesign`, on the device, or kept beside a built-in film in its `.kept.json` with a print of the design they were worked out from. If the design changes, the print doesn't match and they're worked out again. The same file holds how long each of Jarvis's lines takes, so the film's timing is right before his clips arrive; it's by moment, so change it with the words. The moves of your own films are kept in the browser that worked them out (`moves-kept.ts`), so the first opening on each device is slow and the rest aren't. Only numbers are kept, for the last 200 runs, and a changed design or a newer shape engine means they're worked out again. A copy you've made of a built-in film uses the built-in one's runs for as long as the design is the same.
- `prepare.ts` gets the shapes from the Design studio's worker, so the page itself never holds the shape engine.
- `draw.ts` and `shaders.ts` draw. Metal, plastic and wood, the soft lights, the cut faces, the lines and the sweep from real to technical are all in one shader, so both looks are the same picture. A cut face is where the light meets the flat plane inside a solid, so it's right for any closed shape and costs nothing extra. `edges.ts` finds every sharp edge once, which gives metal its bright bevels and drawings their lines.
- `overlay.ts` places labels: it tries every side for each, and keeps the arrangement that crosses nothing and covers nothing that matters. It draws on a flat canvas over the picture, the same one the video uses.
- `check.ts` is what `hub/explainer-check.mjs` and the tests look for.
