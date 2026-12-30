import { FrontDoor, type DoorPiece, type FrontDoorProps } from "../../studio/front.js";
import { StudioStrip } from "../../studio/strip.js";
import type { StudioTab } from "../../studio/tabs.js";
import { Thumb, type Thumbs } from "../../studio/thumb.js";
import { studios } from "../../studios/drawn.js";
import { cases, type Case } from "../cases.js";
import { machines } from "../machines.js";
import { notMade, things, type Thing } from "../shelf.js";
import { Shot, Tile } from "./bits.js";
import { BuildIcon, PlayIcon, TickIcon } from "./icons.js";
import { Sheet } from "./sheet.js";
import { EmptyBed } from "./solids.js";
import { HubBack } from "./top-bar.js";

export type TabId = "build" | "try" | "real";
export type Machine = (typeof machines)[number];

export const tabIds = ["build", "try", "real"] as const;
export const studioTabs: readonly StudioTab<TabId>[] = [
  { id: "build", name: "Build", icon: <BuildIcon /> },
  { id: "try", name: "Try it", icon: <PlayIcon /> },
  { id: "real", name: "For real", icon: <TickIcon /> },
];

export const Strip = ({ onHere }: { onHere?: () => void }) => <StudioStrip studios={studios} on="forge" onHere={onHere} />;

export type DoorProps = {
  thumbs: Thumbs;
  guests: FrontDoorProps<TabId>["guests"];
  last: DoorPiece | null;
  yours: readonly DoorPiece[];
  note: FrontDoorProps<TabId>["note"];
  wrong: string | null;
  focused: boolean;
  onCarry: (tab?: TabId) => void;
  onYours: (id: string) => void;
  onAll: () => void;
  onReady: () => void;
  onApart: () => void;
  onEmpty: () => void;
};

export function Door(props: DoorProps) {
  const plain = props.last === null || props.guests === "here";
  const picture = (id: string) => (plain ? <Thumb thumbs={props.thumbs} id={`low:${id}`} rev={0} big /> : <Thumb thumbs={props.thumbs} id={id} rev={0} />);
  const ways = [
    { id: "ready", name: "Ready-made", line: "Change one", picture: picture("machine:gears"), onOpen: props.onReady },
    { id: "apart", name: "Take apart", line: "See inside", picture: picture("thing:planetary"), onOpen: props.onApart },
    { id: "empty", name: "Empty", line: "Start fresh", picture: <EmptyBed />, onOpen: props.onEmpty },
  ];
  return <FrontDoor title="Design studio" back={<HubBack />} strip={<Strip />} guests={props.guests} last={props.last} tabs={studioTabs} onCarry={props.onCarry} ways={ways} yours={props.yours} onYours={props.onYours} onAll={props.onAll} note={props.note} wrong={props.wrong} focused={props.focused} />;
}

type PickProps = { thumbs: Thumbs; busy: boolean; note: string | null; onClose: () => void };

const Trouble = ({ note }: { note: string | null }) =>
  note === null ? null : (
    <p class="fg-note" role="alert">
      {note}
    </p>
  );

export function ReadySheet({ thumbs, busy, note, onClose, onMachine, onCase }: PickProps & { onMachine: (one: Machine) => void; onCase: (one: Case) => void }) {
  return (
    <Sheet title="Ready-made" onClose={onClose}>
      <Trouble note={note} />
      <h3 class="fg-head">Parts that move</h3>
      <div class="fg-tiles">
        {machines.map((one) => (
          <Tile key={one.id} name={one.name} data-machine={one.id} disabled={busy} onClick={() => onMachine(one)}>
            <Shot thumbs={thumbs} id={`machine:${one.id}`} />
          </Tile>
        ))}
      </div>
      <h3 class="fg-head">Cases to print</h3>
      {cases.map((one) => (
        <button type="button" key={one.id} class="fg-need" data-case={one.id} disabled={busy} onClick={() => onCase(one)}>
          <Shot thumbs={thumbs} id={`case:${one.id}`} />
          <span class="fg-row-words">
            <span class="fg-row-name">{one.name}</span>
            <span class="fg-row-line">{one.about}</span>
          </span>
        </button>
      ))}
    </Sheet>
  );
}

export function ApartSheet({ thumbs, busy, note, onClose, onThing }: PickProps & { onThing: (one: Thing) => void }) {
  return (
    <Sheet title="Take things apart" onClose={onClose}>
      <Trouble note={note} />
      <p class="fg-muted">Real mechanisms that work. Open one, run it and pull it apart.</p>
      {things.map((one) => (
        <button type="button" key={one.id} class="fg-need" data-thing={one.id} disabled={busy} onClick={() => onThing(one)}>
          <Shot thumbs={thumbs} id={`thing:${one.id}`} />
          <span class="fg-row-words">
            <span class="fg-row-name">{one.name}</span>
            <span class="fg-row-line">{one.about}</span>
          </span>
        </button>
      ))}
      <h3 class="fg-head">Not here yet</h3>
      <ul class="fg-about-list">
        {notMade.map((one) => (
          <li key={one.name}>
            {one.name} {one.why}.
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
