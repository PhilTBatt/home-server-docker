# 0314. Model files on the hub: kept until deleted, read by the hub's own 3MF reader, and shared in through the app's service worker

- Date: 2026-12-22
- Status: proposed

## Context
Printables only hands a file to a signed-in browser (record 0313), so models reach the hub by Phil's hand: an upload on the Workshop page, or Share to Home Hub from the phone's downloads. Once there he wants to see them: the plate pictures Bambu Studio stores inside a 3MF first, then real 3D on the phone by touch and on the TV by voice. Three things here are costly to change later.

1. **Where a 3MF is read.** Three.js's own 3MF loader can't read Bambu project files: they use the 3MF production extension (the root file holds only components that point at other files, each numbering its objects from 1), and the loader keeps one table of ids for the whole archive.
2. **How a file gets in by sharing.** The web app's share target was a GET that carried words and links in the address. A file can only come by POST, and a web app has one share target. A POST to a static page can only be read by the app's service worker, and record 0302 says that worker answers no POST and nothing of the share page.
3. **How long files are kept.** Every other big store on the hub trims its oldest file to make room.

## Options considered
Reading 3MF:
- **Three's 3MFLoader in the browser:** breaks on exactly the files Phil will have.
- **Our own reader in the browser, with the fflate that three ships:** the phone would download the whole archive (up to 100 MB) and unpack it in a tab, twice over on the TV, which has little memory.
- **Our own reader on the server:** chosen. `api/src/modules/modellibrary/threemf.ts` reads the archive with the workshop's ZIP reader (Node's own zlib; three and its fflate are packages of the hub's pages only, which the API can't import and shouldn't), follows each part to its own file with ids kept per file, joins the positions, turns a mirrored part's triangles round, puts everything in millimetres, groups by plate from Bambu's settings file and leaves out modifier, negative and support volumes. The XML is read tag by tag by a small scanner of our own (no XML package): it refuses a document type or entity declaration outright, and the reader has caps on points, triangles, unpacked bytes, files, copies and nesting, each with a plain refusal. What goes to the browser is one compact block a plate: positions, corners, and a range and filament colour for each part. No STEP, no mesh shrinking.
- **STL:** sent as it is and read by three's STLLoader, its corners welded before normals are worked out.

Sharing a file in:
- **Upload only:** works, but Phil's downloads are on his phone and Share is two taps.
- **A POST share target answered by the service worker:** chosen, because the brief asks for it. The worker answers exactly one new thing: a POST to `/share.html` on the hub's own address. It reads the form, keeps at most one file (up to 100 MB) in one Cache entry, and answers with a redirect to the same share page as before, with the title, words and link in the address exactly as the old GET share gave them, so sharing words and links is unchanged from the page's point of view. The page takes the file from the cache and posts it to the library with the login cookie. The worker sends nothing anywhere itself, and still answers no other POST and no other part of the share page.

Keeping:
- **Trim the oldest:** not for these. A model is something Phil chose, and a remix needs its source's licence to still be there.
- **Keep until he deletes, with a total cap:** chosen. 4 GB and 500 models; past that a new file is refused with one plain line before it's read.

## Decision
Models live under `api/data/models/` with one manifest each (title, author, licence, source link, where it came from, when, what it's a remix of, and each file's name, size and SHA-256). Nothing is ever trimmed; a full library refuses. A model's author and licence come from the hub's own search when it's tied to a found model, never from what the phone sends. The library has no switch: it reaches nothing outside the house and needs no hardware.

The hub draws 3MF files from its own server-side reader and STL files with three's loader, on demand only (one frame a change), with a plate picture as the fallback.

The app's service worker takes a shared file and nothing more.

A share is not proof of who shared. The worker cannot tell the phone's share sheet from a form on some web page posting to the same address, so it narrows what it takes and the Keep tap stays the guard: it answers only a navigation, takes nothing when the request names another site as where it came from, takes nothing when the form has a field the share sheet never sends, never holds a file that isn't named as a 3MF or STL, and the held file is offered for a quarter of an hour and dropped on log-out. The share page names the file, its kind and size, says it arrived through a share just now and to keep it only if he shared it himself, and sends nothing until Keep is tapped. What is left: a page he visits can hide where it comes from (a form may send no referrer), so it can still put a file named like a model on that screen, and one tap from Phil keeps it. Keeping it adds a model file to the library and nothing else: the reader refuses hostile files quickly, and nothing prints without the printer's own two taps.

## Confidence and the case against
High that the reader does what the tests say: they build Bambu-style archives (parts in other files, two objects numbered 1 in different files, a mirrored part, a modifier, two plates, ZIP64) and hostile ones. Lower that real Bambu Studio files hold no surprise: none has been read yet, since the printer hasn't arrived. Day one should include opening one real project 3MF and one sliced file.

Not known: whether Android offers Home Hub for a 3MF or STL at all. Android picks share targets by the file's type, and a downloaded 3MF may be labelled as a 3MF, as generic bytes or as something else; the manifest lists the likely types and the generic one, which also makes Home Hub appear for other unknown files (the page refuses those). Chrome also updates an installed app's manifest in its own time, sometimes a day or more after the page changes.

The case against the worker change: a worker that only ever answered GETs for one page was easy to reason about. If a share arrives while an older worker is still in charge, the POST reaches the web server, which has nothing to answer it with. Opening Home Hub once after an update brings the new worker in.

The case against keeping everything: 4 GB of a small disk. It's a number in one place.

## Consequences
- Record 0302's rule becomes: the worker answers the phone page, and a POST to the share page; nothing else.
- A sliced `.gcode.3mf` shared before the printer's page exists is kept in the library and marked as sliced; the printer's module takes those over through one hook.
- The designer and the workshop log add files through the same library, so author and licence travel with every model.
