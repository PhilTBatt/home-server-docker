# 0171. A lab notebook

- Date: 2026-11-30
- Status: accepted (Phil, 8 Dec 2026); since patch 196 the hub keeps only the parts a picture needs (an allow list), so metadata in an APP0 thumbnail or an odd segment goes too (the 2 Dec review, OUT-3)

## Context
Phil wants every board, print, simulation and experiment logged with photos and notes on a timeline, searchable by Jarvis and sent to the brain's inbox (patch 154). It's the first time the hub takes photos from the phone and keeps them, and the first upload route that isn't sound: a new store of personal data and a new kind of file on disk. Phone photos carry Exif, which often holds where the photo was taken and the phone's make and model. This is security-sensitive.

## Options considered
- **Photos made smaller on the phone, re-encoded through a canvas** (chosen): the phone draws each photo at most 1600 pixels on the long side and sends a JPEG at quality 0.85. Drawing on a canvas leaves the Exif behind, and the photo is a few hundred KB instead of several MB. No package; works with the page's policy (`img-src 'self'`, no `blob:` previews needed).
- **The hub strips metadata again itself** (chosen, as well): `cleanJpeg` in `api/src/modules/notebook/jpeg.ts` walks the JPEG's segments by hand and drops APP1 to APP15 (Exif, XMP, ICC and makers' notes) and comments, keeping the JFIF header, tables, frame and the scan byte for byte. The picture ends at its first end-of-image marker: anything after it (a second picture, an Exif block) makes the photo refused, so nothing rides along behind the picture. Anything that isn't one whole JPEG, is over 2 MB or over 4096 pixels a side is refused. So a photo that skipped the phone's canvas (a script with the hub's token) still loses its location.
- **An image package (sharp and the like) on the hub**: not chosen. It would be a new package (Phil hasn't said yes), and decoding untrusted images in the API's process is a bigger risk than walking segments.
- **Photos in the brain's inbox**: not chosen. The inbox takes text notes through `POST /memory/inbox` rules (`saveNote`: a new file named by the hub, never read, overwritten or deleted). The note says how many photos there are and the entry's id, never a photo or a photo's id.
- **A switch for sending to the brain**: not chosen. It needs `MEMORY_UPLOAD=on` (the existing switch for writing to the inbox), and a tick on the phone's form, on by default, per entry; a "Send to the brain" button for older ones. Each entry is sent at most once.
- **Where it lives**: `LAB_NOTEBOOK`, off by default, not a switch chore (like `DOG_LOG`). Entries in `api/data/notebook/entries.json` (mode 600), photos in `api/data/notebook/photos/<16 hex>.jpg` (mode 600, folder 700), at most 1000 entries and 6 photos each, kept until Phil deletes them on the phone. A file that can't be read shows an empty notebook and saves nothing until fixed, never writing over it.
- **Search** posts its words (`POST /notebook/search`), so they never sit in an address or the API's log; every word must be in the kind, title or notes, accents and case ignored. Logs hold ids and counts only.
- **The wall's token may read photos** (`GET /notebook/photos/:photo`, its own wall read like the games page's, only while `LAB_NOTEBOOK` and `WALL_PREACT` are both on, since only the Preact page shows them), so the wall's page can show them. In guest mode the route refuses everyone, `GET /notebook` and `POST /notebook/search` refuse everyone too, and the page has counts only.
- **The wall's page** (`notebook`, "Your lab notebook") is open-only and drawn by Preact only, so it needs `WALL_PREACT=on` as well; with it off the page isn't listed or opened. No board exists for it: Claude's layout is the newest 8 as cards on a timeline rail, two rows of four, each with its first photo or the kind's letter.
- **Jarvis and Claude Code read only** (`get_lab_notebook`): logging, deleting and sending happen on the phone. Logging by voice is left for later, with its own decision.

## Decision
With `LAB_NOTEBOOK=on`, the phone's Lab tab logs entries with photos made smaller and without metadata, the hub strips metadata again and keeps them on its own disk, the wall's Preact page shows the newest, `get_lab_notebook` lets Jarvis and Claude Code search, and an entry goes to the brain's inbox as text through `saveNote` when Phil ticks it and `MEMORY_UPLOAD` is on.

## Confidence and the case against
Medium-high. The segment walk is tested against hand-made JPEGs and was run against real JPEGs with Exif GPS from Pillow and real canvas JPEGs from Chrome in the rehearsal (decoded fine, no Exif left).

The case against:
- **Photos are personal data on the server's disk**, in `api/data` (backed up with it). A photo of the room can show more than the board. They're only what Phil chose to take, private in guest mode, and deleted with their entry; patch 129's "what the hub knows" should list them (its registration hook isn't in this base).
- **The wall's token can fetch a photo by id**: ids are 16 random hex characters given only in the notebook's page details, and not in guest mode, but a wall token that leaked could read any photo whose id leaked with it.
- **Pixels can still say where**: a window, a letter on the desk. Stripping metadata doesn't change what's in the picture.
- **A hand-written JPEG walker** may refuse a strange but valid JPEG (say, a progressive one from an odd camera app); the phone's canvas always makes a plain one, so this should only bite a script.
- **The brain's note holds Phil's own words** and leaves the hub for hub-memory, as every inbox note does.

## Consequences
- The phone gets a Lab tab; the wall gets "Your lab notebook"; Jarvis and Claude Code get `get_lab_notebook`.
- `api/data/notebook/` grows with photos (about 100 to 400 KB each); 1000 entries with 6 photos is at most about 2.4 GB, so watch the disk if it fills up.
- Logging by voice, editing an entry, photo identification by Claude or another kind of file each need their own decision.
