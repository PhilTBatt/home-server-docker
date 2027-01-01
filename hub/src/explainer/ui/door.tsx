import type { ComponentChildren } from "preact";
import { FrontDoor, type DoorPiece, type DoorWay } from "../../studio/front.js";
import type { Guests } from "../../studio/guests.js";
import { builtIns } from "../films.js";
import { NewFilm } from "./icons.js";
import type { Way } from "./player.js";
import { HubBack } from "./top-bar.js";

export type DoorProps = { strip: ComponentChildren; guests: Guests; last: DoorPiece | null; waiting: boolean; yours: readonly DoorPiece[]; posterOf: (id: string) => ComponentChildren; make: (() => void) | null; failed: string | null; note: string | null; focused: boolean; onCarry: (tab?: Way) => void; onOpen: (id: string) => void };

const carryOn: readonly { id: Way; name: string }[] = [
  { id: "watch", name: "Watch" },
  { id: "how", name: "How it works" },
  { id: "make", name: "Make one" },
];
const soon: DoorPiece = { id: "", name: "", picture: null };

export function Door({ strip, guests, last, waiting, yours, posterOf, make, failed, note, focused, onCarry, onOpen }: DoorProps) {
  const ways: DoorWay[] = builtIns.map((film) => ({ id: film.id, name: film.subject, line: film.brief, picture: posterOf(film.id), onOpen: () => onOpen(film.id) }));
  if (make !== null) ways.push({ id: "make", name: "Make one", line: "A new film", picture: <NewFilm />, onOpen: make });
  const top =
    failed === null ? (
      strip
    ) : (
      <div class="xp-door-top">
        {strip}
        <p class="xp-problem" role="alert">
          {failed}
        </p>
      </div>
    );
  return <FrontDoor title="Explainers" back={<HubBack />} strip={top} guests={guests} last={waiting ? soon : last} tabs={carryOn} onCarry={onCarry} ways={ways} yours={yours} onYours={onOpen} note={note} focused={focused} />;
}
