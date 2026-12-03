# Cards: every part, field by field

The hub checks each card against its schema (`api/src/modules/canvas/format.ts`) and then a few rules a schema can't hold (`checks.ts`): rows match columns, values match labels, ids don't repeat, the right answer exists, real dates, the picture's real bytes and size, and whether it fits. Anything else is refused, and so is any field not listed here.

"Line" means one line of plain text, no line breaks. "Text" may hold line breaks. Lengths count characters.

## The card's body
```json
{ "parts": [ ...1 to 6 parts... ], "beside": [ ...optional, 1 to 3 parts... ] }
```
- `parts` go top to bottom. `beside` is a second column on the right. Together at most 6 parts.
- At most one part that answers back (`checklist`, `quiz`, `buttons`, `steps`). `steps` must be the only part, with nothing beside.
- At most one `timer` and at most 2 pictures (an `image` part or a step's `image`).
- **It has to fit.** A column holds 14 lines, counted the way the wall draws each part. Text wraps at 60 characters a line, or at 28 in **both** columns when the card has `beside`. W and M count as one and a half characters, and Chinese, Japanese and Korean characters and emoji as two. Parts count as:
  - `heading` 1, plus a line per 48 characters (22 with `beside`): headings are big type;
  - `text` and `note` one line per 60 characters (28 with `beside`), and a line break starts a new line;
  - `number` 2 for its value, plus its `label`'s lines, its `changeLabel`'s and its `note`'s, plus 1 when the unit, arrow and change can't sit beside the value: when twice the value's characters (commas and minus sign included), the unit's and the change's characters, and 2 for an arrow come to more than 60 (28 with `beside`);
  - `list` each item's lines at 58 characters (26 with `beside`), beside its bullet, plus 1 for `more`;
  - `table` the header and each row as tall as their tallest cell, each cell wrapping in its share of the line less 2 (13 characters a cell in a four-column table, 28 in two; 5 and 12 with `beside`), plus 1 for `more`;
  - `chart` 7, plus 1 for each row of its legend after the first (two series names to a row, one with `beside`; one series has no legend), plus its `note`'s lines;
  - `timer` its `label`'s lines plus 2 for the clock, or more when `doneText` is long: it's drawn like a heading, 1 plus a line per 48 characters (22 with `beside`);
  - `checklist` each item's lines at 56 characters (24 with `beside`), beside its box, plus 1 for `more`;
  - `quiz` its tallest question: 2, plus the question's lines, plus whichever is more of its options (side by side in pairs, each pair 1 more than its longer option's lines at 27 characters, 11 with `beside`) or, once answered, the verdict ("4 isn't it: the answer is 8"), the longest feedback and the explanation;
  - `buttons` the prompt's lines, plus 2 for each row of buttons (two to a row, one with `beside`);
  - `steps` their tallest step: 1 for "Step 1 of 4", the step's heading as a `heading`, its text's lines, 2 for Back and Next, and its list (each item at 58 characters), number, chart or picture counted as those parts;
  - `image` 7, or 3 plus its caption's and credit's lines when that's more.

  The hub refuses a card that comes to more and says how many lines it made.

## The parts
Every part starts with `"type"`.

### `heading`
`text`: line, 1 to 60. A heading inside the card, for a part that needs one. The card's title is drawn already.

### `text`
`text`: text, 1 to 600.
```json
{ "type": "text", "text": "Back at 6.\nDinner is in the oven." }
```

### `note`
`text`: text, 1 to 160. Small, quiet type: where data came from, what was left out, a caveat.
```json
{ "type": "note", "text": "From the printer's queue, read at 14:05. Finished jobs aren't shown." }
```

### `number`
One number that matters.
- `value`: the number. Required.
- `label`: line, 1 to 40, what it is. Required.
- `unit`: optional line, 1 to 12, like `"%"` or `"GB"`.
- `trend`: optional, `up`, `down` or `flat`.
- `change`: optional number, the change itself.
- `changeLabel`: optional line, 1 to 40, like "since yesterday (3162)".
- `good`: optional, `up` or `down`: which way is good news (it sets the colour).
- `note`: optional text, 1 to 120.
```json
{ "type": "number", "value": 3166, "label": "API tests passing", "trend": "up", "change": 4, "changeLabel": "since yesterday (3162)", "good": "up" }
```
Numbers run from -10^15 to 10^15 and are JSON numbers: `"change": 5` or `"change": -3`, never `"+5"`.

### `list`
- `items`: 1 to 8 lines, each 1 to 80.
- `ordered`: optional, true for a numbered list.
- `more`: optional, 1 to 999, how many you left out. The hub shows "and N more".
```json
{ "type": "list", "items": ["Scarf", "Tickets", "Gloves"], "more": 4 }
```

### `table`
- `columns`: 1 to 4 lines, each 1 to 24.
- `rows`: 1 to 8. Each row has exactly one cell per column, each a line of 0 to 40 (empty is allowed).
- `more`: optional.
```json
{ "type": "table", "columns": ["Job", "Done"], "rows": [["Cable clip", "40%"], ["Phone stand", "Queued"]] }
```
Cells are text, so keep units: `"40%"`, `"25 min"`.

