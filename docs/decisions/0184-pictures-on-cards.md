# 0184. Pictures on cards: a drop folder for Claude Code, cleaned by the hub, held in memory

- Date: 2026-12-02
- Status: accepted (Phil, 8 Dec 2026)

## Context
Record 0183 put cards on the wall and the phone with no pictures. The format (patch 172) already has a picture part, `image`, and a step's `image`: PNG or JPEG only, never SVG, at most 1,500,000 bytes and 2400 pixels a side, at most 2 a card, checked by their real bytes. Phil wants Claude Code to be able to show a plot it made, a screenshot or a photo. Two things stood in the way. A model writing a picture as base64 is slow and gets it wrong (Haiku couldn't do it in the 30 Nov tests), and a photo carries hidden details, its location included, that must never reach a screen.

## Options considered
- **The model writes the base64 into the card**: not chosen. A 1 MB picture is over a million characters of output, slow, costly and easy to corrupt by one character; the format still takes `data`, so it isn't ruled out, but nothing relies on it.
- **A drop folder** (Claude Code copies the picture into the repo's `wall-images/`, names it in the card with `"file"`, and the MCP server, which runs in its own container, reads it from a read-only mount of that folder and fills in `data`): chosen. Claude only copies a file and writes a short name.
- **The hub fetches a path** (the card names a file and the API reads it): not chosen. The API would need the repo mounted, and a path in a request is a way to ask the API for any file it can see.

## Decision
Behind `CANVAS_PICTURES` (needs `CANVAS=on`), off by default; with it off `POST /canvas` takes exactly what it took after patch 173 and the MCP tool refuses `file` in words. With it on:
- **The drop folder**: `host/hub-mcp.sh` mounts `wall-images/` read-only at `/wall-images` in Claude Code's MCP container, and only when `api/.env` has the exact lines `MCP_CANVAS=on` and `CANVAS_PICTURES=on` and `wall-images` is a real folder (never a link, and never made by Docker as root). Jarvis's copy of the MCP server never gets the mount or the switch, and the hub refuses a picture from Jarvis's token.
- **What the MCP tool checks**: a bare name only (`^[a-z0-9-]{1,40}\.(png|jpe?g)$`, so no path), not a link (`lstat`, then opened with `O_NOFOLLOW`), a plain file, the size before reading (and at most one byte more read), the type from the first bytes (a `mime` that disagrees is refused), at most 2 files, and never `file` and `data` together. It reads nothing else.
- **What the hub checks and cleans**: the full part list under strict validation with `POST /canvas`'s body limit raised to the format's 4,400,000 bytes (that route only), the format's checks, then every picture cleaned: a JPEG through the notebook's `cleanJpeg` (every APP1 to APP15 segment and comment dropped, Exif and its GPS included; since patch 196 an allow list keeps only the frame, its tables, the scan and a plain JFIF header with no thumbnail, so a JFIF thumbnail, a JFXX header and any other segment go too), a PNG through `cleanPng` (only `IHDR`, `PLTE`, `tRNS`, `IDAT` and `IEND` kept, every chunk's length and CRC checked, anything malformed, after `IEND` or with a size other than the one checked refused, every other chunk dropped: text, Exif, times, colour profiles, animation). A picture that can't be cleaned is refused in words.
- **Held in memory only**: the cleaned bytes stay with their card (6 per sender, an hour), never on disk, and the base64 is never sent back out: the wall and the phone get each picture's address, `GET /wall/canvas/picture/<card>/<n>` (the wall's token, only while that card is showing, never a private one in guest mode, shut in lockdown) and `GET /canvas/picture/<sender>/<card>/<n>` (the hub's token or a login, while the card is listed), each with a version so a resent card is never mistaken for the old one (counted on from the clock when the API starts, so a restart never hands an old address to a new picture), sent with `nosniff`, `no-store` and the posters' sandbox policy. Logs hold counts, bytes, sizes and types only.

## Confidence and the case against
High that with the switch off nothing changes, that no path but the drop folder is read, and that no Exif or PNG text chunk reaches a screen. Medium on the PNG cleaner as a parser: it's hand-written, strict and tested, but it doesn't decode the pixels, so a picture whose compressed data is broken still reaches the browser, which draws what it can.

The case against:
- **A new mount is a new way in.** Anything that can write to `wall-images/` can put a file in front of the MCP server. It's read-only, holds only what's copied there, and only a PNG or JPEG of the right size gets through, but the container that holds the hub's token can now read a folder of the repo it couldn't before.
- **Pictures go to everyone in the room.** A photo Claude was pointed at, or a screenshot with something private in its corner, shows to guests unless the card is private. Cleaning takes out hidden details, not what's in the picture.
- **Memory.** Claude Code's 6 cards with 2 of the biggest pictures each is about 18 MB held by the API at most (Jarvis sends none), on an 8 GB server.
- **Colour profiles are dropped**, so a picture made with an unusual profile can look slightly different on the wall.

## Consequences
- Claude Code can show a plot, a screenshot or a photo without writing base64, and the hub, not Claude, is what makes it safe to show.
- Another source of pictures (Jarvis, a page, the phone's camera) needs its own decision, and so does keeping pictures on disk or adding an image package.
- The picture budget in the format (7 lines) doesn't count a long caption or credit: beside, a 120-character caption with a credit comes to about 8 lines, and if the card then comes out too tall the wall's fit steps draw it smaller. It also makes pictures small on the wall, at most about 180 pixels tall; a bigger picture is a change to the format's budget.
