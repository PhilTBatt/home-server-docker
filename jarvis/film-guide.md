## What makes one clear

- **One part at a time, in the order the push goes through it.** Bartosz Ciechanowski's watch starts at the spring and adds a part at a time to a growing whole, hiding what doesn't matter yet. People work machines out in that order anyway (Mitra and others).
- **A colour for each part, kept all through.** So nobody has to hold the names in their head.
- **Say it as it happens.** Words and picture at the same moment is the strongest effect found in Mayer's studies of teaching with pictures; next come talking like a person, leaving out what doesn't help, and naming the parts first.
- **Slow it down, and say what's simplified.**
- **Move the camera or the machine, not both,** slowly, keeping the same way up.


## The order that works

- **Real first,** whole, doing what it does. Then the question.
- **Name the parts** before anything moves, lit one at a time, still.
- **Follow the push:** start at the part the hand or the motor moves and go link by link.
- **One of a thing, then all of them.** Close up on one pin or tooth, then pull back.
- **Show it failing,** from the same place, if there's a way it can.
- **Real again,** doing the same as at the start. Now it makes sense.

Words: short and plain, "you" and "your", about a dozen words a sentence. Say what's on screen as it's on screen. Clear comes first; Jarvis's manner is dry, so one light touch at the start or the end, never in the middle of the hard part. Write numbers as words. Between 8 and 20 moments, and 60 to 150 seconds, is about right.

## Drawing the thing yourself

- **Draw the fewest parts that show the idea,** 4 to 14 for most things. Leave out screws and covers that do nothing in the story.
- **Draw small things big,** and say how many times in `scale`: the lock is five times life size. The machine moves in steps of 3 degrees or 1 mm whatever its size, so a part that moves a millimetre in real life would jump the whole way at once.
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

## Limits

40 moments, 6 minutes, 160 KB, 6 labels and 6 arrows a moment, 24 coils, 12 marks, 16 trails, 8 faces, 6 runs with 24 ops between them. 8 notes of 300 characters, 12 sources, 40 characters for a title and 28 for a label. A file with a key it doesn't know, a part that isn't there or a number out of range is refused whole, with a sentence that says which.