### `chart`
The hub draws it from the numbers.
- `chart`: `line` (2 to 24 labels) or `bar` (1 to 12 labels).
- `labels`: the x-axis, lines of 1 to 16.
- `series`: 1 to 3, each `{ "name": line 1 to 24, "values": [...] }`, exactly one value per label. A value is a number, or `null` for a missing reading. At least one has to be a number.
- `unit`: optional line, 1 to 12.
- `note`: optional text, 1 to 120, like "One reading every two hours. 12:00 is missing."
```json
{ "type": "chart", "chart": "line", "unit": "°C", "labels": ["08:00", "10:00", "12:00"],
  "series": [{ "name": "Bedroom", "values": [18.5, null, 20.5] }], "note": "12:00 is missing." }
```

### `timer`
A countdown to a moment, or a short timer that starts when the card shows. Exactly one of `until` or `durationSeconds`.
- `label`: line, 1 to 60.
- `until`: a real time with its zone, like `"2027-01-15T20:00:00Z"` or `"2027-01-15T20:00:00+00:00"`, from now to a year ahead.
- `durationSeconds`: 5 to 600, and no longer than the envelope's `seconds`.
- `doneText`: optional line, 1 to 40, shown at zero.
```json
{ "type": "timer", "label": "Film night", "until": "2027-01-15T20:00:00Z", "doneText": "Film time" }
```
Take the time from the data, with its real zone. A plain "set a timer" is `set_reminder`, not this part.

### `checklist`
- `items`: 1 to 10, each `{ "id": "a-z, 0-9 and dashes, 1 to 20", "text": line 1 to 80, "done": true or false }`. Ids don't repeat.
- `more`: optional.
```json
{ "type": "checklist", "items": [{ "id": "keys", "text": "House keys", "done": false }] }
```

### `quiz`
- `questions`: 1 to 5, each:
  - `id`: like a checklist id, no repeats;
  - `question`: text, 1 to 160;
  - `options`: 2 to 4, each `{ "text": line 1 to 60, "feedback": optional text 1 to 160 }`;
  - `correct`: the right option's number, counting from 0;
  - `explain`: text, 1 to 200, shown after he answers.
```json
{ "type": "quiz", "questions": [{ "id": "q1", "question": "How many bits are in a byte?",
  "options": [{ "text": "4", "feedback": "Not quite: 4 bits is a nibble." }, { "text": "8", "feedback": "Yes." }],
  "correct": 1, "explain": "A byte is 8 bits." }] }
```
The hub shows the feedback straight after he picks, so give it for every option, saying why each is right or wrong.

### `buttons`
- `prompt`: text, 1 to 200, the question.
- `buttons`: 1 to 4, each `{ "id": like a checklist id, "label": line 1 to 24 }`. Ids don't repeat.
```json
{ "type": "buttons", "prompt": "Print the next part now, or in the morning?",
  "buttons": [{ "id": "now", "label": "Print now" }, { "id": "morning", "label": "In the morning" }] }
```
Buttons only answer. They never hold a link or a command.

### `steps`
The whole card, moved through with Next.
- `steps`: 2 to 12, each:
  - `heading`: line, 1 to 60;
  - `text`: text, 1 to 400;
  - and at most one of: `list` (1 to 5 lines, each 1 to 60), `number` (as the part, without `type`), `chart` (as the part, without `type`) or `image` (as the part, without `type`).
```json
{ "type": "steps", "steps": [{ "heading": "Pick up the remote", "text": "The projector's own remote.", "list": ["Not the TV's"] },
  { "heading": "Press Input", "text": "The square button at the top right." }] }
```

### `image`
- `mime`: `image/png` or `image/jpeg`. Nothing else, never SVG.
- `data`: the file in base64, nothing in front of it (no `data:` prefix). From Claude Code, give `"file": "<name>"` instead and `show_on_wall` fills this in (see SKILL.md).
- The picture is at most 1,500,000 bytes and at most 2400 pixels on each side. The hub decodes it, checks it and strips a photo's hidden details (its location included).
- `alt`: line, 1 to 200, what's in the picture.
- `caption`: line, 1 to 120, what it is.
- `credit`: optional line, 1 to 60, where it's from, in words.
```json
{ "type": "image", "mime": "image/png", "file": "room-plan.png", "alt": "A floor plan with a bed, a desk and a wardrobe", "caption": "Room plan, the current layout" }
```

## Where line breaks are allowed
Only in `text` and `note` parts' `text`, a quiz's `question`, `feedback` and `explain`, a step's `text`, a `number` or `chart` part's `note`, and a `buttons` part's `prompt`. Every other field is one line.

## Answers back
When Phil acts on a card, the hub keeps `{"id": "<the card's id>", "answer": {...}}` for whoever sent it; read them with `get_wall_answers`. The answer is one of:

| Part | Answer | When |
|---|---|---|
| `checklist` | `{"type": "checklist", "item": "<item id>", "done": true}` | he ticks or unticks an item |
| `quiz` | `{"type": "quiz", "question": "<question id>", "choice": 1, "right": true}` | he picks an option |
| `buttons` | `{"type": "buttons", "button": "<button id>"}` | he taps a button |
| `steps` | `{"type": "steps", "step": 3, "finished": false}` | he moves to a step, counting from 0; `finished` is true past the last |
| a page | `{"type": "page", "message": "answered", "value": "B"}` | a page sends one of its messages (see pages.md) |

Cards without one of those parts send nothing back.
