---
paths:
  - "api/src/modules/gadgets/**"
  - "hub/circuits/boards/gadget_*.py"
  - "hub/circuits/boards/part_*.py"
  - "hub/gadgets-card.js"
---

# Gadgets on a Pico

- The gadget link (record 0339) is `hub/circuits/boards/gadget_link.py`: the one way a Pico talks to the hub, for sensor boards and gadgets alike. Never add a second HTTP client, a second connection or a way to skip the certificate check; `secrets.TOKEN` is written in one place (`send`), which only has a connection that passed `ssl.CERT_REQUIRED` against the pinned root. `hub/circuits-boards.test.js` pins both.
- A press's `ago` is worked out as it's written to the connection: `press` hands `ask` a function, which `send` calls again for a second try. Never work it out before the request, or one held up by a dead connection runs seconds late saying it's fresh. `patiently` goes round the handshake as well as each lookup.
- Pico gadgets are behind `PICO_GADGETS` (off: the Pico routes are 404 and `setUpPico`'s `seen` drops a Pico kind's token, so the pad is untouched). Kinds `controller`, `shortcuts`, `roombox`, `test` are in `picoKinds` in `pico.ts`; a new kind is one word there, one in `gadgetKinds` and a line in `kindDefaults`.
- A part is one line in `gadgetParts` in `pico.ts` (`{ id, name, files, kinds }`); its files live in `hub/circuits/boards/`, are mirrored in `board-files.ts` (`boardShared`) and expose `start(link, mine)` and `step(now)` as `part_<id>.py`. `manifestOf(parts)` is the one manifest (`{ version, files: [{ name, as, size, sha256 }] }`), the same for the phone (`GET /gadgets/:id/files`) and the gadget (`GET /gadgets/update`, files at `GET /gadgets/update/:file`, its own only).
- `gadget_main.py` (a gadget's `main.py`) brings the link up and asks `GET /gadgets/mine` before any part is imported. Keep it that way: it is what lets a hung program be replaced. Updates hook in as `gadget_update.check(link, mine)`, a file that isn't there yet.
- `POST /gadgets/:id/setup` is the phone's tap only and answers one MicroPython file, once, with a new token inside; the Wi-Fi name and password in its body are never kept or logged (the route logs at `warn`). It needs `/data/hub-root.crt`, which Phil copies by hand: the API has no mount of Caddy's data and must not get one.
- `POST /gadgets/readings` takes the boards' exact body for the gadget's own id, only with the `sensors` part, and hands it to the same `sensors.take`; the board entry is added by itself and removed with the gadget. `POST /sensors/readings` and board tokens stay as they were.
